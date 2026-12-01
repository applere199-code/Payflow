import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { assertFeature, bumpUsage, checkQuota, requireAuth } from '../auth.js';
import { config } from '../config.js';
import { isoDate, nowIso, round2, uid } from '../db.js';
import { EXPENSE_CATEGORIES } from '../domain.js';
import { ApiError, asyncHandler, parseBody } from '../http.js';
import { logActivity } from '../log.js';

const router = Router();
router.use(requireAuth);

const MAX_RECEIPT_BYTES = 6 * 1024 * 1024;
const ALLOWED_MIME: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

const receiptSchema = z.object({
  name: z.string().trim().max(200),
  mime: z.string().trim().max(120),
  dataBase64: z.string().min(16),
});

const expenseSchema = z.object({
  category: z.string().trim().min(1, 'Catégorie requise').max(60),
  vendor: z.string().trim().max(160).optional().nullable(),
  description: z.string().trim().max(500).optional().nullable(),
  amount: z.coerce.number().min(0.01, 'Montant invalide').max(10_000_000),
  taxAmount: z.coerce.number().min(0).max(10_000_000).optional(),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date invalide'),
  receipt: receiptSchema.optional().nullable(),
});

function receiptDir(orgId: string): string {
  return path.join(config.dataDir, 'receipts', orgId);
}

async function storeReceipt(orgId: string, expenseId: string, receipt: z.infer<typeof receiptSchema>): Promise<{ relative: string; name: string; mime: string }> {
  const extension = ALLOWED_MIME[receipt.mime];
  if (!extension) {
    throw new ApiError(400, 'invalid_receipt', 'Justificatif accepté : PDF, PNG, JPEG ou WebP.');
  }
  const buffer = Buffer.from(receipt.dataBase64, 'base64');
  if (!buffer.length) throw new ApiError(400, 'invalid_receipt', 'Justificatif vide.');
  if (buffer.length > MAX_RECEIPT_BYTES) {
    throw new ApiError(413, 'receipt_too_large', 'Le justificatif dépasse 6 Mo.');
  }
  const dir = receiptDir(orgId);
  await fsp.mkdir(dir, { recursive: true });
  const filename = `${expenseId}.${extension}`;
  await fsp.writeFile(path.join(dir, filename), buffer);
  return { relative: path.join(orgId, filename), name: receipt.name || `justificatif.${extension}`, mime: receipt.mime };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const category = String(req.query.category ?? '').trim();
    const from = String(req.query.from ?? '').trim();
    const to = String(req.query.to ?? '').trim();
    const params: unknown[] = [auth.org.id];
    let where = `org_id = ?`;
    if (category && category !== 'all') {
      where += ` AND category = ?`;
      params.push(category);
    }
    if (from) {
      where += ` AND expense_date >= ?`;
      params.push(from);
    }
    if (to) {
      where += ` AND expense_date <= ?`;
      params.push(to);
    }
    const rows = await auth.db.all<any>(
      `SELECT * FROM expenses WHERE ${where} ORDER BY expense_date DESC, created_at DESC LIMIT 500`,
      params,
    );
    const byCategory = await auth.db.all<any>(
      `SELECT category, SUM(amount) AS total, COUNT(*) AS count FROM expenses WHERE org_id = ? GROUP BY category ORDER BY total DESC`,
      [auth.org.id],
    );
    const total = round2(rows.reduce((sum, row) => sum + Number(row.amount), 0));
    res.json({
      expenses: rows.map((row) => ({
        id: row.id,
        category: row.category,
        vendor: row.vendor,
        description: row.description,
        amount: Number(row.amount),
        taxAmount: Number(row.tax_amount),
        expenseDate: row.expense_date,
        hasReceipt: Boolean(row.receipt_path),
        receiptName: row.receipt_name,
        createdAt: row.created_at,
      })),
      categories: EXPENSE_CATEGORIES,
      stats: {
        total,
        count: rows.length,
        byCategory: byCategory.map((row) => ({
          category: row.category,
          total: round2(Number(row.total)),
          count: Number(row.count),
        })),
      },
    });
  }),
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const body = parseBody(expenseSchema, req.body);
    await checkQuota(auth, 'expenses');
    const id = uid();
    const now = nowIso();
    let receipt: { relative: string; name: string; mime: string } | null = null;
    if (body.receipt) receipt = await storeReceipt(auth.org.id, id, body.receipt);
    await auth.db.run(
      `INSERT INTO expenses (id, org_id, category, vendor, description, amount, tax_amount, expense_date,
        receipt_path, receipt_name, receipt_mime, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        id,
        auth.org.id,
        body.category,
        body.vendor ?? null,
        body.description ?? null,
        round2(body.amount),
        round2(body.taxAmount ?? 0),
        body.expenseDate,
        receipt?.relative ?? null,
        receipt?.name ?? null,
        receipt?.mime ?? null,
        auth.user.id,
        now,
        now,
      ],
    );
    await bumpUsage(auth, 'expenses');
    await logActivity(auth.db, {
      orgId: auth.org.id,
      userId: auth.user.id,
      action: 'expense.created',
      entityType: 'expense',
      entityId: id,
      metadata: { category: body.category, amount: body.amount },
      req,
    });
    res.status(201).json({ id });
  }),
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const body = parseBody(expenseSchema.partial().omit({ receipt: true }), req.body);
    const existing = await auth.db.get<any>(`SELECT * FROM expenses WHERE id = ? AND org_id = ?`, [
      req.params.id,
      auth.org.id,
    ]);
    if (!existing) throw new ApiError(404, 'not_found', 'Dépense introuvable.');
    const sets: string[] = [];
    const params: unknown[] = [];
    const mapping: Record<string, string> = {
      category: 'category',
      vendor: 'vendor',
      description: 'description',
      amount: 'amount',
      taxAmount: 'tax_amount',
      expenseDate: 'expense_date',
    };
    for (const [key, column] of Object.entries(mapping)) {
      const value = (body as any)[key];
      if (value !== undefined) {
        sets.push(`${column} = ?`);
        params.push(key === 'amount' || key === 'taxAmount' ? round2(Number(value)) : value);
      }
    }
    if (!sets.length) throw new ApiError(400, 'empty_update', 'Aucune modification fournie.');
    sets.push('updated_at = ?');
    params.push(nowIso(), existing.id);
    await auth.db.run(`UPDATE expenses SET ${sets.join(', ')} WHERE id = ?`, params);
    await logActivity(auth.db, {
      orgId: auth.org.id,
      userId: auth.user.id,
      action: 'expense.updated',
      entityType: 'expense',
      entityId: existing.id,
      req,
    });
    res.json({ ok: true });
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const existing = await auth.db.get<any>(`SELECT * FROM expenses WHERE id = ? AND org_id = ?`, [
      req.params.id,
      auth.org.id,
    ]);
    if (!existing) throw new ApiError(404, 'not_found', 'Dépense introuvable.');
    if (existing.receipt_path) {
      await fsp.rm(path.join(config.dataDir, 'receipts', existing.receipt_path), { force: true }).catch(() => {});
    }
    await auth.db.run(`DELETE FROM expenses WHERE id = ?`, [existing.id]);
    await logActivity(auth.db, {
      orgId: auth.org.id,
      userId: auth.user.id,
      action: 'expense.deleted',
      entityType: 'expense',
      entityId: existing.id,
      req,
    });
    res.json({ ok: true });
  }),
);

router.get(
  '/:id/receipt',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const existing = await auth.db.get<any>(`SELECT * FROM expenses WHERE id = ? AND org_id = ?`, [
      req.params.id,
      auth.org.id,
    ]);
    if (!existing || !existing.receipt_path) throw new ApiError(404, 'not_found', 'Justificatif introuvable.');
    assertFeature(auth, 'advancedExpenses');
    const absolute = path.join(config.dataDir, 'receipts', existing.receipt_path);
    if (!fs.existsSync(absolute)) throw new ApiError(404, 'not_found', 'Fichier justificatif absent du stockage.');
    res.setHeader('Content-Type', existing.receipt_mime || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${String(existing.receipt_name || 'justificatif').replace(/"/g, '')}"`,
    );
    fs.createReadStream(absolute).pipe(res);
  }),
);

router.get(
  '/export.csv',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    assertFeature(auth, 'csvExport');
    const rows = await auth.db.all<any>(
      `SELECT expense_date, category, vendor, description, amount, tax_amount FROM expenses WHERE org_id = ? ORDER BY expense_date DESC`,
      [auth.org.id],
    );
    const lines = [['Date', 'Catégorie', 'Fournisseur', 'Description', 'Montant', 'TVA'].join(';')];
    for (const row of rows) {
      lines.push(
        [row.expense_date, row.category, row.vendor ?? '', row.description ?? '', Number(row.amount).toFixed(2), Number(row.tax_amount).toFixed(2)]
          .map((value) => `"${String(value).replace(/"/g, '""')}"`)
          .join(';'),
      );
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="payflow-depenses-${isoDate()}.csv"`);
    res.send(`\uFEFF${lines.join('\r\n')}`);
  }),
);

export default router;
