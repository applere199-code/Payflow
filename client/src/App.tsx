import { Suspense, lazy, type ReactNode } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Shell } from './components/Shell';
import { HackerMode } from './components/HackerMode';
import { useAuth } from './lib/auth';

// Pages publiques et application chargées à la demande : le bundle initial reste léger.
const Landing = lazy(() => import('./pages/Landing'));
const Pricing = lazy(() => import('./pages/Pricing'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Invoices = lazy(() => import('./pages/Invoices'));
const InvoiceEditor = lazy(() => import('./pages/InvoiceEditor'));
const InvoiceDetail = lazy(() => import('./pages/InvoiceDetail'));
const Clients = lazy(() => import('./pages/Clients'));
const Expenses = lazy(() => import('./pages/Expenses'));
const Payments = lazy(() => import('./pages/Payments'));
const Analytics = lazy(() => import('./pages/Analytics'));
const Assistant = lazy(() => import('./pages/Assistant'));
const Automations = lazy(() => import('./pages/Automations'));
const Billing = lazy(() => import('./pages/Billing'));
const Settings = lazy(() => import('./pages/Settings'));

const Login = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Login })));
const Signup = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Signup })));
const ForgotPassword = lazy(() => import('./pages/Auth').then((m) => ({ default: m.ForgotPassword })));
const ResetPassword = lazy(() => import('./pages/Auth').then((m) => ({ default: m.ResetPassword })));
const VerifyEmail = lazy(() => import('./pages/Auth').then((m) => ({ default: m.VerifyEmail })));

function BootScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-night-900 text-white">
      <div className="flex flex-col items-center gap-3">
        <span className="h-10 w-10 animate-spin rounded-full border-2 border-white/20 border-t-emerald-flow" />
        <p className="text-xs tracking-wide text-white/60 uppercase">PayFlow</p>
      </div>
    </div>
  );
}

function Protected({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  const location = useLocation();
  if (loading) return <BootScreen />;
  if (!session) return <Navigate to="/connexion" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Suspense fallback={<BootScreen />}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/tarifs" element={<Pricing />} />
        <Route path="/connexion" element={<Login />} />
        <Route path="/inscription" element={<Signup />} />
        <Route path="/mot-de-passe-oublie" element={<ForgotPassword />} />
        <Route path="/reinitialiser" element={<ResetPassword />} />
        <Route path="/verifier-email" element={<VerifyEmail />} />
        <Route
          path="/app"
          element={
            <Protected>
              <Shell>
                <Outlet />
              </Shell>
            </Protected>
          }
        >
          <Route index element={<Dashboard />} />
          <Route path="factures" element={<Invoices />} />
          <Route path="factures/nouvelle" element={<InvoiceEditor />} />
          <Route path="factures/:id" element={<InvoiceDetail />} />
          <Route path="clients" element={<Clients />} />
          <Route path="depenses" element={<Expenses />} />
          <Route path="paiements" element={<Payments />} />
          <Route path="statistiques" element={<Analytics />} />
          <Route path="ai" element={<Assistant />} />
          <Route path="automatisations" element={<Automations />} />
          <Route path="abonnement" element={<Billing />} />
          <Route path="parametres" element={<Settings />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <HackerMode />
    </Suspense>
  );
}
