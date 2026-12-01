import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Lock, TrendingUp } from 'lucide-react';
import { PageHeader } from '../components/Shell';
import { Alert, Button, Card, CardTitle, EmptyState, Select, Spinner } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { money, percent } from '../lib/format';

type Period = '7d' | '30d' | '3m' | '6m' | '12m';

interface Stats {
  period: Period;
  range: { from: string; to: string };
  months: { month: string; revenue: number; collected: number; expenses: number; invoices: number }[];
  topClients: { id: string; name: string; invoiced: number; collected: number; invoices: number }[];
  expensesByCategory: { category: string; total: number }[];
  aging: { label: string; amount: number }[];
  statusBreakdown: { status: string; count: number; total: number }[];
  periodSummary: {
    revenue: number;
    collected: number;
    expenses: number;
    margin: number;
    collectionRate: number;
    averageInvoice: number;
  };
  forecast: { averageMonthlyRevenue: number; projectedNextMonth: number; method: string };
}

const COLORS = ['#10251F', '#57D6A0', '#2E8B6B', '#8FD9BC', '#3F5D53', '#B7E5D2', '#1D4238', '#6FAF96', '#0A1714', '#D7EDE4', '#8A9B95', '#C9D6D1'];

const STATUS_LABELS: Record<string, string> = {
  draft: 'Brouillon',
  sent: 'Envoyée',
  paid: 'Payée',
  overdue: 'En retard',
  canceled: 'Annulée',
  pending: 'En attente',
};

export default function Analytics() {
  const { hasFeature, planName } = useAuth();
  const [period, setPeriod] = useState<Period>('12m');
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api<Stats>(`/api/dashboard/stats?period=${period}`);
      setStats(result);
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    if (hasFeature('advancedCharts')) void load();
  }, [hasFeature, load]);

  if (!hasFeature('advancedCharts')) {
    return (
      <div>
        <PageHeader title="Statistiques" description="Analyses financières avancées." />
        <Card>
          <div className="mx-auto max-w-lg py-6 text-center">
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-soft text-night-900">
              <Lock size={22} />
            </span>
            <h3 className="text-lg font-semibold text-ink">Graphiques avancés réservés aux offres payantes</h3>
            <p className="mt-1 text-sm text-ink-soft">
              L’offre {planName} n’inclut pas les rapports financiers avancés. Passez à PRO pour débloquer les analyses
              mensuelles, le vieillissement des créances et les prévisions.
            </p>
            <Link to="/app/abonnement" className="mt-4 inline-block">
              <Button>Voir les offres</Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Statistiques"
        description="Rapports financiers calculés sur vos factures, paiements et dépenses."
        actions={
          <Select value={period} onChange={(event) => setPeriod(event.target.value as Period)} className="w-40">
            <option value="7d">7 jours</option>
            <option value="30d">30 jours</option>
            <option value="3m">3 mois</option>
            <option value="6m">6 mois</option>
            <option value="12m">12 mois</option>
          </Select>
        }
      />

      {error ? <div className="mb-4"><Alert tone="error" onClose={() => setError('')}>{error}</Alert></div> : null}
      {loading || !stats ? <Spinner label="Calcul des statistiques…" /> : null}

      {stats ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'CA facturé', value: money(stats.periodSummary.revenue) },
              { label: 'Encaissé', value: money(stats.periodSummary.collected) },
              { label: 'Dépenses', value: money(stats.periodSummary.expenses) },
              { label: 'Marge', value: money(stats.periodSummary.margin) },
            ].map((item) => (
              <Card key={item.label}>
                <p className="text-xs font-medium uppercase tracking-wide text-ink-soft">{item.label}</p>
                <p className="mt-1 text-xl font-semibold text-ink">{item.value}</p>
              </Card>
            ))}
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardTitle
                title="Évolution mensuelle"
                subtitle={`Du ${stats.range.from} au ${stats.range.to}`}
              />
              <div className="mt-4 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={stats.months}>
                    <defs>
                      <linearGradient id="rev" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#57D6A0" stopOpacity={0.5} />
                        <stop offset="100%" stopColor="#57D6A0" stopOpacity={0.03} />
                      </linearGradient>
                      <linearGradient id="exp" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#202A35" stopOpacity={0.25} />
                        <stop offset="100%" stopColor="#202A35" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E4E9E7" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#5B6B78' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#5B6B78' }} axisLine={false} tickLine={false} width={56} />
                    <Tooltip
                      formatter={(value: unknown, name: unknown) =>
                        [
                          money(Number(value)),
                          name === 'revenue' ? 'CA facturé' : name === 'collected' ? 'Encaissé' : 'Dépenses',
                        ] as [string, string]
                      }
                      contentStyle={{ borderRadius: 12, border: '1px solid #E4E9E7', fontSize: 12 }}
                    />
                    <Legend formatter={(value) => (value === 'revenue' ? 'CA facturé' : value === 'collected' ? 'Encaissé' : 'Dépenses')} />
                    <Area type="monotone" dataKey="revenue" stroke="#2E8B6B" fill="url(#rev)" strokeWidth={2} />
                    <Area type="monotone" dataKey="expenses" stroke="#202A35" fill="url(#exp)" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card>
              <CardTitle title="Taux d’encaissement" subtitle="Sur la période sélectionnée" />
              <div className="mt-4 flex flex-col items-center">
                <div className="relative flex h-36 w-36 items-center justify-center">
                  <svg viewBox="0 0 36 36" className="h-36 w-36 -rotate-90">
                    <circle cx="18" cy="18" r="15.5" fill="none" stroke="#F5F7F6" strokeWidth="4" />
                    <circle
                      cx="18"
                      cy="18"
                      r="15.5"
                      fill="none"
                      stroke="#57D6A0"
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeDasharray={`${Math.min(100, stats.periodSummary.collectionRate) * 0.974} 100`}
                    />
                  </svg>
                  <div className="absolute text-center">
                    <p className="text-xl font-semibold text-ink">{percent(stats.periodSummary.collectionRate)}</p>
                    <p className="text-[11px] text-ink-soft">encaissé</p>
                  </div>
                </div>
                <div className="mt-4 w-full space-y-2 text-xs">
                  <div className="flex justify-between text-ink-soft">
                    <span>Facture moyenne</span>
                    <span className="font-semibold text-ink">{money(stats.periodSummary.averageInvoice)}</span>
                  </div>
                  <div className="flex justify-between text-ink-soft">
                    <span>Prévision mois prochain</span>
                    <span className="font-semibold text-ink">{money(stats.forecast.projectedNextMonth)}</span>
                  </div>
                </div>
                <p className="mt-3 text-[11px] leading-relaxed text-ink-soft">{stats.forecast.method}</p>
              </div>
            </Card>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <Card>
              <CardTitle title="Dépenses par catégorie" subtitle="Répartition toutes périodes" />
              {stats.expensesByCategory.length === 0 ? (
                <EmptyState icon={<TrendingUp size={22} />} title="Aucune dépense" description="Enregistrez des dépenses pour voir la répartition." />
              ) : (
                <div className="mt-3 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={stats.expensesByCategory}
                        dataKey="total"
                        nameKey="category"
                        innerRadius={48}
                        outerRadius={82}
                        paddingAngle={2}
                      >
                        {stats.expensesByCategory.map((entry, index) => (
                          <Cell key={entry.category} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value: unknown) => money(Number(value))} contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                      <Legend formatter={(value) => <span className="text-xs text-ink-soft">{value}</span>} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card>
              <CardTitle title="Créances par ancienneté" subtitle="Encours des factures non réglées" />
              <div className="mt-3 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.aging}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E4E9E7" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#5B6B78' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: '#5B6B78' }} axisLine={false} tickLine={false} width={56} />
                    <Tooltip formatter={(value: unknown) => money(Number(value))} contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                    <Bar dataKey="amount" fill="#57D6A0" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <Card padded={false}>
              <div className="border-b border-line p-4">
                <CardTitle title="Meilleurs clients" subtitle="Par chiffre d’affaires facturé" />
              </div>
              {stats.topClients.length === 0 ? (
                <div className="p-4">
                  <EmptyState icon={<TrendingUp size={22} />} title="Aucun client facturé" description="Créez une facture pour alimenter ce classement." />
                </div>
              ) : (
                <ul className="divide-y divide-line/60">
                  {stats.topClients.map((client, index) => (
                    <li key={client.id} className="flex items-center justify-between gap-3 px-4 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-mist text-xs font-semibold text-ink">
                          {index + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink">{client.name}</p>
                          <p className="text-[11px] text-ink-soft">{client.invoices} facture(s)</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold text-ink">{money(client.invoiced)}</p>
                        <p className="text-[11px] text-ink-soft">{money(client.collected)} encaissés</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card padded={false}>
              <div className="border-b border-line p-4">
                <CardTitle title="Répartition par statut" subtitle="Toutes factures confondues" />
              </div>
              <ul className="divide-y divide-line/60">
                {stats.statusBreakdown.map((row) => (
                  <li key={row.status} className="flex items-center justify-between px-4 py-3">
                    <span className="text-sm text-ink">{STATUS_LABELS[row.status] ?? row.status}</span>
                    <span className="text-sm text-ink-soft">
                      {row.count} · <span className="font-semibold text-ink">{money(row.total)}</span>
                    </span>
                  </li>
                ))}
                {stats.statusBreakdown.length === 0 ? (
                  <li className="px-4 py-6 text-center text-sm text-ink-soft">Aucune facture enregistrée.</li>
                ) : null}
              </ul>
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}
