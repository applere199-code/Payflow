import { Router } from 'express';
import { z } from 'zod';
import { assertFeature, requireAuth } from '../auth.js';
import { aiConfigured, askAi, SYSTEM_PROMPT, type AiMessage } from '../ai.js';
import { config } from '../config.js';
import { isoDate, nowIso, round2, uid } from '../db.js';
import { ApiError, asyncHandler, parseBody } from '../http.js';
import { logActivity } from '../log.js';

const router = Router();
router.use(requireAuth);

export const ANALYSIS_KINDS = [
  'revenue',
  'expenses',
  'forecast',
  'anomalies',
  'summary',
  'suggestions',
] as const;

type AnalysisKind = (typeof ANALYSIS_KINDS)[number];

const KIND_INSTRUCTIONS: Record<AnalysisKind, string> = {
  revenue: 'Analyse l’évolution du chiffre d’affaires, la concentration clients et le taux d’encaissement.',
  expenses: 'Analyse la structure des dépenses, les postes dominants et les économies possibles.',
  forecast: 'Projette la trésorerie des 3 prochains mois à partir des encaissements réels et des factures en attente.',
  anomalies: 'Détecte les anomalies : factures en retard, montants inhabituels, dépenses atypiques, écarts de marge.',
  summary: 'Rédige un résumé financier synthétique de la situation actuelle en 6 puces maximum.',
  suggestions: 'Propose des actions concrètes pour améliorer la rentabilité et la trésorerie.',
};

/** Agrégats réels calculés en base — seule source autorisée pour l'IA. */
async function buildContext(db: any, orgId: string) {
  const invoices = await db.all<any>(
    `SELECT id, number, status, issue_date, due_date, total, amount_paid, client_id FROM invoices WHERE org_id = ?`,
    [orgId],
  );
  const expenses = await db.all<any>(
    `SELECT category, amount, expense_date, vendor FROM expenses WHERE org_id = ?`,
    [orgId],
  );
  const payments = await db.all<any>(
    `SELECT amount, paid_at, created_at FROM payments WHERE org_id = ? AND status = 'confirmed'`,
    [orgId],
  );
  const clients = await db.all<any>(`SELECT id, name, company FROM clients WHERE org_id = ?`, [orgId]);

  const today = isoDate();
  const active = invoices.filter((invoice: any) => invoice.status !== 'canceled');
  const billed = round2(active.reduce((sum: number, invoice: any) => sum + Number(invoice.total), 0));
  const collected = round2(active.reduce((sum: number, invoice: any) => sum + Number(invoice.amount_paid), 0));
  const outstanding = active
    .filter((invoice: any) => invoice.status === 'sent' || invoice.status === 'overdue')
    .map((invoice: any) => ({
      number: invoice.number,
      dueDate: invoice.due_date,
      remaining: round2(Number(invoice.total) - Number(invoice.amount_paid)),
      daysLate: Math.floor(
        (new Date(`${today}T00:00:00Z`).getTime() - new Date(`${invoice.due_date}T00:00:00Z`).getTime()) / 86400000,
      ),
    }));

  const monthlyMap = new Map<string, { billed: number; collected: number; expenses: number }>();
  for (const invoice of active) {
    const key = invoice.issue_date.slice(0, 7);
    const entry = monthlyMap.get(key) ?? { billed: 0, collected: 0, expenses: 0 };
    entry.billed = round2(entry.billed + Number(invoice.total));
    monthlyMap.set(key, entry);
  }
  for (const payment of payments) {
    const key = String(payment.paid_at ?? payment.created_at ?? '').slice(0, 7);
    if (!key) continue;
    const entry = monthlyMap.get(key) ?? { billed: 0, collected: 0, expenses: 0 };
    entry.collected = round2(entry.collected + Number(payment.amount));
    monthlyMap.set(key, entry);
  }
  for (const expense of expenses) {
    const key = String(expense.expense_date).slice(0, 7);
    const entry = monthlyMap.get(key) ?? { billed: 0, collected: 0, expenses: 0 };
    entry.expenses = round2(entry.expenses + Number(expense.amount));
    monthlyMap.set(key, entry);
  }
  const months = [...monthlyMap.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).slice(-12);

  const expenseByCategory = new Map<string, number>();
  for (const expense of expenses) {
    expenseByCategory.set(
      expense.category,
      round2((expenseByCategory.get(expense.category) ?? 0) + Number(expense.amount)),
    );
  }

  const clientMap = new Map<string, string>(
    clients.map((client: any) => [String(client.id), String(client.company || client.name)] as [string, string]),
  );
  const revenueByClient = new Map<string, number>();
  for (const invoice of active) {
    const name = clientMap.get(invoice.client_id) ?? 'Client supprimé';
    revenueByClient.set(name, round2((revenueByClient.get(name) ?? 0) + Number(invoice.total)));
  }

  return {
    devise: 'EUR',
    date_du_jour: today,
    entreprise: { nom: null as string | null, nb_clients: clients.length, nb_factures: invoices.length },
    totaux: {
      facture_ttc: billed,
      encaisse: collected,
      encours: round2(billed - collected),
      depenses: round2(expenses.reduce((sum: number, expense: any) => sum + Number(expense.amount), 0)),
      marge: round2(billed - expenses.reduce((sum: number, expense: any) => sum + Number(expense.amount), 0)),
    },
    factures_impayees: outstanding.sort((a: any, b: any) => b.daysLate - a.daysLate).slice(0, 10),
    evolution_mensuelle: months.map(([month, values]) => ({ mois: month, ...values })),
    depenses_par_categorie: [...expenseByCategory.entries()].map(([categorie, total]) => ({ categorie, total })),
    top_clients: [...revenueByClient.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([client, total]) => ({ client, total })),
  };
}

async function storeInsight(db: any, orgId: string, userId: string, kind: string, summary: string, content: string) {
  const id = uid();
  await db.run(
    `INSERT INTO ai_insights (id, org_id, kind, prompt_summary, content, model, created_by, created_at)
     VALUES (?,?,?,?,?,?,?,?)`,
    [id, orgId, kind, summary.slice(0, 300), content, config.ai.model, userId, nowIso()],
  );
  return id;
}

router.get(
  '/insights',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const rows = await auth.db.all<any>(
      `SELECT id, kind, prompt_summary, content, model, created_at FROM ai_insights
        WHERE org_id = ? ORDER BY created_at DESC LIMIT 30`,
      [auth.org.id],
    );
    res.json({
      configured: aiConfigured(),
      insights: rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        promptSummary: row.prompt_summary,
        content: row.content,
        model: row.model,
        createdAt: row.created_at,
      })),
    });
  }),
);

router.post(
  '/analyze',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    assertFeature(auth, 'ai');
    const body = parseBody(
      z.object({ kind: z.enum(ANALYSIS_KINDS) }),
      req.body,
    );
    const context = await buildContext(auth.db, auth.org.id);
    if (!context.totaux.facture_ttc && !context.totaux.depenses) {
      throw new ApiError(
        400,
        'no_data',
        'Aucune donnée financière disponible pour l’analyse. Créez au moins une facture ou une dépense.',
      );
    }
    const messages: AiMessage[] = [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: `Données financières réelles de l'entreprise (JSON) :\n${JSON.stringify(context)}\n\nTâche : ${
          KIND_INSTRUCTIONS[body.kind]
        }`,
      },
    ];
    const content = await askAi(messages, 1100);
    const id = await storeInsight(auth.db, auth.org.id, auth.user.id, body.kind, KIND_INSTRUCTIONS[body.kind], content);
    await logActivity(auth.db, {
      orgId: auth.org.id,
      userId: auth.user.id,
      action: 'ai.analysis',
      entityType: 'ai_insight',
      entityId: id,
      metadata: { kind: body.kind },
      req,
    });
    res.json({ id, kind: body.kind, content, model: config.ai.model, createdAt: nowIso() });
  }),
);

router.post(
  '/assistant',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    assertFeature(auth, 'ai');
    const body = parseBody(
      z.object({ question: z.string().trim().min(3, 'Posez une question plus précise').max(1000) }),
      req.body,
    );
    const context = await buildContext(auth.db, auth.org.id);
    const messages: AiMessage[] = [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: `Données financières réelles de l'entreprise (JSON) :\n${JSON.stringify(context)}\n\nQuestion de l'utilisateur : ${
          body.question
        }\n\nRéponds uniquement à partir des données ci-dessus. Si une information n'y figure pas, indique-le clairement.`,
      },
    ];
    const content = await askAi(messages, 900);
    const id = await storeInsight(auth.db, auth.org.id, auth.user.id, 'assistant', body.question, content);
    await logActivity(auth.db, {
      orgId: auth.org.id,
      userId: auth.user.id,
      action: 'ai.assistant',
      entityType: 'ai_insight',
      entityId: id,
      req,
    });
    res.json({ id, content, model: config.ai.model, createdAt: nowIso() });
  }),
);

router.post(
  '/reminder-message',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    assertFeature(auth, 'ai');
    const body = parseBody(z.object({ invoiceId: z.string().min(1), tone: z.enum(['courtois', 'ferme']).optional() }), req.body);
    const invoice = await auth.db.get<any>(
      `SELECT i.*, c.name AS client_name, c.company AS client_company FROM invoices i
         LEFT JOIN clients c ON c.id = i.client_id WHERE i.id = ? AND i.org_id = ?`,
      [body.invoiceId, auth.org.id],
    );
    if (!invoice) throw new ApiError(404, 'not_found', 'Facture introuvable.');
    if (Number(invoice.total) <= Number(invoice.amount_paid)) {
      throw new ApiError(409, 'already_paid', 'Cette facture est réglée : aucune relance n’est nécessaire.');
    }
    const remaining = round2(Number(invoice.total) - Number(invoice.amount_paid));
    const content = await askAi(
      [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: `Rédige un e-mail de relance de paiement, ton ${
            body.tone ?? 'courtois'
          }, en français, 120 mots maximum, sans inventer de montant.\nDonnées réelles : facture ${
            invoice.number ?? 'sans numéro'
          }, client ${invoice.client_company || invoice.client_name}, montant restant dû ${remaining} EUR, échéance ${
            invoice.due_date
          }, niveau de relance ${Number(invoice.reminder_level) + 1} sur 3.\nRéponds uniquement par le corps de l'e-mail, sans objet.`,
        },
      ],
      400,
    );
    res.json({ message: content.trim() });
  }),
);

export default router;
