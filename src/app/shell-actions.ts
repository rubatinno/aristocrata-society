"use server";

import { asUser } from "@/lib/db/client";
import { requireUser } from "@/lib/auth/session";

export async function listNotificationsAction() {
  const user = await requireUser();
  return asUser(user.id, (tx) =>
    tx.q<{ id: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string }>(
      `select id, title, body, link, read_at::text, created_at::text
         from notifications where user_id = $1 order by created_at desc limit 30`,
      [user.id],
    ),
  );
}

export async function markNotificationsReadAction() {
  const user = await requireUser();
  await asUser(user.id, (tx) => tx.q(`update notifications set read_at = now() where user_id = $1 and read_at is null`, [user.id]));
}
