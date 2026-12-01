import type { ReactNode } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Shell } from './components/Shell';
import { useAuth } from './lib/auth';
import Landing from './pages/Landing';
import Pricing from './pages/Pricing';
import { ForgotPassword, Login, ResetPassword, Signup, VerifyEmail } from './pages/Auth';
import Dashboard from './pages/Dashboard';
import Invoices from './pages/Invoices';
import InvoiceEditor from './pages/InvoiceEditor';
import InvoiceDetail from './pages/InvoiceDetail';
import Clients from './pages/Clients';
import Expenses from './pages/Expenses';
import Payments from './pages/Payments';
import Analytics from './pages/Analytics';
import Assistant from './pages/Assistant';
import Automations from './pages/Automations';
import Billing from './pages/Billing';
import Settings from './pages/Settings';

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
  );
}
