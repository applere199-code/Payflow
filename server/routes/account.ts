import { Router } from 'express';
import { z } from 'zod';
import { hashPassword, requireAuth, verifyPassword, SESSION_COOKIE, sha256 } from '../auth.js';
import { addDays, isoDate, nowIso, uid } from '../db.js';
import { ApiError, asyncHandler, parseBody } from '../http.js';
import { logActivity } from '../log.js';
import { serializeLimits, sessionPayload } from '../present.js';
import { usageMap } from '../auth.js';

const router = Router();
router.use(requireAuth);

router.patch(
  '/me',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const body = parseBody(
      z.object({
        fullName: z.string().trim().min(2, 'Nom trop court').max(120).optional(),
        locale: z.enum(['fr', 'en']).optional(),
      }),
      req.body,
    );
    if (body.fullName) {
      await auth.db.run(`UPDATE profiles SET full_name = ?, updated_at = ? WHERE id = ?`, [
        body.fullName,
        nowIso(),
        auth.user.id,
      ]);
    }
    if (body.locale) {
      await auth.db.run(`UPDATE profiles SET locale = ?, updated_at = ? WHERE id = ?`, [
        body.locale,
        nowIso(),
        auth.user.id,
      ]);
    }
    await logActivity(auth.db, { orgId: auth.org.id, userId: auth.user.id, action: 'profile.updated', req });
    res.json({ ok: true });
  }),
);

router.post(
  '/me/password',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const body = parseBody(
      z.object({
        currentPassword: z.string().min(1, 'Mot de passe actuel requis'),
        newPassword: z.string().min(8, 'Le nouveau mot de passe doit contenir au moins 8 caractères').max(200),
      }),
      req.body,
    );
    const user = await auth.db.get<any>(`SELECT password_hash FROM profiles WHERE id = ?`, [auth.user.id]);
    if (!user || !verifyPassword(body.currentPassword, user.password_hash)) {
      throw new ApiError(401, 'invalid_password', 'Mot de passe actuel incorrect.');
    }
    await auth.db.run(`UPDATE profiles SET password_hash = ?, updated_at = ? WHERE id = ?`, [
      hashPassword(body.newPassword),
      nowIso(),
      auth.user.id,
    ]);
    const current = (req.cookies ?? {})[SESSION_COOKIE] as string | undefined;
    if (current) {
      await auth.db.run(
        `UPDATE user_sessions SET revoked_at = ?, revoke_reason = ? WHERE user_id = ? AND id <> ? AND revoked_at IS NULL`,
        [nowIso(), 'password_change', auth.user.id, auth.sessionId],
      );
    }
    await logActivity(auth.db, { orgId: auth.org.id, userId: auth.user.id, action: 'auth.password_changed', req });
    res.json({ ok: true, message: 'Mot de passe mis à jour. Les autres sessions ont été déconnectées.' });
  }),
);

router.get(
  '/sessions',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const rows = await auth.db.all<any>(
      `SELECT id, device_id, device_name, device_type, browser, os, ip, last_seen_at, created_at, revoked_at, revoke_reason
         FROM user_sessions WHERE user_id = ? ORDER BY last_seen_at DESC`,
      [auth.user.id],
    );
    const active = rows.filter((row) => !row.revoked_at);
    const devices = new Map<string, { deviceId: string; name: string; type: string; browser: string; os: string; sessions: any[] }>();
    for (const row of active) {
      const key = row.device_id;
      if (!devices.has(key)) {
        devices.set(key, {
          deviceId: key,
          name: row.device_name || 'Appareil inconnu',
          type: row.device_type || 'desktop',
          browser: row.browser || '—',
          os: row.os || '—',
          sessions: [],
        });
      }
      devices.get(key)!.sessions.push({
        id: row.id,
        ip: row.ip,
        lastSeenAt: row.last_seen_at,
        createdAt: row.created_at,
        current: row.id === auth.sessionId,
      });
    }
    const showHistory = auth.limits.features.loginHistory;
    res.json({
      devices: [...devices.values()].map((device) => ({
        ...device,
        current: device.sessions.some((session) => session.current),
      })),
      limits: { maxDevices: serializeLimits(auth.limits).maxDevices, maxSessions: serializeLimits(auth.limits).maxSessions },
      history: showHistory
        ? rows
            .filter((row) => row.revoked_at)
            .slice(0, 20)
            .map((row) => ({
              id: row.id,
              deviceName: row.device_name,
              ip: row.ip,
              createdAt: row.created_at,
              revokedAt: row.revoked_at,
              reason: row.revoke_reason,
            }))
        : [],
      historyAvailable: showHistory,
    });
  }),
);

router.delete(
  '/sessions/:id',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const session = await auth.db.get<any>(`SELECT id FROM user_sessions WHERE id = ? AND user_id = ?`, [
      req.params.id,
      auth.user.id,
    ]);
    if (!session) throw new ApiError(404, 'not_found', 'Session introuvable.');
    await auth.db.run(`UPDATE user_sessions SET revoked_at = ?, revoke_reason = ? WHERE id = ?`, [
      nowIso(),
      'revoked_by_user',
      session.id,
    ]);
    await logActivity(auth.db, {
      orgId: auth.org.id,
      userId: auth.user.id,
      action: 'session.revoked',
      entityType: 'session',
      entityId: session.id,
      req,
    });
    res.json({ ok: true, message: 'Appareil déconnecté.' });
  }),
);

router.delete(
  '/sessions',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const changed = await auth.db.run(
      `UPDATE user_sessions SET revoked_at = ?, revoke_reason = ? WHERE user_id = ? AND id <> ? AND revoked_at IS NULL`,
      [nowIso(), 'revoked_all', auth.user.id, auth.sessionId],
    );
    await logActivity(auth.db, {
      orgId: auth.org.id,
      userId: auth.user.id,
      action: 'session.revoked_all',
      metadata: { count: changed },
      req,
    });
    res.json({ ok: true, message: 'Tous les autres appareils ont été déconnectés.', count: changed });
  }),
);

router.get(
  '/activity',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const cutoff = Number.isFinite(auth.limits.historyDays)
      ? `${isoDate(addDays(new Date(), -auth.limits.historyDays))}T00:00:00.000Z`
      : '1970-01-01T00:00:00.000Z';
    const rows = await auth.db.all<any>(
      `SELECT id, action, entity_type, entity_id, metadata, created_at FROM activity_logs
        WHERE org_id = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 100`,
      [auth.org.id, cutoff],
    );
    res.json({
      activity: rows.map((row) => ({
        id: row.id,
        action: row.action,
        entityType: row.entity_type,
        entityId: row.entity_id,
        metadata: row.metadata ? JSON.parse(row.metadata) : null,
        createdAt: row.created_at,
      })),
      limitedToDays: Number.isFinite(auth.limits.historyDays) ? auth.limits.historyDays : null,
    });
  }),
);

router.patch(
  '/organization',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    if (auth.role !== 'owner' && auth.role !== 'admin') {
      throw new ApiError(403, 'forbidden', 'Seul le propriétaire peut modifier l’entreprise.');
    }
    const body = parseBody(
      z.object({
        name: z.string().trim().min(2, 'Nom trop court').max(160).optional(),
        legalName: z.string().trim().max(160).optional().nullable(),
        siret: z.string().trim().max(20).optional().nullable(),
        vatNumber: z.string().trim().max(30).optional().nullable(),
        addressLine1: z.string().trim().max(160).optional().nullable(),
        addressLine2: z.string().trim().max(160).optional().nullable(),
        postalCode: z.string().trim().max(20).optional().nullable(),
        city: z.string().trim().max(80).optional().nullable(),
        country: z.string().trim().max(80).optional().nullable(),
        email: z.string().trim().max(200).optional().nullable(),
        phone: z.string().trim().max(40).optional().nullable(),
        invoicePrefix: z.string().trim().max(10).optional(),
        defaultTaxRate: z.coerce.number().min(0).max(100).optional(),
        defaultPaymentTerms: z.coerce.number().min(0).max(365).optional(),
        iban: z.string().trim().max(40).optional().nullable(),
        bic: z.string().trim().max(20).optional().nullable(),
        legalMentions: z.string().trim().max(600).optional().nullable(),
        vatExempt: z.boolean().optional(),
      }),
      req.body,
    );
    const mapping: Record<string, string> = {
      name: 'name',
      legalName: 'legal_name',
      siret: 'siret',
      vatNumber: 'vat_number',
      addressLine1: 'address_line1',
      addressLine2: 'address_line2',
      postalCode: 'postal_code',
      city: 'city',
      country: 'country',
      email: 'email',
      phone: 'phone',
      invoicePrefix: 'invoice_prefix',
      defaultTaxRate: 'default_tax_rate',
      defaultPaymentTerms: 'default_payment_terms',
      iban: 'iban',
      bic: 'bic',
      legalMentions: 'legal_mentions',
      vatExempt: 'vat_exempt',
    };
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [key, column] of Object.entries(mapping)) {
      const value = (body as any)[key];
      if (value !== undefined) {
        sets.push(`${column} = ?`);
        params.push(key === 'vatExempt' ? (value ? 1 : 0) : value);
      }
    }
    if (!sets.length) throw new ApiError(400, 'empty_update', 'Aucune modification fournie.');
    sets.push('updated_at = ?');
    params.push(nowIso(), auth.org.id);
    await auth.db.run(`UPDATE organizations SET ${sets.join(', ')} WHERE id = ?`, params);
    await logActivity(auth.db, { orgId: auth.org.id, userId: auth.user.id, action: 'organization.updated', req });
    res.json({ ok: true });
  }),
);

router.post(
  '/organization/switch',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const body = parseBody(z.object({ orgId: z.string().min(1) }), req.body);
    const membership = await auth.db.get<any>(
      `SELECT org_id FROM memberships WHERE org_id = ? AND user_id = ?`,
      [body.orgId, auth.user.id],
    );
    if (!membership) throw new ApiError(403, 'forbidden', 'Vous n’êtes pas membre de cette entreprise.');
    res.cookie('pf_org', body.orgId, { httpOnly: true, sameSite: 'lax', path: '/' });
    res.json({ ok: true });
  }),
);

router.post(
  '/organization',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const body = parseBody(
      z.object({ name: z.string().trim().min(2, 'Nom trop court').max(160) }),
      req.body,
    );
    const count = await auth.db.get<{ count: number }>(
      `SELECT COUNT(*) AS count FROM memberships WHERE user_id = ?`,
      [auth.user.id],
    );
    const current = Number(count?.count ?? 0);
    if (current >= auth.limits.maxOrganizations) {
      throw new ApiError(
        402,
        'quota_exceeded',
        `Votre abonnement ${auth.limits.name} autorise ${auth.limits.maxOrganizations} entreprise(s). Passez à BUSINESS MAX pour en gérer plusieurs.`,
        { metric: 'organizations', limit: auth.limits.maxOrganizations, used: current },
      );
    }
    const orgId = uid();
    const now = nowIso();
    await auth.db.run(
      `INSERT INTO organizations (id, name, legal_name, country, email, invoice_prefix, next_invoice_number,
        default_tax_rate, default_currency, default_payment_terms, owner_id, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [orgId, body.name, body.name, 'France', auth.user.email, 'PF', 1, 20, 'EUR', 30, auth.user.id, now, now],
    );
    await auth.db.run(`INSERT INTO memberships (id, org_id, user_id, role, created_at) VALUES (?,?,?,?,?)`, [
      uid(),
      orgId,
      auth.user.id,
      'owner',
      now,
    ]);
    await auth.db.run(
      `INSERT INTO subscriptions (id, org_id, plan, status, cancel_at_period_end, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?)`,
      [uid(), orgId, 'free', 'active', 0, now, now],
    );
    for (const metric of ['invoices', 'clients', 'expenses', 'transactions', 'pdf_downloads', 'invoice_edits']) {
      await auth.db.run(`INSERT INTO usage_limits (id, org_id, metric, used, updated_at) VALUES (?,?,?,?,?)`, [
        uid(),
        orgId,
        metric,
        0,
        now,
      ]);
    }
    await logActivity(auth.db, {
      orgId,
      userId: auth.user.id,
      action: 'organization.created',
      entityType: 'organization',
      entityId: orgId,
      req,
    });
    res.status(201).json({ id: orgId });
  }),
);

router.get(
  '/usage',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    res.json({
      plan: auth.plan,
      limits: serializeLimits(auth.limits),
      usage: await usageMap(auth.db, auth.org.id),
    });
  }),
);

router.get(
  '/state',
  asyncHandler(async (req, res) => {
    res.json(await sessionPayload(req.auth!));
  }),
);

export default router;
