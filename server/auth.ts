import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from './config.js';
import { getDb, nowIso, uid, type Db } from './db.js';
import { ApiError, clientIp } from './http.js';
import {
  metricLimit,
  normalizePlan,
  planLimits,
  type FeatureKey,
  type Metric,
  type PlanId,
  type PlanLimits,
} from './plans.js';

export const SESSION_COOKIE = 'pf_session';
export const DEVICE_COOKIE = 'pf_device';
export const ORG_COOKIE = 'pf_org';
const SESSION_TTL_DAYS = 30;

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  email_verified: number;
  locale: string;
  created_at: string;
  last_login_at: string | null;
}

export interface Organization {
  id: string;
  name: string;
  legal_name: string | null;
  siret: string | null;
  vat_number: string | null;
  address_line1: string | null;
  address_line2: string | null;
  postal_code: string | null;
  city: string | null;
  country: string;
  email: string | null;
  phone: string | null;
  invoice_prefix: string;
  next_invoice_number: number;
  default_tax_rate: number;
  default_currency: string;
  default_payment_terms: number;
  iban: string | null;
  bic: string | null;
  legal_mentions: string | null;
  vat_exempt: number;
  owner_id: string;
}

export interface AuthContext {
  db: Db;
  user: Profile;
  org: Organization;
  organizations: Array<{ id: string; name: string; role: string }>;
  role: string;
  plan: PlanId;
  limits: PlanLimits;
  subscription: {
    plan: string;
    status: string;
    current_period_end: string | null;
    cancel_at_period_end: number;
    stripe_customer_id: string | null;
  };
  sessionId: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Mots de passe                                                       */
/* ------------------------------------------------------------------ */

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const [scheme, n, saltHex, hashHex] = stored.split('$');
    if (scheme !== 'scrypt') return false;
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(hashHex, 'hex');
    const derived = crypto.scryptSync(password, salt, expected.length, {
      N: Number(n),
      r: 8,
      p: 1,
    });
    return crypto.timingSafeEqual(expected, derived);
  } catch {
    return false;
  }
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/* ------------------------------------------------------------------ */
/* Appareils et sessions                                               */
/* ------------------------------------------------------------------ */

export interface DeviceInfo {
  deviceId: string;
  name: string;
  type: 'desktop' | 'mobile' | 'tablet';
  browser: string;
  os: string;
}

export function parseUserAgent(ua: string): { browser: string; os: string; type: DeviceInfo['type'] } {
  const value = ua || '';
  let browser = 'Navigateur inconnu';
  if (/Edg\//.test(value)) browser = 'Microsoft Edge';
  else if (/OPR\/|Opera/.test(value)) browser = 'Opera';
  else if (/Chrome\//.test(value)) browser = 'Google Chrome';
  else if (/Firefox\//.test(value)) browser = 'Mozilla Firefox';
  else if (/Safari\//.test(value)) browser = 'Safari';

  let os = 'Système inconnu';
  if (/Windows NT 10/.test(value)) os = 'Windows 10/11';
  else if (/Windows/.test(value)) os = 'Windows';
  else if (/Mac OS X/.test(value)) os = 'macOS';
  else if (/Android/.test(value)) os = 'Android';
  else if (/iPhone|iPad|iPod/.test(value)) os = 'iOS';
  else if (/Linux/.test(value)) os = 'Linux';

  const type: DeviceInfo['type'] = /iPad|Tablet/.test(value)
    ? 'tablet'
    : /Mobile|Android|iPhone/.test(value)
      ? 'mobile'
      : 'desktop';

  return { browser, os, type };
}

export function deviceFromRequest(req: Request): DeviceInfo {
  const cookies = (req.cookies ?? {}) as Record<string, string>;
  let deviceId = cookies[DEVICE_COOKIE];
  if (!deviceId || deviceId.length < 10) deviceId = randomToken(12);
  const { browser, os, type } = parseUserAgent(req.headers['user-agent'] ?? '');
  return { deviceId, name: `${os} · ${browser}`, type, browser, os };
}

function cookieOptions(req: Request, maxAgeMs: number) {
  const secure = req.protocol === 'https' || req.headers['x-forwarded-proto'] === 'https';
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure,
    path: '/',
    maxAge: maxAgeMs,
  };
}

export async function primaryPlanForUser(db: Db, userId: string): Promise<PlanId> {
  const row = await db.get<{ plan: string; status: string }>(
    `SELECT s.plan, s.status FROM subscriptions s
       JOIN memberships m ON m.org_id = s.org_id
      WHERE m.user_id = ?
      ORDER BY CASE s.plan WHEN 'business' THEN 3 WHEN 'pro' THEN 2 ELSE 1 END DESC, m.created_at ASC
      LIMIT 1`,
    [userId],
  );
  if (!row) return 'free';
  if (row.status !== 'active' && row.status !== 'trialing') return 'free';
  return normalizePlan(row.plan);
}

/**
 * Crée une session serveur et applique les limites d'appareils / sessions du plan.
 * Les dépassements révoquent les sessions les plus anciennes (jamais la nouvelle).
 */
export async function createSession(
  db: Db,
  userId: string,
  req: Request,
  res: Response,
): Promise<{ token: string; sessionId: string; revokedSessions: number }> {
  const device = deviceFromRequest(req);
  const token = randomToken(32);
  const sessionId = uid();
  const now = nowIso();
  const ip = clientIp(req);
  const ua = String(req.headers['user-agent'] ?? '').slice(0, 400);

  await db.run(
    `INSERT INTO user_sessions
      (id, user_id, token_hash, device_id, device_name, device_type, browser, os, ip, user_agent, last_seen_at, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    [sessionId, userId, sha256(token), device.deviceId, device.name, device.type, device.browser, device.os, ip, ua, now, now],
  );

  const plan = await primaryPlanForUser(db, userId);
  const limits = planLimits(plan);
  let revoked = 0;

  const active = await db.all<{ id: string; device_id: string; created_at: string }>(
    `SELECT id, device_id, created_at FROM user_sessions
      WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at ASC`,
    [userId],
  );

  const overSessions = active.length - limits.maxSessions;
  if (overSessions > 0) {
    const victims = active.filter((s) => s.id !== sessionId).slice(0, overSessions);
    for (const victim of victims) {
      await db.run(`UPDATE user_sessions SET revoked_at = ?, revoke_reason = ? WHERE id = ?`, [
        now,
        'session_limit',
        victim.id,
      ]);
      revoked += 1;
    }
  }

  const devices = new Map<string, string[]>();
  for (const row of active) {
    const list = devices.get(row.device_id) ?? [];
    list.push(row.id);
    devices.set(row.device_id, list);
  }
  const distinctDevices = [...devices.keys()];
  if (distinctDevices.length > limits.maxDevices) {
    const excess = distinctDevices.length - limits.maxDevices;
    const ordered = distinctDevices.filter((d) => d !== device.deviceId).slice(0, excess);
    for (const deviceId of ordered) {
      for (const id of devices.get(deviceId) ?? []) {
        if (id === sessionId) continue;
        await db.run(`UPDATE user_sessions SET revoked_at = ?, revoke_reason = ? WHERE id = ?`, [
          now,
          'device_limit',
          id,
        ]);
        revoked += 1;
      }
    }
  }

  res.cookie(SESSION_COOKIE, token, cookieOptions(req, SESSION_TTL_DAYS * 24 * 3600 * 1000));
  res.cookie(DEVICE_COOKIE, device.deviceId, cookieOptions(req, 365 * 24 * 3600 * 1000));
  return { token, sessionId, revokedSessions: revoked };
}

export function clearSessionCookie(req: Request, res: Response): void {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.clearCookie(ORG_COOKIE, { path: '/' });
}

/* ------------------------------------------------------------------ */
/* Contexte de requête                                                 */
/* ------------------------------------------------------------------ */

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const db = await getDb();
    const token = (req.cookies ?? {})[SESSION_COOKIE] as string | undefined;
    if (!token) throw new ApiError(401, 'unauthenticated', 'Connexion requise.');

    const session = await db.get<{
      id: string;
      user_id: string;
      last_seen_at: string;
      revoked_at: string | null;
    }>(`SELECT id, user_id, last_seen_at, revoked_at FROM user_sessions WHERE token_hash = ?`, [
      sha256(token),
    ]);

    if (!session || session.revoked_at) {
      clearSessionCookie(req, _res);
      throw new ApiError(401, 'session_invalid', 'Session expirée ou déconnectée. Reconnectez-vous.');
    }

    const ageMs = Date.now() - new Date(session.last_seen_at).getTime();
    if (ageMs > SESSION_TTL_DAYS * 24 * 3600 * 1000) {
      await db.run(`UPDATE user_sessions SET revoked_at = ?, revoke_reason = ? WHERE id = ?`, [
        nowIso(),
        'expired',
        session.id,
      ]);
      clearSessionCookie(req, _res);
      throw new ApiError(401, 'session_expired', 'Session expirée. Reconnectez-vous.');
    }

    const user = await db.get<Profile>(
      `SELECT id, email, full_name, avatar_url, email_verified, locale, created_at, last_login_at
         FROM profiles WHERE id = ?`,
      [session.user_id],
    );
    if (!user) throw new ApiError(401, 'unauthenticated', 'Compte introuvable.');

    const memberships = await db.all<{ id: string; name: string; role: string; created_at: string }>(
      `SELECT o.id, o.name, m.role, m.created_at FROM memberships m
         JOIN organizations o ON o.id = m.org_id
        WHERE m.user_id = ? ORDER BY m.created_at ASC`,
      [user.id],
    );
    if (!memberships.length) throw new ApiError(403, 'no_organization', 'Aucune entreprise associée à ce compte.');

    const requestedOrg = (req.cookies ?? {})[ORG_COOKIE] as string | undefined;
    const selected = memberships.find((m) => m.id === requestedOrg) ?? memberships[0];

    const org = await db.get<Organization>(`SELECT * FROM organizations WHERE id = ?`, [selected.id]);
    if (!org) throw new ApiError(403, 'no_organization', 'Entreprise introuvable.');

    const subscription = (await db.get<AuthContext['subscription']>(
      `SELECT plan, status, current_period_end, cancel_at_period_end, stripe_customer_id
         FROM subscriptions WHERE org_id = ?`,
      [org.id],
    )) ?? {
      plan: 'free',
      status: 'active',
      current_period_end: null,
      cancel_at_period_end: 0,
      stripe_customer_id: null,
    };

    const activePlan: PlanId =
      subscription.status === 'active' || subscription.status === 'trialing'
        ? normalizePlan(subscription.plan)
        : 'free';

    // Déblocage propriétaire (PLAN_OVERRIDE) : prioritaire sur l'abonnement Stripe.
    const overridePlan: PlanId | null =
      config.planOverride === 'pro' || config.planOverride === 'business'
        ? (config.planOverride as PlanId)
        : null;
    const effectivePlan: PlanId = overridePlan ?? activePlan;

    if (Date.now() - new Date(session.last_seen_at).getTime() > 5 * 60 * 1000) {
      await db.run(`UPDATE user_sessions SET last_seen_at = ? WHERE id = ?`, [nowIso(), session.id]);
    }

    req.auth = {
      db,
      user,
      org,
      organizations: memberships,
      role: selected.role,
      plan: effectivePlan,
      limits: planLimits(effectivePlan),
      subscription,
      sessionId: session.id,
    };
    next();
  } catch (error) {
    next(error);
  }
}

export function requireRole(...roles: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const auth = req.auth;
    if (!auth) return next(new ApiError(401, 'unauthenticated', 'Connexion requise.'));
    if (!roles.includes(auth.role) && auth.role !== 'owner') {
      return next(new ApiError(403, 'forbidden', 'Votre rôle ne permet pas cette action.'));
    }
    next();
  };
}

export function assertFeature(auth: AuthContext, key: FeatureKey): void {
  if (!auth.limits.features[key]) {
    const needed = key === 'ai' ? 'BUSINESS MAX' : 'PRO';
    throw new ApiError(
      403,
      'upgrade_required',
      `Cette fonctionnalité nécessite l’abonnement ${needed}.`,
      { feature: key, plan: auth.plan, required: needed },
    );
  }
}

export async function usageMap(db: Db, orgId: string): Promise<Record<string, number>> {
  const rows = await db.all<{ metric: string; used: number }>(
    `SELECT metric, used FROM usage_limits WHERE org_id = ?`,
    [orgId],
  );
  const map: Record<string, number> = {};
  for (const row of rows) map[row.metric] = Number(row.used);
  return map;
}

export async function checkQuota(auth: AuthContext, metric: Metric, amount = 1): Promise<void> {
  const limit = metricLimit(auth.plan, metric);
  if (!Number.isFinite(limit)) return;
  const usage = await usageMap(auth.db, auth.org.id);
  const used = usage[metric] ?? 0;
  if (used + amount > limit) {
    const labels: Record<Metric, string> = {
      invoices: 'facture créée',
      clients: 'client',
      expenses: 'dépense créée',
      transactions: 'transaction',
      pdf_downloads: 'téléchargement PDF',
      invoice_edits: 'modification de facture',
    };
    throw new ApiError(
      402,
      'quota_exceeded',
      `Limite de l’abonnement ${auth.limits.name} atteinte : ${limit} ${labels[metric]}${limit > 1 ? 's' : ''} au total. Vos données existantes sont conservées — passez à PRO pour continuer.`,
      { metric, limit, used, plan: auth.plan },
    );
  }
}

export async function bumpUsage(auth: AuthContext, metric: Metric, amount = 1): Promise<void> {
  const now = nowIso();
  const existing = await auth.db.get<{ used: number }>(
    `SELECT used FROM usage_limits WHERE org_id = ? AND metric = ?`,
    [auth.org.id, metric],
  );
  if (existing) {
    await auth.db.run(`UPDATE usage_limits SET used = used + ?, updated_at = ? WHERE org_id = ? AND metric = ?`, [
      amount,
      now,
      auth.org.id,
      metric,
    ]);
  } else {
    await auth.db.run(
      `INSERT INTO usage_limits (id, org_id, metric, used, updated_at) VALUES (?,?,?,?,?)`,
      [uid(), auth.org.id, metric, amount, now],
    );
  }
}
