import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { config } from './config.js';
import { SCHEMA_SQL, RLS_SQL } from './schema.js';

export type Row = Record<string, any>;

export interface Db {
  dialect: 'sqlite' | 'pg';
  all<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  get<T = Row>(sql: string, params?: unknown[]): Promise<T | null>;
  run(sql: string, params?: unknown[]): Promise<number>;
  exec(sql: string): Promise<void>;
  flush(): Promise<void>;
  close(): Promise<void>;
}

const WRITE_RE = /^\s*(insert|update|delete|replace|create|alter|drop)/i;

function normalize(params: unknown[] = []): unknown[] {
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p;
  });
}

async function createSqliteDb(): Promise<Db> {
  const require = createRequire(import.meta.url);
  const initSqlJs: any = (await import('sql.js')).default;
  const SQL = await initSqlJs({
    locateFile: (file: string) => require.resolve(`sql.js/dist/${file}`),
  });

  fs.mkdirSync(config.dataDir, { recursive: true });
  const file = path.join(config.dataDir, 'payflow.db');
  const existing = fs.existsSync(file) ? fs.readFileSync(file) : undefined;
  const database = new SQL.Database(existing);
  database.run('PRAGMA foreign_keys = ON;');

  let timer: NodeJS.Timeout | null = null;
  let pending: Promise<void> = Promise.resolve();

  const persist = async (): Promise<void> => {
    const bytes: Uint8Array = database.export();
    const tmp = `${file}.tmp`;
    await fsp.mkdir(config.dataDir, { recursive: true });
    await fsp.writeFile(tmp, Buffer.from(bytes));
    await fsp.rename(tmp, file);
  };

  const schedule = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      pending = pending.then(persist).catch((err) => {
        console.error('[db] persistance SQLite échouée', err);
      });
    }, 120);
    timer.unref?.();
  };

  const all = async <T = Row>(sql: string, params: unknown[] = []): Promise<T[]> => {
    const stmt = database.prepare(sql);
    try {
      stmt.bind(normalize(params) as any);
      const rows: T[] = [];
      while (stmt.step()) rows.push(stmt.getAsObject() as T);
      return rows;
    } finally {
      stmt.free();
    }
  };

  const flushNow = async (): Promise<void> => {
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
    async get<T = Row>(sql: string, params: unknown[] = []): Promise<T | null> {
      const rows = await all<T>(sql, params);
      return rows.length ? rows[0] : null;
    },
    async run(sql: string, params: unknown[] = []): Promise<number> {
      database.run(sql, normalize(params) as any);
      const changes = database.getRowsModified();
      if (WRITE_RE.test(sql)) schedule();
      return changes;
    },
    async exec(sql: string): Promise<void> {
      database.exec(sql);
      schedule();
    },
    flush: flushNow,
    async close(): Promise<void> {
      await flushNow();
      database.close();
    },
  };
}

async function createPgDb(): Promise<Db> {
  const { default: pg } = await import('pg');
  const url = new URL(config.databaseUrl);
  url.searchParams.delete('sslmode');
  const ca = (process.env.SUPABASE_DB_CA_CERT || '').trim();
  const pool = new pg.Pool({
    connectionString: url.toString(),
    max: 5,
    ssl: ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false },
  });
  const convert = (sql: string): string => {
    let index = 0;
    return sql.replace(/\?/g, () => `$${++index}`);
  };
  return {
    dialect: 'pg',
    async all<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
      const result = await pool.query(convert(sql), normalize(params) as any[]);
      return result.rows as T[];
    },
    async get<T = Row>(sql: string, params: unknown[] = []): Promise<T | null> {
      const result = await pool.query(convert(sql), normalize(params) as any[]);
      return (result.rows[0] as T) ?? null;
    },
    async run(sql: string, params: unknown[] = []): Promise<number> {
      const result = await pool.query(convert(sql), normalize(params) as any[]);
      return result.rowCount ?? 0;
    },
    async exec(sql: string): Promise<void> {
      await pool.query(sql);
    },
    async flush(): Promise<void> {
      /* PostgreSQL gère la durabilité lui-même */
    },
    async close(): Promise<void> {
      await pool.end();
    },
  };
}

let instance: Db | null = null;

export async function initDb(): Promise<Db> {
  if (instance) return instance;
  const db = config.databaseUrl ? await createPgDb() : await createSqliteDb();
  await db.exec(SCHEMA_SQL);
  if (db.dialect === 'pg' && process.env.APPLY_SUPABASE_RLS === '1') {
    try {
      await db.exec(RLS_SQL);
      console.log('[db] politiques RLS Supabase appliquées');
    } catch (error) {
      console.warn('[db] application RLS ignorée:', (error as Error).message);
    }
  }
  console.log(`[db] moteur ${db.dialect} prêt${db.dialect === 'pg' ? '' : ` (${path.join(config.dataDir, 'payflow.db')})`}`);
  instance = db;
  return db;
}

export async function getDb(): Promise<Db> {
  if (!instance) return initDb();
  return instance;
}

export function uid(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function round2(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function isoDate(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(date: Date | string, days: number): Date {
  const base = typeof date === 'string' ? new Date(date) : new Date(date.getTime());
  base.setDate(base.getDate() + days);
  return base;
}
