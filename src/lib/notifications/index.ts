import "server-only";
import { asUser, type Tx } from "@/lib/db/client";

export async function unreadCount(userId: string): Promise<number> {
  const [r] = await asUser(userId, (tx) =>
    tx.q<{ n: number }>(`select count(*)::int as n from notifications where user_id = $1 and read_at is null`, [userId]),
  );
  return r?.n ?? 0;
}

/** Cria notificação de forma idempotente (dedupeKey evita duplicadas). */
export async function notify(
  tx: Tx,
  n: { userId: string; category: string; title: string; body?: string; link?: string; dedupeKey?: string },
) {
  // Via função do banco: sob RLS, "on conflict do nothing" direto falha para quem não lê a linha (0007).
  await tx.q(`select app.notify($1, $2, $3, $4, $5, $6)`, [n.userId, n.category, n.title, n.body ?? null, n.link ?? null, n.dedupeKey ?? null]);
}
