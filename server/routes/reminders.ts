import { Router } from 'express';
import { z } from 'zod';
import { assertFeature, requireAuth } from '../auth.js';
import { capabilities } from '../config.js';
import { isoDate, nowIso, uid } from '../db.js';
import { refreshOverdueInvoices } from '../domain.js';
import { ApiError, asyncHandler, parseBody } from '../http.js';
import { logActivity } from '../log.js';
import { reminderEmail, sendMail } from '../mailer.js';

const router = Router();
router.use(requireAuth);

const euro = (value: number) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(value);

const frDate = (value: string) => {
  const date = new Date(`${value}T00:00:00Z`);
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' }).format(date);
};

function daysLate(dueDate: string): number {
  const today = new Date(`${isoDate()}T00:00:00Z`).getTime();
  return Math.floor((today - new Date(`${dueDate}T00:00:00Z`).getTime()) / 86400000);
}

function defaultMessage(options: {
  level: number;
  invoiceNumber: string;
  amount: number;
  dueDate: string;
  orgName: string;
}): string {
  const amount = euro(options.amount);
  const late = daysLate(options.dueDate);
  if (options.level <= 1) {
    return `Sauf erreur de notre part, la facture ${options.invoiceNumber} d’un montant de ${amount}, échue le ${frDate(
      options.dueDate,
    )}, ne nous est pas encore parvenue. Nous vous remercions de bien vouloir procéder au règlement.`;
  }
  if (options.level === 2) {
    return `Malgré notre précédent rappel, la facture ${options.invoiceNumber} d’un montant de ${amount} reste impayée (échéance du ${frDate(
      options.dueDate,
    )}, soit ${late} jours de retard). Nous vous invitons à régulariser la situation dans les meilleurs délais.`;
  }
  return `Malgré nos relances, la facture ${options.invoiceNumber} d’un montant de ${amount} demeure impayée (${late} jours de retard). Sans règlement sous 8 jours, nous serons contraints d’appliquer les pénalités de retard prévues et de transmettre le dossier au recouvrement.`;
}

async function invoiceContext(db: any, orgId: string, invoiceId: string) {
  const invoice = await db.get<any>(`SELECT * FROM invoices WHERE id = ? AND org_id = ?`, [invoiceId, orgId]);
  if (!invoice) throw new ApiError(404, 'not_found', 'Facture introuvable.');
  const client = await db.get<any>(`SELECT * FROM clients WHERE id = ?`, [invoice.client_id]);
  return { invoice, client };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    await refreshOverdueInvoices(auth.db, auth.org.id);
    const reminders = await auth.db.all<any>(
      `SELECT r.id, r.invoice_id, r.level, r.status, r.subject, r.message, r.sent_at, r.error, r.created_at,
              i.number AS invoice_number, i.due_date, i.total, i.amount_paid, i.status AS invoice_status,
              c.name AS client_name, c.company AS client_company, c.email AS client_email
         FROM reminders r
         JOIN invoices i ON i.id = r.invoice_id
         LEFT JOIN clients c ON c.id = i.client_id
        WHERE r.org_id = ? ORDER BY r.created_at DESC LIMIT 100`,
      [auth.org.id],
    );

    const unpaid = await auth.db.all<any>(
      `SELECT i.id, i.number, i.due_date, i.total, i.amount_paid, i.status, i.reminder_level,
              c.name AS client_name, c.company AS client_company, c.email AS client_email
         FROM invoices i LEFT JOIN clients c ON c.id = i.client_id
        WHERE i.org_id = ? AND i.status IN ('sent','overdue') AND i.total > i.amount_paid
        ORDER BY i.due_date ASC`,
      [auth.org.id],
    );

    const candidates = unpaid.map((row) => ({
      id: row.id,
      number: row.number,
      dueDate: row.due_date,
      remaining: Number(row.total) - Number(row.amount_paid),
      status: row.status,
      reminderLevel: Number(row.reminder_level),
      clientName: row.client_company || row.client_name,
      clientEmail: row.client_email,
      daysLate: daysLate(row.due_date),
    }));

    res.json({
      reminders: reminders.map((row) => ({
        id: row.id,
        invoiceId: row.invoice_id,
        invoiceNumber: row.invoice_number,
        clientName: row.client_company || row.client_name,
        clientEmail: row.client_email,
        level: Number(row.level),
        status: row.status,
        subject: row.subject,
        message: row.message,
        sentAt: row.sent_at,
        error: row.error,
        createdAt: row.created_at,
        amount: Number(row.total) - Number(row.amount_paid),
        dueDate: row.due_date,
        invoiceStatus: row.invoice_status,
      })),
      candidates,
      capabilities: { email: capabilities.email, reminders: auth.limits.features.reminders },
    });
  }),
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    assertFeature(auth, 'reminders');
    const body = parseBody(
      z.object({
        invoiceId: z.string().min(1),
        message: z.string().trim().max(3000).optional(),
        level: z.coerce.number().min(1).max(3).optional(),
      }),
      req.body,
    );
    const { invoice, client } = await invoiceContext(auth.db, auth.org.id, body.invoiceId);
    if (Number(invoice.total) <= Number(invoice.amount_paid) || invoice.status === 'paid') {
      throw new ApiError(409, 'already_paid', 'Cette facture est réglée : aucune relance ne peut être préparée.');
    }
    const level = body.level ?? Math.min(3, Number(invoice.reminder_level) + 1);
    const remaining = Number(invoice.total) - Number(invoice.amount_paid);
    const message =
      body.message ??
      defaultMessage({
        level,
        invoiceNumber: invoice.number ?? `#${invoice.id.slice(0, 6)}`,
        amount: remaining,
        dueDate: invoice.due_date,
        orgName: auth.org.name,
      });
    const id = uid();
    await auth.db.run(
      `INSERT INTO reminders (id, org_id, invoice_id, level, status, subject, message, created_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [
        id,
        auth.org.id,
        invoice.id,
        level,
        'draft',
        `Relance — facture ${invoice.number ?? ''}`.trim(),
        message,
        auth.user.id,
        nowIso(),
      ],
    );
    await logActivity(auth.db, {
      orgId: auth.org.id,
      userId: auth.user.id,
      action: 'reminder.drafted',
      entityType: 'invoice',
      entityId: invoice.id,
      metadata: { level, client: client?.name ?? null },
      req,
    });
    res.status(201).json({ id, level, message });
  }),
);

router.post(
  '/generate',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    assertFeature(auth, 'reminders');
    await refreshOverdueInvoices(auth.db, auth.org.id);
    const overdue = await auth.db.all<any>(
      `SELECT i.*, c.name AS client_name FROM invoices i LEFT JOIN clients c ON c.id = i.client_id
        WHERE i.org_id = ? AND i.status = 'overdue' AND i.total > i.amount_paid`,
      [auth.org.id],
    );
    const created: string[] = [];
    for (const invoice of overdue) {
      const existing = await auth.db.get<any>(
        `SELECT id FROM reminders WHERE invoice_id = ? AND status IN ('draft','sent')`,
        [invoice.id],
      );
      const level = Math.min(3, Number(invoice.reminder_level) + 1);
      if (existing && Number(existing.level ?? 0) >= level) continue;
      const message = defaultMessage({
        level,
        invoiceNumber: invoice.number ?? '',
        amount: Number(invoice.total) - Number(invoice.amount_paid),
        dueDate: invoice.due_date,
        orgName: auth.org.name,
      });
      const id = uid();
      await auth.db.run(
        `INSERT INTO reminders (id, org_id, invoice_id, level, status, subject, message, created_by, created_at)
         VALUES (?,?,?,?,?,?,?,?,?)`,
        [id, auth.org.id, invoice.id, level, 'draft', `Relance — facture ${invoice.number ?? ''}`.trim(), message, auth.user.id, nowIso()],
      );
      created.push(id);
    }
    await logActivity(auth.db, {
      orgId: auth.org.id,
      userId: auth.user.id,
      action: 'reminder.batch_generated',
      metadata: { count: created.length },
      req,
    });
    res.status(201).json({ created: created.length, ids: created });
  }),
);

router.post(
  '/:id/send',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    assertFeature(auth, 'reminders');
    if (!capabilities.email) {
      throw new ApiError(
        503,
        'email_not_configured',
        'L’envoi d’e-mails n’est pas encore configuré : ajoutez SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS et SMTP_FROM dans les variables d’environnement.',
      );
    }
    const reminder = await auth.db.get<any>(`SELECT * FROM reminders WHERE id = ? AND org_id = ?`, [
      req.params.id,
      auth.org.id,
    ]);
    if (!reminder) throw new ApiError(404, 'not_found', 'Relance introuvable.');
    if (reminder.status === 'sent') throw new ApiError(409, 'already_sent', 'Cette relance a déjà été envoyée.');
    if (reminder.status === 'canceled') throw new ApiError(409, 'canceled', 'Cette relance a été annulée.');
    const { invoice, client } = await invoiceContext(auth.db, auth.org.id, reminder.invoice_id);
    if (invoice.status === 'paid' || Number(invoice.total) <= Number(invoice.amount_paid)) {
      await auth.db.run(`UPDATE reminders SET status = 'canceled', error = ? WHERE id = ?`, [
        'Facture réglée',
        reminder.id,
      ]);
      throw new ApiError(409, 'already_paid', 'La facture est désormais réglée : la relance a été annulée.');
    }
    if (!client?.email) {
      throw new ApiError(400, 'missing_client_email', 'Ce client n’a pas d’adresse e-mail : la relance ne peut pas être envoyée.');
    }
    const remaining = Number(invoice.total) - Number(invoice.amount_paid);
    const template = reminderEmail({
      invoiceNumber: invoice.number ?? `#${invoice.id.slice(0, 6)}`,
      clientName: client.company || client.name,
      amount: euro(remaining),
      dueDate: frDate(invoice.due_date),
      message: reminder.message ?? '',
      orgName: auth.org.name,
    });
    const result = await sendMail({ to: client.email, subject: template.subject, html: template.html });
    if (!result.sent) {
      await auth.db.run(`UPDATE reminders SET error = ? WHERE id = ?`, [result.reason ?? 'Échec d’envoi', reminder.id]);
      throw new ApiError(502, 'email_failed', result.reason ?? 'L’e-mail n’a pas pu être envoyé.');
    }
    const now = nowIso();
    await auth.db.run(`UPDATE reminders SET status = 'sent', sent_at = ?, error = NULL WHERE id = ?`, [now, reminder.id]);
    await auth.db.run(`UPDATE invoices SET reminder_level = MAX(reminder_level, ?), updated_at = ? WHERE id = ?`, [
      Number(reminder.level),
      now,
      invoice.id,
    ]);
    await logActivity(auth.db, {
      orgId: auth.org.id,
      userId: auth.user.id,
      action: 'reminder.sent',
      entityType: 'invoice',
      entityId: invoice.id,
      metadata: { level: reminder.level, to: client.email },
      req,
    });
    res.json({ ok: true, sentAt: now, message: 'Relance envoyée.' });
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const reminder = await auth.db.get<any>(`SELECT id, status FROM reminders WHERE id = ? AND org_id = ?`, [
      req.params.id,
      auth.org.id,
    ]);
    if (!reminder) throw new ApiError(404, 'not_found', 'Relance introuvable.');
    if (reminder.status === 'sent') {
      throw new ApiError(409, 'already_sent', 'Une relance envoyée ne peut pas être supprimée (historique).');
    }
    await auth.db.run(`UPDATE reminders SET status = 'canceled' WHERE id = ?`, [reminder.id]);
    res.json({ ok: true });
  }),
);

export default router;
