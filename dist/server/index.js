import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { capabilities, config } from './config.js';
import { initDb } from './db.js';
import { errorHandler } from './http.js';
import authRoutes from './routes/auth.js';
import accountRoutes from './routes/account.js';
import clientRoutes from './routes/clients.js';
import invoiceRoutes from './routes/invoices.js';
import paymentRoutes from './routes/payments.js';
import expenseRoutes from './routes/expenses.js';
import dashboardRoutes from './routes/dashboard.js';
import reminderRoutes from './routes/reminders.js';
import aiRoutes from './routes/ai.js';
import billingRoutes, { handleStripeWebhook } from './routes/billing.js';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, '../public');
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", 'data:', 'blob:'],
            fontSrc: ["'self'", 'data:'],
            connectSrc: ["'self'"],
            objectSrc: ["'none'"],
            frameAncestors: ["'none'"],
            baseUri: ["'self'"],
            formAction: ["'self'", 'https://checkout.stripe.com'],
            upgradeInsecureRequests: config.isProd ? [] : null,
        },
    },
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hsts: config.isProd ? { maxAge: 15552000, includeSubDomains: true } : false,
}));
app.use(cookieParser());
// Le webhook Stripe exige le corps brut : monté avant le parseur JSON.
app.post('/api/billing/webhook', express.raw({ type: 'application/json', limit: '1mb' }), (req, res, next) => {
    handleStripeWebhook(req, res).catch(next);
});
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: false, limit: '200kb' }));
const apiLimiter = rateLimit({
    windowMs: 60_000,
    limit: 600,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'too_many_requests', message: 'Trop de requêtes. Réessayez dans une minute.' },
});
const authLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 60,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
        error: 'too_many_requests',
        message: 'Trop de tentatives. Réessayez dans quelques minutes.',
    },
});
app.use('/api', apiLimiter);
app.get('/api/health', (_req, res) => {
    res.json({
        ok: true,
        app: 'PayFlow',
        version: '1.0.0',
        database: capabilities.postgres ? 'postgres' : 'embedded',
        capabilities: { stripe: capabilities.stripe, email: capabilities.email, ai: capabilities.ai },
        time: new Date().toISOString(),
    });
});
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/account', accountRoutes);
app.use('/api/clients', clientRoutes);
app.use('/api/invoices', invoiceRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/reminders', reminderRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/billing', billingRoutes);
app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'not_found', message: 'Ressource API introuvable.' });
});
if (fs.existsSync(publicDir)) {
    app.use(express.static(publicDir, {
        index: false,
        maxAge: config.isProd ? '1h' : 0,
        setHeaders: (res, filePath) => {
            if (filePath.endsWith('index.html'))
                res.setHeader('cache-control', 'no-store');
        },
    }));
    app.use((req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD')
            return next();
        res.sendFile(path.join(publicDir, 'index.html'));
    });
}
else {
    app.get('/', (_req, res) => {
        res.status(200).json({ app: 'PayFlow', message: 'Interface non compilée. Lancez npm run build.' });
    });
}
app.use(errorHandler);
async function main() {
    fs.mkdirSync(config.dataDir, { recursive: true });
    await initDb();
    const server = app.listen(config.port, '0.0.0.0', () => {
        console.log(`[payflow] écoute sur 0.0.0.0:${config.port} — base ${capabilities.postgres ? 'PostgreSQL' : 'embarquée'}`);
    });
    const shutdown = (signal) => {
        console.log(`[payflow] arrêt (${signal})`);
        server.close(() => process.exit(0));
        setTimeout(() => process.exit(0), 5000).unref();
    };
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
}
main().catch((error) => {
    console.error('[payflow] démarrage impossible', error);
    process.exit(1);
});
export default app;
