import { nowIso, uid } from './db.js';
import { clientIp } from './http.js';
export async function logActivity(db, input) {
    try {
        await db.run(`INSERT INTO activity_logs (id, org_id, user_id, action, entity_type, entity_id, metadata, ip, user_agent, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`, [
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
        ]);
    }
    catch (error) {
        console.warn('[activity] écriture impossible', error.message);
    }
}
