"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { asUser } from "@/lib/db/client";
import { requireStudent } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/rate-limit";
import { SchedulerError, createBooking, getAvailability, listBookings } from "@/lib/scheduler/client";
import { MSG, onboardingDisponivel } from "@/lib/mentorias/service";
import { syncMeetingBlocks } from "@/lib/scheduler/sync";
import { notify } from "@/lib/notifications";

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string; notProvisioned?: boolean };

function fail(err: unknown): { ok: false; error: string; notProvisioned?: boolean } {
  if (err instanceof SchedulerError) {
    if (err.message === "NOT_PROVISIONED") return { ok: false, notProvisioned: true, error: "Seu acesso ao agendamento ainda não foi liberado. Avise a equipe da mentoria." };
    return { ok: false, error: err.message };
  }
  console.error("[scheduler]", err);
  return { ok: false, error: "Não foi possível falar com o agendamento agora." };
}

export async function availabilityAction(mentorId: string): Promise<R<{ days: { date: string; slots: { startsAt: string; endsAt: string }[] }[]; callNumber: number | null; duration: number | null }>> {
  const user = await requireStudent();
  const id = z.string().min(1).max(80).safeParse(mentorId);
  if (!id.success) return { ok: false, error: "Mentor inválido." };
  try {
    const a = await getAvailability(id.data, user.email);
    if (a.status === "pending") return { ok: false, notProvisioned: true, error: MSG.pending };
    if (a.status === "rejected") return { ok: false, error: MSG.rejected };
    if (a.status === "ended") return { ok: false, error: a.endedMessage ?? "Sua mentoria chegou ao fim." };
    if (a.status === "week_limit") return { ok: false, error: a.weekLimit === 1 ? "Você já tem uma mentoria marcada nesta semana. A próxima pode ser marcada a partir de domingo." : `Você já usou as ${a.weekLimit} chamadas desta semana. Libera de novo no domingo.` };
    return { ok: true, days: a.days.filter((d) => d.slots.length), callNumber: a.menteeCallNumber ?? null, duration: a.sessionDurationMinutes ?? null };
  } catch (err) {
    return fail(err);
  }
}

export async function bookCallAction(input: { mentorId: string; startsAt: string; endsAt: string; agenda: string; topic: string }): Promise<R<{ bookingId: string }>> {
  const user = await requireStudent();
  const p = z.object({
    mentorId: z.string().min(1).max(80),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    agenda: z.string().trim().max(1500),
    topic: z.string().max(80),
  }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]!.message };
  if (p.data.topic === "Onboarding" && !(await onboardingDisponivel(user.email))) return { ok: false, error: "O onboarding é a primeira chamada e já não está disponível para você. Escolha outro tipo de chamada." };
  if (!(await rateLimit(`book:${user.id}`, 6, 3600))) return { ok: false, error: "Muitas tentativas de agendamento. Aguarde um pouco." };
  try {
    // Só aceita um horário que o scheduler acabou de oferecer para este mentorado.
    const fresh = await getAvailability(p.data.mentorId, user.email);
    const slot = fresh.days.flatMap((d) => d.slots).find((s) => new Date(s.startsAt).getTime() === new Date(p.data.startsAt).getTime() && new Date(s.endsAt).getTime() === new Date(p.data.endsAt).getTime());
    if (!slot) return { ok: false, error: "Esse horário não está mais disponível. Escolha outro." };

    const res = await createBooking({
      mentorId: p.data.mentorId,
      menteeEmail: user.email,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
      notes: `[Aristocrata Society] ${[p.data.topic, p.data.agenda].filter(Boolean).join(" — ")}`,
    });
    if (!res.ok || !res.bookingId) return { ok: false, error: res.message ?? "O agendamento foi recusado." };

    const bookings = await listBookings(user.email).catch(() => []);
    await asUser(user.id, async (tx) => {
      await syncMeetingBlocks(tx, user.id, user.timezone, bookings);
      await notify(tx, { userId: user.id, category: "meetings", title: "Mentoria agendada", body: "Ela já está na sua rotina e no sistema de mentorias.", link: "/app/mentorias", dedupeKey: `booking:${res.bookingId}` });
      await tx.q(`insert into audit_logs (actor_id, action, entity, entity_id, data) values ($1, 'meeting.booked', 'scheduler_booking', $2, $3)`,
        [user.id, res.bookingId, JSON.stringify({ mentorId: p.data.mentorId, startsAt: slot.startsAt, topic: p.data.topic })]);
    });
    revalidatePath("/app", "layout");
    return { ok: true, bookingId: res.bookingId };
  } catch (err) {
    return fail(err);
  }
}

// Cancelar ou reagendar é com o mentor ou a equipe (mesma regra do agendamento): o mentorado não cancela por aqui.
