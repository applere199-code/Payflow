import { addDays, isoDate, nowIso, round2, uid, type Db } from './db.js';
import { ApiError } from './http.js';
import type { Organization } from './auth.js';

export interface ItemInput {
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
}

export interface ComputedItem extends ItemInput {
  lineTotal: number;
}

export function computeTotals(items: ItemInput[]): {
  items: ComputedItem[];
  subtotal: number;
  taxTotal: number;
  total: number;
} {
  const computed: ComputedItem[] = items.map((item) => ({
    ...item,
    quantity: round2(item.quantity),
    unitPrice: round2(item.unitPrice),
    taxRate: round2(item.taxRate),
    lineTotal: round2(item.quantity * item.unitPrice),
  }));
  const subtotal = round2(computed.reduce((sum, item) => sum + item.lineTotal, 0));
  const taxTotal = round2(
    computed.reduce((sum, item) => sum + item.lineTotal * (item.taxRate / 100), 0),
  );
  return { items: computed, subtotal, taxTotal, total: round2(subtotal + taxTotal) };
}

export async function allocateInvoiceNumber(db: Db, org: Organization): Promise<string> {
  const year = new Date().getFullYear();
  const current = Number(org.next_invoice_number) || 1;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const sequence = current + attempt;
    const number = `${org.invoice_prefix || 'PF'}-${year}-${String(sequence).padStart(4, '0')}`;
    const clash = await db.get(`SELECT id FROM invoices WHERE org_id = ? AND number = ?`, [org.id, number]);
    if (!clash) {
      await db.run(`UPDATE organizations SET next_invoice_number = ?, updated_at = ? WHERE id = ?`, [
        sequence + 1,
        nowIso(),
        org.id,
      ]);
      return number;
    }
  }
  throw new ApiError(409, 'numbering_conflict', 'Impossible d’attribuer un numéro de facture unique.');
}

/** Bascule les factures échues non payées en statut « en retard ». */
export async function refreshOverdueInvoices(db: Db, orgId: string): Promise<number> {
  const today = isoDate();
  return db.run(
    `UPDATE invoices SET status = 'overdue', updated_at = ?
      WHERE org_id = ? AND status = 'sent' AND due_date < ? AND amount_paid < total`,
    [nowIso(), orgId, today],
  );
}

/** Recalcule le montant encaissé et le statut de paiement d'une facture. */
export async function recalcInvoicePaid(db: Db, invoiceId: string): Promise<void> {
  const invoice = await db.get<any>(`SELECT * FROM invoices WHERE id = ?`, [invoiceId]);
  if (!invoice) return;
  const paid = await db.get<{ total: number }>(
    `SELECT COALESCE(SUM(amount), 0) AS total FROM payments
      WHERE invoice_id = ? AND status = 'confirmed'`,
    [invoiceId],
  );
  const amountPaid = round2(Number(paid?.total ?? 0));
  const today = isoDate();
  let status = invoice.status;
  if (amountPaid >= Number(invoice.total) - 0.01 && Number(invoice.total) > 0) {
    status = 'paid';
  } else if (status === 'paid' && amountPaid < Number(invoice.total) - 0.01) {
    status = invoice.due_date < today ? 'overdue' : 'sent';
  } else if (status === 'sent' && invoice.due_date < today && amountPaid < Number(invoice.total)) {
    status = 'overdue';
  }
  await db.run(
    `UPDATE invoices SET amount_paid = ?, status = ?, paid_at = ?, updated_at = ? WHERE id = ?`,
    [
      amountPaid,
      status,
      status === 'paid' ? (invoice.paid_at ?? nowIso()) : null,
      nowIso(),
      invoiceId,
    ],
  );
  if (status === 'paid') {
    await db.run(`UPDATE reminders SET status = 'canceled' WHERE invoice_id = ? AND status IN ('draft','scheduled')`, [
      invoiceId,
    ]);
  }
}

export interface InvoiceDetail {
  id: string;
  number: string | null;
  status: string;
  docType: string;
  issueDate: string;
  dueDate: string;
  currency: string;
  subtotal: number;
  taxTotal: number;
  total: number;
  amountPaid: number;
  notes: string | null;
  terms: string | null;
  taxNote: string | null;
  editCount: number;
  reminderLevel: number;
  sentAt: string | null;
  paidAt: string | null;
  createdAt: string;
  client: {
    id: string;
    name: string;
    company: string | null;
    email: string | null;
    siret: string | null;
    vatNumber: string | null;
    addressLine1: string | null;
    addressLine2: string | null;
    postalCode: string | null;
    city: string | null;
    country: string | null;
  };
  items: Array<{ id: string; description: string; quantity: number; unitPrice: number; taxRate: number; lineTotal: number }>;
  payments: Array<{ id: string; amount: number; method: string; status: string; paidAt: string | null; reference: string | null }>;
  reminders: Array<{ id: string; level: number; status: string; sentAt: string | null; subject: string | null }>;
}

export async function getInvoiceDetail(db: Db, orgId: string, invoiceId: string): Promise<InvoiceDetail> {
  const invoice = await db.get<any>(`SELECT * FROM invoices WHERE id = ? AND org_id = ?`, [invoiceId, orgId]);
  if (!invoice) throw new ApiError(404, 'not_found', 'Facture introuvable.');
  const client = await db.get<any>(`SELECT * FROM clients WHERE id = ? AND org_id = ?`, [invoice.client_id, orgId]);
  const items = await db.all<any>(`SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY position ASC`, [invoiceId]);
  const payments = await db.all<any>(
    `SELECT id, amount, method, status, paid_at, reference FROM payments WHERE invoice_id = ? ORDER BY created_at DESC`,
    [invoiceId],
  );
  const reminders = await db.all<any>(
    `SELECT id, level, status, sent_at, subject FROM reminders WHERE invoice_id = ? ORDER BY created_at DESC`,
    [invoiceId],
  );
  return {
    id: invoice.id,
    number: invoice.number,
    status: invoice.status,
    docType: invoice.doc_type,
    issueDate: invoice.issue_date,
    dueDate: invoice.due_date,
    currency: invoice.currency,
    subtotal: Number(invoice.subtotal),
    taxTotal: Number(invoice.tax_total),
    total: Number(invoice.total),
    amountPaid: Number(invoice.amount_paid),
    notes: invoice.notes,
    terms: invoice.terms,
    taxNote: invoice.tax_note,
    editCount: Number(invoice.edit_count),
    reminderLevel: Number(invoice.reminder_level),
    sentAt: invoice.sent_at,
    paidAt: invoice.paid_at,
    createdAt: invoice.created_at,
    client: {
      id: client?.id ?? '',
      name: client?.name ?? 'Client supprimé',
      company: client?.company ?? null,
      email: client?.email ?? null,
      siret: client?.siret ?? null,
      vatNumber: client?.vat_number ?? null,
      addressLine1: client?.address_line1 ?? null,
      addressLine2: client?.address_line2 ?? null,
      postalCode: client?.postal_code ?? null,
      city: client?.city ?? null,
      country: client?.country ?? null,
    },
    items: items.map((item) => ({
      id: item.id,
      description: item.description,
      quantity: Number(item.quantity),
      unitPrice: Number(item.unit_price),
      taxRate: Number(item.tax_rate),
      lineTotal: Number(item.line_total),
    })),
    payments: payments.map((payment) => ({
      id: payment.id,
      amount: Number(payment.amount),
      method: payment.method,
      status: payment.status,
      paidAt: payment.paid_at,
      reference: payment.reference,
    })),
    reminders: reminders.map((reminder) => ({
      id: reminder.id,
      level: Number(reminder.level),
      status: reminder.status,
      sentAt: reminder.sent_at,
      subject: reminder.subject,
    })),
  };
}

export type PeriodKey = '7d' | '30d' | '3m' | '6m' | '12m';

export function periodRange(period: PeriodKey): { from: string; to: string; days: number; granularity: 'day' | 'month' } {
  const to = new Date();
  const days = period === '7d' ? 7 : period === '30d' ? 30 : period === '3m' ? 90 : period === '6m' ? 182 : 365;
  const from = addDays(to, -days + 1);
  return {
    from: isoDate(from),
    to: isoDate(to),
    days,
    granularity: period === '7d' || period === '30d' ? 'day' : 'month',
  };
}

export function bucketKeys(from: string, to: string, granularity: 'day' | 'month'): string[] {
  const keys: string[] = [];
  const cursor = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  if (granularity === 'day') {
    while (cursor <= end) {
      keys.push(cursor.toISOString().slice(0, 10));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    return keys;
  }
  cursor.setUTCDate(1);
  while (cursor <= end) {
    keys.push(cursor.toISOString().slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return keys;
}

export function newId(): string {
  return uid();
}

export const EXPENSE_CATEGORIES = [
  'Logiciels',
  'Matériel',
  'Déplacements',
  'Repas',
  'Loyer',
  'Marketing',
  'Sous-traitance',
  'Formation',
  'Assurances',
  'Taxes et impôts',
  'Banque',
  'Autre',
];

export const PAYMENT_METHODS = ['transfer', 'card', 'cash', 'check', 'direct_debit', 'other'] as const;

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  transfer: 'Virement',
  card: 'Carte bancaire',
  cash: 'Espèces',
  check: 'Chèque',
  direct_debit: 'Prélèvement',
  other: 'Autre',
};
