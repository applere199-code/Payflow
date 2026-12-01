import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, FileText, Filter, Plus, Search } from 'lucide-react';
import { PageHeader } from '../components/Shell';
import { Alert, Badge, Button, Card, EmptyState, Input, Select, Spinner } from '../components/ui';
import { api, apiBlob, downloadBlob, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dateLabel, money } from '../lib/format';

interface InvoiceRow {
  id: string;
  number: string;
  status: string;
  issueDate: string;
  dueDate: string;
  total: number;
  amountPaid: number;
  currency: string;
  clientName: string;
  reminderLevel: number;
}

interface SummaryEntry {
  count: number;
  total: number;
  paid: number;
}

const STATUS_OPTIONS = [
  { value: 'all', label: 'Tous les statuts' },
  { value: 'draft', label: 'Brouillon' },
  { value: 'sent', label: 'Envoyée' },
  { value: 'paid', label: 'Payée' },
  { value: 'overdue', label: 'En retard' },
  { value: 'canceled', label: 'Annulée' },
];

export default function Invoices() {
  const { hasFeature } = useAuth();
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [summary, setSummary] = useState<Record<string, SummaryEntry>>({});
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (status !== 'all') params.set('status', status);
      if (search.trim()) params.set('search', search.trim());
      const result = await api<{ invoices: InvoiceRow[]; summary: Record<string, SummaryEntry> }>(
        `/api/invoices?${params.toString()}`,
      );
      setRows(result.invoices ?? []);
      setSummary(result.summary ?? {});
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [status, search]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 220);
    return () => clearTimeout(timer);
  }, [load]);

  const totals = useMemo(() => {
    const entries = Object.values(summary);
    const all = entries.reduce((acc, entry) => acc + entry.total, 0);
    const paid = entries.reduce((acc, entry) => acc + entry.paid, 0);
    const overdue = summary.overdue?.total ?? 0;
    const pending = (summary.sent?.total ?? 0) + overdue;
    return { all, paid, overdue, pending, outstanding: Math.max(0, all - paid) };
  }, [summary]);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const blob = await apiBlob('/api/invoices/export.csv');
      downloadBlob(blob, `payflow-factures-${new Date().toISOString().slice(0, 10)}.csv`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Factures"
        description="Toutes vos factures, leur statut et leur encaissement, avec numérotation automatique."
        actions={
          <>
            {hasFeature('csvExport') ? (
              <Button variant="outline" size="sm" loading={exporting} onClick={() => void exportCsv()} icon={<Download size={14} />}>
                Export CSV
              </Button>
            ) : null}
            <Link
              to="/app/factures/nouvelle"
              className="inline-flex items-center gap-2 rounded-xl bg-night-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-night-800"
            >
              <Plus size={15} /> Nouvelle facture
            </Link>
          </>
        }
      />

      {error ? (
        <div className="mb-4">
          <Alert tone="error" onClose={() => setError('')}>{error}</Alert>
        </div>
      ) : null}

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Total facturé', value: money(totals.all) },
          { label: 'Encaissé', value: money(totals.paid) },
          { label: 'En attente', value: money(totals.pending) },
          { label: 'Reste à encaisser', value: money(totals.outstanding) },
        ].map((item) => (
          <Card key={item.label} className="py-4">
            <p className="text-[11px] tracking-wide text-ink-soft uppercase">{item.label}</p>
            <p className="mt-1 text-lg font-semibold text-ink">{item.value}</p>
          </Card>
        ))}
      </div>

      <Card padded={false}>
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-4">
          <div className="relative min-w-[200px] flex-1">
            <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-soft" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Rechercher un numéro ou un client…"
              className="pl-9"
            />
          </div>
          <div className="flex items-center gap-2">
            <Filter size={15} className="text-ink-soft" />
            <Select value={status} onChange={(event) => setStatus(event.target.value)} className="min-w-[160px]">
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {loading ? (
          <Spinner label="Chargement des factures…" />
        ) : rows.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<FileText size={24} />}
              title="Aucune facture"
              description="Créez votre première facture : numérotation, TVA et PDF sont générés automatiquement."
              action={
                <Link
                  to="/app/factures/nouvelle"
                  className="inline-flex items-center gap-2 rounded-xl bg-night-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-night-800"
                >
                  <Plus size={15} /> Créer une facture
                </Link>
              }
            />
          </div>
        ) : (
          <div className="pf-scroll overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-mist/50 text-[11px] tracking-wide text-ink-soft uppercase">
                  <th className="px-4 py-2.5 font-semibold">Numéro</th>
                  <th className="px-4 py-2.5 font-semibold">Client</th>
                  <th className="px-4 py-2.5 font-semibold">Émission</th>
                  <th className="px-4 py-2.5 font-semibold">Échéance</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Total TTC</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Encaissé</th>
                  <th className="px-4 py-2.5 font-semibold">Statut</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-b border-line/60 last:border-0 hover:bg-mist/40">
                    <td className="px-4 py-3">
                      <Link to={`/app/factures/${row.id}`} className="font-semibold text-ink hover:underline">
                        {row.number}
                      </Link>
                      {row.reminderLevel > 0 ? (
                        <span className="ml-2 text-[10px] font-semibold text-amber-600">R{row.reminderLevel}</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-ink">{row.clientName || '—'}</td>
                    <td className="px-4 py-3 text-ink-soft">{dateLabel(row.issueDate)}</td>
                    <td className="px-4 py-3 text-ink-soft">{dateLabel(row.dueDate)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-ink">{money(row.total)}</td>
                    <td className="px-4 py-3 text-right text-ink-soft">{money(row.amountPaid)}</td>
                    <td className="px-4 py-3">
                      <Badge status={row.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
