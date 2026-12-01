import { Router } from 'express';
import { z } from 'zod';
import { bumpUsage, checkQuota, requireAuth } from '../auth.js';
import { isoDate, nowIso, round2, uid } from '../db.js';
import { PAYMENT_METHOD_LABELS, recalcInvoicePaid } from '../domain.js';
import { ApiError, asyncHandler, parseBody } from '../http.js';
import { logActivity } from '../log.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const status = String(req.query.status ?? '').trim();
    const params: unknown[] = [auth.org.id];
    let where = `p.org_id = ?`;
    if (status && status !== 'all') {
      where += ` AND p.status = ?`;
      params.push(status);
    }
    const rows = await auth.db.all<any>(
      `SELECT p.*, i.number AS invoice_number, c.name AS client_name, c.company AS client_company
         FROM payments p
         LEFT JOIN invoices i ON i.id = p.invoice_id
         LEFT JOIN clients c ON c.id = i.client_id
        WHERE ${where}
        ORDER BY COALESCE(p.paid_at, p.created_at) DESC
        LIMIT 300`,
      params,
    );
    const totals = await auth.db.get<any>(
      `SELECT
         SUM(CASE WHEN status = 'confirmed' THEN amount ELSE 0 END) AS confirmed,
         SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END) AS pending,
         COUNT(*) AS count
       FROM payments WHERE org_id = ?`,
      [auth.org.id],
    );
    res.json({
      payments: rows.map((row) => ({
        id: row.id,
        invoiceId: row.invoice_id,
        invoiceNumber: row.invoice_number,
        clientName: row.client_company || row.client_name || '—',
        amount: Number(row.amount),
        currency: row.currency,
        method: row.method,
        methodLabel: PAYMENT_METHOD_LABELS[row.method] ?? row.method,
        status: row.status,
        paidAt: row.paid_at,
        reference: row.reference,
        notes: row.notes,
        createdAt: row.created_at,
      })),
      summary: {
        confirmed: round2(Number(totals?.confirmed ?? 0)),
        pending: round2(Number(totals?.pending ?? 0)),
        count: Number(totals?.count ?? 0),
      },
    });
  }),
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const body = parseBody(
      z.object({
        invoiceId: z.string().min(1, 'Sélectionnez une facture'),
        amount: z.coerce.number().min(0.01, 'Montant invalide').max(100_000_000),
        method: z.enum(['transfer', 'card', 'cash', 'check', 'direct_debit', 'other']),
        reference: z.string().trim().max(120).optional().nullable(),
        notes: z.string().trim().max(1000).optional().nullable(),
        paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      }),
      req.body,
    );
    await checkQuota(auth, 'transactions');

    const invoice = await auth.db.get<any>(`SELECT * FROM invoices WHERE id = ? AND org_id = ?`, [
      body.invoiceId,
      auth.org.id,
    ]);
    if (!invoice) throw new ApiError(404, 'invoice_not_found', 'Facture introuvable.');
    if (invoice.status === 'canceled') {
      throw new ApiError(409, 'invoice_canceled', 'Impossible d’enregistrer un paiement sur une facture annulée.');
    }
    if (invoice.status === 'draft') {
      throw new ApiError(409, 'invoice_draft', 'Émettez la facture (statut « envoyée ») avant d’enregistrer un paiement.');
    }
    const remaining = round2(Number(invoice.total) - Number(invoice.amount_paid));
    if (body.amount > remaining + 0.01) {
      throw new ApiError(
        400,
        'amount_too_high',
        `Le montant dépasse le reste à payer (${remaining.toFixed(2)} ${invoice.currency}).`,
      );
    }

    const id = uid();
    const now = nowIso();
    await auth.db.run(
      `INSERT INTO payments (id, org_id, invoice_id, amount, currency, method, status, paid_at, reference, notes, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        id,
        auth.org.id,
        invoice.id,
        round2(body.amount),
        invoice.currency,
        body.method,
        'pending',
        null,
        body.reference ?? null,
        body.notes ?? null,
        now,
        now,
      ],
    );
    await bumpUsage(auth, 'transactions');
    await logActivity(auth.db, {
      orgId: auth.org.id,
      userId: auth.user.id,
      action: 'payment.registered',
      entityType: 'payment',
      entityId: id,
      metadata: { invoice: invoice.number, amount: body.amount, method: body.method, status: 'pending' },
      req,
    });
    res.status(201).json({
      id,
      status: 'pending',
      message:
        'Paiement enregistré en attente de confirmation. Il ne sera comptabilisé comme encaissé qu’après confirmation.',
    });
  }),
);

router.post(
  '/:id/confirm',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const body = parseBody(
      z.object({ paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).optional(),
      req.body ?? {},
    );
    const payment = await auth.db.get<any>(`SELECT * FROM payments WHERE id = ? AND org_id = ?`, [
      req.params.id,
      auth.org.id,
    ]);
    if (!payment) throw new ApiError(404, 'not_found', 'Paiement introuvable.');
    if (payment.status === 'confirmed') {
      res.json({ ok: true, message: 'Ce paiement est déjà confirmé.' });
      return;
    }
    if (payment.status === 'canceled') {
      throw new ApiError(409, 'payment_canceled', 'Un paiement annulé ne peut pas être confirmé.');
    }
    const paidAt = body?.paidAt ? `${body.paidAt}T12:00:00.000Z` : nowIso();
    await auth.db.run(
      `UPDATE payments SET status = 'confirmed', paid_at = ?, confirmed_by = ?, updated_at = ? WHERE id = ?`,
      [paidAt, auth.user.id, nowIso(), payment.id],
    );
    if (payment.invoice_id) await recalcInvoicePaid(auth.db, payment.invoice_id);
    await logActivity(auth.db, {
      orgId: auth.org.id,
      userId: auth.user.id,
      action: 'payment.confirmed',
      entityType: 'payment',
      entityId: payment.id,
      metadata: { amount: payment.amount, invoiceId: payment.invoice_id },
      req,
    });
    res.json({ ok: true, message: 'Paiement confirmé. La facture a été mise à jour.' });
  }),
);

router.post(
  '/:id/cancel',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const payment = await auth.db.get<any>(`SELECT * FROM payments WHERE id = ? AND org_id = ?`, [
      req.params.id,
      auth.org.id,
    ]);
    if (!payment) throw new ApiError(404, 'not_found', 'Paiement introuvable.');
    if (payment.status === 'confirmed') {
      throw new ApiError(409, 'already_confirmed', 'Un paiement confirmé ne peut pas être annulé.');
    }
    await auth.db.run(`UPDATE payments SET status = 'canceled', updated_at = ? WHERE id = ?`, [nowIso(), payment.id]);
    await logActivity(auth.db, {
      orgId: auth.org.id,
      userId: auth.user.id,
      action: 'payment.canceled',
      entityType: 'payment',
      entityId: payment.id,
      req,
    });
    res.json({ ok: true });
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const payment = await auth.db.get<any>(`SELECT * FROM payments WHERE id = ? AND org_id = ?`, [
      req.params.id,
      auth.org.id,
    ]);
    if (!payment) throw new ApiError(404, 'not_found', 'Paiement introuvable.');
    if (payment.status === 'confirmed') {
      throw new ApiError(409, 'already_confirmed', 'Un paiement confirmé est conservé pour la traçabilité comptable.');
    }
    await auth.db.run(`DELETE FROM payments WHERE id = ?`, [payment.id]);
    if (payment.invoice_id) await recalcInvoicePaid(auth.db, payment.invoice_id);
    res.json({ ok: true });
  }),
);

router.get(
  '/export.csv',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    if (!auth.limits.features.csvExport) {
      throw new ApiError(403, 'upgrade_required', 'L’export CSV nécessite l’abonnement PRO.', {
        feature: 'csvExport',
      });
    }
    const rows = await auth.db.all<any>(
      `SELECT p.paid_at, p.created_at, p.amount, p.currency, p.method, p.status, p.reference, i.number
         FROM payments p LEFT JOIN invoices i ON i.id = p.invoice_id
        WHERE p.org_id = ? ORDER BY p.created_at DESC`,
      [auth.org.id],
    );
    const lines = [['Date', 'Facture', 'Montant', 'Devise', 'Moyen', 'Statut', 'Référence'].join(';')];
    for (const row of rows) {
      lines.push(
        [
          (row.paid_at ?? row.created_at ?? '').slice(0, 10),
          row.number ?? '',
          Number(row.amount).toFixed(2),
          row.currency,
          PAYMENT_METHOD_LABELS[row.method] ?? row.method,
          row.status,
          row.reference ?? '',
        ]
          .map((value) => `"${String(value).replace(/"/g, '""')}"`)
          .join(';'),
      );
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="payflow-paiements-${isoDate()}.csv"`);
    res.send(`\uFEFF${lines.join('\r\n')}`);
  }),
);

export default router;
