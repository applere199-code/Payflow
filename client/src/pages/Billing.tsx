import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, CreditCard, ExternalLink, Sparkles, Zap } from 'lucide-react';
import { PageHeader } from '../components/Shell';
import { Alert, Badge, Button, Card, CardTitle, EmptyState, Progress, Spinner } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dateLabel, money } from '../lib/format';

interface PlanInfo {
  id: 'free' | 'pro' | 'business';
  name: string;
  price: number;
  amountCents: number;
  tagline: string;
}

interface Status {
  plan: string;
  subscription: {
    plan: string;
    status: string;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    hasCustomer: boolean;
    stripeSubscriptionId: string | null;
  };
  stripeConfigured: boolean;
  prices: { pro: number; business: number };
}

interface StripeInvoice {
  id: string;
  number: string | null;
  amountPaid: number;
  amountDue: number;
  currency: string;
  status: string | null;
  created: string | null;
  hostedInvoiceUrl: string | null;
  invoicePdf: string | null;
}

const HIGHLIGHTS: Record<string, string[]> = {
  free: ['1 facture et 1 client au total', 'Aucun envoi d’e-mail', 'Historique limité à 7 jours'],
  pro: ['Factures, clients et dépenses illimités', 'PDF, export CSV et relances', '3 appareils, 2 sessions'],
  business: ['PayFlow AI complet', 'Multi-utilisateurs et rôles', '10 appareils, 5 sessions'],
};

export default function Billing() {
  const { session, planName, refresh, hasFeature } = useAuth();
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState<Status | null>(null);
  const [plans, setPlans] = useState<PlanInfo[]>([]);
  const [invoices, setInvoices] = useState<StripeInvoice[]>([]);
  const [stripeConfigured, setStripeConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [statusResult, plansResult, invoicesResult] = await Promise.all([
        api<Status>('/api/billing/status'),
        api<{ plans: PlanInfo[]; stripeConfigured: boolean }>('/api/billing/plans'),
        api<{ invoices: StripeInvoice[] }>('/api/billing/invoices'),
      ]);
      setStatus(statusResult);
      setPlans(plansResult.plans ?? []);
      setStripeConfigured(Boolean(plansResult.stripeConfigured ?? statusResult.stripeConfigured));
      setInvoices(invoicesResult.invoices ?? []);
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const checkout = async (plan: 'pro' | 'business') => {
    setBusy(plan);
    setError('');
    setNotice('');
    try {
      const result = await api<{ url?: string; message?: string }>('/api/billing/checkout', { body: { plan } });
      if (result.url) {
        window.location.href = result.url;
        return;
      }
      setNotice(result.message ?? 'Redirection vers le paiement indisponible.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const portal = async () => {
    setBusy('portal');
    setError('');
    try {
      const result = await api<{ url?: string; message?: string }>('/api/billing/portal', { body: {} });
      if (result.url) {
        window.location.href = result.url;
        return;
      }
      setNotice(result.message ?? 'Portail de facturation indisponible.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const cancel = async () => {
    if (!window.confirm('Confirmer l’annulation de l’abonnement en fin de période ?')) return;
    setBusy('cancel');
    setError('');
    try {
      await api('/api/billing/cancel', { body: {} });
      setNotice('Abonnement annulé en fin de période.');
      await load();
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  // Offre choisie depuis la page Tarifs : le paiement démarre dès l’arrivée sur la page.
  const intendedPlan = searchParams.get('plan');
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStarted.current || loading) return;
    if (intendedPlan !== 'pro' && intendedPlan !== 'business') return;
    if (!stripeConfigured) return;
    if (status?.subscription.stripeSubscriptionId) return;
    if ((session?.plan ?? 'free') === intendedPlan) return;
    autoStarted.current = true;
    void checkout(intendedPlan);
  }, [intendedPlan, loading, stripeConfigured, status, session, checkout]);

  if (loading) return <Spinner label="Chargement de l’abonnement…" />;

  const currentPlan = session?.plan ?? 'free';
  const usage = session?.usage ?? {};
  const limits = session?.limits ?? {};
  const subscribed = Boolean(status?.subscription.stripeSubscriptionId);

  const usageRows = [
    { label: 'Factures', used: usage.invoices ?? 0, limit: limits.maxInvoices ?? -1 },
    { label: 'Clients', used: usage.clients ?? 0, limit: limits.maxClients ?? -1 },
    { label: 'Dépenses', used: usage.expenses ?? 0, limit: limits.maxExpenses ?? -1 },
    { label: 'Paiements', used: usage.transactions ?? 0, limit: limits.maxTransactions ?? -1 },
    { label: 'PDF générés', used: usage.pdf_downloads ?? 0, limit: limits.maxPdfDownloads ?? -1 },
    { label: 'Modifications de facture', used: usage.invoice_edits ?? 0, limit: limits.maxInvoiceEdits ?? -1 },
  ];

  return (
    <div>
      <PageHeader
        title="Abonnement"
        description="Gérez votre offre, vos paiements et vos limites d’utilisation."
        actions={
          status?.subscription.hasCustomer ? (
            <Button variant="outline" onClick={() => void portal()} loading={busy === 'portal'} icon={<ExternalLink size={15} />}>
              Portail Stripe
            </Button>
          ) : undefined
        }
      />

      {error ? <div className="mb-4"><Alert tone="error" onClose={() => setError('')}>{error}</Alert></div> : null}
      {notice ? <div className="mb-4"><Alert tone="success" onClose={() => setNotice('')}>{notice}</Alert></div> : null}
      {!stripeConfigured ? (
        <div className="mb-4">
          <Alert tone="info" title="Paiement Stripe non configuré">
            Renseignez STRIPE_SECRET_KEY et les identifiants de prix côté serveur pour activer les paiements réels. Les
            boutons d’abonnement resteront inactifs tant que la configuration est incomplète — aucun faux paiement n’est
            simulé.
          </Alert>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-soft">Offre actuelle</p>
          <div className="mt-2 flex items-center gap-2">
            <h3 className="text-2xl font-semibold text-ink">{planName}</h3>
            <Badge tone={currentPlan === 'free' ? 'neutral' : 'success'}>{status?.subscription.status ?? 'active'}</Badge>
          </div>
          {status?.subscription.currentPeriodEnd ? (
            <p className="mt-1 text-xs text-ink-soft">
              {status.subscription.cancelAtPeriodEnd ? 'Se termine le ' : 'Renouvellement le '}
              {dateLabel(status.subscription.currentPeriodEnd)}
            </p>
          ) : null}
          {status?.subscription.cancelAtPeriodEnd ? (
            <div className="mt-3">
              <Alert tone="warning">L’abonnement ne sera pas renouvelé.</Alert>
            </div>
          ) : null}

          <div className="mt-4 space-y-3">
            {usageRows.map((row) => {
              const unlimited = row.limit < 0;
              const ratio = unlimited ? 0 : Math.min(100, (row.used / Math.max(1, row.limit)) * 100);
              return (
                <div key={row.label}>
                  <div className="flex justify-between text-xs">
                    <span className="text-ink-soft">{row.label}</span>
                    <span className="font-medium text-ink">
                      {row.used}
                      {unlimited ? ' / ∞' : ` / ${row.limit}`}
                    </span>
                  </div>
                  {!unlimited ? <div className="mt-1"><Progress value={ratio} /></div> : null}
                </div>
              );
            })}
          </div>

          {currentPlan !== 'free' ? (
            <Button variant="ghost" className="mt-4 w-full" onClick={() => void cancel()} loading={busy === 'cancel'}>
              Annuler l’abonnement
            </Button>
          ) : null}
        </Card>

        <div className="grid gap-4 sm:grid-cols-2 lg:col-span-2">
          {plans
            .filter((plan) => plan.id !== 'free')
            .map((plan) => {
              const isCurrent = currentPlan === plan.id;
              const popular = plan.id === 'pro';
              return (
                <Card key={plan.id} className={popular ? 'ring-2 ring-emerald-flow' : undefined}>
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold uppercase tracking-wide text-ink-soft">{plan.name}</h3>
                    {popular ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-soft px-2 py-0.5 text-[10px] font-semibold text-night-900">
                        <Zap size={10} /> POPULAIRE
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-night-900 px-2 py-0.5 text-[10px] font-semibold text-white">
                        <Sparkles size={10} /> COMPLET
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-3xl font-semibold text-ink">
                    {money(plan.price)}
                    <span className="text-sm font-normal text-ink-soft"> /mois</span>
                  </p>
                  <p className="mt-1 text-xs text-ink-soft">{plan.tagline}</p>
                  <ul className="mt-3 space-y-1.5">
                    {(HIGHLIGHTS[plan.id] ?? []).map((item) => (
                      <li key={item} className="flex items-start gap-2 text-xs text-ink-soft">
                        <Check size={14} className="mt-0.5 shrink-0 text-emerald-600" />
                        {item}
                      </li>
                    ))}
                  </ul>
                  <Button
                    className="mt-4 w-full"
                    variant={isCurrent ? 'outline' : 'primary'}
                    disabled={isCurrent || !stripeConfigured}
                    loading={busy === plan.id || (busy === 'portal' && !isCurrent)}
                    onClick={() => void (subscribed ? portal() : checkout(plan.id as 'pro' | 'business'))}
                  >
                    {isCurrent ? 'Offre actuelle' : subscribed ? 'Changer via le portail' : `Choisir ${plan.name}`}
                  </Button>
                </Card>
              );
            })}
          {subscribed ? (
            <p className="text-[11px] leading-relaxed text-ink-soft sm:col-span-2">
              Votre abonnement est géré par Stripe : le changement d’offre et les moyens de paiement s’effectuent
              depuis le portail de facturation, sans créer de second abonnement.
            </p>
          ) : null}
        </div>
      </div>

      <Card className="mt-4" padded={false}>
        <div className="border-b border-line p-4">
          <CardTitle title="Historique des paiements d’abonnement" subtitle="Factures émises par Stripe" />
        </div>
        {invoices.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={<CreditCard size={22} />}
              title="Aucun paiement d’abonnement"
              description={stripeConfigured ? 'Vos factures Stripe apparaîtront ici.' : 'Stripe n’est pas encore configuré.'}
            />
          </div>
        ) : (
          <ul className="divide-y divide-line/60">
            {invoices.map((invoice) => (
              <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-ink">{invoice.number ?? invoice.id}</p>
                  <p className="text-[11px] text-ink-soft">
                    {invoice.created ? dateLabel(invoice.created) : '—'} · {invoice.status ?? '—'}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold text-ink">{money(invoice.amountPaid)}</span>
                  {invoice.hostedInvoiceUrl ? (
                    <a
                      href={invoice.hostedInvoiceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-medium text-emerald-700 hover:underline"
                    >
                      Voir
                    </a>
                  ) : null}
                  {invoice.invoicePdf ? (
                    <a href={invoice.invoicePdf} target="_blank" rel="noreferrer" className="text-xs font-medium text-emerald-700 hover:underline">
                      PDF
                    </a>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <p className="mt-4 text-center text-[11px] text-ink-soft">
        Fonctionnalités débloquées automatiquement selon l’abonnement réellement actif, vérifié côté serveur.
        {hasFeature('ai') ? ' PayFlow AI est actif sur votre offre.' : ''}
      </p>
    </div>
  );
}
