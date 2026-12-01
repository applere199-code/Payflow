import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth.js';
import { capabilities, config } from '../config.js';
import { nowIso } from '../db.js';
import { ApiError, asyncHandler, parseBody } from '../http.js';
import { logActivity } from '../log.js';
import { PLANS } from '../plans.js';
import { baseUrl } from '../present.js';
import { amountFor, createCheckoutSession, getStripe, stripeConfigured } from '../stripe.js';
const router = Router();
router.get('/plans', (_req, res) => {
    res.json({
        plans: ['free', 'pro', 'business'].map((id) => ({
            id,
            name: PLANS[id].name,
            price: PLANS[id].price,
            amountCents: amountFor(id),
            tagline: PLANS[id].tagline,
        })),
        stripeConfigured: stripeConfigured(),
    });
});
router.get('/status', requireAuth, asyncHandler(async (req, res) => {
    const auth = req.auth;
    const row = await auth.db.get(`SELECT * FROM subscriptions WHERE org_id = ?`, [auth.org.id]);
    res.json({
        plan: auth.plan,
        subscription: {
            plan: row?.plan ?? 'free',
            status: row?.status ?? 'active',
            currentPeriodEnd: row?.current_period_end ?? null,
            cancelAtPeriodEnd: Boolean(row?.cancel_at_period_end),
            hasCustomer: Boolean(row?.stripe_customer_id),
            stripeSubscriptionId: row?.stripe_subscription_id ?? null,
        },
        stripeConfigured: stripeConfigured(),
        prices: { pro: amountFor('pro'), business: amountFor('business') },
    });
}));
router.post('/checkout', requireAuth, asyncHandler(async (req, res) => {
    const auth = req.auth;
    if (auth.role !== 'owner' && auth.role !== 'admin') {
        throw new ApiError(403, 'forbidden', 'Seul le propriétaire de l’entreprise peut gérer l’abonnement.');
    }
    const body = parseBody(z.object({ plan: z.enum(['pro', 'business']) }), req.body);
    const row = await auth.db.get(`SELECT stripe_customer_id, stripe_subscription_id, status FROM subscriptions WHERE org_id = ?`, [auth.org.id]);
    if (row?.stripe_subscription_id && ACTIVE_STATUSES.has(String(row.status))) {
        throw new ApiError(409, 'already_subscribed', 'Un abonnement payant est déjà actif : le changement d’offre s’effectue depuis le portail de facturation Stripe.');
    }
    const root = baseUrl(req);
    const { url, customerId } = await createCheckoutSession({
        orgId: auth.org.id,
        orgName: auth.org.name,
        plan: body.plan,
        email: auth.user.email,
        customerId: row?.stripe_customer_id ?? null,
        successUrl: `${root}/app/abonnement?checkout=success`,
        cancelUrl: `${root}/tarifs?checkout=cancel`,
    });
    if (customerId) {
        await auth.db.run(`UPDATE subscriptions SET stripe_customer_id = ?, updated_at = ? WHERE org_id = ?`, [
            customerId,
            nowIso(),
            auth.org.id,
        ]);
    }
    await logActivity(auth.db, {
        orgId: auth.org.id,
        userId: auth.user.id,
        action: 'billing.checkout_started',
        metadata: { plan: body.plan },
        req,
    });
    res.json({ url });
}));
router.post('/portal', requireAuth, asyncHandler(async (req, res) => {
    const auth = req.auth;
    const row = await auth.db.get(`SELECT stripe_customer_id FROM subscriptions WHERE org_id = ?`, [auth.org.id]);
    if (!row?.stripe_customer_id) {
        throw new ApiError(400, 'no_customer', 'Aucun abonnement Stripe n’est associé à cette entreprise.');
    }
    const stripe = getStripe();
    const session = await stripe.billingPortal.sessions.create({
        customer: row.stripe_customer_id,
        return_url: `${baseUrl(req)}/app/abonnement`,
    });
    res.json({ url: session.url });
}));
router.post('/cancel', requireAuth, asyncHandler(async (req, res) => {
    const auth = req.auth;
    if (auth.role !== 'owner' && auth.role !== 'admin') {
        throw new ApiError(403, 'forbidden', 'Seul le propriétaire de l’entreprise peut annuler l’abonnement.');
    }
    const row = await auth.db.get(`SELECT * FROM subscriptions WHERE org_id = ?`, [auth.org.id]);
    if (!row?.stripe_subscription_id) {
        throw new ApiError(400, 'no_subscription', 'Aucun abonnement payant actif à annuler.');
    }
    const stripe = getStripe();
    const updated = await stripe.subscriptions.update(row.stripe_subscription_id, { cancel_at_period_end: true });
    await auth.db.run(`UPDATE subscriptions SET cancel_at_period_end = 1, updated_at = ? WHERE org_id = ?`, [
        nowIso(),
        auth.org.id,
    ]);
    await logActivity(auth.db, {
        orgId: auth.org.id,
        userId: auth.user.id,
        action: 'billing.cancel_requested',
        req,
    });
    res.json({
        ok: true,
        cancelAt: updated.cancel_at ? new Date(updated.cancel_at * 1000).toISOString() : row.current_period_end,
        message: 'Abonnement résilié en fin de période : les fonctionnalités restent actives jusqu’à la date d’échéance.',
    });
}));
router.get('/invoices', requireAuth, asyncHandler(async (req, res) => {
    const auth = req.auth;
    const row = await auth.db.get(`SELECT stripe_customer_id FROM subscriptions WHERE org_id = ?`, [auth.org.id]);
    if (!stripeConfigured() || !row?.stripe_customer_id) {
        res.json({ invoices: [], configured: stripeConfigured(), message: 'Aucun historique Stripe disponible.' });
        return;
    }
    const stripe = getStripe();
    const list = await stripe.invoices.list({ customer: row.stripe_customer_id, limit: 24 });
    res.json({
        configured: true,
        invoices: list.data.map((invoice) => ({
            id: invoice.id,
            number: invoice.number,
            amountPaid: invoice.amount_paid / 100,
            amountDue: invoice.amount_due / 100,
            currency: invoice.currency.toUpperCase(),
            status: invoice.status,
            created: invoice.created ? new Date(invoice.created * 1000).toISOString() : null,
            hostedInvoiceUrl: invoice.hosted_invoice_url,
            invoicePdf: invoice.invoice_pdf,
        })),
    });
}));
const ACTIVE_STATUSES = new Set(['active', 'trialing']);
function planFromMetadata(value) {
    return value === 'pro' || value === 'business' ? value : null;
}
async function upsertSubscriptionByCustomer(customerId, patch) {
    const { getDb } = await import('../db.js');
    const db = await getDb();
    const row = await db.get(`SELECT * FROM subscriptions WHERE stripe_customer_id = ?`, [customerId]);
    if (!row)
        return null;
    await db.run(`UPDATE subscriptions SET plan = COALESCE(?, plan), status = ?, stripe_subscription_id = COALESCE(?, stripe_subscription_id),
       current_period_end = COALESCE(?, current_period_end), cancel_at_period_end = ?, updated_at = ?
     WHERE org_id = ?`, [
        patch.plan,
        patch.status,
        patch.stripeSubscriptionId ?? null,
        patch.currentPeriodEnd ?? null,
        patch.cancelAtPeriodEnd ? 1 : 0,
        nowIso(),
        row.org_id,
    ]);
    await logActivity(db, {
        orgId: row.org_id,
        action: 'billing.subscription_synced',
        metadata: { plan: patch.plan, status: patch.status },
    });
    return row.org_id;
}
/** Webhook Stripe — la signature est vérifiée avant toute écriture. */
export async function handleStripeWebhook(req, res) {
    if (!capabilities.stripe || !capabilities.stripeWebhook) {
        res.status(503).json({ error: 'stripe_webhook_not_configured' });
        return;
    }
    const signature = req.headers['stripe-signature'];
    if (!signature || typeof signature !== 'string') {
        res.status(400).json({ error: 'missing_signature' });
        return;
    }
    const stripe = getStripe();
    let event;
    try {
        event = stripe.webhooks.constructEvent(req.body, signature, config.stripe.webhookSecret);
    }
    catch (error) {
        console.error('[stripe] signature invalide', error.message);
        res.status(400).json({ error: 'invalid_signature' });
        return;
    }
    try {
        switch (event.type) {
            case 'checkout.session.completed': {
                const session = event.data.object;
                const plan = planFromMetadata(session.metadata?.plan) ?? 'pro';
                if (session.customer) {
                    await upsertSubscriptionByCustomer(String(session.customer), {
                        plan,
                        status: 'active',
                        stripeSubscriptionId: session.subscription ? String(session.subscription) : null,
                    });
                }
                break;
            }
            case 'customer.subscription.created':
            case 'customer.subscription.updated': {
                const subscription = event.data.object;
                const plan = planFromMetadata(subscription.metadata?.plan);
                const active = ACTIVE_STATUSES.has(subscription.status);
                await upsertSubscriptionByCustomer(String(subscription.customer), {
                    plan: active ? plan : 'free',
                    status: subscription.status,
                    stripeSubscriptionId: subscription.id,
                    currentPeriodEnd: subscription.current_period_end
                        ? new Date(subscription.current_period_end * 1000).toISOString()
                        : null,
                    cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end),
                });
                break;
            }
            case 'customer.subscription.deleted': {
                const subscription = event.data.object;
                await upsertSubscriptionByCustomer(String(subscription.customer), {
                    plan: 'free',
                    status: 'canceled',
                    stripeSubscriptionId: null,
                    cancelAtPeriodEnd: false,
                });
                break;
            }
            case 'invoice.payment_failed': {
                const invoice = event.data.object;
                if (invoice.customer) {
                    await upsertSubscriptionByCustomer(String(invoice.customer), {
                        plan: null,
                        status: 'past_due',
                    });
                }
                break;
            }
            default:
                break;
        }
        res.json({ received: true });
    }
    catch (error) {
        console.error('[stripe] erreur de traitement webhook', error);
        res.status(500).json({ error: 'webhook_processing_failed' });
    }
}
export default router;
