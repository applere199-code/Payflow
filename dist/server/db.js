import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { config } from './config.js';
import { SCHEMA_SQL, RLS_SQL } from './schema.js';
const WRITE_RE = /^\s*(insert|update|delete|replace|create|alter|drop)/i;
function normalize(params = []) {
    return params.map((p) => {
        if (p === undefined)
            return null;
        if (typeof p === 'boolean')
            return p ? 1 : 0;
        return p;
    });
}
async function createSqliteDb() {
    const require = createRequire(import.meta.url);
    const initSqlJs = (await import('sql.js')).default;
    const SQL = await initSqlJs({
        locateFile: (file) => require.resolve(`sql.js/dist/${file}`),
    });
    fs.mkdirSync(config.dataDir, { recursive: true });
    const file = path.join(config.dataDir, 'payflow.db');
    const existing = fs.existsSync(file) ? fs.readFileSync(file) : undefined;
    const database = new SQL.Database(existing);
    database.run('PRAGMA foreign_keys = ON;');
    let timer = null;
    let pending = Promise.resolve();
    const persist = async () => {
        const bytes = database.export();
        const tmp = `${file}.tmp`;
        await fsp.mkdir(config.dataDir, { recursive: true });
        await fsp.writeFile(tmp, Buffer.from(bytes));
        await fsp.rename(tmp, file);
    };
    const schedule = () => {
        if (timer)
            return;
        timer = setTimeout(() => {
            timer = null;
            pending = pending.then(persist).catch((err) => {
                console.error('[db] persistance SQLite échouée', err);
            });
        }, 120);
        timer.unref?.();
    };
    const all = async (sql, params = []) => {
        const stmt = database.prepare(sql);
        try {
            stmt.bind(normalize(params));
            const rows = [];
            while (stmt.step())
                rows.push(stmt.getAsObject());
            return rows;
        }
        finally {
            stmt.free();
        }
    };
    const flushNow = async () => {
        if (timer) {
            clearTimeout(timer);
            timer = null;
        }
        await pending;
        await persist();
    };
    return {
        dialect: 'sqlite',
        all,
        async get(sql, params = []) {
            const rows = await all(sql, params);
            return rows.length ? rows[0] : null;
        },
        async run(sql, params = []) {
            database.run(sql, normalize(params));
            const changes = database.getRowsModified();
            if (WRITE_RE.test(sql))
                schedule();
            return changes;
        },
        async exec(sql) {
            database.exec(sql);
            schedule();
        },
        flush: flushNow,
        async close() {
            await flushNow();
            database.close();
        },
    };
}
async function createPgDb() {
    const { default: pg } = await import('pg');
    const url = new URL(config.databaseUrl);
    url.searchParams.delete('sslmode');
    const ca = (process.env.SUPABASE_DB_CA_CERT || '').trim();
    const pool = new pg.Pool({
        connectionString: url.toString(),
        max: 5,
        ssl: ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false },
    });
    const convert = (sql) => {
        let index = 0;
        return sql.replace(/\?/g, () => `$${++index}`);
    };
    return {
        dialect: 'pg',
        async all(sql, params = []) {
            const result = await pool.query(convert(sql), normalize(params));
            return result.rows;
        },
        async get(sql, params = []) {
            const result = await pool.query(convert(sql), normalize(params));
            return result.rows[0] ?? null;
        },
        async run(sql, params = []) {
            const result = await pool.query(convert(sql), normalize(params));
            return result.rowCount ?? 0;
        },
        async exec(sql) {
            await pool.query(sql);
        },
        async flush() {
            /* PostgreSQL gère la durabilité lui-même */
        },
        async close() {
            await pool.end();
        },
    };
}
let instance = null;
export async function initDb() {
    if (instance)
        return instance;
    const db = config.databaseUrl ? await createPgDb() : await createSqliteDb();
    await db.exec(SCHEMA_SQL);
    if (db.dialect === 'pg' && process.env.APPLY_SUPABASE_RLS === '1') {
        try {
            await db.exec(RLS_SQL);
            console.log('[db] politiques RLS Supabase appliquées');
        }
        catch (error) {
            console.warn('[db] application RLS ignorée:', error.message);
        }
    }
    console.log(`[db] moteur ${db.dialect} prêt${db.dialect === 'pg' ? '' : ` (${path.join(config.dataDir, 'payflow.db')})`}`);
    instance = db;
    return db;
}
export async function getDb() {
    if (!instance)
        return initDb();
    return instance;
}
export function uid() {
    return crypto.randomUUID();
}
export function nowIso() {
    return new Date().toISOString();
}
export function round2(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}
export function isoDate(date = new Date()) {
    return date.toISOString().slice(0, 10);
}
export function addDays(date, days) {
    const base = typeof date === 'string' ? new Date(date) : new Date(date.getTime());
    base.setDate(base.getDate() + days);
    return base;
}
