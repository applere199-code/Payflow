import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Ban, Download, Mail, Pencil, Send, Trash2, Wallet } from 'lucide-react';
import { PageHeader } from '../components/Shell';
import { Alert, Badge, Button, Card, CardTitle, Field, Input, Modal, Select, Spinner, Textarea } from '../components/ui';
import { api, apiBlob, downloadBlob, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dateLabel, dateTimeLabel, money, todayIso } from '../lib/format';

interface Detail {
  id: string;
  number: string;
  status: string;
  issueDate: string;
  dueDate: string;
  subtotal: number;
  taxTotal: number;
  total: number;
  amountPaid: number;
  currency: string;
  notes: string | null;
  terms: string | null;
  taxNote: string | null;
  items: Array<{ id: string; description: string; quantity: number; unitPrice: number; taxRate: number; lineTotal: number }>;
  client: Record<string, string | null>;
  payments?: Array<{ id: string; amount: number; method: string; paidAt: string; reference: string | null }>;
}

export default function InvoiceDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { session, hasFeature, refresh } = useAuth();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [payOpen, setPayOpen] = useState(false);
  const [payForm, setPayForm] = useState({ amount: 0, method: 'transfer', reference: '', notes: '', paidAt: todayIso() });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api<any>(`/api/invoices/${id}`);
      const invoice: Detail = result.invoice ?? result;
      setDetail({ ...invoice, items: result.items ?? invoice.items ?? [], client: result.client ?? invoice.client ?? {} });
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const changeStatus = async (status: 'draft' | 'sent' | 'canceled') => {
    setBusy(status);
    setError('');
    setNotice('');
    try {
      await api(`/api/invoices/${id}/status`, { body: { status } });
      setNotice('Statut mis à jour.');
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const downloadPdf = async () => {
    setBusy('pdf');
    setError('');
    setNotice('');
    try {
      const blob = await apiBlob(`/api/invoices/${id}/pdf`);
      downloadBlob(blob, `${detail?.number ?? 'facture'}.pdf`);
      setNotice('PDF généré.');
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const sendEmail = async () => {
    setBusy('send');
    setError('');
    setNotice('');
    try {
      const result = await api<{ message?: string }>(`/api/invoices/${id}/send`, { body: {} });
      setNotice(result.message ?? 'Facture envoyée.');
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const remove = async () => {
    if (!window.confirm('Supprimer définitivement cette facture en brouillon ?')) return;
    try {
      await api(`/api/invoices/${id}`, { method: 'DELETE' });
      navigate('/app/factures');
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const registerPayment = async () => {
    setBusy('pay');
    setError('');
    try {
      await api('/api/payments', { body: payForm });
      setPayOpen(false);
      setNotice('Paiement enregistré en attente de confirmation dans l’onglet Paiements.');
      await load();
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  if (loading) return <Spinner label="Chargement de la facture…" />;
  if (!detail) {
    return (
      <div>
        <Alert tone="error" title="Facture introuvable">{error || 'Cette facture n’existe pas ou a été supprimée.'}</Alert>
        <div className="mt-4">
          <Button variant="outline" onClick={() => navigate('/app/factures')} icon={<ArrowLeft size={14} />}>
            Retour aux factures
          </Button>
        </div>
      </div>
    );
  }

  const remaining = Math.max(0, Number(detail.total) - Number(detail.amountPaid));
  const locked = detail.status === 'paid' || detail.status === 'canceled';

  return (
    <div>
      <PageHeader
        title={`Facture ${detail.number}`}
        description={`Émise le ${dateLabel(detail.issueDate)} · échéance ${dateLabel(detail.dueDate)}`}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => navigate('/app/factures')} icon={<ArrowLeft size={14} />}>
              Retour
            </Button>
            {!locked ? (
              <Link
                to={`/app/factures/${detail.id}/modifier`}
                className="inline-flex items-center gap-2 rounded-xl border border-line bg-white px-3.5 py-2 text-sm font-medium text-ink hover:bg-mist"
              >
                <Pencil size={14} /> Modifier
              </Link>
            ) : null}
            <Button size="sm" loading={busy === 'pdf'} onClick={() => void downloadPdf()} icon={<Download size={14} />}>
              PDF
            </Button>
          </>
        }
      />

      {error ? <div className="mb-4"><Alert tone="error" onClose={() => setError('')}>{error}</Alert></div> : null}
      {notice ? <div className="mb-4"><Alert tone="success" onClose={() => setNotice('')}>{notice}</Alert></div> : null}

      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-4">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
              <div>
                <p className="text-[11px] tracking-wide text-ink-soft uppercase">Émetteur</p>
                <p className="mt-1 text-sm font-semibold text-ink">{session?.org.legalName || session?.org.name}</p>
                <p className="text-xs text-ink-soft">
                  {[session?.org.addressLine1, session?.org.postalCode, session?.org.city].filter(Boolean).join(' · ')}
                </p>
                {session?.org.siret ? <p className="text-xs text-ink-soft">SIRET {session.org.siret}</p> : null}
                {session?.org.vatNumber ? <p className="text-xs text-ink-soft">TVA {session.org.vatNumber}</p> : null}
              </div>
              <div className="text-right">
                <p className="text-[11px] tracking-wide text-ink-soft uppercase">Client</p>
                <p className="mt-1 text-sm font-semibold text-ink">
                  {detail.client?.company || detail.client?.name || '—'}
                </p>
                {detail.client?.addressLine1 ? <p className="text-xs text-ink-soft">{detail.client.addressLine1}</p> : null}
                <p className="text-xs text-ink-soft">
                  {[detail.client?.postalCode, detail.client?.city].filter(Boolean).join(' ')}
                </p>
                {detail.client?.vatNumber ? <p className="text-xs text-ink-soft">TVA {detail.client.vatNumber}</p> : null}
              </div>
            </div>

            <div className="pf-scroll mt-4 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-[11px] tracking-wide text-ink-soft uppercase">
                    <th className="py-2 pr-3 font-semibold">Désignation</th>
                    <th className="py-2 px-3 text-right font-semibold">Qté</th>
                    <th className="py-2 px-3 text-right font-semibold">PU HT</th>
                    <th className="py-2 px-3 text-right font-semibold">TVA</th>
                    <th className="py-2 pl-3 text-right font-semibold">Total HT</th>
                  </tr>
                </thead>
                <tbody>
                  {(detail.items ?? []).map((item) => (
                    <tr key={item.id} className="border-b border-line/60 last:border-0">
                      <td className="py-2.5 pr-3 text-ink">{item.description}</td>
                      <td className="py-2.5 px-3 text-right text-ink-soft">{item.quantity}</td>
                      <td className="py-2.5 px-3 text-right text-ink-soft">{money(item.unitPrice)}</td>
                      <td className="py-2.5 px-3 text-right text-ink-soft">{item.taxRate}%</td>
                      <td className="py-2.5 pl-3 text-right font-medium text-ink">{money(item.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex justify-end">
              <dl className="w-full max-w-xs space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-ink-soft">Total HT</dt>
                  <dd className="text-ink">{money(detail.subtotal)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-soft">TVA</dt>
                  <dd className="text-ink">{money(detail.taxTotal)}</dd>
                </div>
                <div className="flex justify-between border-t border-line pt-2 text-base font-semibold">
                  <dt className="text-ink">Total TTC</dt>
                  <dd className="text-ink">{money(detail.total)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-soft">Encaissé</dt>
                  <dd className="text-ink">{money(detail.amountPaid)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink-soft">Reste dû</dt>
                  <dd className={remaining > 0 ? 'font-semibold text-amber-600' : 'font-semibold text-emerald-600'}>
                    {money(remaining)}
                  </dd>
                </div>
              </dl>
            </div>

            {detail.notes || detail.terms || detail.taxNote ? (
              <div className="mt-5 space-y-2 border-t border-line pt-4 text-xs leading-relaxed text-ink-soft">
                {detail.notes ? <p>{detail.notes}</p> : null}
                {detail.terms ? <p>{detail.terms}</p> : null}
                {detail.taxNote ? <p className="font-medium text-ink">{detail.taxNote}</p> : null}
              </div>
            ) : null}
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardTitle title="Statut" subtitle="Le statut « payée » dépend d’un paiement confirmé." />
            <div className="flex items-center gap-2">
              <Badge status={detail.status} />
              {remaining <= 0 && detail.status === 'paid' ? (
                <span className="text-xs text-emerald-600">Réglée intégralement</span>
              ) : null}
            </div>
            <div className="mt-4 space-y-2">
              {!locked ? (
                <>
                  <Button
                    className="w-full"
                    loading={busy === 'pay'}
                    onClick={() => {
                      setPayForm({ ...payForm, amount: remaining || detail.total });
                      setPayOpen(true);
                    }}
                    icon={<Wallet size={15} />}
                  >
                    Enregistrer un paiement
                  </Button>
                  {detail.status === 'draft' ? (
                    <Button
                      variant="outline"
                      className="w-full"
                      loading={busy === 'sent'}
                      onClick={() => void changeStatus('sent')}
                      icon={<Send size={15} />}
                    >
                      Marquer comme envoyée
                    </Button>
                  ) : null}
                  <Button
                    variant="outline"
                    className="w-full"
                    loading={busy === 'send'}
                    disabled={!hasFeature('emailSending')}
                    onClick={() => void sendEmail()}
                    icon={<Mail size={15} />}
                  >
                    Envoyer par e-mail
                  </Button>
                  <Button
                    variant="ghost"
                    className="w-full text-rose-600"
                    loading={busy === 'canceled'}
                    onClick={() => void changeStatus('canceled')}
                    icon={<Ban size={15} />}
                  >
                    Annuler la facture
                  </Button>
                  {detail.status === 'draft' ? (
                    <Button variant="ghost" className="w-full text-ink-soft" onClick={() => void remove()} icon={<Trash2 size={15} />}>
                      Supprimer le brouillon
                    </Button>
                  ) : null}
                </>
              ) : (
                <p className="rounded-xl bg-mist px-3 py-2.5 text-xs text-ink-soft">
                  Cette facture est verrouillée : {detail.status === 'paid' ? 'elle a été réglée' : 'elle a été annulée'}.
                </p>
              )}
            </div>
          </Card>

          <Card>
            <CardTitle title="Paiements liés" subtitle="Chaque encaissement confirmé" />
            {(detail.payments ?? []).length === 0 ? (
              <p className="text-xs text-ink-soft">Aucun paiement enregistré.</p>
            ) : (
              <ul className="space-y-2">
                {(detail.payments ?? []).map((payment) => (
                  <li key={payment.id} className="flex items-center justify-between rounded-xl bg-mist/70 px-3 py-2 text-xs">
                    <div>
                      <p className="font-semibold text-ink">{money(payment.amount)}</p>
                      <p className="text-ink-soft">{payment.method} · {dateTimeLabel(payment.paidAt)}</p>
                    </div>
                    {payment.reference ? <span className="text-ink-soft">{payment.reference}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="Enregistrer un paiement">
        <div className="space-y-3">
          <Field label="Montant encaissé (€)">
            <Input
              type="number"
              step="0.01"
              min="0.01"
              value={payForm.amount}
              onChange={(event) => setPayForm({ ...payForm, amount: Number(event.target.value) })}
            />
          </Field>
          <Field label="Moyen de paiement">
            <Select value={payForm.method} onChange={(event) => setPayForm({ ...payForm, method: event.target.value })}>
              <option value="transfer">Virement</option>
              <option value="card">Carte bancaire</option>
              <option value="cash">Espèces</option>
              <option value="check">Chèque</option>
              <option value="other">Autre</option>
            </Select>
          </Field>
          <Field label="Date de réception">
            <Input type="date" value={payForm.paidAt} onChange={(event) => setPayForm({ ...payForm, paidAt: event.target.value })} />
          </Field>
          <Field label="Référence">
            <Input value={payForm.reference} onChange={(event) => setPayForm({ ...payForm, reference: event.target.value })} />
          </Field>
          <Field label="Note interne">
            <Textarea value={payForm.notes} onChange={(event) => setPayForm({ ...payForm, notes: event.target.value })} />
          </Field>
          {error ? <Alert tone="error">{error}</Alert> : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPayOpen(false)}>Annuler</Button>
            <Button loading={busy === 'pay'} onClick={() => void registerPayment()}>Confirmer</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
