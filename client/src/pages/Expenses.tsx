import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Download, Paperclip, Plus, Receipt, Trash2 } from 'lucide-react';
import { PageHeader } from '../components/Shell';
import { Alert, Button, Card, EmptyState, Field, Input, Modal, Select, Spinner, Textarea } from '../components/ui';
import { api, apiBlob, downloadBlob, errorMessage } from '../lib/api';
import { dateLabel, money, todayIso } from '../lib/format';

interface ExpenseRow {
  id: string;
  category: string;
  vendor: string | null;
  description: string | null;
  amount: number;
  taxAmount: number;
  expenseDate: string;
  hasReceipt: boolean;
  receiptName: string | null;
  createdAt: string;
}

const CATEGORIES = [
  'logiciels',
  'materiel',
  'deplacements',
  'repas',
  'sous-traitance',
  'loyer',
  'marketing',
  'formation',
  'assurance',
  'frais-bancaires',
  'taxes',
  'autre',
];

const CATEGORY_LABELS: Record<string, string> = {
  logiciels: 'Logiciels & abonnements',
  materiel: 'Matériel',
  deplacements: 'Déplacements',
  repas: 'Repas & réception',
  'sous-traitance': 'Sous-traitance',
  loyer: 'Loyer & charges',
  marketing: 'Marketing & publicité',
  formation: 'Formation',
  assurance: 'Assurance',
  'frais-bancaires': 'Frais bancaires',
  taxes: 'Taxes & impôts',
  autre: 'Autre',
};

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    reader.readAsDataURL(file);
  });
}

export default function Expenses() {
  const [rows, setRows] = useState<ExpenseRow[]>([]);
  const [category, setCategory] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState({
    category: 'logiciels',
    vendor: '',
    description: '',
    amount: 0,
    taxAmount: 0,
    expenseDate: todayIso(),
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = category !== 'all' ? `?category=${encodeURIComponent(category)}` : '';
      const result = await api<{ expenses: ExpenseRow[] }>(`/api/expenses${params}`);
      setRows(result.expenses ?? []);
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [category]);

  useEffect(() => {
    void load();
  }, [load]);

  const stats = useMemo(() => {
    const total = rows.reduce((acc, row) => acc + Number(row.amount), 0);
    const tax = rows.reduce((acc, row) => acc + Number(row.taxAmount || 0), 0);
    const byCategory = new Map<string, number>();
    for (const row of rows) byCategory.set(row.category, (byCategory.get(row.category) ?? 0) + Number(row.amount));
    const top = [...byCategory.entries()].sort((a, b) => b[1] - a[1])[0];
    return { total, tax, count: rows.length, top };
  }, [rows]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload: Record<string, unknown> = { ...form };
      if (file) {
        if (file.size > 6 * 1024 * 1024) throw new Error('Le justificatif ne doit pas dépasser 6 Mo.');
        payload.receipt = { name: file.name, mime: file.type, dataBase64: await readFileAsBase64(file) };
      }
      await api('/api/expenses', { body: payload });
      setOpen(false);
      setFile(null);
      setForm({ category: 'logiciels', vendor: '', description: '', amount: 0, taxAmount: 0, expenseDate: todayIso() });
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (row: ExpenseRow) => {
    if (!window.confirm('Supprimer cette dépense ?')) return;
    try {
      await api(`/api/expenses/${row.id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const downloadReceipt = async (row: ExpenseRow) => {
    try {
      const blob = await apiBlob(`/api/expenses/${row.id}/receipt`);
      downloadBlob(blob, row.receiptName ?? `justificatif-${row.id}`);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        title="Dépenses"
        description="Suivi des charges par catégorie, avec justificatifs et statistiques."
        actions={
          <Button onClick={() => setOpen(true)} icon={<Plus size={15} />}>
            Nouvelle dépense
          </Button>
        }
      />

      {error ? <div className="mb-4"><Alert tone="error" onClose={() => setError('')}>{error}</Alert></div> : null}

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Total dépenses', value: money(stats.total) },
          { label: 'TVA récupérable', value: money(stats.tax) },
          { label: 'Écritures', value: String(stats.count) },
          { label: 'Poste principal', value: stats.top ? CATEGORY_LABELS[stats.top[0]] ?? stats.top[0] : '—' },
        ].map((item) => (
          <Card key={item.label} className="py-4">
            <p className="text-[11px] tracking-wide text-ink-soft uppercase">{item.label}</p>
            <p className="mt-1 text-lg font-semibold text-ink">{item.value}</p>
          </Card>
        ))}
      </div>

      <Card padded={false}>
        <div className="flex items-center justify-between gap-2 border-b border-line p-4">
          <p className="text-sm font-semibold text-ink">Journal des dépenses</p>
          <Select value={category} onChange={(event) => setCategory(event.target.value)} className="w-auto min-w-[190px]">
            <option value="all">Toutes les catégories</option>
            {CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {CATEGORY_LABELS[value] ?? value}
              </option>
            ))}
          </Select>
        </div>

        {loading ? (
          <Spinner label="Chargement des dépenses…" />
        ) : rows.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<Receipt size={24} />}
              title="Aucune dépense"
              description="Enregistrez vos charges pour obtenir une trésorerie réelle et des analyses fiables."
              action={<Button onClick={() => setOpen(true)} icon={<Plus size={15} />}>Ajouter une dépense</Button>}
            />
          </div>
        ) : (
          <div className="pf-scroll overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-mist/50 text-[11px] tracking-wide text-ink-soft uppercase">
                  <th className="px-4 py-2.5 font-semibold">Date</th>
                  <th className="px-4 py-2.5 font-semibold">Catégorie</th>
                  <th className="px-4 py-2.5 font-semibold">Fournisseur</th>
                  <th className="px-4 py-2.5 font-semibold">Description</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Montant</th>
                  <th className="px-4 py-2.5 font-semibold">Justificatif</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-b border-line/60 last:border-0 hover:bg-mist/40">
                    <td className="px-4 py-3 text-ink-soft">{dateLabel(row.expenseDate)}</td>
                    <td className="px-4 py-3 text-ink">{CATEGORY_LABELS[row.category] ?? row.category}</td>
                    <td className="px-4 py-3 text-ink">{row.vendor || '—'}</td>
                    <td className="max-w-[240px] truncate px-4 py-3 text-ink-soft">{row.description || '—'}</td>
                    <td className="px-4 py-3 text-right font-semibold text-ink">{money(row.amount)}</td>
                    <td className="px-4 py-3">
                      {row.hasReceipt ? (
                        <button
                          onClick={() => void downloadReceipt(row)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-night-900 hover:underline"
                        >
                          <Paperclip size={12} /> Ouvrir
                        </button>
                      ) : (
                        <span className="text-xs text-ink-soft">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => void remove(row)}
                        className="rounded-lg p-1.5 text-ink-soft hover:bg-rose-50 hover:text-rose-600"
                        title="Supprimer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Nouvelle dépense">
        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Catégorie">
              <Select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
                {CATEGORIES.map((value) => (
                  <option key={value} value={value}>
                    {CATEGORY_LABELS[value] ?? value}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Date">
              <Input
                type="date"
                value={form.expenseDate}
                onChange={(event) => setForm({ ...form, expenseDate: event.target.value })}
                required
              />
            </Field>
            <Field label="Fournisseur">
              <Input value={form.vendor} onChange={(event) => setForm({ ...form, vendor: event.target.value })} />
            </Field>
            <Field label="Montant TTC (€)">
              <Input
                type="number"
                step="0.01"
                min="0.01"
                value={form.amount}
                onChange={(event) => setForm({ ...form, amount: Number(event.target.value) })}
                required
              />
            </Field>
            <Field label="Dont TVA (€)">
              <Input
                type="number"
                step="0.01"
                min="0"
                value={form.taxAmount}
                onChange={(event) => setForm({ ...form, taxAmount: Number(event.target.value) })}
              />
            </Field>
          </div>
          <Field label="Description">
            <Textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
          </Field>
          <Field label="Justificatif (PDF ou image, 6 Mo max)">
            <input
              type="file"
              accept="application/pdf,image/png,image/jpeg,image/webp"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm text-ink-soft file:mr-3 file:rounded-lg file:border-0 file:bg-mist file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-ink"
            />
          </Field>
          {error ? <Alert tone="error">{error}</Alert> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Annuler</Button>
            <Button type="submit" loading={saving}>Enregistrer</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
