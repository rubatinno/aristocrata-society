import "server-only";
import { sys } from "@/lib/db/client";
import * as svc from "@/lib/mentorias/service";
import { eventOnCancelled } from "@/lib/google/booking-events";

/**
 * Mentorias. Antes era a API HTTP do mentoria-scheduler; desde 30/11/2026 o Society
 * lê e grava direto nas tabelas dele (mesmo Supabase), com as mesmas regras
 * (src/lib/mentorias/service.ts). A interface ficou igual para as telas.
 */

export const schedulerConfigured = () => true;

export class SchedulerError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export interface SchedulerMentor {
  id: string; slug?: string | null; name: string; headline?: string | null;
  sessionDurationMinutes: number; meetingLocation?: string | null; timezone?: string | null; avatarUrl?: string | null;
}
export interface SchedulerAvailability {
  mentorId: string; menteeCallNumber?: number | null; timezone?: string | null; sessionDurationMinutes?: number | null;
  status: svc.AvailabilityStatus; weekLimit?: number; endedMessage?: string;
  days: { date: string; slots: { startsAt: string; endsAt: string }[] }[];
}
export type SchedulerBooking = svc.BookingView;

export async function listMentors(menteeEmail?: string): Promise<SchedulerMentor[]> {
  return (await svc.listMentors(menteeEmail)).map((m) => ({
    id: m.id, slug: m.slug, name: m.full_name, headline: m.headline,
    sessionDurationMinutes: m.session_duration_minutes, meetingLocation: m.meeting_location, timezone: m.timezone, avatarUrl: m.avatar_url ?? null,
  }));
}

export async function getAvailability(mentorId: string, menteeEmail: string): Promise<SchedulerAvailability> {
  const a = await svc.getAvailability(mentorId, menteeEmail);
  if (!a) throw new SchedulerError("Mentor não encontrado.", 404);
  return {
    mentorId, menteeCallNumber: a.callNumber, timezone: a.mentor.timezone, sessionDurationMinutes: a.mentor.session_duration_minutes,
    status: a.status, weekLimit: "weekLimit" in a ? a.weekLimit : undefined, endedMessage: "endedMessage" in a ? a.endedMessage : undefined, days: a.days,
  };
}

export async function listBookings(menteeEmail: string) {
  return svc.listBookings(menteeEmail);
}

export async function createBooking(input: { mentorId: string; menteeEmail: string; startsAt: string; endsAt: string; notes?: string }) {
  const r = await svc.createBooking({ ...input, notes: input.notes ?? "" });
  return r.ok ? { ok: true as const, bookingId: r.bookingId } : { ok: false as const, message: r.message, needsApproval: r.needsApproval, expired: r.expired };
}

/** Cancelar é da equipe (no agendamento o mentorado não cancela). Quem chama confere a permissão. */
export async function cancelBooking(bookingId: string) {
  const rows = await sys((tx) => tx.q(`update public.bookings set status = 'cancelada' where id = $1 and status <> 'cancelada' returning id`, [bookingId]));
  if (rows.length) await eventOnCancelled(bookingId);
  return { ok: rows.length > 0 };
}

/** Libera o e-mail como mentorado aprovado (idempotente), como o POST /mentees do scheduler. */
export async function provisionMentee(input: { email: string; fullName: string; phone?: string; planId?: string | null }) {
  const email = input.email.trim().toLowerCase();
  return sys(async (tx) => {
    const [r] = await tx.q<{ id: string; inserted: boolean }>(
      `insert into public.approved_mentees (email, full_name, phone, plan_id, status, role, starts_at)
       values ($1, $2, $3, $4, 'approved', 'mentee', current_date)
       on conflict (email) do update set status = 'approved', full_name = coalesce(public.approved_mentees.full_name, excluded.full_name),
         phone = coalesce(nullif(public.approved_mentees.phone, ''), excluded.phone), plan_id = coalesce(public.approved_mentees.plan_id, excluded.plan_id)
       returning id, (xmax = 0) as inserted`,
      [email, input.fullName, input.phone ?? null, input.planId ?? null]);
    return { menteeId: r!.id, created: r!.inserted };
  });
}

export const STATUS_LABEL: Record<string, string> = {
  confirmada: "Confirmada",
  concluida: "Realizada",
  cancelada: "Cancelada",
  no_show: "Ausência",
};

/** Painel antigo do agendamento (enquanto as telas de equipe não chegam ao Society). */
export function schedulerPanelUrl(path: string): string | null {
  const base = process.env.SCHEDULER_PANEL_URL ?? "https://societyagendamentos.app";
  try { return new URL(path, base).toString(); } catch { return null; }
}
