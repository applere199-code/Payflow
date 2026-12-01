import Stripe from 'stripe';
import { capabilities, config } from './config.js';
import { PLANS, type PlanId } from './plans.js';
import { ApiError } from './http.js';

let client: Stripe | null = null;

export function stripeConfigured(): boolean {
  return capabilities.stripe;
}

export function getStripe(): Stripe {
  if (!capabilities.stripe) {
    throw new ApiError(
      503,
      'stripe_not_configured',
      'Le paiement en ligne n’est pas encore activé : la clé Stripe doit être ajoutée dans les variables d’environnement (STRIPE_SECRET_KEY).',
    );
  }
  if (!client) {
    client = new Stripe(config.stripe.secretKey);
  }
  return client;
}

export function priceIdFor(_plan: PlanId): string | null {
  return null;
}

/** Montants exacts du catalogue (en centimes) — jamais de prix arbitraire. */
export function amountFor(plan: PlanId): number {
  return Math.round(PLANS[plan].price * 100);
}

export async function createCheckoutSession(options: {
  orgId: string;
  orgName: string;
  plan: PlanId;
  email: string;
  customerId: string | null;
  successUrl: string;
  cancelUrl: string;
}): Promise<{ url: string; customerId: string | null }> {
  const stripe = getStripe();
  const plan = PLANS[options.plan];
  if (!plan || options.plan === 'free') {
    throw new ApiError(400, 'invalid_plan', 'Seuls les abonnements PRO et BUSINESS MAX sont payants.');
  }
  let customerId = options.customerId;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: options.email,
      name: options.orgName,
      metadata: { orgId: options.orgId },
    });
    customerId = customer.id;
  }
  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer: customerId,
    client_reference_id: options.orgId,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: 'eur',
          unit_amount: amountFor(options.plan),
          recurring: { interval: 'month' },
          product_data: {
            name: `PayFlow ${plan.name}`,
            description: plan.tagline,
          },
        },
      },
    ],
    subscription_data: {
      metadata: { orgId: options.orgId, plan: options.plan },
    },
    metadata: { orgId: options.orgId, plan: options.plan },
    success_url: options.successUrl,
    cancel_url: options.cancelUrl,
    allow_promotion_codes: true,
  });
  if (!session.url) throw new ApiError(502, 'stripe_error', 'Stripe n’a pas fourni d’URL de paiement.');
  return { url: session.url, customerId };
}
