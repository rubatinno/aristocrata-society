import "server-only";
import { txRun } from "@/lib/mentorias/service";
import { createCalendarEvent, deleteCalendarEvent, getMentorAccessToken } from "./calendar";

/**
 * Evento na agenda do mentor, com as mesmas regras do scheduler. Sempre chamado DEPOIS de a
 * reserva estar gravada (fora da transação) e nunca lança erro: o agendamento não depende do Google.
 */

interface Booking {
  id: string; mentor_id: string; mentee_name: string; mentee_email: string; notes: string | null;
  starts_at: string; ends_at: string; google_event_id: string | null;
}
interface Mentor { full_name: string; timezone: string; google_calendar_connected: boolean }

async function load(bookingId: string) {
  return txRun(async (tx) => {
    const [b] = await tx.q<Booking>(
      `select id, mentor_id, mentee_name, mentee_email, notes, to_json(starts_at)#>>'{}' as starts_at,
              to_json(ends_at)#>>'{}' as ends_at, google_event_id from public.bookings where id = $1`, [bookingId]);
    if (!b) return null;
    const [m] = await tx.q<Mentor>(`select full_name, timezone, google_calendar_connected from public.profiles where id = $1`, [b.mentor_id]);
    return { b, m: m ?? null };
  });
}

async function create(accessToken: string, b: Booking, m: Mentor | null) {
  const eventId = await createCalendarEvent({
    accessToken,
    summary: `Mentoria: ${m?.full_name ?? "Mentor"} + ${b.mentee_name}`,
    description: b.notes ?? undefined,
    startsAt: new Date(b.starts_at).toISOString(),
    endsAt: new Date(b.ends_at).toISOString(),
    timeZone: m?.timezone ?? "America/Sao_Paulo",
    attendeeEmail: b.mentee_email,
  });
  if (eventId) await txRun((tx) => tx.q(`update public.bookings set google_event_id = $2 where id = $1`, [b.id, eventId]));
}

async function remove(mentorId: string, eventId: string) {
  const token = await getMentorAccessToken(mentorId);
  if (token) await deleteCalendarEvent(token, eventId);
}

async function quietly(what: string, fn: () => Promise<void>) {
  try { await fn(); } catch (err) { console.error(`Falha no Google Calendar (${what}):`, err); }
}

async function createIfConnected(bookingId: string) {
  const r = await load(bookingId);
  if (!r?.m?.google_calendar_connected) return;
  const token = await getMentorAccessToken(r.b.mentor_id);
  if (token) await create(token, r.b, r.m);
}

/** Reserva nova (mentorado, API ou lançada pela equipe). */
export const eventOnBooked = (bookingId: string) => quietly("reserva", () => createIfConnected(bookingId));

/** Cancelamento: apaga o evento (o google_event_id fica gravado, como no scheduler). */
export const eventOnCancelled = (bookingId: string) => quietly("cancelamento", async () => {
  const r = await load(bookingId);
  if (r?.b.google_event_id) await remove(r.b.mentor_id, r.b.google_event_id);
});

/** Reagendamento e/ou troca de mentor. `before` = mentor e evento antes da mudança. */
export const eventOnRescheduled = (bookingId: string, before: { mentorId: string; eventId: string | null }) =>
  quietly("reagendamento", async () => {
    const r = await load(bookingId);
    if (!r) return;
    if (r.b.mentor_id !== before.mentorId) {
      // Trocou de mentor: tira da agenda antiga; cria na nova se o novo estiver conectado.
      if (before.eventId) await quietly("mentor antigo", () => remove(before.mentorId, before.eventId!));
      await createIfConnected(bookingId);
      return;
    }
    // Mesmo mentor: só recria se já havia evento.
    if (!before.eventId) return;
    const token = await getMentorAccessToken(r.b.mentor_id);
    if (!token) return;
    await deleteCalendarEvent(token, before.eventId);
    await create(token, r.b, r.m);
  });
