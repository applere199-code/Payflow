import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Building2,
  CreditCard,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  Settings,
  Sparkles,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useDemo } from '../lib/demo';
import { initials } from '../lib/format';

const NAV = [
  { to: '/app', label: 'Tableau de bord', icon: LayoutDashboard, end: true },
  { to: '/app/factures', label: 'Factures', icon: FileText },
  { to: '/app/clients', label: 'Clients', icon: Users },
  { to: '/app/depenses', label: 'Dépenses', icon: Receipt },
  { to: '/app/paiements', label: 'Paiements', icon: Wallet },
  { to: '/app/statistiques', label: 'Statistiques', icon: BarChart3 },
  { to: '/app/ai', label: 'PayFlow AI', icon: Sparkles },
  { to: '/app/automatisations', label: 'Automatisations', icon: Zap },
  { to: '/app/abonnement', label: 'Abonnement', icon: CreditCard },
  { to: '/app/parametres', label: 'Paramètres', icon: Settings },
];

const PLAN_BADGE: Record<string, string> = {
  free: 'bg-white/10 text-white/70',
  pro: 'bg-emerald-flow text-night-900',
  business: 'bg-white text-night-900',
};

export function Shell({ children }: { children: ReactNode }) {
  const { session, logout } = useAuth();
  const demo = useDemo();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  if (!session) return null;

  const onLogout = async () => {
    await logout();
    navigate('/connexion', { replace: true });
  };

  return (
    <div className="min-h-screen bg-mist lg:flex">
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[264px] transform bg-night-900 text-white transition-transform duration-300 lg:static lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between px-5 py-5">
            <Link to="/app" className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-flow text-night-900">
                <svg viewBox="0 0 32 32" className="h-5 w-5" fill="currentColor" aria-hidden>
                  <path d="M8 24V8h9a5 5 0 0 1 0 10h-4v6z" />
                </svg>
              </span>
              <span>
                <span className="block text-sm font-semibold tracking-tight">PayFlow</span>
                <span className="block text-[10px] tracking-wide text-white/45 uppercase">Finance OS</span>
              </span>
            </Link>
            <button className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 lg:hidden" onClick={() => setOpen(false)}>
              <X size={18} />
            </button>
          </div>

          <nav className="pf-scroll flex-1 space-y-1 overflow-y-auto px-3 pb-4">
            {NAV.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium transition ${
                      isActive
                        ? 'bg-white/10 text-white shadow-[inset_2px_0_0_0_var(--color-emerald-flow)]'
                        : 'text-white/60 hover:bg-white/5 hover:text-white'
                    }`
                  }
                >
                  <Icon size={17} className="shrink-0" />
                  {item.label}
                </NavLink>
              );
            })}
          </nav>

          <div className="border-t border-white/10 p-3">
            <div className="rounded-xl bg-white/5 p-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] tracking-wide text-white/50 uppercase">Abonnement</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${PLAN_BADGE[session.plan]}`}>
                  {session.planName}
                  {demo.preview ? ' · démo' : ''}
                </span>
              </div>
              <Link
                to="/app/abonnement"
                className="mt-2 block text-xs font-medium text-emerald-flow hover:underline"
              >
                Gérer mon abonnement →
              </Link>
            </div>
            <div className="mt-3 flex items-center gap-2.5 px-1">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-flow/20 text-[11px] font-bold text-emerald-flow">
                {initials(session.user.fullName)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold">{session.user.fullName}</p>
                <p className="truncate text-[10px] text-white/45">{session.org.name}</p>
              </div>
              <button
                onClick={onLogout}
                title="Se déconnecter"
                className="rounded-lg p-1.5 text-white/50 hover:bg-white/10 hover:text-white"
              >
                <LogOut size={16} />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {open ? (
        <div className="fixed inset-0 z-30 bg-night-950/40 lg:hidden" onClick={() => setOpen(false)} aria-hidden />
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line bg-mist/85 px-4 py-3 backdrop-blur lg:hidden">
          <button onClick={() => setOpen(true)} className="rounded-lg bg-white p-2 ring-1 ring-line">
            <Menu size={18} />
          </button>
          <span className="text-sm font-semibold">PayFlow</span>
          <span className="ml-auto flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-ink-soft ring-1 ring-line">
            <Building2 size={12} />
            {session.org.name}
          </span>
        </header>
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {demo.preview ? (
            <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-emerald-flow/40 bg-night-900 px-3.5 py-2.5 text-[12px] text-white">
              <span className="rounded bg-emerald-flow px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wide text-night-900">
                MODE HACKER
              </span>
              <span className="min-w-0 flex-1">
                Aperçu <strong>{demo.preview.planName}</strong> ({demo.preview.price}) — démo locale, aucune
                facturation. Les quotas et autorisations du serveur restent appliqués.
              </span>
              <button
                onClick={demo.openPanel}
                className="rounded-lg border border-white/20 px-2 py-1 text-[11px] font-semibold hover:bg-white/10"
              >
                Changer
              </button>
              <button
                onClick={demo.exit}
                className="rounded-lg bg-emerald-flow px-2 py-1 text-[11px] font-bold text-night-900 hover:brightness-105"
              >
                Quitter
              </button>
            </div>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-sm text-ink-soft">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
