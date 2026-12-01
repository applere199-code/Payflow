import { Router } from 'express';
import { z } from 'zod';
import { capabilities } from '../config.js';
import { nowIso, uid, type Db } from '../db.js';
import {
  bumpUsage,
  clearSessionCookie,
  createSession,
  hashPassword,
  randomToken,
  requireAuth,
  sha256,
  verifyPassword,
  SESSION_COOKIE,
} from '../auth.js';
import { ApiError, asyncHandler, clientIp, parseBody } from '../http.js';
import { logActivity } from '../log.js';
import { resetEmail, sendMail, verificationEmail } from '../mailer.js';
import { baseUrl, sessionPayload } from '../present.js';
import { rateLimit } from 'express-rate-limit';

const router = Router();

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .max(200)
  .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, 'Adresse e-mail invalide');

const passwordField = z
  .string()
  .min(8, 'Le mot de passe doit contenir au moins 8 caractères')
  .max(200, 'Mot de passe trop long');

const authLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'rate_limited', message: 'Trop de tentatives. Réessayez dans quelques minutes.' } },
});

const USAGE_METRICS = ['invoices', 'clients', 'expenses', 'transactions', 'pdf_downloads', 'invoice_edits'];

async function provisionAccount(
  db: Db,
  input: { email: string; password: string; fullName: string; orgName: string },
): Promise<{ userId: string; orgId: string }> {
  const now = nowIso();
  const userId = uid();
  const orgId = uid();
  await db.run(
    `INSERT INTO profiles (id, email, password_hash, full_name, email_verified, locale, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?)`,
    [userId, input.email, hashPassword(input.password), input.fullName, 0, 'fr', now, now],
  );
  await db.run(
    `INSERT INTO organizations
      (id, name, legal_name, country, email, invoice_prefix, next_invoice_number, default_tax_rate,
       default_currency, default_payment_terms, owner_id, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [orgId, input.orgName, input.orgName, 'France', input.email, 'PF', 1, 20, 'EUR', 30, userId, now, now],
  );
  await db.run(`INSERT INTO memberships (id, org_id, user_id, role, created_at) VALUES (?,?,?,?,?)`, [
    uid(),
    orgId,
    userId,
    'owner',
    now,
  ]);
  await db.run(
    `INSERT INTO subscriptions (id, org_id, plan, status, cancel_at_period_end, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?)`,
    [uid(), orgId, 'free', 'active', 0, now, now],
  );
  for (const metric of USAGE_METRICS) {
    await db.run(`INSERT INTO usage_limits (id, org_id, metric, used, updated_at) VALUES (?,?,?,?,?)`, [
      uid(),
      orgId,
      metric,
      0,
      now,
    ]);
  }
  return { userId, orgId };
}

/* ------------------------------- Inscription ------------------------------ */
router.post(
  '/signup',
  authLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        email: emailField,
        password: passwordField,
        fullName: z.string().trim().min(2, 'Indiquez votre nom complet').max(120),
        orgName: z.string().trim().min(2, 'Indiquez le nom de votre entreprise').max(120),
      }),
      req.body,
    );
    const { getDb } = await import('../db.js');
    const db = await getDb();

    const existing = await db.get(`SELECT id FROM profiles WHERE email = ?`, [body.email]);
    if (existing) {
      throw new ApiError(409, 'email_taken', 'Un compte existe déjà avec cette adresse e-mail.');
    }

    const { userId, orgId } = await provisionAccount(db, body);
    const token = randomToken(32);
    await db.run(
      `UPDATE profiles SET verification_token_hash = ?, verification_expires_at = ? WHERE id = ?`,
      [sha256(token), new Date(Date.now() + 24 * 3600 * 1000).toISOString(), userId],
    );

    await createSession(db, userId, req, res);

    const link = `${baseUrl(req)}/verify-email?token=${token}`;
    let emailSent = false;
    if (capabilities.email) {
      const mail = verificationEmail(link);
      const result = await sendMail({ to: body.email, ...mail });
      emailSent = result.sent;
    }

    await logActivity(db, {
      orgId,
      userId,
      action: 'account.created',
      entityType: 'organization',
      entityId: orgId,
      metadata: { email: body.email },
      req,
    });

    const auth = req.auth;
    const user = await db.get<any>(`SELECT * FROM profiles WHERE id = ?`, [userId]);
    const org = await db.get<any>(`SELECT * FROM organizations WHERE id = ?`, [orgId]);
    void auth;

    res.status(201).json({
      user: { id: userId, email: body.email, fullName: body.fullName, emailVerified: false },
      org: { id: orgId, name: org?.name ?? body.orgName },
      emailSent,
      verificationLink: capabilities.email ? undefined : link,
      message: capabilities.email
        ? 'Compte créé. Vérifiez votre boîte e-mail pour confirmer votre adresse.'
        : 'Compte créé. L’envoi d’e-mails n’est pas configuré sur cette instance : utilisez le lien de vérification affiché.',
    });
  }),
);

/* -------------------------------- Connexion ------------------------------- */
router.post(
  '/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({ email: emailField, password: z.string().min(1, 'Mot de passe requis').max(200) }),
      req.body,
    );
    const { getDb } = await import('../db.js');
    const db = await getDb();

    const user = await db.get<any>(`SELECT * FROM profiles WHERE email = ?`, [body.email]);
    if (!user || !verifyPassword(body.password, user.password_hash)) {
      await logActivity(db, {
        action: 'auth.login_failed',
        metadata: { email: body.email },
        req,
      });
      throw new ApiError(401, 'invalid_credentials', 'E-mail ou mot de passe incorrect.');
    }

    await db.run(`UPDATE profiles SET last_login_at = ?, updated_at = ? WHERE id = ?`, [nowIso(), nowIso(), user.id]);
    const session = await createSession(db, user.id, req, res);

    await logActivity(db, {
      userId: user.id,
      action: 'auth.login',
      entityType: 'session',
      entityId: session.sessionId,
      metadata: { revokedSessions: session.revokedSessions, ip: clientIp(req) },
      req,
    });

    res.json({ ok: true, revokedSessions: session.revokedSessions });
  }),
);

/* ------------------------------- Déconnexion ------------------------------ */
router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const token = (req.cookies ?? {})[SESSION_COOKIE] as string | undefined;
    if (token) {
      const { getDb } = await import('../db.js');
      const db = await getDb();
      const session = await db.get<{ id: string; user_id: string }>(
        `SELECT id, user_id FROM user_sessions WHERE token_hash = ?`,
        [sha256(token)],
      );
      if (session) {
        await db.run(`UPDATE user_sessions SET revoked_at = ?, revoke_reason = ? WHERE id = ?`, [
          nowIso(),
          'logout',
          session.id,
        ]);
        await logActivity(db, { userId: session.user_id, action: 'auth.logout', entityType: 'session', entityId: session.id, req });
      }
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  }),
);

/* -------------------------------- Session -------------------------------- */
router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(await sessionPayload(req.auth!));
  }),
);

/* --------------------------- Mot de passe oublié -------------------------- */
router.post(
  '/forgot-password',
  authLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(z.object({ email: emailField }), req.body);
    const { getDb } = await import('../db.js');
    const db = await getDb();
    const user = await db.get<any>(`SELECT id, email FROM profiles WHERE email = ?`, [body.email]);

    if (user) {
      const token = randomToken(32);
      await db.run(`UPDATE profiles SET reset_token_hash = ?, reset_expires_at = ? WHERE id = ?`, [
        sha256(token),
        new Date(Date.now() + 3600 * 1000).toISOString(),
        user.id,
      ]);
      const link = `${baseUrl(req)}/reset-password?token=${token}`;
      if (capabilities.email) {
        await sendMail({ to: user.email, ...resetEmail(link) });
      } else {
        console.log(`[auth] lien de réinitialisation (SMTP non configuré) pour ${user.email}: ${link}`);
      }
      await logActivity(db, { userId: user.id, action: 'auth.password_reset_requested', req });
    }

    res.json({
      ok: true,
      message:
        'Si un compte existe avec cette adresse, un lien de réinitialisation vient d’être envoyé. Le lien expire dans 1 heure.',
    });
  }),
);

router.post(
  '/reset-password',
  authLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({ token: z.string().min(10), password: passwordField }),
      req.body,
    );
    const { getDb } = await import('../db.js');
    const db = await getDb();
    const user = await db.get<any>(`SELECT id, reset_expires_at FROM profiles WHERE reset_token_hash = ?`, [
      sha256(body.token),
    ]);
    if (!user || !user.reset_expires_at || new Date(user.reset_expires_at).getTime() < Date.now()) {
      throw new ApiError(400, 'invalid_token', 'Ce lien de réinitialisation est invalide ou expiré.');
    }
    await db.run(
      `UPDATE profiles SET password_hash = ?, reset_token_hash = NULL, reset_expires_at = NULL, updated_at = ? WHERE id = ?`,
      [hashPassword(body.password), nowIso(), user.id],
    );
    await db.run(`UPDATE user_sessions SET revoked_at = ?, revoke_reason = ? WHERE user_id = ? AND revoked_at IS NULL`, [
      nowIso(),
      'password_reset',
      user.id,
    ]);
    clearSessionCookie(req, res);
    await logActivity(db, { userId: user.id, action: 'auth.password_reset', req });
    res.json({ ok: true, message: 'Mot de passe mis à jour. Connectez-vous avec votre nouveau mot de passe.' });
  }),
);

/* ---------------------------- Vérification e-mail ------------------------- */
router.post(
  '/verify-email',
  asyncHandler(async (req, res) => {
    const body = parseBody(z.object({ token: z.string().min(10) }), req.body);
    const { getDb } = await import('../db.js');
    const db = await getDb();
    const user = await db.get<any>(
      `SELECT id, email_verified, verification_expires_at FROM profiles WHERE verification_token_hash = ?`,
      [sha256(body.token)],
    );
    if (!user || !user.verification_expires_at || new Date(user.verification_expires_at).getTime() < Date.now()) {
      throw new ApiError(400, 'invalid_token', 'Ce lien de vérification est invalide ou expiré.');
    }
    await db.run(
      `UPDATE profiles SET email_verified = 1, verification_token_hash = NULL, verification_expires_at = NULL, updated_at = ? WHERE id = ?`,
      [nowIso(), user.id],
    );
    await logActivity(db, { userId: user.id, action: 'account.email_verified', req });
    res.json({ ok: true, message: 'Adresse e-mail confirmée.' });
  }),
);

router.post(
  '/resend-verification',
  requireAuth,
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    if (auth.user.email_verified) {
      res.json({ ok: true, emailSent: false, message: 'Votre adresse e-mail est déjà confirmée.' });
      return;
    }
    const token = randomToken(32);
    await auth.db.run(
      `UPDATE profiles SET verification_token_hash = ?, verification_expires_at = ? WHERE id = ?`,
      [sha256(token), new Date(Date.now() + 24 * 3600 * 1000).toISOString(), auth.user.id],
    );
    const link = `${baseUrl(req)}/verify-email?token=${token}`;
    let emailSent = false;
    if (capabilities.email) {
      emailSent = (await sendMail({ to: auth.user.email, ...verificationEmail(link) })).sent;
    }
    res.json({
      ok: true,
      emailSent,
      verificationLink: capabilities.email ? undefined : link,
      message: emailSent
        ? 'Un nouvel e-mail de vérification a été envoyé.'
        : 'SMTP non configuré : utilisez le lien de vérification ci-dessous.',
    });
  }),
);

export default router;
