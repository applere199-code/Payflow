import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  CircleDollarSign,
  Clock,
  FileText,
  Plus,
  Receipt,
  RefreshCw,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { PageHeader } from '../components/Shell';
import { Alert, Button, Card, CardTitle, EmptyState, Progress, Spinner, Tabs } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { compactMoney, dateLabel, money, relativeTime } from '../lib/format';

const PERIODS = [
  { id: '7d', label: '7 jours' },
  { id: '30d', label: '30 jours' },
  { id: '3m', label: '3 mois' },
  { id: '6m', label: '6 mois' },
  { id: '12m', label: '12 mois' },
] as const;

type Period = (typeof PERIODS)[number]['id'];

interface Kpis {
  revenueHt: number;
  revenueTtc: number;
  collected: number;
  unpaid: number;
  pending: number;
  overdue: number;
  expenses: number;
  forecastBalance: number;
  invoiceCount: number;
  paidCount: number;
  draftCount: number;
  overdueCount: number;
}

interface DashboardData {
  kpis: Kpis;
  series: { period: string; revenue: number; collected: number; expenses: number }[];
  transactions: {
    id: string;
    type: string;
    label: string;
    amount: number;
    status: string;
    date: string;
  }[];
  activity: { id: string; action: string; description: string; createdAt: string }[];
  period: Period;
}

function Kpi({
  label,
  value,
  hint,
  icon,
  trend,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: React.ReactNode;
  trend?: number;
}) {
  return (
    <div className="pf-card p-4 sm:p-5">
      <div className="flex items-start justify-between">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-soft text-night-800">{icon}</span>
        {typeof trend === 'number' && Number.isFinite(trend) ? (
          <span
            className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
              trend >= 0 ? 'bg-emerald-soft text-night-800' : 'bg-rose-50 text-rose-600'
            }`}
          >
            {trend >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
            {Math.abs(trend).toFixed(1)} %
          </span>
        ) : null}
      </div>
      <p className="mt-3 text-[11px] tracking-wide text-ink-soft uppercase">{label}</p>
      <p className="mt-0.5 text-xl font-semibold tracking-tight text-ink sm:text-2xl">{value}</p>
      {hint ? <p className="mt-1 text-[11px] text-ink-soft">{hint}</p> : null}
    </div>
  );
}

export default function Dashboard() {
  const { session, hasFeature } = useAuth();
  const [period, setPeriod] = useState<Period>('30d');
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api<DashboardData>(`/api/dashboard?period=${period}`);
      setData(result);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    void load();
  }, [load]);

  const kpis = data?.kpis;
  const series = useMemo(
    () => (data?.series ?? []).map((point) => ({ ...point, label: point.period })),
    [data?.series],
  );

  const collectionRate = kpis && kpis.revenueTtc > 0 ? (kpis.collected / kpis.revenueTtc) * 100 : 0;

  return (
    <div>
      <PageHeader
        title={`Bonjour ${session?.user.fullName.split(' ')[0] ?? ''}`}
        description="Vue d’ensemble de votre trésorerie, calculée depuis vos factures, paiements et dépenses réels."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void load()} icon={<RefreshCw size={14} />}>
              Actualiser
            </Button>
            <Link
              to="/app/factures/nouvelle"
              className="inline-flex items-center gap-2 rounded-xl bg-night-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-night-800"
            >
              <Plus size={15} /> Nouvelle facture
            </Link>
          </>
        }
      />

      <div className="mb-5">
        <Tabs tabs={PERIODS.map((item) => ({ id: item.id, label: item.label }))} active={period} onChange={setPeriod} />
      </div>

      {error ? (
        <div className="mb-4">
          <Alert tone="error" title="Chargement impossible">{error}</Alert>
        </div>
      ) : null}

      {loading && !data ? (
        <Spinner label="Calcul de vos indicateurs…" />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi
              label="Chiffre d’affaires HT"
              value={money(kpis?.revenueHt)}
              hint={`${kpis?.invoiceCount ?? 0} facture(s) sur la période`}
              icon={<CircleDollarSign size={18} />}
            />
            <Kpi
              label="Revenus encaissés"
              value={money(kpis?.collected)}
              hint={`Taux d’encaissement ${collectionRate.toFixed(1)} %`}
              icon={<Banknote size={18} />}
            />
            <Kpi
              label="Factures impayées"
              value={money(kpis?.unpaid)}
              hint={`${kpis?.overdueCount ?? 0} en retard · ${kpis?.pending ?? 0} en attente`}
              icon={<Clock size={18} />}
            />
            <Kpi
              label="Dépenses"
              value={money(kpis?.expenses)}
              hint="Dépenses enregistrées sur la période"
              icon={<Receipt size={18} />}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi
              label="Solde prévisionnel"
              value={money(kpis?.forecastBalance)}
              hint="Encaissements attendus moins dépenses"
              icon={<Wallet size={18} />}
            />
            <Kpi label="Factures payées" value={String(kpis?.paidCount ?? 0)} icon={<FileText size={18} />} />
            <Kpi label="Brouillons" value={String(kpis?.draftCount ?? 0)} icon={<FileText size={18} />} />
            <Kpi
              label="En attente"
              value={money(kpis?.pending)}
              hint="Paiements déclarés non confirmés"
              icon={<TrendingUp size={18} />}
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
            <Card>
              <CardTitle
                title="Revenus et encaissements"
                subtitle={hasFeature('advancedCharts') ? 'Évolution sur la période sélectionnée' : 'Graphique simplifié du plan FREE'}
              />
              {series.length === 0 ? (
                <EmptyState
                  icon={<TrendingUp size={22} />}
                  title="Aucune donnée sur la période"
                  description="Créez une facture pour voir apparaître votre courbe de revenus."
                  action={
                    <Link to="/app/factures/nouvelle" className="text-xs font-semibold text-night-900 hover:underline">
                      Créer une facture
                    </Link>
                  }
                />
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={series} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                      <defs>
                        <linearGradient id="revenue" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#57D6A0" stopOpacity={0.45} />
                          <stop offset="100%" stopColor="#57D6A0" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="collected" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#10251F" stopOpacity={0.22} />
                          <stop offset="100%" stopColor="#10251F" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E4E9E7" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5B6B78' }} axisLine={false} tickLine={false} />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#5B6B78' }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(value) => compactMoney(Number(value))}
                        width={62}
                      />
                      <Tooltip
                        formatter={(value: unknown) => money(Number(value))}
                        contentStyle={{ borderRadius: 12, border: '1px solid #E4E9E7', fontSize: 12 }}
                      />
                      <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                      <Area
                        type="monotone"
                        dataKey="revenue"
                        name="Facturé"
                        stroke="#57D6A0"
                        strokeWidth={2}
                        fill="url(#revenue)"
                      />
                      <Area
                        type="monotone"
                        dataKey="collected"
                        name="Encaissé"
                        stroke="#10251F"
                        strokeWidth={2}
                        fill="url(#collected)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card>
              <CardTitle title="Dépenses" subtitle="Répartition mensuelle" />
              {series.length === 0 ? (
                <EmptyState icon={<Receipt size={20} />} title="Aucune dépense" description="Ajoutez vos dépenses pour suivre votre marge réelle." />
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={series} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E4E9E7" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5B6B78' }} axisLine={false} tickLine={false} />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#5B6B78' }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(value) => compactMoney(Number(value))}
                        width={62}
                      />
                      <Tooltip
                        formatter={(value: unknown) => money(Number(value))}
                        contentStyle={{ borderRadius: 12, border: '1px solid #E4E9E7', fontSize: 12 }}
                      />
                      <Bar dataKey="expenses" name="Dépenses" fill="#10251F" radius={[6, 6, 0, 0]} maxBarSize={38} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <Card>
              <CardTitle
                title="Dernières transactions"
                subtitle="Paiements enregistrés"
                action={
                  <Link to="/app/paiements" className="text-xs font-semibold text-night-900 hover:underline">
                    Tout voir
                  </Link>
                }
              />
              {(data?.transactions ?? []).length === 0 ? (
                <EmptyState icon={<Wallet size={20} />} title="Aucune transaction" description="Les paiements confirmés apparaîtront ici." />
              ) : (
                <ul className="divide-y divide-line">
                  {(data?.transactions ?? []).slice(0, 6).map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-ink">{item.label}</p>
                        <p className="text-[11px] text-ink-soft">{dateLabel(item.date)}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-[13px] font-semibold text-ink">{money(item.amount)}</p>
                        <p className="text-[11px] text-ink-soft capitalize">{item.status}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card>
              <CardTitle title="Activité récente" subtitle="Journal des actions importantes" />
              {(data?.activity ?? []).length === 0 ? (
                <EmptyState icon={<Clock size={20} />} title="Aucune activité" description="Vos actions seront journalisées ici." />
              ) : (
                <ul className="space-y-3">
                  {(data?.activity ?? []).slice(0, 6).map((item) => (
                    <li key={item.id} className="flex gap-2.5">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-flow" />
                      <div>
                        <p className="text-[13px] text-ink">{item.description}</p>
                        <p className="text-[11px] text-ink-soft">{relativeTime(item.createdAt)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          {session ? (
            <Card>
              <CardTitle title="Utilisation de votre plan" subtitle={`${session.planName} — quotas contrôlés côté serveur`} />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Progress label="Factures" used={session.usage?.invoices ?? 0} limit={session.limits?.maxInvoices ?? -1} />
                <Progress label="Clients" used={session.usage?.clients ?? 0} limit={session.limits?.maxClients ?? -1} />
                <Progress label="Dépenses" used={session.usage?.expenses ?? 0} limit={session.limits?.maxExpenses ?? -1} />
                <Progress label="Paiements" used={session.usage?.payments ?? 0} limit={session.limits?.maxPayments ?? -1} />
              </div>
              {session.plan === 'free' ? (
                <div className="mt-4">
                  <Alert tone="info">
                    Le plan FREE est limité à vie. Passez à PRO pour des factures illimitées et les relances automatiques.{' '}
                    <Link to="/app/abonnement" className="font-semibold underline">
                      Voir les offres
                    </Link>
                  </Alert>
                </div>
              ) : null}
            </Card>
          ) : null}
        </div>
      )}
    </div>
  );
}
