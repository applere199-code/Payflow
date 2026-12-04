import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

/**
 * Mode hacker : easter egg clavier (t puis u) qui ouvre un aperçu local des offres
 * payantes. L'aperçu ne modifie jamais l'abonnement réel : les quotas et les
 * autorisations restent appliqués par le serveur. Le déblocage réel pour le
 * propriétaire se fait via la variable d'environnement PLAN_OVERRIDE.
 */

export type DemoPlan = 'pro' | 'business';

export interface DemoPreview {
  plan: DemoPlan;
  planName: string;
  price: string;
  limits: Record<string, number>;
  features: Record<string, boolean>;
}

const UNLIMITED = -1;
const STORAGE_KEY = 'payflow.hacker.plan';
const SEQUENCE_MS = 1200;

const PREMIUM_FEATURES = {
  pdf: true,
  csvExport: true,
  invoiceCustomization: true,
  emailSend: true,
  reminders: true,
  advancedCharts: true,
  reports: true,
  forecasting: true,
  ai: true,
  automation: true,
  notifications: true,
  multiUser: true,
  multiOrganization: true,
  roles: true,
  customizableDashboard: true,
  loginHistory: true,
  newLoginAlerts: true,
  advancedExpenses: true,
};

const PREVIEWS: Record<DemoPlan, DemoPreview> = {
  pro: {
    plan: 'pro',
    planName: 'PRO',
    price: '20,99 €/mois',
    limits: {
      maxInvoices: UNLIMITED,
      maxClients: UNLIMITED,
      maxExpenses: UNLIMITED,
      maxTransactions: UNLIMITED,
      maxPdfDownloads: UNLIMITED,
      maxInvoiceEdits: UNLIMITED,
      maxOrganizations: 1,
      maxUsers: 1,
      maxDevices: 3,
      maxSessions: 2,
      historyDays: 3650,
    },
    features: {
      ...PREMIUM_FEATURES,
      ai: false,
      multiUser: false,
      multiOrganization: false,
      roles: false,
      customizableDashboard: false,
    },
  },
  business: {
    plan: 'business',
    planName: 'BUSINESS MAX',
    price: '30,99 €/mois',
    limits: {
      maxInvoices: UNLIMITED,
      maxClients: UNLIMITED,
      maxExpenses: UNLIMITED,
      maxTransactions: UNLIMITED,
      maxPdfDownloads: UNLIMITED,
      maxInvoiceEdits: UNLIMITED,
      maxOrganizations: 5,
      maxUsers: 10,
      maxDevices: 10,
      maxSessions: 5,
      historyDays: 3650,
    },
    features: { ...PREMIUM_FEATURES },
  },
};

interface DemoContextValue {
  preview: DemoPreview | null;
  panelOpen: boolean;
  openPanel: () => void;
  closePanel: () => void;
  activate: (plan: DemoPlan) => void;
  exit: () => void;
}

const DemoContext = createContext<DemoContextValue | null>(null);

function readStored(): DemoPlan | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    return raw === 'pro' || raw === 'business' ? raw : null;
  } catch {
    return null;
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element || !element.tagName) return false;
  const tag = element.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || element.isContentEditable === true;
}

export function DemoProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<DemoPlan | null>(readStored);
  const [panelOpen, setPanelOpen] = useState(false);

  const activate = useCallback((plan: DemoPlan) => {
    setActive(plan);
    setPanelOpen(false);
    try {
      window.sessionStorage.setItem(STORAGE_KEY, plan);
    } catch {
      /* stockage indisponible : l'aperçu reste actif pour la session en cours */
    }
  }, []);

  const exit = useCallback(() => {
    setActive(null);
    setPanelOpen(false);
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      /* rien à nettoyer */
    }
  }, []);

  const openPanel = useCallback(() => setPanelOpen(true), []);
  const closePanel = useCallback(() => setPanelOpen(false), []);

  useEffect(() => {
    let lastT = 0;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      const key = event.key.toLowerCase();
      if (key === 'escape') {
        setPanelOpen(false);
        return;
      }
      if (key === 't') {
        lastT = Date.now();
        return;
      }
      if (key === 'u' && lastT > 0 && Date.now() - lastT <= SEQUENCE_MS) {
        lastT = 0;
        setPanelOpen((value) => !value);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const value = useMemo<DemoContextValue>(
    () => ({
      preview: active ? PREVIEWS[active] : null,
      panelOpen,
      openPanel,
      closePanel,
      activate,
      exit,
    }),
    [active, panelOpen, openPanel, closePanel, activate, exit],
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo(): DemoContextValue {
  const context = useContext(DemoContext);
  if (!context) throw new Error('useDemo doit être utilisé dans DemoProvider');
  return context;
}
