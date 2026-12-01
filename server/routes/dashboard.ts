import { Router } from 'express';
import { assertFeature, requireAuth } from '../auth.js';
import { addDays, isoDate, round2 } from '../db.js';
import { bucketKeys, periodRange, refreshOverdueInvoices, type PeriodKey } from '../domain.js';
import { asyncHandler } from '../http.js';

const router = Router();
router.use(requireAuth);

function parsePeriod(value: unknown): PeriodKey {
  const allowed: PeriodKey[] = ['7d', '30d', '3m', '6m', '12m'];
  return allowed.includes(value as PeriodKey) ? (value as PeriodKey) : '30d';
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    await refreshOverdueInvoices(auth.db, auth.org.id);
    const period = parsePeriod(req.query.period);
    const { from, to, granularity } = periodRange(period);
    const today = isoDate();

    const invoices = await auth.db.all<any>(
      `SELECT id, status, issue_date, due_date, subtotal, tax_total, total, amount_paid
         FROM invoices WHERE org_id = ? AND status <> 'canceled'`,
      [auth.org.id],
    );
    const payments = await auth.db.all<any>(
      `SELECT amount, paid_at, created_at FROM payments WHERE org_id = ? AND status = 'confirmed'`,
      [auth.org.id],
    );
    const expenses = await auth.db.all<any>(
      `SELECT amount, expense_date FROM expenses WHERE org_id = ?`,
      [auth.org.id],
    );

    const inPeriod = (date: string | null | undefined) => Boolean(date && date >= from && date <= to);

    const periodInvoices = invoices.filter((invoice) => inPeriod(invoice.issue_date));
    const revenueHt = round2(periodInvoices.reduce((sum, invoice) => sum + Number(invoice.subtotal), 0));
    const revenueTtc = round2(periodInvoices.reduce((sum, invoice) => sum + Number(invoice.total), 0));
    const collected = round2(
      payments
        .filter((payment) => inPeriod((payment.paid_at ?? payment.created_at ?? '').slice(0, 10)))
        .reduce((sum, payment) => sum + Number(payment.amount), 0),
    );
    const periodExpenses = expenses.filter((expense) => inPeriod(expense.expense_date));
    const expensesTotal = round2(periodExpenses.reduce((sum, expense) => sum + Number(expense.amount), 0));

    const outstandingInvoices = invoices.filter(
      (invoice) => invoice.status === 'sent' || invoice.status === 'overdue',
    );
    const unpaid = round2(
      outstandingInvoices.reduce((sum, invoice) => sum + (Number(invoice.total) - Number(invoice.amount_paid)), 0),
    );
    const pending = round2(
      outstandingInvoices
        .filter((invoice) => invoice.due_date >= today)
        .reduce((sum, invoice) => sum + (Number(invoice.total) - Number(invoice.amount_paid)), 0),
    );
    const overdue = round2(
      outstandingInvoices
        .filter((invoice) => invoice.due_date < today)
        .reduce((sum, invoice) => sum + (Number(invoice.total) - Number(invoice.amount_paid)), 0),
    );

    const keys = bucketKeys(from, to, granularity);
    const keyOf = (date: string) => (granularity === 'day' ? date.slice(0, 10) : date.slice(0, 7));
    const series = new Map(keys.map((key) => [key, { period: key, revenue: 0, collected: 0, expenses: 0 }]));
    for (const invoice of periodInvoices) {
      const bucket = series.get(keyOf(invoice.issue_date));
      if (bucket) bucket.revenue = round2(bucket.revenue + Number(invoice.subtotal));
    }
    for (const payment of payments) {
      const date = (payment.paid_at ?? payment.created_at ?? '').slice(0, 10);
      const bucket = series.get(keyOf(date));
      if (bucket && inPeriod(date)) bucket.collected = round2(bucket.collected + Number(payment.amount));
    }
    for (const expense of periodExpenses) {
      const bucket = series.get(keyOf(expense.expense_date));
      if (bucket) bucket.expenses = round2(bucket.expenses + Number(expense.amount));
    }

    const historyCutoff = Number.isFinite(auth.limits.historyDays)
      ? isoDate(addDays(new Date(), -auth.limits.historyDays))
      : '1970-01-01';

    const recentPayments = await auth.db.all<any>(
      `SELECT p.id, p.amount, p.currency, p.method, p.status, p.paid_at, p.created_at,
              i.number AS invoice_number, c.name AS client_name, c.company AS client_company
         FROM payments p
         LEFT JOIN invoices i ON i.id = p.invoice_id
         LEFT JOIN clients c ON c.id = i.client_id
        WHERE p.org_id = ? ORDER BY p.created_at DESC LIMIT 6`,
      [auth.org.id],
    );
    const recentExpenses = await auth.db.all<any>(
      `SELECT id, amount, category, vendor, description, expense_date, created_at
         FROM expenses WHERE org_id = ? ORDER BY created_at DESC LIMIT 4`,
      [auth.org.id],
    );
    const activity = await auth.db.all<any>(
      `SELECT id, action, entity_type, entity_id, metadata, created_at
         FROM activity_logs WHERE org_id = ? AND created_at >= ?
        ORDER BY created_at DESC LIMIT 8`,
      [auth.org.id, `${historyCutoff}T00:00:00.000Z`],
    );

    const transactions = [
      ...recentPayments.map((row) => ({
        id: row.id,
        kind: 'payment' as const,
        label: row.invoice_number ? `Paiement facture ${row.invoice_number}` : 'Paiement',
        counterpart: row.client_company || row.client_name || '—',
        amount: Number(row.amount),
        status: row.status,
        date: (row.paid_at ?? row.created_at ?? '').slice(0, 10),
      })),
      ...recentExpenses.map((row) => ({
        id: row.id,
        kind: 'expense' as const,
        label: row.vendor || row.category,
        counterpart: row.description || row.category,
        amount: -Number(row.amount),
        status: 'confirmed',
        date: row.expense_date,
      })),
    ]
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 8);

    res.json({
      period,
      range: { from, to, granularity },
      kpis: {
        revenueHt,
        revenueTtc,
        collected,
        unpaid,
        pending,
        overdue,
        expenses: expensesTotal,
        forecastBalance: round2(collected - expensesTotal + unpaid),
        invoiceCount: periodInvoices.length,
        paidCount: periodInvoices.filter((invoice) => invoice.status === 'paid').length,
        draftCount: invoices.filter((invoice) => invoice.status === 'draft').length,
        overdueCount: invoices.filter((invoice) => invoice.status === 'overdue').length,
      },
      series: [...series.values()],
      transactions,
      activity: activity.map((row) => ({
        id: row.id,
        action: row.action,
        entityType: row.entity_type,
        entityId: row.entity_id,
        metadata: row.metadata ? JSON.parse(row.metadata) : null,
        createdAt: row.created_at,
      })),
      historyLimited: Number.isFinite(auth.limits.historyDays),
      features: auth.limits.features,
    });
  }),
);

router.get(
  '/stats',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    assertFeature(auth, 'advancedCharts');
    const period = parsePeriod(req.query.period);
    const { from, to } = periodRange(period);

    const monthly = await auth.db.all<any>(
      `SELECT substr(issue_date, 1, 7) AS month, SUM(subtotal) AS revenue, SUM(total) AS revenue_ttc,
              COUNT(*) AS invoices
         FROM invoices WHERE org_id = ? AND status <> 'canceled'
        GROUP BY substr(issue_date, 1, 7) ORDER BY month DESC LIMIT 12`,
      [auth.org.id],
    );
    const monthlyExpenses = await auth.db.all<any>(
      `SELECT substr(expense_date, 1, 7) AS month, SUM(amount) AS total
         FROM expenses WHERE org_id = ? GROUP BY substr(expense_date, 1, 7)`,
      [auth.org.id],
    );
    const monthlyCollected = await auth.db.all<any>(
      `SELECT substr(COALESCE(paid_at, created_at), 1, 7) AS month, SUM(amount) AS total
         FROM payments WHERE org_id = ? AND status = 'confirmed'
        GROUP BY substr(COALESCE(paid_at, created_at), 1, 7)`,
      [auth.org.id],
    );

    const expenseMap = new Map(monthlyExpenses.map((row) => [row.month, Number(row.total)]));
    const collectedMap = new Map(monthlyCollected.map((row) => [row.month, Number(row.total)]));
    const months = monthly
      .map((row) => ({
        month: row.month,
        revenue: round2(Number(row.revenue)),
        collected: round2(collectedMap.get(row.month) ?? 0),
        expenses: round2(expenseMap.get(row.month) ?? 0),
        invoices: Number(row.invoices),
      }))
      .reverse();

    const topClients = await auth.db.all<any>(
      `SELECT c.id, c.name, c.company, SUM(i.total) AS invoiced, SUM(i.amount_paid) AS collected, COUNT(*) AS invoices
         FROM invoices i JOIN clients c ON c.id = i.client_id
        WHERE i.org_id = ? AND i.status <> 'canceled'
        GROUP BY c.id, c.name, c.company ORDER BY invoiced DESC LIMIT 8`,
      [auth.org.id],
    );

    const categoryRows = await auth.db.all<any>(
      `SELECT category, SUM(amount) AS total FROM expenses WHERE org_id = ? GROUP BY category ORDER BY total DESC`,
      [auth.org.id],
    );

    const outstanding = await auth.db.all<any>(
      `SELECT due_date, total - amount_paid AS remaining FROM invoices
        WHERE org_id = ? AND status IN ('sent','overdue') AND total > amount_paid`,
      [auth.org.id],
    );
    const buckets = [
      { label: 'Non échu', min: -99999, max: -1, amount: 0 },
      { label: '1 à 30 jours', min: 0, max: 30, amount: 0 },
      { label: '31 à 60 jours', min: 31, max: 60, amount: 0 },
      { label: '61 à 90 jours', min: 61, max: 90, amount: 0 },
      { label: '+ de 90 jours', min: 91, max: 99999, amount: 0 },
    ];
    const today = isoDate();
    for (const row of outstanding) {
      const late = Math.floor(
        (new Date(`${today}T00:00:00Z`).getTime() - new Date(`${row.due_date}T00:00:00Z`).getTime()) / 86400000,
      );
      const bucket = buckets.find((item) => late >= item.min && late <= item.max);
      if (bucket) bucket.amount = round2(bucket.amount + Number(row.remaining));
    }

    const statusRows = await auth.db.all<any>(
      `SELECT status, COUNT(*) AS count, SUM(total) AS total FROM invoices WHERE org_id = ? GROUP BY status`,
      [auth.org.id],
    );

    const periodInvoices = await auth.db.all<any>(
      `SELECT status, total, amount_paid FROM invoices WHERE org_id = ? AND issue_date BETWEEN ? AND ? AND status <> 'canceled'`,
      [auth.org.id, from, to],
    );
    const periodExpenses = await auth.db.get<any>(
      `SELECT COALESCE(SUM(amount),0) AS total FROM expenses WHERE org_id = ? AND expense_date BETWEEN ? AND ?`,
      [auth.org.id, from, to],
    );
    const periodRevenue = round2(periodInvoices.reduce((sum, row) => sum + Number(row.total), 0));
    const periodCollected = round2(periodInvoices.reduce((sum, row) => sum + Number(row.amount_paid), 0));
    const expensesTotal = round2(Number(periodExpenses?.total ?? 0));

    const lastThree = months.slice(-3).map((row) => row.revenue);
    const forecast = lastThree.length
      ? round2(lastThree.reduce((sum, value) => sum + value, 0) / lastThree.length)
      : 0;

    res.json({
      period,
      range: { from, to },
      months,
      topClients: topClients.map((row) => ({
        id: row.id,
        name: row.company || row.name,
        invoiced: round2(Number(row.invoiced)),
        collected: round2(Number(row.collected)),
        invoices: Number(row.invoices),
      })),
      expensesByCategory: categoryRows.map((row) => ({
        category: row.category,
        total: round2(Number(row.total)),
      })),
      aging: buckets.map(({ label, amount }) => ({ label, amount })),
      statusBreakdown: statusRows.map((row) => ({
        status: row.status,
        count: Number(row.count),
        total: round2(Number(row.total ?? 0)),
      })),
      periodSummary: {
        revenue: periodRevenue,
        collected: periodCollected,
        expenses: expensesTotal,
        margin: round2(periodRevenue - expensesTotal),
        collectionRate: periodRevenue > 0 ? round2((periodCollected / periodRevenue) * 100) : 0,
        averageInvoice: periodInvoices.length
          ? round2(periodRevenue / periodInvoices.length)
          : 0,
      },
      forecast: {
        averageMonthlyRevenue: forecast,
        projectedNextMonth: forecast,
        method: 'Moyenne des 3 derniers mois de chiffre d’affaires facturé',
      },
    });
  }),
);

export default router;
