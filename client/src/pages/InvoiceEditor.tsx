import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Save, Trash2 } from 'lucide-react';
import { PageHeader } from '../components/Shell';
import { Alert, Button, Card, CardTitle, Field, Input, Select, Spinner, Textarea } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { addDaysIso, money, todayIso } from '../lib/format';

interface Item {
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
}

interface ClientOption {
  id: string;
  name: string;
  company: string | null;
}

const BLANK_ITEM: Item = { description: '', quantity: 1, unitPrice: 0, taxRate: 20 };

export default function InvoiceEditor() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { session } = useAuth();
  const editing = Boolean(id);

  const [clients, setClients] = useState<ClientOption[]>([]);
  const [clientId, setClientId] = useState('');
  const [issueDate, setIssueDate] = useState(todayIso());
  const [dueDate, setDueDate] = useState(addDaysIso(30));
  const [items, setItems] = useState<Item[]>([{ ...BLANK_ITEM }]);
  const [notes, setNotes] = useState('');
  const [terms, setTerms] = useState('');
  const [taxNote, setTaxNote] = useState('');
  const [status, setStatus] = useState<'draft' | 'sent'>('draft');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const clientList = await api<{ clients: ClientOption[] }>('/api/clients');
      setClients(clientList.clients ?? []);
      if (editing) {
        const detail = await api<any>(`/api/invoices/${id}`);
        const invoice = detail.invoice ?? detail;
        setClientId(invoice.clientId ?? detail.client?.id ?? '');
        setIssueDate(invoice.issueDate ?? todayIso());
        setDueDate(invoice.dueDate ?? addDaysIso(30));
        setNotes(invoice.notes ?? '');
        setTerms(invoice.terms ?? '');
        setTaxNote(invoice.taxNote ?? invoice.tax_note ?? '');
        const loaded = (detail.items ?? invoice.items ?? []) as any[];
        setItems(
          loaded.length
            ? loaded.map((item) => ({
                description: item.description ?? '',
                quantity: Number(item.quantity ?? 1),
                unitPrice: Number(item.unitPrice ?? item.unit_price ?? 0),
                taxRate: Number(item.taxRate ?? item.tax_rate ?? 20),
              }))
            : [{ ...BLANK_ITEM }],
        );
      } else if ((clientList.clients ?? []).length > 0) {
        setClientId(clientList.clients[0].id);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [editing, id]);

  useEffect(() => {
    void load();
  }, [load]);

  const totals = useMemo(() => {
    let subtotal = 0;
    let taxTotal = 0;
    for (const item of items) {
      const line = Number(item.quantity || 0) * Number(item.unitPrice || 0);
      subtotal += line;
      taxTotal += (line * Number(item.taxRate || 0)) / 100;
    }
    return { subtotal, taxTotal, total: subtotal + taxTotal };
  }, [items]);

  const updateItem = (index: number, patch: Partial<Item>) => {
    setItems((current) => current.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!clientId) {
      setError('Sélectionnez un client.');
      return;
    }
    if (items.every((item) => !item.description.trim())) {
      setError('Ajoutez au moins une ligne de facturation.');
      return;
    }
    setSaving(true);
    const payload = {
      clientId,
      issueDate,
      dueDate,
      notes: notes.trim() || null,
      terms: terms.trim() || null,
      taxNote: taxNote.trim() || null,
      items: items
        .filter((item) => item.description.trim())
        .map((item) => ({
          description: item.description.trim(),
          quantity: Number(item.quantity) || 0,
          unitPrice: Number(item.unitPrice) || 0,
          taxRate: Number(item.taxRate) || 0,
        })),
      ...(editing ? {} : { status }),
    };
    try {
      if (editing) {
        await api(`/api/invoices/${id}`, { method: 'PATCH', body: payload });
        navigate(`/app/factures/${id}`);
      } else {
        const result = await api<{ id: string }>('/api/invoices', { body: payload });
        navigate(`/app/factures/${result.id}`);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner label="Préparation de la facture…" />;

  return (
    <div>
      <PageHeader
        title={editing ? 'Modifier la facture' : 'Nouvelle facture'}
        description={`Numérotation automatique (${session?.org.invoicePrefix ?? 'FAC'}-…) et calcul de TVA instantané.`}
        actions={
          <Button variant="outline" size="sm" onClick={() => navigate('/app/factures')} icon={<ArrowLeft size={14} />}>
            Retour
          </Button>
        }
      />

      {error ? (
        <div className="mb-4">
          <Alert tone="error" onClose={() => setError('')}>{error}</Alert>
        </div>
      ) : null}

      {clients.length === 0 ? (
        <Card>
          <Alert tone="warning" title="Aucun client">
            Créez d’abord une fiche client pour émettre une facture.
          </Alert>
          <div className="mt-4">
            <Button onClick={() => navigate('/app/clients')}>Créer un client</Button>
          </div>
        </Card>
      ) : (
        <form onSubmit={submit} className="grid gap-4 xl:grid-cols-[1.65fr_1fr]">
          <div className="space-y-4">
            <Card>
              <CardTitle title="Informations" subtitle="Client, dates et statut" />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Client">
                  <Select value={clientId} onChange={(event) => setClientId(event.target.value)} required>
                    <option value="">Sélectionner…</option>
                    {clients.map((client) => (
                      <option key={client.id} value={client.id}>
                        {client.company || client.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Statut initial">
                  <Select
                    value={status}
                    onChange={(event) => setStatus(event.target.value as 'draft' | 'sent')}
                    disabled={editing}
                  >
                    <option value="draft">Brouillon</option>
                    <option value="sent">Envoyée</option>
                  </Select>
                </Field>
                <Field label="Date d’émission">
                  <Input type="date" value={issueDate} onChange={(event) => setIssueDate(event.target.value)} required />
                </Field>
                <Field label="Date d’échéance">
                  <Input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} required />
                </Field>
              </div>
            </Card>

            <Card>
              <CardTitle
                title="Lignes de facturation"
                subtitle="Description, quantité, prix unitaire et taux de TVA"
                action={
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setItems((current) => [...current, { ...BLANK_ITEM }])}
                    icon={<Plus size={14} />}
                  >
                    Ligne
                  </Button>
                }
              />
              <div className="space-y-3">
                {items.map((item, index) => {
                  const line = Number(item.quantity || 0) * Number(item.unitPrice || 0);
                  return (
                    <div key={index} className="rounded-xl bg-mist/70 p-3 ring-1 ring-line">
                      <div className="flex items-start gap-2">
                        <div className="flex-1">
                          <Input
                            value={item.description}
                            onChange={(event) => updateItem(index, { description: event.target.value })}
                            placeholder="Prestation, produit ou service"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setItems((current) =>
                              current.length === 1 ? [{ ...BLANK_ITEM }] : current.filter((_, i) => i !== index),
                            )
                          }
                          className="mt-1 rounded-lg p-2 text-ink-soft hover:bg-rose-50 hover:text-rose-600"
                          title="Supprimer la ligne"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <Field label="Quantité">
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            value={item.quantity}
                            onChange={(event) => updateItem(index, { quantity: Number(event.target.value) })}
                          />
                        </Field>
                        <Field label="Prix unitaire HT">
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            value={item.unitPrice}
                            onChange={(event) => updateItem(index, { unitPrice: Number(event.target.value) })}
                          />
                        </Field>
                        <Field label="TVA (%)">
                          <Input
                            type="number"
                            step="0.1"
                            min="0"
                            value={item.taxRate}
                            onChange={(event) => updateItem(index, { taxRate: Number(event.target.value) })}
                          />
                        </Field>
                        <div>
                          <span className="pf-label">Total ligne</span>
                          <p className="rounded-xl bg-white px-3 py-2.5 text-sm font-semibold text-ink ring-1 ring-line">
                            {money(line)}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card>
              <CardTitle title="Notes et mentions" subtitle="Conditions de règlement et mentions légales" />
              <div className="space-y-3">
                <Field label="Notes visibles sur la facture">
                  <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Merci pour votre confiance." />
                </Field>
                <Field label="Conditions de règlement">
                  <Textarea
                    value={terms}
                    onChange={(event) => setTerms(event.target.value)}
                    placeholder={`Paiement à ${session?.org.defaultPaymentTerms ?? 30} jours. Pénalités de retard : 3 × taux d’intérêt légal.`}
                  />
                </Field>
                <Field label="Mention de TVA">
                  <Input
                    value={taxNote}
                    onChange={(event) => setTaxNote(event.target.value)}
                    placeholder={session?.org.vatExempt ? 'TVA non applicable, art. 293 B du CGI' : 'TVA acquittée sur les encaissements'}
                  />
                </Field>
              </div>
            </Card>
          </div>

          <div className="space-y-4 xl:sticky xl:top-6 xl:self-start">
            <Card>
              <CardTitle title="Récapitulatif" subtitle="Calculé automatiquement" />
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-ink-soft">Total HT</dt>
                  <dd className="font-medium text-ink">{money(totals.subtotal)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-soft">TVA</dt>
                  <dd className="font-medium text-ink">{money(totals.taxTotal)}</dd>
                </div>
                <div className="flex justify-between border-t border-line pt-2 text-base">
                  <dt className="font-semibold text-ink">Total TTC</dt>
                  <dd className="font-semibold text-ink">{money(totals.total)}</dd>
                </div>
              </dl>
              <Button type="submit" loading={saving} className="mt-5 w-full" icon={<Save size={15} />}>
                {editing ? 'Enregistrer les modifications' : 'Créer la facture'}
              </Button>
              <p className="mt-3 text-[11px] leading-relaxed text-ink-soft">
                Le numéro définitif est attribué automatiquement à la création, de façon séquentielle et sans
                rupture de série.
              </p>
            </Card>

            <Card>
              <CardTitle title="Émetteur" subtitle="Informations de votre entreprise" />
              <div className="space-y-1 text-xs text-ink-soft">
                <p className="text-sm font-semibold text-ink">{session?.org.legalName || session?.org.name}</p>
                {session?.org.addressLine1 ? <p>{session.org.addressLine1}</p> : null}
                <p>
                  {[session?.org.postalCode, session?.org.city].filter(Boolean).join(' ') || '—'}
                </p>
                {session?.org.siret ? <p>SIRET {session.org.siret}</p> : null}
                {session?.org.vatNumber ? <p>TVA {session.org.vatNumber}</p> : null}
              </div>
            </Card>
          </div>
        </form>
      )}
    </div>
  );
}
