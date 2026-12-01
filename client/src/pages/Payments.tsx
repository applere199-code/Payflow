import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, CreditCard, Download, Plus, XCircle } from 'lucide-react';
import { PageHeader } from '../components/Shell';
import { Alert, Badge, Button, Card, EmptyState, Field, Input, Modal, Select, Spinner, Textarea } from '../components/ui';
import { api, apiBlob, downloadBlob, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dateLabel, dateTimeLabel, money, todayIso } from '../lib/format';

interface PaymentRow {
  id: string;
  invoiceId: string;
  invoiceNumber: string | null;
  clientName: string;
  amount: number;
  currency: string;
  method: string;
  methodLabel: string;
  status: string;
  paidAt: string | null;
  reference: string | null;
  notes: string | null;
  createdAt: string;
}

interface InvoiceOption {
  id: string;
  number: string;
  clientName: string;
  total: number;
  amountPaid: number;
  status: string;
}

export default function Payments() {
  const { hasFeature, refresh } = useAuth();
  const [rows, setRows] = useState<PaymentRow[]>([]);
  const [summary, setSummary] = useState({ confirmed: 0, pending: 0, count: 0 });
  const [status, setStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState('');
  const [invoices, setInvoices] = useState<InvoiceOption[]>([]);
  const [form, setForm] = useState({
    invoiceId: '',
    amount: 0,
    method: 'transfer',
    reference: '',
    notes: '',
    paidAt: todayIso(),
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = status !== 'all' ? `?status=${status}` : '';
      const result = await api<{ payments: PaymentRow[]; summary: { confirmed: number; pending: number; count: number } }>(
        `/api/payments${params}`,
      );
      setRows(result.payments ?? []);
      setSummary(result.summary ?? { confirmed: 0, pending: 0, count: 0 });
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = async () => {
    setError('');
    setOpen(true);
    try {
      const result = await api<{ invoices: InvoiceOption[] }>('/api/invoices?status=sent');
      const overdue = await api<{ invoices: InvoiceOption[] }>('/api/invoices?status=overdue');
      const options = [...(result.invoices ?? []), ...(overdue.invoices ?? [])];
      setInvoices(options);
      if (options.length > 0) {
        const first = options[0];
        setForm({ ...form, invoiceId: first.id, amount: Math.max(0, first.total - first.amountPaid) });
      }
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api('/api/payments', { body: form });
      setOpen(false);
      setNotice('Paiement enregistré en attente de confirmation.');
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const act = async (row: PaymentRow, action: 'confirm' | 'cancel') => {
    setBusy(row.id);
    setError('');
    setNotice('');
    try {
      const result = await api<{ message?: string }>(`/api/payments/${row.id}/${action}`, { body: {} });
      setNotice(result.message ?? (action === 'confirm' ? 'Paiement confirmé.' : 'Paiement annulé.'));
      await load();
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const exportCsv = async () => {
    try {
      const blob = await apiBlob('/api/payments/export.csv');
      downloadBlob(blob, `payflow-paiements-${todayIso()}.csv`);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const totals = useMemo(
    () => ({
      confirmed: summary.confirmed,
      pending: summary.pending,
      count: summary.count,
    }),
    [summary],
  );

  return (
    <div>
      <PageHeader
        title="Paiements"
        description="Suivi des encaissements : un paiement ne devient « reçu » qu’après confirmation."
        actions={
          <>
            {hasFeature('csvExport') ? (
              <Button variant="outline" size="sm" onClick={() => void exportCsv()} icon={<Download size={14} />}>
                Export CSV
              </Button>
            ) : null}
            <Button size="sm" onClick={() => void openCreate()} icon={<Plus size={14} />}>
              Enregistrer un paiement
            </Button>
          </>
        }
      />

      {error ? <div className="mb-4"><Alert tone="error" onClose={() => setError('')}>{error}</Alert></div> : null}
      {notice ? <div className="mb-4"><Alert tone="success" onClose={() => setNotice('')}>{notice}</Alert></div> : null}

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Card className="py-4">
          <p className="text-[11px] tracking-wide text-ink-soft uppercase">Encaissé confirmé</p>
          <p className="mt-1 text-lg font-semibold text-emerald-600">{money(totals.confirmed)}</p>
        </Card>
        <Card className="py-4">
          <p className="text-[11px] tracking-wide text-ink-soft uppercase">En attente</p>
          <p className="mt-1 text-lg font-semibold text-amber-600">{money(totals.pending)}</p>
        </Card>
        <Card className="py-4">
          <p className="text-[11px] tracking-wide text-ink-soft uppercase">Transactions</p>
          <p className="mt-1 text-lg font-semibold text-ink">{totals.count}</p>
        </Card>
      </div>

      <Card padded={false}>
        <div className="flex items-center justify-between gap-2 border-b border-line p-4">
          <p className="text-sm font-semibold text-ink">Transactions</p>
          <Select value={status} onChange={(event) => setStatus(event.target.value)} className="w-auto min-w-[170px]">
            <option value="all">Tous les statuts</option>
            <option value="confirmed">Confirmés</option>
            <option value="pending">En attente</option>
            <option value="canceled">Annulés</option>
          </Select>
        </div>

        {loading ? (
          <Spinner label="Chargement des paiements…" />
        ) : rows.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<CreditCard size={24} />}
              title="Aucun paiement"
              description="Les encaissements enregistrés sur vos factures apparaîtront ici."
              action={<Button onClick={() => void openCreate()} icon={<Plus size={15} />}>Enregistrer un paiement</Button>}
            />
          </div>
        ) : (
          <div className="pf-scroll overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-mist/50 text-[11px] tracking-wide text-ink-soft uppercase">
                  <th className="px-4 py-2.5 font-semibold">Facture</th>
                  <th className="px-4 py-2.5 font-semibold">Client</th>
                  <th className="px-4 py-2.5 font-semibold">Moyen</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Montant</th>
                  <th className="px-4 py-2.5 font-semibold">Statut</th>
                  <th className="px-4 py-2.5 font-semibold">Date</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-b border-line/60 last:border-0 hover:bg-mist/40">
                    <td className="px-4 py-3">
                      <Link to={`/app/factures/${row.invoiceId}`} className="font-semibold text-ink hover:underline">
                        {row.invoiceNumber ?? '—'}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-ink">{row.clientName}</td>
                    <td className="px-4 py-3 text-ink-soft">{row.methodLabel}</td>
                    <td className="px-4 py-3 text-right font-semibold text-ink">{money(row.amount)}</td>
                    <td className="px-4 py-3"><Badge status={row.status} /></td>
                    <td className="px-4 py-3 text-ink-soft">
                      {row.paidAt ? dateLabel(row.paidAt) : dateTimeLabel(row.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      {row.status === 'pending' ? (
                        <div className="flex justify-end gap-1">
                          <button
                            onClick={() => void act(row, 'confirm')}
                            disabled={busy === row.id}
                            className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50"
                            title="Confirmer la réception"
                          >
                            <CheckCircle2 size={15} />
                          </button>
                          <button
                            onClick={() => void act(row, 'cancel')}
                            disabled={busy === row.id}
                            className="rounded-lg p-1.5 text-ink-soft hover:bg-rose-50 hover:text-rose-600"
                            title="Annuler"
                          >
                            <XCircle size={15} />
                          </button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Enregistrer un paiement">
        {invoices.length === 0 ? (
          <Alert tone="info" title="Aucune facture en attente">
            Émettez une facture (statut « envoyée ») avant d’enregistrer un paiement.
          </Alert>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <Field label="Facture">
              <Select
                value={form.invoiceId}
                onChange={(event) => {
                  const selected = invoices.find((invoice) => invoice.id === event.target.value);
                  setForm({
                    ...form,
                    invoiceId: event.target.value,
                    amount: selected ? Math.max(0, selected.total - selected.amountPaid) : form.amount,
                  });
                }}
                required
              >
                {invoices.map((invoice) => (
                  <option key={invoice.id} value={invoice.id}>
                    {invoice.number} · {invoice.clientName} · reste {money(invoice.total - invoice.amountPaid)}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Montant (€)">
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={form.amount}
                  onChange={(event) => setForm({ ...form, amount: Number(event.target.value) })}
                  required
                />
              </Field>
              <Field label="Moyen de paiement">
                <Select value={form.method} onChange={(event) => setForm({ ...form, method: event.target.value })}>
                  <option value="transfer">Virement</option>
                  <option value="card">Carte bancaire</option>
                  <option value="cash">Espèces</option>
                  <option value="check">Chèque</option>
                  <option value="direct_debit">Prélèvement</option>
                  <option value="other">Autre</option>
                </Select>
              </Field>
              <Field label="Date de réception">
                <Input type="date" value={form.paidAt} onChange={(event) => setForm({ ...form, paidAt: event.target.value })} />
              </Field>
              <Field label="Référence">
                <Input value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} />
              </Field>
            </div>
            <Field label="Note interne">
              <Textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
            </Field>
            {error ? <Alert tone="error">{error}</Alert> : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Annuler</Button>
              <Button type="submit" loading={saving}>Enregistrer</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
