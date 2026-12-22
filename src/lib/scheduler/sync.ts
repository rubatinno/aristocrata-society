import "server-only";
import type { Tx } from "@/lib/db/client";
import type { SchedulerBooking } from "./client";
import { localDate, localMinuteOfDay } from "@/lib/utils";

/** Reflete os agendamentos confirmados do scheduler como blocos travados de reunião. */
export async function syncMeetingBlocks(tx: Tx, studentId: string, tz: string, bookings: SchedulerBooking[]) {
  const active = bookings.filter((b) => b.status === "confirmada" && new Date(b.endsAt).getTime() > Date.now() - 86400_000);
  const keep = new Set(active.map((b) => `scheduler:${b.id}`));
  const existing = await tx.q<{ id: string; external_ref: string }>(
    `select id, external_ref from schedule_blocks where student_id = $1 and external_ref like 'scheduler:%'`, [studentId]);
  for (const e of existing) {
    if (!keep.has(e.external_ref)) await tx.q(`delete from schedule_blocks where id = $1 and status <> 'done'`, [e.id]);
  }
  for (const b of active) {
    const start = new Date(b.startsAt);
    const end = new Date(b.endsAt);
    const day = localDate(tz, start);
    const startMin = localMinuteOfDay(tz, start);
    const duration = Math.max(5, Math.min(1440 - startMin, Math.round((end.getTime() - start.getTime()) / 60000)));
    await tx.q(
      `insert into schedule_blocks (student_id, day, start_minute, duration_minutes, kind, title, description, objective, priority, locked, origin, external_ref, completion_criteria, rationale)
       values ($1, $2, $3, $4, 'meeting', $5, $6, 'Chegar com a pauta e os materiais prontos.', 1, true, 'mentor', $7, 'Chamada realizada.', 'Agendada no sistema de mentorias.')
       on conflict (student_id, external_ref) where external_ref is not null do update set
         day = excluded.day, start_minute = excluded.start_minute, duration_minutes = excluded.duration_minutes, title = excluded.title, description = excluded.description, updated_at = now()`,
      [studentId, day, startMin, duration, `Mentoria com ${b.mentorName ?? "mentor"}`, b.notes ?? null, `scheduler:${b.id}`],
    );
  }
}

/**
 * Garante que as chamadas do mentorado estejam na rotina (Missões de hoje e semana), venham de onde vierem:
 * agendadas por ele, lançadas ou remarcadas pelo mentor. Roda a cada abertura do painel e da rotina;
 * falha aqui nunca derruba a página.
 */
export async function ensureMeetingBlocks(user: { id: string; email: string; timezone: string }) {
  try {
    const { listBookings } = await import("@/lib/mentorias/service");
    const bookings = (await listBookings(user.email)) as unknown as SchedulerBooking[];
    const { asUser } = await import("@/lib/db/client");
    await asUser(user.id, (tx) => syncMeetingBlocks(tx, user.id, user.timezone, bookings));
  } catch (e) {
    console.error("[rotina] chamadas não sincronizadas:", (e as Error).message);
  }
}
