import { Router } from 'express';
import { z } from 'zod';
import { bumpUsage, checkQuota, requireAuth } from '../auth.js';
import { nowIso, round2, uid } from '../db.js';
import { ApiError, asyncHandler, parseBody } from '../http.js';
import { logActivity } from '../log.js';
const router = Router();
router.use(requireAuth);
const clientSchema = z.object({
    name: z.string().trim().min(2, 'Le nom du client est requis').max(160),
    company: z.string().trim().max(160).optional().nullable(),
    email: z.string().trim().max(200).optional().nullable(),
    phone: z.string().trim().max(40).optional().nullable(),
    siret: z.string().trim().max(20).optional().nullable(),
    vatNumber: z.string().trim().max(30).optional().nullable(),
    addressLine1: z.string().trim().max(160).optional().nullable(),
    addressLine2: z.string().trim().max(160).optional().nullable(),
    postalCode: z.string().trim().max(20).optional().nullable(),
    city: z.string().trim().max(80).optional().nullable(),
    country: z.string().trim().max(80).optional().nullable(),
    notes: z.string().trim().max(2000).optional().nullable(),
});
router.get('/', asyncHandler(async (req, res) => {
    const auth = req.auth;
    const search = String(req.query.search ?? '').trim();
    const params = [auth.org.id];
    let where = `c.org_id = ? AND c.archived = 0`;
    if (search) {
        where += ` AND (c.name LIKE ? OR c.company LIKE ? OR c.email LIKE ?)`;
        const like = `%${search}%`;
        params.push(like, like, like);
    }
    const rows = await auth.db.all(`SELECT c.*,
              COALESCE(inv.invoice_count, 0) AS invoice_count,
              COALESCE(inv.invoiced, 0) AS invoiced,
              COALESCE(pay.collected, 0) AS collected
         FROM clients c
         LEFT JOIN (
           SELECT client_id, COUNT(*) AS invoice_count, SUM(total) AS invoiced
             FROM invoices WHERE org_id = ? AND status <> 'canceled'
            GROUP BY client_id
         ) inv ON inv.client_id = c.id
         LEFT JOIN (
           SELECT i.client_id, SUM(p.amount) AS collected
             FROM payments p JOIN invoices i ON i.id = p.invoice_id
            WHERE p.org_id = ? AND p.status = 'confirmed'
            GROUP BY i.client_id
         ) pay ON pay.client_id = c.id
        WHERE ${where}
        ORDER BY c.name ASC`, [auth.org.id, auth.org.id, ...params]);
    res.json({
        clients: rows.map((row) => ({
            id: row.id,
            name: row.name,
            company: row.company,
            email: row.email,
            phone: row.phone,
            siret: row.siret,
            vatNumber: row.vat_number,
            addressLine1: row.address_line1,
            addressLine2: row.address_line2,
            postalCode: row.postal_code,
            city: row.city,
            country: row.country,
            notes: row.notes,
            invoiceCount: Number(row.invoice_count),
            invoiced: round2(Number(row.invoiced)),
            collected: round2(Number(row.collected)),
            outstanding: round2(Number(row.invoiced) - Number(row.collected)),
            createdAt: row.created_at,
        })),
    });
}));
router.post('/', asyncHandler(async (req, res) => {
    const auth = req.auth;
    const body = parseBody(clientSchema, req.body);
    await checkQuota(auth, 'clients');
    const id = uid();
    const now = nowIso();
    await auth.db.run(`INSERT INTO clients (id, org_id, name, email, company, siret, vat_number, address_line1, address_line2,
        postal_code, city, country, phone, notes, archived, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [
        id,
        auth.org.id,
        body.name,
        body.email ?? null,
        body.company ?? null,
        body.siret ?? null,
        body.vatNumber ?? null,
        body.addressLine1 ?? null,
        body.addressLine2 ?? null,
        body.postalCode ?? null,
        body.city ?? null,
        body.country ?? 'France',
        body.phone ?? null,
        body.notes ?? null,
        0,
        now,
        now,
    ]);
    await bumpUsage(auth, 'clients');
    await logActivity(auth.db, {
        orgId: auth.org.id,
        userId: auth.user.id,
        action: 'client.created',
        entityType: 'client',
        entityId: id,
        metadata: { name: body.name },
        req,
    });
    res.status(201).json({ id });
}));
router.get('/:id', asyncHandler(async (req, res) => {
    const auth = req.auth;
    const client = await auth.db.get(`SELECT * FROM clients WHERE id = ? AND org_id = ?`, [
        req.params.id,
        auth.org.id,
    ]);
    if (!client)
        throw new ApiError(404, 'not_found', 'Client introuvable.');
    const invoices = await auth.db.all(`SELECT id, number, status, issue_date, due_date, total, amount_paid, currency
         FROM invoices WHERE client_id = ? AND org_id = ? ORDER BY issue_date DESC`, [client.id, auth.org.id]);
    const invoiced = round2(invoices.filter((i) => i.status !== 'canceled').reduce((sum, i) => sum + Number(i.total), 0));
    const collected = round2(invoices.filter((i) => i.status !== 'canceled').reduce((sum, i) => sum + Number(i.amount_paid), 0));
    res.json({
        client: {
            id: client.id,
            name: client.name,
            company: client.company,
            email: client.email,
            phone: client.phone,
            siret: client.siret,
            vatNumber: client.vat_number,
            addressLine1: client.address_line1,
            addressLine2: client.address_line2,
            postalCode: client.postal_code,
            city: client.city,
            country: client.country,
            notes: client.notes,
            createdAt: client.created_at,
        },
        invoices: invoices.map((i) => ({
            id: i.id,
            number: i.number,
            status: i.status,
            issueDate: i.issue_date,
            dueDate: i.due_date,
            total: Number(i.total),
            amountPaid: Number(i.amount_paid),
            currency: i.currency,
        })),
        stats: { invoiced, collected, outstanding: round2(invoiced - collected), invoiceCount: invoices.length },
    });
}));
router.patch('/:id', asyncHandler(async (req, res) => {
    const auth = req.auth;
    const body = parseBody(clientSchema.partial(), req.body);
    const existing = await auth.db.get(`SELECT id FROM clients WHERE id = ? AND org_id = ?`, [
        req.params.id,
        auth.org.id,
    ]);
    if (!existing)
        throw new ApiError(404, 'not_found', 'Client introuvable.');
    const mapping = {
        name: 'name',
        company: 'company',
        email: 'email',
        phone: 'phone',
        siret: 'siret',
        vatNumber: 'vat_number',
        addressLine1: 'address_line1',
        addressLine2: 'address_line2',
        postalCode: 'postal_code',
        city: 'city',
        country: 'country',
        notes: 'notes',
    };
    const sets = [];
    const params = [];
    for (const [key, column] of Object.entries(mapping)) {
        const value = body[key];
        if (value !== undefined) {
            sets.push(`${column} = ?`);
            params.push(value);
        }
    }
    if (!sets.length)
        throw new ApiError(400, 'empty_update', 'Aucune modification fournie.');
    sets.push('updated_at = ?');
    params.push(nowIso(), req.params.id, auth.org.id);
    await auth.db.run(`UPDATE clients SET ${sets.join(', ')} WHERE id = ? AND org_id = ?`, params);
    await logActivity(auth.db, {
        orgId: auth.org.id,
        userId: auth.user.id,
        action: 'client.updated',
        entityType: 'client',
        entityId: String(req.params.id),
        req,
    });
    res.json({ ok: true });
}));
router.delete('/:id', asyncHandler(async (req, res) => {
    const auth = req.auth;
    const invoices = await auth.db.get(`SELECT COUNT(*) AS count FROM invoices WHERE client_id = ? AND org_id = ?`, [req.params.id, auth.org.id]);
    if (Number(invoices?.count ?? 0) > 0) {
        await auth.db.run(`UPDATE clients SET archived = 1, updated_at = ? WHERE id = ? AND org_id = ?`, [
            nowIso(),
            req.params.id,
            auth.org.id,
        ]);
        await logActivity(auth.db, {
            orgId: auth.org.id,
            userId: auth.user.id,
            action: 'client.archived',
            entityType: 'client',
            entityId: String(req.params.id),
            metadata: { reason: 'has_invoices' },
            req,
        });
        res.json({
            ok: true,
            archived: true,
            message: 'Ce client possède des factures : sa fiche est archivée pour préserver votre historique.',
        });
        return;
    }
    await auth.db.run(`DELETE FROM clients WHERE id = ? AND org_id = ?`, [req.params.id, auth.org.id]);
    await logActivity(auth.db, {
        orgId: auth.org.id,
        userId: auth.user.id,
        action: 'client.deleted',
        entityType: 'client',
        entityId: String(req.params.id),
        req,
    });
    res.json({ ok: true, archived: false });
}));
export default router;
