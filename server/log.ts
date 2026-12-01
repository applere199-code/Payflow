import type { Request } from 'express';
import { nowIso, uid, type Db } from './db.js';
import { clientIp } from './http.js';

export interface ActivityInput {
  orgId?: string | null;
  userId?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
  req?: Request;
}

export async function logActivity(db: Db, input: ActivityInput): Promise<void> {
  try {
    await db.run(
      `INSERT INTO activity_logs (id, org_id, user_id, action, entity_type, entity_id, metadata, ip, user_agent, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [
        uid(),
        input.orgId ?? null,
        input.userId ?? null,
        input.action,
        input.entityType ?? null,
        input.entityId ?? null,
        input.metadata ? JSON.stringify(input.metadata) : null,
        input.req ? clientIp(input.req) : null,
        input.req ? String(input.req.headers['user-agent'] ?? '').slice(0, 300) : null,
        nowIso(),
      ],
    );
  } catch (error) {
    console.warn('[activity] écriture impossible', (error as Error).message);
  }
}
