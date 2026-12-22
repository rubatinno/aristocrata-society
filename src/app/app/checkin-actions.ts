"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { asUser } from "@/lib/db/client";
import { requireStudent } from "@/lib/auth/session";
import { notify } from "@/lib/notifications";
import { localDate } from "@/lib/utils";

export async function saveCheckin(input: { availableMinutes: number; priority: string; blocker: string; energy: number }) {
  const user = await requireStudent();
  const p = z.object({ availableMinutes: z.number().int().min(0).max(720), priority: z.string().max(300), blocker: z.string().max(600), energy: z.number().int().min(1).max(5) }).safeParse(input);
  if (!p.success) return { ok: false as const, error: p.error.issues[0]!.message };
  const day = localDate(user.timezone);
  const planned = await asUser(user.id, async (tx) => {
    await tx.q(
      `insert into daily_checkins (student_id, day, available_minutes, priority, blocker, energy) values ($1, $2, $3, $4, $5, $6)
       on conflict (student_id, day) do update set available_minutes = excluded.available_minutes, priority = excluded.priority, blocker = excluded.blocker, energy = excluded.energy`,
      [user.id, day, p.data.availableMinutes, p.data.priority || null, p.data.blocker || null, p.data.energy],
    );
    const [r] = await tx.q<{ m: number }>(`select coalesce(sum(duration_minutes), 0)::int as m from schedule_blocks where student_id = $1 and day = $2 and status in ('planned','in_progress')`, [user.id, day]);
    return r?.m ?? 0;
  });
  revalidatePath("/app");
  return { ok: true as const, planned, gap: planned - p.data.availableMinutes };
}

export async function saveCheckout(input: { executed: string; difficulties: string; workedMinutes: number; blockedTask: string; needsHelp: boolean }) {
  const user = await requireStudent();
  const p = z.object({ executed: z.string().max(1500), difficulties: z.string().max(1500), workedMinutes: z.number().int().min(0).max(1440), blockedTask: z.string().max(600), needsHelp: z.boolean() }).safeParse(input);
  if (!p.success) return { ok: false as const, error: p.error.issues[0]!.message };
  const day = localDate(user.timezone);
  await asUser(user.id, async (tx) => {
    await tx.q(
      `insert into daily_checkouts (student_id, day, executed, difficulties, worked_minutes, blocked_task, needs_help) values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (student_id, day) do update set executed = excluded.executed, difficulties = excluded.difficulties, worked_minutes = excluded.worked_minutes, blocked_task = excluded.blocked_task, needs_help = excluded.needs_help`,
      [user.id, day, p.data.executed || null, p.data.difficulties || null, p.data.workedMinutes, p.data.blockedTask || null, p.data.needsHelp],
    );
    // Revisão do dia marcada como feita automaticamente.
    await tx.q(`update schedule_blocks set status = 'done', completed_at = now(), updated_at = now() where student_id = $1 and day = $2 and kind = 'review' and status = 'planned'`, [user.id, day]);
    if (p.data.needsHelp) {
      const mentors = await tx.q<{ mentor_id: string }>(`select mentor_id from mentor_assignments where student_id = $1 and active`, [user.id]);
      for (const m of mentors) {
        await notify(tx, { userId: m.mentor_id, category: "feedback", title: `${user.fullName} pediu ajuda no check-out`, body: p.data.blockedTask || p.data.difficulties || undefined, link: `/admin/mentorados/${user.id}`, dedupeKey: `help:${user.id}:${day}` });
      }
    }
  });
  revalidatePath("/app", "layout");
  return { ok: true as const };
}
