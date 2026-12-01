import { capabilities, config } from './config.js';
import { usageMap } from './auth.js';
import { planLimits, PLANS } from './plans.js';
/** Infinity n'est pas sérialisable en JSON : -1 signifie « illimité » côté client. */
export function serializeLimits(limits) {
    const out = {};
    for (const [key, value] of Object.entries(limits)) {
        if (key === 'features' || key === 'id' || key === 'name' || key === 'tagline')
            continue;
        out[key] = typeof value === 'number' && !Number.isFinite(value) ? -1 : value;
    }
    return out;
}
export function baseUrl(req) {
    if (config.appUrl)
        return config.appUrl.replace(/\/+$/, '');
    const proto = req.headers['x-forwarded-proto']?.split(',')[0] ?? req.protocol;
    return `${proto}://${req.get('host')}`;
}
export async function sessionPayload(auth) {
    return {
        user: {
            id: auth.user.id,
            email: auth.user.email,
            fullName: auth.user.full_name,
            emailVerified: Boolean(auth.user.email_verified),
            locale: auth.user.locale,
            createdAt: auth.user.created_at,
            lastLoginAt: auth.user.last_login_at,
            role: auth.role,
        },
        org: {
            id: auth.org.id,
            name: auth.org.name,
            legalName: auth.org.legal_name,
            siret: auth.org.siret,
            vatNumber: auth.org.vat_number,
            addressLine1: auth.org.address_line1,
            addressLine2: auth.org.address_line2,
            postalCode: auth.org.postal_code,
            city: auth.org.city,
            country: auth.org.country,
            email: auth.org.email,
            phone: auth.org.phone,
            invoicePrefix: auth.org.invoice_prefix,
            nextInvoiceNumber: auth.org.next_invoice_number,
            defaultTaxRate: auth.org.default_tax_rate,
            defaultCurrency: auth.org.default_currency,
            defaultPaymentTerms: auth.org.default_payment_terms,
            iban: auth.org.iban,
            bic: auth.org.bic,
            legalMentions: auth.org.legal_mentions,
            vatExempt: Boolean(auth.org.vat_exempt),
        },
        organizations: auth.organizations.map((o) => ({ id: o.id, name: o.name, role: o.role })),
        plan: auth.plan,
        planName: PLANS[auth.plan].name,
        limits: serializeLimits(auth.limits),
        features: auth.limits.features,
        usage: await usageMap(auth.db, auth.org.id),
        subscription: {
            plan: auth.subscription.plan,
            status: auth.subscription.status,
            currentPeriodEnd: auth.subscription.current_period_end,
            cancelAtPeriodEnd: Boolean(auth.subscription.cancel_at_period_end),
            hasCustomer: Boolean(auth.subscription.stripe_customer_id),
        },
        capabilities: {
            email: capabilities.email,
            stripe: capabilities.stripe,
            ai: capabilities.ai,
            database: capabilities.postgres ? 'postgres' : 'embedded',
        },
    };
}
export function publicPlans() {
    return ['free', 'pro', 'business'].map((id) => {
        const plan = planLimits(id);
        return {
            id,
            name: plan.name,
            price: plan.price,
            tagline: plan.tagline,
            limits: serializeLimits(plan),
            features: plan.features,
        };
    });
}
