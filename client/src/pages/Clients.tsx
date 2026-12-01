import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Mail, Pencil, Phone, Plus, Search, Trash2, Users } from 'lucide-react';
import { PageHeader } from '../components/Shell';
import { Alert, Button, Card, EmptyState, Field, Input, Modal, Spinner, Textarea } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { money } from '../lib/format';

interface ClientRow {
  id: string;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  siret: string | null;
  vatNumber: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  postalCode: string | null;
  city: string | null;
  country: string;
  notes: string | null;
  invoiceCount: number;
  invoiced: number;
  collected: number;
  outstanding: number;
}

const EMPTY = {
  name: '',
  company: '',
  email: '',
  phone: '',
  siret: '',
  vatNumber: '',
  addressLine1: '',
  addressLine2: '',
  postalCode: '',
  city: '',
  country: 'France',
  notes: '',
};

export default function Clients() {
  const [rows, setRows] = useState<ClientRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ClientRow | null>(null);
  const [form, setForm] = useState({ ...EMPTY });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const result = await api<{ clients: ClientRow[] }>(`/api/clients${params}`);
      setRows(result.clients ?? []);
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 220);
    return () => clearTimeout(timer);
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY });
    setOpen(true);
  };

  const openEdit = (row: ClientRow) => {
    setEditing(row);
    setForm({
      name: row.name ?? '',
      company: row.company ?? '',
      email: row.email ?? '',
      phone: row.phone ?? '',
      siret: row.siret ?? '',
      vatNumber: row.vatNumber ?? '',
      addressLine1: row.addressLine1 ?? '',
      addressLine2: row.addressLine2 ?? '',
      postalCode: row.postalCode ?? '',
      city: row.city ?? '',
      country: row.country ?? 'France',
      notes: row.notes ?? '',
    });
    setOpen(true);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    const payload = {
      name: form.name.trim(),
      company: form.company.trim() || null,
      email: form.email.trim() || null,
      phone: form.phone.trim() || null,
      siret: form.siret.trim() || null,
      vatNumber: form.vatNumber.trim() || null,
      addressLine1: form.addressLine1.trim() || null,
      addressLine2: form.addressLine2.trim() || null,
      postalCode: form.postalCode.trim() || null,
      city: form.city.trim() || null,
      country: form.country.trim() || 'France',
      notes: form.notes.trim() || null,
    };
    try {
      if (editing) {
        await api(`/api/clients/${editing.id}`, { method: 'PATCH', body: payload });
      } else {
        await api('/api/clients', { body: payload });
      }
      setOpen(false);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (row: ClientRow) => {
    if (!window.confirm(`Supprimer la fiche de ${row.name} ? Les factures existantes sont conservées.`)) return;
    try {
      const result = await api<{ archived: boolean; message?: string }>(`/api/clients/${row.id}`, {
        method: 'DELETE',
      });
      if (result.archived) setError(result.message ?? 'Client archivé.');
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        title="Clients"
        description="Fiches clients, historique de facturation et montants restants."
        actions={
          <Button onClick={openCreate} icon={<Plus size={15} />}>
            Nouveau client
          </Button>
        }
      />

      {error ? (
        <div className="mb-4">
          <Alert tone="warning" onClose={() => setError('')}>{error}</Alert>
        </div>
      ) : null}

      <div className="mb-4 max-w-md">
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-soft" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Rechercher un client…"
            className="pl-9"
          />
        </div>
      </div>

      {loading ? (
        <Spinner label="Chargement des clients…" />
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Users size={24} />}
            title="Aucun client"
            description="Ajoutez un client pour commencer à facturer."
            action={<Button onClick={openCreate} icon={<Plus size={15} />}>Ajouter un client</Button>}
          />
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((row) => (
            <Card key={row.id} className="flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">{row.company || row.name}</p>
                  {row.company ? <p className="truncate text-xs text-ink-soft">{row.name}</p> : null}
                </div>
                <div className="flex shrink-0 gap-1">
                  <button onClick={() => openEdit(row)} className="rounded-lg p-1.5 text-ink-soft hover:bg-mist" title="Modifier">
                    <Pencil size={14} />
                  </button>
                  <button onClick={() => void remove(row)} className="rounded-lg p-1.5 text-ink-soft hover:bg-rose-50 hover:text-rose-600" title="Supprimer">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              <div className="mt-3 space-y-1 text-xs text-ink-soft">
                {row.email ? (
                  <p className="flex items-center gap-1.5 truncate">
                    <Mail size={12} /> {row.email}
                  </p>
                ) : null}
                {row.phone ? (
                  <p className="flex items-center gap-1.5">
                    <Phone size={12} /> {row.phone}
                  </p>
                ) : null}
                {row.city ? (
                  <p className="flex items-center gap-1.5 truncate">
                    <Building2 size={12} /> {row.postalCode ? `${row.postalCode} ` : ''}{row.city}
                  </p>
                ) : null}
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-center">
                <div>
                  <p className="text-[10px] tracking-wide text-ink-soft uppercase">Facturé</p>
                  <p className="text-xs font-semibold text-ink">{money(row.invoiced)}</p>
                </div>
                <div>
                  <p className="text-[10px] tracking-wide text-ink-soft uppercase">Encaissé</p>
                  <p className="text-xs font-semibold text-ink">{money(row.collected)}</p>
                </div>
                <div>
                  <p className="text-[10px] tracking-wide text-ink-soft uppercase">Reste</p>
                  <p className={`text-xs font-semibold ${row.outstanding > 0 ? 'text-amber-600' : 'text-ink'}`}>
                    {money(row.outstanding)}
                  </p>
                </div>
              </div>
              <Link
                to={`/app/factures?client=${row.id}`}
                className="mt-3 text-xs font-semibold text-night-900 hover:underline"
              >
                {row.invoiceCount} facture(s) →
              </Link>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? 'Modifier le client' : 'Nouveau client'}
        wide
      >
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nom du contact">
              <Input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            </Field>
            <Field label="Société">
              <Input value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} />
            </Field>
            <Field label="E-mail">
              <Input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
            </Field>
            <Field label="Téléphone">
              <Input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
            </Field>
            <Field label="SIRET">
              <Input value={form.siret} onChange={(event) => setForm({ ...form, siret: event.target.value })} />
            </Field>
            <Field label="N° TVA intracommunautaire">
              <Input value={form.vatNumber} onChange={(event) => setForm({ ...form, vatNumber: event.target.value })} />
            </Field>
          </div>
          <Field label="Adresse">
            <Input
              value={form.addressLine1}
              onChange={(event) => setForm({ ...form, addressLine1: event.target.value })}
              placeholder="12 rue des Lilas"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Code postal">
              <Input value={form.postalCode} onChange={(event) => setForm({ ...form, postalCode: event.target.value })} />
            </Field>
            <Field label="Ville">
              <Input value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} />
            </Field>
            <Field label="Pays">
              <Input value={form.country} onChange={(event) => setForm({ ...form, country: event.target.value })} />
            </Field>
          </div>
          <Field label="Notes internes">
            <Textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
          </Field>
          {error ? <Alert tone="error">{error}</Alert> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" loading={saving}>
              {editing ? 'Enregistrer' : 'Créer le client'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
