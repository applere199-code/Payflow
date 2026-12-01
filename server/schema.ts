/**
 * Schéma PayFlow — compatible PostgreSQL (Supabase) et SQLite embarqué.
 * Conventions communes aux deux moteurs : identifiants TEXT (uuid), horodatages TEXT ISO 8601,
 * booléens INTEGER 0/1, montants REAL arrondis au centime côté serveur.
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  avatar_url TEXT,
  email_verified INTEGER NOT NULL DEFAULT 0,
  verification_token_hash TEXT,
  verification_expires_at TEXT,
  reset_token_hash TEXT,
  reset_expires_at TEXT,
  locale TEXT NOT NULL DEFAULT 'fr',
  last_login_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  legal_name TEXT,
  siret TEXT,
  vat_number TEXT,
  address_line1 TEXT,
  address_line2 TEXT,
  postal_code TEXT,
  city TEXT,
  country TEXT NOT NULL DEFAULT 'France',
  email TEXT,
  phone TEXT,
  logo_url TEXT,
  invoice_prefix TEXT NOT NULL DEFAULT 'PF',
  next_invoice_number INTEGER NOT NULL DEFAULT 1,
  default_tax_rate REAL NOT NULL DEFAULT 20,
  default_currency TEXT NOT NULL DEFAULT 'EUR',
  default_payment_terms INTEGER NOT NULL DEFAULT 30,
  iban TEXT,
  bic TEXT,
  legal_mentions TEXT,
  vat_exempt INTEGER NOT NULL DEFAULT 0,
  owner_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS memberships (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'owner',
  created_at TEXT NOT NULL,
  UNIQUE (org_id, user_id)
);

CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT,
  company TEXT,
  siret TEXT,
  vat_number TEXT,
  address_line1 TEXT,
  address_line2 TEXT,
  postal_code TEXT,
  city TEXT,
  country TEXT NOT NULL DEFAULT 'France',
  phone TEXT,
  notes TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  number TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  doc_type TEXT NOT NULL DEFAULT 'invoice',
  issue_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'EUR',
  subtotal REAL NOT NULL DEFAULT 0,
  tax_total REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL DEFAULT 0,
  amount_paid REAL NOT NULL DEFAULT 0,
  notes TEXT,
  terms TEXT,
  tax_note TEXT,
  edit_count INTEGER NOT NULL DEFAULT 0,
  reminder_level INTEGER NOT NULL DEFAULT 0,
  created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
  sent_at TEXT,
  paid_at TEXT,
  canceled_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (org_id, number)
);

CREATE TABLE IF NOT EXISTS invoice_items (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  quantity REAL NOT NULL DEFAULT 1,
  unit_price REAL NOT NULL DEFAULT 0,
  tax_rate REAL NOT NULL DEFAULT 20,
  line_total REAL NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL,
  amount REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'EUR',
  method TEXT NOT NULL DEFAULT 'transfer',
  status TEXT NOT NULL DEFAULT 'pending',
  paid_at TEXT,
  reference TEXT,
  notes TEXT,
  confirmed_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  vendor TEXT,
  description TEXT,
  amount REAL NOT NULL,
  tax_amount REAL NOT NULL DEFAULT 0,
  expense_date TEXT NOT NULL,
  receipt_path TEXT,
  receipt_name TEXT,
  receipt_mime TEXT,
  created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
  plan TEXT NOT NULL DEFAULT 'free',
  status TEXT NOT NULL DEFAULT 'active',
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  current_period_end TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reminders (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  level INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'draft',
  subject TEXT,
  message TEXT,
  sent_at TEXT,
  error TEXT,
  created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_insights (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  prompt_summary TEXT,
  content TEXT NOT NULL,
  model TEXT,
  created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY,
  org_id TEXT REFERENCES organizations(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  metadata TEXT,
  ip TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  device_id TEXT NOT NULL,
  device_name TEXT,
  device_type TEXT,
  browser TEXT,
  os TEXT,
  ip TEXT,
  user_agent TEXT,
  last_seen_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  revoked_at TEXT,
  revoke_reason TEXT
);

CREATE TABLE IF NOT EXISTS usage_limits (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  metric TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  UNIQUE (org_id, metric)
);

CREATE INDEX IF NOT EXISTS idx_memberships_user ON memberships (user_id);
CREATE INDEX IF NOT EXISTS idx_clients_org ON clients (org_id);
CREATE INDEX IF NOT EXISTS idx_invoices_org ON invoices (org_id);
CREATE INDEX IF NOT EXISTS idx_invoices_client ON invoices (client_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices (org_id, status);
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice ON invoice_items (invoice_id);
CREATE INDEX IF NOT EXISTS idx_payments_org ON payments (org_id);
CREATE INDEX IF NOT EXISTS idx_payments_invoice ON payments (invoice_id);
CREATE INDEX IF NOT EXISTS idx_expenses_org ON expenses (org_id);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses (org_id, expense_date);
CREATE INDEX IF NOT EXISTS idx_reminders_org ON reminders (org_id);
CREATE INDEX IF NOT EXISTS idx_reminders_invoice ON reminders (invoice_id);
CREATE INDEX IF NOT EXISTS idx_ai_insights_org ON ai_insights (org_id);
CREATE INDEX IF NOT EXISTS idx_activity_org ON activity_logs (org_id, created_at);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_device ON user_sessions (user_id, device_id);
CREATE INDEX IF NOT EXISTS idx_usage_org ON usage_limits (org_id);
`;

/**
 * Politiques Row Level Security pour Supabase (PostgreSQL uniquement).
 * Le serveur applique déjà le cloisonnement par organisation ; ces politiques
 * protègent l'accès direct via l'API Supabase (anon / authenticated keys).
 */
export const RLS_SQL = `
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_insights ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_limits ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION pf_is_member(org uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM memberships m
    WHERE m.org_id = org AND m.user_id = auth.uid()::text
  );
$$;

DROP POLICY IF EXISTS pf_profiles_self ON profiles;
CREATE POLICY pf_profiles_self ON profiles
  USING (id = auth.uid()::text) WITH CHECK (id = auth.uid()::text);

DROP POLICY IF EXISTS pf_org_member ON organizations;
CREATE POLICY pf_org_member ON organizations
  USING (pf_is_member(id)) WITH CHECK (pf_is_member(id));

DROP POLICY IF EXISTS pf_memberships_member ON memberships;
CREATE POLICY pf_memberships_member ON memberships
  USING (pf_is_member(org_id)) WITH CHECK (pf_is_member(org_id));

DROP POLICY IF EXISTS pf_clients_org ON clients;
CREATE POLICY pf_clients_org ON clients
  USING (pf_is_member(org_id)) WITH CHECK (pf_is_member(org_id));

DROP POLICY IF EXISTS pf_invoices_org ON invoices;
CREATE POLICY pf_invoices_org ON invoices
  USING (pf_is_member(org_id)) WITH CHECK (pf_is_member(org_id));

DROP POLICY IF EXISTS pf_invoice_items_org ON invoice_items;
CREATE POLICY pf_invoice_items_org ON invoice_items
  USING (EXISTS (SELECT 1 FROM invoices i WHERE i.id = invoice_id AND pf_is_member(i.org_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM invoices i WHERE i.id = invoice_id AND pf_is_member(i.org_id)));

DROP POLICY IF EXISTS pf_payments_org ON payments;
CREATE POLICY pf_payments_org ON payments
  USING (pf_is_member(org_id)) WITH CHECK (pf_is_member(org_id));

DROP POLICY IF EXISTS pf_expenses_org ON expenses;
CREATE POLICY pf_expenses_org ON expenses
  USING (pf_is_member(org_id)) WITH CHECK (pf_is_member(org_id));

DROP POLICY IF EXISTS pf_subscriptions_org ON subscriptions;
CREATE POLICY pf_subscriptions_org ON subscriptions
  USING (pf_is_member(org_id)) WITH CHECK (pf_is_member(org_id));

DROP POLICY IF EXISTS pf_reminders_org ON reminders;
CREATE POLICY pf_reminders_org ON reminders
  USING (pf_is_member(org_id)) WITH CHECK (pf_is_member(org_id));

DROP POLICY IF EXISTS pf_ai_org ON ai_insights;
CREATE POLICY pf_ai_org ON ai_insights
  USING (pf_is_member(org_id)) WITH CHECK (pf_is_member(org_id));

DROP POLICY IF EXISTS pf_activity_org ON activity_logs;
CREATE POLICY pf_activity_org ON activity_logs
  USING (pf_is_member(org_id)) WITH CHECK (pf_is_member(org_id));

DROP POLICY IF EXISTS pf_sessions_self ON user_sessions;
CREATE POLICY pf_sessions_self ON user_sessions
  USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

DROP POLICY IF EXISTS pf_usage_org ON usage_limits;
CREATE POLICY pf_usage_org ON usage_limits
  USING (pf_is_member(org_id)) WITH CHECK (pf_is_member(org_id));
`;
