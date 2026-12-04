import path from 'node:path';
function env(name, fallback = '') {
    return (process.env[name] ?? fallback).trim();
}
export const config = {
    env: env('NODE_ENV', 'development'),
    get isProd() {
        return this.env === 'production';
    },
    port: Number(env('PORT', '3000')),
    dataDir: env('DATA_DIR') || path.resolve(process.cwd(), 'data'),
    databaseUrl: env('DATABASE_URL'),
    appUrl: env('APP_URL'),
    sessionDays: 30,
    smtp: {
        host: env('SMTP_HOST'),
        port: Number(env('SMTP_PORT', '587')),
        user: env('SMTP_USER'),
        pass: env('SMTP_PASS'),
        from: env('SMTP_FROM', 'PayFlow <no-reply@payflow.app>'),
    },
    stripe: {
        secretKey: env('STRIPE_SECRET_KEY'),
        webhookSecret: env('STRIPE_WEBHOOK_SECRET'),
        publishableKey: env('VITE_STRIPE_PUBLISHABLE_KEY') || env('STRIPE_PUBLISHABLE_KEY'),
    },
    ai: {
        apiKey: env('OPENAI_API_KEY'),
        baseUrl: env('OPENAI_BASE_URL', 'https://api.openai.com/v1').replace(/\/+$/, ''),
        model: env('OPENAI_MODEL', 'gpt-4o-mini'),
    },
    /** Déblocage propriétaire : 'pro' ou 'business' force l'offre pour toutes les entreprises. */
    planOverride: env('PLAN_OVERRIDE').toLowerCase(),
};
export const capabilities = {
    email: Boolean(config.smtp.host && config.smtp.from),
    stripe: Boolean(config.stripe.secretKey),
    stripeWebhook: Boolean(config.stripe.secretKey && config.stripe.webhookSecret),
    ai: Boolean(config.ai.apiKey),
    postgres: Boolean(config.databaseUrl),
};
