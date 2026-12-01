export type PlanId = 'free' | 'pro' | 'business';

export interface PlanLimits {
  id: PlanId;
  name: string;
  price: number;
  tagline: string;
  maxInvoices: number;
  maxClients: number;
  maxExpenses: number;
  maxTransactions: number;
  maxPdfDownloads: number;
  maxInvoiceEdits: number;
  maxOrganizations: number;
  maxUsers: number;
  maxDevices: number;
  maxSessions: number;
  historyDays: number;
  features: {
    pdf: boolean;
    csvExport: boolean;
    invoiceCustomization: boolean;
    emailSend: boolean;
    reminders: boolean;
    advancedCharts: boolean;
    reports: boolean;
    forecasting: boolean;
    ai: boolean;
    automation: boolean;
    notifications: boolean;
    multiUser: boolean;
    multiOrganization: boolean;
    roles: boolean;
    customizableDashboard: boolean;
    loginHistory: boolean;
    newLoginAlerts: boolean;
    advancedExpenses: boolean;
  };
}

const UNLIMITED = Number.POSITIVE_INFINITY;

export const PLANS: Record<PlanId, PlanLimits> = {
  free: {
    id: 'free',
    name: 'FREE',
    price: 0,
    tagline: 'Découverte — pour tester PayFlow sans engagement',
    maxInvoices: 1,
    maxClients: 1,
    maxExpenses: 1,
    maxTransactions: 3,
    maxPdfDownloads: 1,
    maxInvoiceEdits: 1,
    maxOrganizations: 1,
    maxUsers: 1,
    maxDevices: 1,
    maxSessions: 1,
    historyDays: 7,
    features: {
      pdf: true,
      csvExport: false,
      invoiceCustomization: false,
      emailSend: false,
      reminders: false,
      advancedCharts: false,
      reports: false,
      forecasting: false,
      ai: false,
      automation: false,
      notifications: false,
      multiUser: false,
      multiOrganization: false,
      roles: false,
      customizableDashboard: false,
      loginHistory: false,
      newLoginAlerts: false,
      advancedExpenses: false,
    },
  },
  pro: {
    id: 'pro',
    name: 'PRO',
    price: 20.99,
    tagline: 'Pour les freelances et petites structures actives',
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
    features: {
      pdf: true,
      csvExport: true,
      invoiceCustomization: true,
      emailSend: true,
      reminders: true,
      advancedCharts: true,
      reports: true,
      forecasting: true,
      ai: false,
      automation: true,
      notifications: true,
      multiUser: false,
      multiOrganization: false,
      roles: false,
      customizableDashboard: false,
      loginHistory: true,
      newLoginAlerts: true,
      advancedExpenses: true,
    },
  },
  business: {
    id: 'business',
    name: 'BUSINESS MAX',
    price: 30.99,
    tagline: 'Pour les agences et équipes qui veulent tout automatiser',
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
    features: {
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
    },
  },
};

export const PLAN_IDS: PlanId[] = ['free', 'pro', 'business'];

export function normalizePlan(value: unknown): PlanId {
  return value === 'pro' || value === 'business' ? value : 'free';
}

export function planLimits(plan: PlanId): PlanLimits {
  return PLANS[plan] ?? PLANS.free;
}

export type Metric =
  | 'invoices'
  | 'clients'
  | 'expenses'
  | 'transactions'
  | 'pdf_downloads'
  | 'invoice_edits';

export function metricLimit(plan: PlanId, metric: Metric): number {
  const limits = planLimits(plan);
  switch (metric) {
    case 'invoices':
      return limits.maxInvoices;
    case 'clients':
      return limits.maxClients;
    case 'expenses':
      return limits.maxExpenses;
    case 'transactions':
      return limits.maxTransactions;
    case 'pdf_downloads':
      return limits.maxPdfDownloads;
    case 'invoice_edits':
      return limits.maxInvoiceEdits;
    default:
      return UNLIMITED;
  }
}

export function formatLimit(value: number): string {
  return Number.isFinite(value) ? String(value) : '∞';
}

export type FeatureKey = keyof PlanLimits['features'];

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  pdf: 'Génération PDF',
  csvExport: 'Export CSV',
  invoiceCustomization: 'Personnalisation des factures',
  emailSend: 'Envoi d’e-mails',
  reminders: 'Relances automatiques par e-mail',
  advancedCharts: 'Graphiques financiers avancés',
  reports: 'Rapports financiers',
  forecasting: 'Prévisions de trésorerie',
  ai: 'Assistant financier IA',
  automation: 'Automatisations',
  notifications: 'Notifications',
  multiUser: 'Multi-utilisateurs',
  multiOrganization: 'Plusieurs entreprises',
  roles: 'Rôles et permissions',
  customizableDashboard: 'Tableau de bord personnalisable',
  loginHistory: 'Historique des connexions',
  newLoginAlerts: 'Alertes de nouvelles connexions',
  advancedExpenses: 'Gestion avancée des dépenses',
};

export interface ComparisonRow {
  label: string;
  free: string | boolean;
  pro: string | boolean;
  business: string | boolean;
}

export const COMPARISON: ComparisonRow[] = [
  { label: 'Factures créées (cumulées)', free: '1 au total', pro: 'Illimitées*', business: 'Illimitées*' },
  { label: 'Clients', free: '1', pro: 'Illimités', business: 'Illimités' },
  { label: 'Dépenses', free: '1 au total', pro: 'Illimitées*', business: 'Illimitées*' },
  { label: 'Transactions', free: '3 au total', pro: 'Illimitées*', business: 'Illimitées*' },
  { label: 'Téléchargements PDF', free: '1 au total', pro: true, business: true },
  { label: 'Modifications de facture', free: '1 au total', pro: true, business: true },
  { label: 'Numérotation automatique', free: true, pro: true, business: true },
  { label: 'Calcul des taxes', free: true, pro: true, business: true },
  { label: 'Export CSV', free: false, pro: true, business: true },
  { label: 'Personnalisation des factures', free: false, pro: true, business: true },
  { label: 'Envoi d’e-mails', free: false, pro: true, business: true },
  { label: 'Relances automatiques', free: false, pro: true, business: true },
  { label: 'Graphiques financiers avancés', free: false, pro: true, business: true },
  { label: 'Rapports financiers', free: false, pro: true, business: true },
  { label: 'Prévisions de trésorerie', free: false, pro: 'Classiques', business: 'Avancées par IA' },
  { label: 'Assistant financier IA', free: false, pro: false, business: true },
  { label: 'Détection des anomalies par IA', free: false, pro: false, business: true },
  { label: 'Suggestions de rentabilité', free: false, pro: false, business: true },
  { label: 'Génération intelligente de relances', free: false, pro: false, business: true },
  { label: 'Automatisations avancées', free: false, pro: true, business: true },
  { label: 'Rapports automatiques', free: false, pro: false, business: true },
  { label: 'Entreprises', free: '1', pro: '1', business: '5' },
  { label: 'Utilisateurs', free: '1', pro: '1', business: '10' },
  { label: 'Rôles et permissions', free: false, pro: false, business: true },
  { label: 'Tableau de bord personnalisable', free: false, pro: false, business: true },
  { label: 'Appareils autorisés', free: '1', pro: '3', business: '10' },
  { label: 'Sessions simultanées', free: '1', pro: '2', business: '5' },
  { label: 'Historique détaillé', free: '7 jours', pro: 'Complet', business: 'Complet' },
  { label: 'Historique des connexions', free: false, pro: true, business: true },
  { label: 'Alertes de nouvelles connexions', free: false, pro: true, business: true },
  { label: 'Support', free: 'Communautaire', pro: 'Prioritaire', business: 'VIP' },
];
