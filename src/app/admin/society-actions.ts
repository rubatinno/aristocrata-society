"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireMentor } from "@/lib/auth/session";
import { deleteLive, endLive, saveLive } from "@/lib/live";

type R = { ok: true } | { ok: false; error: string };
const schema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(120),
  url: z.string().trim().max(500).regex(/^https?:\/\//i, "O link precisa começar com https://"),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  start: z.string().regex(/^\d{2}:\d{2}$/),
  end: z.string().regex(/^\d{2}:\d{2}$/),
});

/** Horário de Brasília (UTC-3, sem horário de verão). */
const brt = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00-03:00`);

export async function saveLiveAction(input: z.input<typeof schema>): Promise<R> {
  const u = await requireMentor();
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const s = brt(p.data.day, p.data.start), e = brt(p.data.day, p.data.end);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return { ok: false, error: "Horário inválido." };
  if (e <= s) return { ok: false, error: "O horário de término precisa ser depois do início." };
  await saveLive(u.id, { id: p.data.id, title: p.data.title, url: p.data.url, startsAt: s.toISOString(), endsAt: e.toISOString() });
  revalidatePath("/", "layout");
  return { ok: true };
}
export async function endLiveAction(id: string): Promise<R> {
  await requireMentor();
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Dados inválidos." };
  await endLive(id); revalidatePath("/", "layout"); return { ok: true };
}
export async function deleteLiveAction(id: string): Promise<R> {
  await requireMentor();
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Dados inválidos." };
  await deleteLive(id); revalidatePath("/", "layout"); return { ok: true };
}
