import { Router } from 'express';
import { z } from 'zod';
import { assertFeature, bumpUsage, checkQuota, requireAuth } from '../auth.js';
import { isoDate, nowIso, round2, uid } from '../db.js';
import { allocateInvoiceNumber, computeTotals, getInvoiceDetail, refreshOverdueInvoices, } from '../domain.js';
import { ApiError, asyncHandler, parseBody } from '../http.js';
import { logActivity } from '../log.js';
import { sendMail } from '../mailer.js';
import { renderInvoicePdf } from '../pdf.js';
import { capabilities } from '../config.js';
const router = Router();
router.use(requireAuth);
const itemSchema = z.object({
    description: z.string().trim().min(1, 'Désignation requise').max(300),
    quantity: z.coerce.number().min(0.01, 'Quantité invalide').max(1_000_000),
    unitPrice: z.coerce.number().min(0).max(100_000_000),
    taxRate: z.coerce.number().min(0).max(100),
});
const invoiceSchema = z.object({
    clientId: z.string().min(1, 'Sélectionnez un client'),
    issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date d’émission invalide').optional(),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date d’échéance invalide').optional(),
    items: z.array(itemSchema).min(1, 'Ajoutez au moins une ligne'),
    notes: z.string().trim().max(2000).optional().nullable(),
    terms: z.string().trim().max(2000).optional().nullable(),
    taxNote: z.string().trim().max(300).optional().nullable(),
    status: z.enum(['draft', 'sent']).optional(),
    docType: z.enum(['invoice', 'quote']).optional(),
});
const STATUS_LABELS = {
    draft: 'Brouillon',
    sent: 'Envoyée',
    paid: 'Payée',
    overdue: 'En retard',
    canceled: 'Annulée',
};
async function buildPdfData(auth, invoiceId) {
    const detail = await getInvoiceDetail(auth.db, auth.org.id, invoiceId);
    return {
        detail,
        pdf: {
            number: detail.number,
            status: detail.status,
            issue_date: detail.issueDate,
            due_date: detail.dueDate,
            currency: detail.currency,
            subtotal: detail.subtotal,
            tax_total: detail.taxTotal,
            total: detail.total,
            amount_paid: detail.amountPaid,
            notes: detail.notes,
            terms: detail.terms,
            tax_note: detail.taxNote,
            items: detail.items.map((item) => ({
                description: item.description,
                quantity: item.quantity,
                unit_price: item.unitPrice,
                tax_rate: item.taxRate,
                line_total: item.lineTotal,
            })),
            client: {
                name: detail.client.name,
                company: detail.client.company,
                email: detail.client.email,
                address_line1: detail.client.addressLine1,
                address_line2: detail.client.addressLine2,
                postal_code: detail.client.postalCode,
                city: detail.client.city,
                country: detail.client.country,
                vat_number: detail.client.vatNumber,
                siret: detail.client.siret,
            },
            org: {
                name: auth.org.name,
                legal_name: auth.org.legal_name,
                address_line1: auth.org.address_line1,
                address_line2: auth.org.address_line2,
                postal_code: auth.org.postal_code,
                city: auth.org.city,
                country: auth.org.country,
                email: auth.org.email,
                phone: auth.org.phone,
                siret: auth.org.siret,
                vat_number: auth.org.vat_number,
                iban: auth.org.iban,
                bic: auth.org.bic,
                legal_mentions: auth.org.legal_mentions,
                vat_exempt: Number(auth.org.vat_exempt),
            },
        },
    };
}
function csvEscape(value) {
    const text = value === null || value === undefined ? '' : String(value);
    return `"${text.replace(/"/g, '""')}"`;
}
router.get('/', asyncHandler(async (req, res) => {
    const auth = req.auth;
    await refreshOverdueInvoices(auth.db, auth.org.id);
    const status = String(req.query.status ?? '').trim();
    const search = String(req.query.search ?? '').trim();
    const params = [auth.org.id];
    let where = `i.org_id = ?`;
    if (status && status !== 'all') {
        where += ` AND i.status = ?`;
        params.push(status);
    }
    if (search) {
        where += ` AND (i.number LIKE ? OR c.name LIKE ? OR c.company LIKE ?)`;
        const like = `%${search}%`;
        params.push(like, like, like);
    }
    const rows = await auth.db.all(`SELECT i.*, c.name AS client_name, c.company AS client_company
         FROM invoices i JOIN clients c ON c.id = i.client_id
        WHERE ${where}
        ORDER BY i.issue_date DESC, i.created_at DESC
        LIMIT 300`, params);
    const summaryRows = await auth.db.all(`SELECT status, COUNT(*) AS count, SUM(total) AS total, SUM(amount_paid) AS paid
         FROM invoices WHERE org_id = ? GROUP BY status`, [auth.org.id]);
    const summary = {};
    for (const row of summaryRows) {
        summary[row.status] = {
            count: Number(row.count),
            total: round2(Number(row.total ?? 0)),
            paid: round2(Number(row.paid ?? 0)),
        };
    }
    res.json({
        invoices: rows.map((row) => ({
            id: row.id,
            number: row.number,
            status: row.status,
            docType: row.doc_type,
            issueDate: row.issue_date,
            dueDate: row.due_date,
            total: Number(row.total),
            amountPaid: Number(row.amount_paid),
            currency: row.currency,
            clientId: row.client_id,
            clientName: row.client_company || row.client_name,
            reminderLevel: Number(row.reminder_level),
            createdAt: row.created_at,
        })),
        summary,
        statusLabels: STATUS_LABELS,
    });
}));
router.get('/export.csv', asyncHandler(async (req, res) => {
    const auth = req.auth;
    assertFeature(auth, 'csvExport');
    const rows = await auth.db.all(`SELECT i.number, i.status, i.issue_date, i.due_date, c.name AS client, i.subtotal, i.tax_total,
              i.total, i.amount_paid, i.currency
         FROM invoices i JOIN clients c ON c.id = i.client_id
        WHERE i.org_id = ? ORDER BY i.issue_date DESC`, [auth.org.id]);
    const header = ['Numéro', 'Statut', 'Émission', 'Échéance', 'Client', 'Total HT', 'TVA', 'Total TTC', 'Encaissé', 'Devise'];
    const lines = [header.map(csvEscape).join(';')];
    for (const row of rows) {
        lines.push([
            row.number,
            STATUS_LABELS[row.status] ?? row.status,
            row.issue_date,
            row.due_date,
            row.client,
            Number(row.subtotal).toFixed(2),
            Number(row.tax_total).toFixed(2),
            Number(row.total).toFixed(2),
            Number(row.amount_paid).toFixed(2),
            row.currency,
        ]
            .map(csvEscape)
            .join(';'));
    }
    await logActivity(auth.db, {
        orgId: auth.org.id,
        userId: auth.user.id,
        action: 'invoices.exported',
        metadata: { rows: rows.length },
        req,
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="payflow-factures-${isoDate()}.csv"`);
    res.send(`\uFEFF${lines.join('\r\n')}`);
}));
router.post('/', asyncHandler(async (req, res) => {
    const auth = req.auth;
    const body = parseBody(invoiceSchema, req.body);
    await checkQuota(auth, 'invoices');
    const client = await auth.db.get(`SELECT * FROM clients WHERE id = ? AND org_id = ?`, [
        body.clientId,
        auth.org.id,
    ]);
    if (!client)
        throw new ApiError(404, 'client_not_found', 'Client introuvable pour cette entreprise.');
    const issueDate = body.issueDate ?? isoDate();
    const dueDate = body.dueDate ??
        isoDate(new Date(new Date(`${issueDate}T00:00:00Z`).getTime() + (Number(auth.org.default_payment_terms) || 30) * 86400000));
    if (new Date(dueDate) < new Date(issueDate)) {
        throw new ApiError(400, 'invalid_dates', 'La date d’échéance doit suivre la date d’émission.');
    }
    const totals = computeTotals(body.items);
    const number = await allocateInvoiceNumber(auth.db, auth.org);
    const id = uid();
    const now = nowIso();
    await auth.db.run(`INSERT INTO invoices (id, org_id, client_id, number, status, doc_type, issue_date, due_date, currency,
        subtotal, tax_total, total, amount_paid, notes, terms, tax_note, edit_count, reminder_level,
        created_by, sent_at, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [
        id,
        auth.org.id,
        client.id,
        number,
        body.status === 'sent' ? 'sent' : 'draft',
        body.docType ?? 'invoice',
        issueDate,
        dueDate,
        auth.org.default_currency || 'EUR',
        totals.subtotal,
        totals.taxTotal,
        totals.total,
        0,
        body.notes ?? null,
        body.terms ?? null,
        body.taxNote ?? null,
        0,
        0,
        auth.user.id,
        body.status === 'sent' ? now : null,
        now,
        now,
    ]);
    let position = 0;
    for (const item of totals.items) {
        await auth.db.run(`INSERT INTO invoice_items (id, invoice_id, description, quantity, unit_price, tax_rate, line_total, position)
         VALUES (?,?,?,?,?,?,?,?)`, [uid(), id, item.description, item.quantity, item.unitPrice, item.taxRate, item.lineTotal, position++]);
    }
    await bumpUsage(auth, 'invoices');
    await logActivity(auth.db, {
        orgId: auth.org.id,
        userId: auth.user.id,
        action: 'invoice.created',
        entityType: 'invoice',
        entityId: id,
        metadata: { number, total: totals.total, client: client.name },
        req,
    });
    res.status(201).json({ id, number, total: totals.total, status: body.status ?? 'draft' });
}));
router.get('/:id', asyncHandler(async (req, res) => {
    const auth = req.auth;
    const detail = await getInvoiceDetail(auth.db, auth.org.id, String(req.params.id));
    res.json(detail);
}));
router.patch('/:id', asyncHandler(async (req, res) => {
    const auth = req.auth;
    const body = parseBody(invoiceSchema.partial().omit({ docType: true }), req.body);
    const invoice = await auth.db.get(`SELECT * FROM invoices WHERE id = ? AND org_id = ?`, [
        req.params.id,
        auth.org.id,
    ]);
    if (!invoice)
        throw new ApiError(404, 'not_found', 'Facture introuvable.');
    if (invoice.status === 'paid' || invoice.status === 'canceled') {
        throw new ApiError(409, 'locked', 'Une facture payée ou annulée ne peut plus être modifiée.');
    }
    await checkQuota(auth, 'invoice_edits');
    let totals = {
        subtotal: Number(invoice.subtotal),
        taxTotal: Number(invoice.tax_total),
        total: Number(invoice.total),
        items: [],
    };
    if (body.items) {
        totals = computeTotals(body.items);
        await auth.db.run(`DELETE FROM invoice_items WHERE invoice_id = ?`, [invoice.id]);
        let position = 0;
        for (const item of totals.items) {
            await auth.db.run(`INSERT INTO invoice_items (id, invoice_id, description, quantity, unit_price, tax_rate, line_total, position)
           VALUES (?,?,?,?,?,?,?,?)`, [uid(), invoice.id, item.description, item.quantity, item.unitPrice, item.taxRate, item.lineTotal, position++]);
        }
    }
    if (body.clientId && body.clientId !== invoice.client_id) {
        const client = await auth.db.get(`SELECT id FROM clients WHERE id = ? AND org_id = ?`, [body.clientId, auth.org.id]);
        if (!client)
            throw new ApiError(404, 'client_not_found', 'Client introuvable.');
    }
    const issueDate = body.issueDate ?? invoice.issue_date;
    const dueDate = body.dueDate ?? invoice.due_date;
    if (new Date(dueDate) < new Date(issueDate)) {
        throw new ApiError(400, 'invalid_dates', 'La date d’échéance doit suivre la date d’émission.');
    }
    await auth.db.run(`UPDATE invoices SET client_id = ?, issue_date = ?, due_date = ?, subtotal = ?, tax_total = ?, total = ?,
        notes = ?, terms = ?, tax_note = ?, edit_count = edit_count + 1, updated_at = ? WHERE id = ?`, [
        body.clientId ?? invoice.client_id,
        issueDate,
        dueDate,
        totals.subtotal,
        totals.taxTotal,
        totals.total,
        body.notes !== undefined ? body.notes : invoice.notes,
        body.terms !== undefined ? body.terms : invoice.terms,
        body.taxNote !== undefined ? body.taxNote : invoice.tax_note,
        nowIso(),
        invoice.id,
    ]);
    await bumpUsage(auth, 'invoice_edits');
    await logActivity(auth.db, {
        orgId: auth.org.id,
        userId: auth.user.id,
        action: 'invoice.updated',
        entityType: 'invoice',
        entityId: invoice.id,
        metadata: { number: invoice.number, total: totals.total },
        req,
    });
    res.json({ ok: true, total: totals.total });
}));
router.post('/:id/status', asyncHandler(async (req, res) => {
    const auth = req.auth;
    const body = parseBody(z.object({ status: z.enum(['draft', 'sent', 'canceled']) }), req.body);
    const invoice = await auth.db.get(`SELECT * FROM invoices WHERE id = ? AND org_id = ?`, [
        req.params.id,
        auth.org.id,
    ]);
    if (!invoice)
        throw new ApiError(404, 'not_found', 'Facture introuvable.');
    if (invoice.status === 'paid')
        throw new ApiError(409, 'locked', 'Une facture payée ne peut pas changer de statut.');
    const transitions = {
        draft: ['sent', 'canceled'],
        sent: ['canceled'],
        overdue: ['canceled'],
        canceled: [],
        paid: [],
    };
    if (!(transitions[invoice.status] ?? []).includes(body.status)) {
        throw new ApiError(409, 'invalid_transition', `Transition impossible : ${STATUS_LABELS[invoice.status]} → ${STATUS_LABELS[body.status]}. Le statut « payée » est réservé à un paiement confirmé.`);
    }
    await auth.db.run(`UPDATE invoices SET status = ?, sent_at = ?, canceled_at = ?, updated_at = ? WHERE id = ?`, [
        body.status,
        body.status === 'sent' ? (invoice.sent_at ?? nowIso()) : invoice.sent_at,
        body.status === 'canceled' ? nowIso() : invoice.canceled_at,
        nowIso(),
        invoice.id,
    ]);
    if (body.status === 'canceled') {
        await auth.db.run(`UPDATE reminders SET status = 'canceled' WHERE invoice_id = ? AND status IN ('draft','scheduled')`, [
            invoice.id,
        ]);
    }
    await logActivity(auth.db, {
        orgId: auth.org.id,
        userId: auth.user.id,
        action: `invoice.status.${body.status}`,
        entityType: 'invoice',
        entityId: invoice.id,
        metadata: { from: invoice.status, number: invoice.number },
        req,
    });
    res.json({ ok: true, status: body.status });
}));
router.delete('/:id', asyncHandler(async (req, res) => {
    const auth = req.auth;
    const invoice = await auth.db.get(`SELECT * FROM invoices WHERE id = ? AND org_id = ?`, [
        req.params.id,
        auth.org.id,
    ]);
    if (!invoice)
        throw new ApiError(404, 'not_found', 'Facture introuvable.');
    if (invoice.status !== 'draft') {
        throw new ApiError(409, 'locked', 'Seul un brouillon peut être supprimé. Annulez la facture pour conserver votre historique.');
    }
    await auth.db.run(`DELETE FROM invoice_items WHERE invoice_id = ?`, [invoice.id]);
    await auth.db.run(`DELETE FROM invoices WHERE id = ?`, [invoice.id]);
    await logActivity(auth.db, {
        orgId: auth.org.id,
        userId: auth.user.id,
        action: 'invoice.deleted',
        entityType: 'invoice',
        entityId: invoice.id,
        metadata: { number: invoice.number },
        req,
    });
    res.json({ ok: true });
}));
router.get('/:id/pdf', asyncHandler(async (req, res) => {
    const auth = req.auth;
    await checkQuota(auth, 'pdf_downloads');
    const { detail, pdf } = await buildPdfData(auth, String(req.params.id));
    const buffer = await renderInvoicePdf(pdf);
    await bumpUsage(auth, 'pdf_downloads');
    await logActivity(auth.db, {
        orgId: auth.org.id,
        userId: auth.user.id,
        action: 'invoice.pdf_downloaded',
        entityType: 'invoice',
        entityId: detail.id,
        metadata: { number: detail.number },
        req,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="facture-${detail.number ?? detail.id}.pdf"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.end(buffer);
}));
router.post('/:id/send', asyncHandler(async (req, res) => {
    const auth = req.auth;
    assertFeature(auth, 'emailSend');
    if (!capabilities.email) {
        throw new ApiError(503, 'email_not_configured', 'L’envoi d’e-mails n’est pas encore activé : configurez SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS et SMTP_FROM.');
    }
    const { detail, pdf } = await buildPdfData(auth, String(req.params.id));
    if (!detail.client.email) {
        throw new ApiError(400, 'missing_client_email', 'Ce client n’a pas d’adresse e-mail.');
    }
    const buffer = await renderInvoicePdf(pdf);
    const result = await sendMail({
        to: detail.client.email,
        subject: `Facture ${detail.number} — ${auth.org.name}`,
        html: `<p>Bonjour ${detail.client.name},</p><p>Veuillez trouver ci-joint la facture <strong>${detail.number}</strong> d’un montant de <strong>${detail.total.toFixed(2)} €</strong>, échéance le ${detail.dueDate}.</p><p>Cordialement,<br/>${auth.org.name}</p>`,
        attachments: [
            {
                filename: `facture-${detail.number}.pdf`,
                content: buffer,
                contentType: 'application/pdf',
            },
        ],
    });
    if (!result.sent) {
        throw new ApiError(502, 'email_failed', `L’envoi a échoué : ${result.error ?? 'erreur SMTP inconnue'}.`);
    }
    if (detail.status === 'draft') {
        await auth.db.run(`UPDATE invoices SET status = 'sent', sent_at = ?, updated_at = ? WHERE id = ?`, [
            nowIso(),
            nowIso(),
            detail.id,
        ]);
    }
    await logActivity(auth.db, {
        orgId: auth.org.id,
        userId: auth.user.id,
        action: 'invoice.emailed',
        entityType: 'invoice',
        entityId: detail.id,
        metadata: { to: detail.client.email, number: detail.number },
        req,
    });
    res.json({ ok: true, message: `Facture envoyée à ${detail.client.email}.` });
}));
export default router;
