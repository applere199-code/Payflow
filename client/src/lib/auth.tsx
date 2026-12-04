import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, ApiError } from './api';
import { useDemo } from './demo';

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  emailVerified: boolean;
  locale: string;
  createdAt: string;
  lastLoginAt: string | null;
  role: string;
}

export interface SessionOrg {
  id: string;
  name: string;
  legalName: string | null;
  siret: string | null;
  vatNumber: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  postalCode: string | null;
  city: string | null;
  country: string;
  email: string | null;
  phone: string | null;
  invoicePrefix: string;
  nextInvoiceNumber: number;
  defaultTaxRate: number;
  defaultCurrency: string;
  defaultPaymentTerms: number;
  iban: string | null;
  bic: string | null;
  legalMentions: string | null;
  vatExempt: boolean;
}

export type PlanId = 'free' | 'pro' | 'business';

export interface Session {
  user: SessionUser;
  org: SessionOrg;
  organizations: { id: string; name: string; role: string }[];
  plan: PlanId;
  planName: string;
  limits: Record<string, number>;
  features: Record<string, boolean>;
  usage: Record<string, number>;
  subscription: {
    plan: string;
    status: string;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    hasCustomer: boolean;
  };
  capabilities: { email: boolean; stripe: boolean; ai: boolean; database: string };
}

interface AuthContextValue {
  session: Session | null;
  loading: boolean;
  planName: string;
  refresh: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  signup: (input: { fullName: string; email: string; password: string; orgName: string }) => Promise<{
    verificationLink?: string;
    emailSent: boolean;
    message: string;
  }>;
  logout: () => Promise<void>;
  hasFeature: (key: string) => boolean;
  remaining: (metric: string) => number;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const demo = useDemo();

  const refresh = useCallback(async () => {
    try {
      const data = await api<Session>('/api/account/state');
      setSession(data);
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        setSession(null);
      } else {
        setSession(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(
    async (email: string, password: string) => {
      await api('/api/auth/login', { body: { email, password } });
      await refresh();
    },
    [refresh],
  );

  const signup = useCallback(
    async (input: { fullName: string; email: string; password: string; orgName: string }) => {
      const result = await api<{ emailSent: boolean; message: string; verificationLink?: string }>(
        '/api/auth/signup',
        { body: input },
      );
      await login(input.email, input.password);
      return result;
    },
    [login],
  );

  const logout = useCallback(async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } finally {
      setSession(null);
    }
  }, []);

  // Aperçu « mode hacker » : le plan affiché peut être premium sans toucher à l'abonnement réel.
  const viewSession = useMemo<Session | null>(() => {
    if (!session || !demo.preview) return session;
    return {
      ...session,
      plan: demo.preview.plan,
      planName: demo.preview.planName,
      limits: demo.preview.limits,
      features: demo.preview.features,
    };
  }, [session, demo.preview]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session: viewSession,
      loading,
      planName: viewSession?.planName ?? 'FREE',
      refresh,
      login,
      signup,
      logout,
      hasFeature: (key: string) => Boolean(viewSession?.features?.[key]),
      remaining: (metric: string) => {
        if (!viewSession) return 0;
        const limit = viewSession.limits[`max${metric[0].toUpperCase()}${metric.slice(1)}` as string];
        const used = viewSession.usage?.[metric] ?? 0;
        if (typeof limit !== 'number' || limit < 0) return Number.POSITIVE_INFINITY;
        return Math.max(0, limit - used);
      },
    }),
    [viewSession, loading, refresh, login, signup, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth doit être utilisé dans AuthProvider');
  return context;
}
