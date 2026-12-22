import "server-only";
import type { Tx } from "@/lib/db/client";

/** Registra uma ação administrativa dentro da transação corrente. */
export async function audit(tx: Tx, actorId: string, action: string, entity: string, entityId: string | null, data: object = {}) {
  await tx.q(
    `insert into audit_logs (actor_id, action, entity, entity_id, data) values ($1, $2, $3, $4, $5)`,
    [actorId, action, entity, entityId, JSON.stringify(data)],
  );
}
