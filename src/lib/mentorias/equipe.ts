import "server-only";
import type { Tx } from "@/lib/db/client";
import { eventOnBooked, eventOnCancelled, eventOnRescheduled } from "@/lib/google/booking-events";
import { txRun as sys } from "./service";
import { zonedDateTime } from "./scheduling";

/**
 * Lado da equipe das mentorias, nas tabelas do agendamento. Regras de
 * mentoria-scheduler/src/app/dashboard/{agenda,disponibilidade,planos,financeiro}/actions.ts:
 * - mentor mexe só nas próprias chamadas; admin mexe em todas;
 * - qualquer status pode ir para qualquer outro (não há máquina de estados);
 * - reagendar mantém a duração e exige início no futuro;
 * - chamada manual pula as regras do plano (pode nascer como realizada);
 * - salvar a semana apaga e recria as regras SEM nº de chamada e liga/desliga o recorrente;
 * - salvar datas apaga e recria as janelas por data, mantém o nº de chamada e recusa janela no passado.
 */

export type Actor = { id: string; isAdmin: boolean };
export type BookingStatus = "confirmada" | "concluida" | "cancelada" | "no_show";

export interface StaffBooking {
  id: string; mentor_id: string; mentor_name: string | null; mentee_name: string; mentee_email: string; mentee_phone: string | null;
  notes: string | null; starts_at: string; ends_at: string; status: BookingStatus; timezone: string;
}

export const isMentor = (actorId: string) => sys(async (tx) => (await tx.q(`select 1 from public.profiles where id = $1`, [actorId])).length > 0);

export async function staffBookings(actor: Actor, opts: { scope: "mine" | "all"; from: string; to: string }) {
  return sys((tx) => tx.q<StaffBooking>(
    `select b.id, b.mentor_id, p.full_name as mentor_name, b.mentee_name, b.mentee_email, b.mentee_phone, b.notes,
            b.starts_at::text, b.ends_at::text, b.status, coalesce(p.timezone, 'America/Sao_Paulo') as timezone
       from public.bookings b left join public.profiles p on p.id = b.mentor_id
      where b.starts_at >= $1 and b.starts_at < $2 and ($3::uuid is null or b.mentor_id = $3)
      order by b.starts_at`,
    [opts.from, opts.to, opts.scope === "all" && actor.isAdmin ? null : actor.id]));
}

/** Confirmadas cujo horário já passou: precisam virar realizada, ausência ou cancelada. */
export async function pendingResolution(actor: Actor, scope: "mine" | "all") {
  return sys((tx) => tx.q<StaffBooking>(
    `select b.id, b.mentor_id, p.full_name as mentor_name, b.mentee_name, b.mentee_email, b.mentee_phone, b.notes,
            b.starts_at::text, b.ends_at::text, b.status, coalesce(p.timezone, 'America/Sao_Paulo') as timezone
       from public.bookings b left join public.profiles p on p.id = b.mentor_id
      where b.status = 'confirmada' and b.starts_at < now() and ($1::uuid is null or b.mentor_id = $1)
      order by b.starts_at`, [scope === "all" && actor.isAdmin ? null : actor.id]));
}

async function ownBooking(tx: Tx, actor: Actor, id: string) {
  const [b] = await tx.q<{ id: string; mentor_id: string; starts_at: string; ends_at: string }>(`select id, mentor_id, starts_at::text, ends_at::text from public.bookings where id = $1`, [id]);
  if (!b || (!actor.isAdmin && b.mentor_id !== actor.id)) return null;
  return b;
}

export async function setStatus(actor: Actor, id: string, status: BookingStatus) {
  const r = await sys(async (tx) => {
    if (!(await ownBooking(tx, actor, id))) return { ok: false as const, error: "Chamada não encontrada." };
    await tx.q(`update public.bookings set status = $2 where id = $1`, [id, status]);
    return { ok: true as const };
  });
  if (r.ok && status === "cancelada") await eventOnCancelled(id);
  return r;
}

const overlapMsg = "Esse horário conflita com outra chamada do mentor.";
async function writeGuarded(tx: Tx, fn: () => Promise<unknown>) {
  try {
    await tx.q(`savepoint w`);
    await fn();
    await tx.q(`release savepoint w`);
    return { ok: true as const };
  } catch (err) {
    await tx.q(`rollback to savepoint w`);
    const m = String((err as Error).message);
    if (m.includes("bookings_no_overlap") || (err as { code?: string }).code === "23P01") return { ok: false as const, error: overlapMsg };
    throw err;
  }
}

/** Reagendar: mesma duração, início no futuro; admin pode trocar o mentor. */
export async function reschedule(actor: Actor, id: string, startsAtIso: string, newMentorId?: string) {
  let before = { mentorId: "", eventId: null as string | null };
  const r = await sys(async (tx) => {
    const b = await ownBooking(tx, actor, id);
    if (!b) return { ok: false as const, error: "Chamada não encontrada." };
    const start = new Date(startsAtIso);
    // Só trocar o mentor (mesmo horário) vale também para chamada passada e não mexe no status.
    const soMentor = actor.isAdmin && !!newMentorId && Math.abs(start.getTime() - new Date(b.starts_at).getTime()) < 60_000;
    if (!soMentor && !(start.getTime() > Date.now())) return { ok: false as const, error: "Escolha um horário no futuro." };
    const duration = new Date(b.ends_at).getTime() - new Date(b.starts_at).getTime();
    const mentorId = actor.isAdmin && newMentorId ? newMentorId : b.mentor_id;
    const [ev] = await tx.q<{ google_event_id: string | null }>(`select google_event_id from public.bookings where id = $1`, [id]);
    before = { mentorId: b.mentor_id, eventId: ev?.google_event_id ?? null };
    return writeGuarded(tx, () => tx.q(`update public.bookings set starts_at = $2, ends_at = $3, mentor_id = $4, status = case when $5::boolean then status else 'confirmada' end where id = $1`,
      [id, start.toISOString(), new Date(start.getTime() + duration).toISOString(), mentorId, soMentor]));
  });
  if (r.ok) await eventOnRescheduled(id, before);
  return r;
}

/** Chamada lançada pela equipe: não passa pelas regras do plano. */
export async function manualBooking(actor: Actor, input: { mentorId: string; menteeEmail: string; startsAtIso: string; status: "confirmada" | "concluida"; notes: string; durationMinutes?: number }) {
  if (!actor.isAdmin && input.mentorId !== actor.id) return { ok: false as const, error: "Você só lança chamadas na sua agenda." };
  let bookingId: string | undefined;
  const r = await sys(async (tx) => {
    const email = input.menteeEmail.trim().toLowerCase();
    const [m] = await tx.q<{ session_duration_minutes: number }>(`select session_duration_minutes from public.profiles where id = $1`, [input.mentorId]);
    if (!m) return { ok: false as const, error: "Mentor não encontrado." };
    const [mp] = await tx.q<{ id: string; full_name: string | null; phone: string | null }>(`select id, full_name, phone from public.mentee_profiles where lower(email) = $1 limit 1`, [email]);
    const [am] = await tx.q<{ full_name: string | null; phone: string | null }>(`select full_name, phone from public.approved_mentees where email = $1`, [email]);
    if (!mp && !am) return { ok: false as const, error: "Mentorado não encontrado no agendamento." };
    const start = new Date(input.startsAtIso);
    const end = new Date(start.getTime() + (input.durationMinutes || m.session_duration_minutes) * 60_000);
    return writeGuarded(tx, async () => {
      const [row] = await tx.q<{ id: string }>(
      `insert into public.bookings (mentor_id, mentee_id, mentee_name, mentee_email, mentee_phone, notes, starts_at, ends_at, status)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
      [input.mentorId, mp?.id ?? null, mp?.full_name ?? am?.full_name ?? email, email, mp?.phone ?? am?.phone ?? "", input.notes.trim() || null, start.toISOString(), end.toISOString(), input.status]);
      bookingId = row?.id;
    });
  });
  if (r.ok && bookingId) await eventOnBooked(bookingId);
  return r;
}

/* ------------------------------------------------------------- disponibilidade */

export interface MentorSettings {
  id: string; full_name: string; timezone: string; session_duration_minutes: number; buffer_minutes: number;
  recurring_enabled: boolean; booking_window_days: number; min_notice_hours: number; meeting_location: string | null; headline: string | null;
}
export interface WeeklyRule { weekday: number; start_time: string; end_time: string }
export interface DateRule { date: string; start_time: string; end_time: string; required_call_number: number | null }

export async function mentorAvailability(mentorId: string) {
  return sys(async (tx) => {
    const [s] = await tx.q<MentorSettings>(
      `select id, full_name, timezone, session_duration_minutes, buffer_minutes, recurring_enabled, booking_window_days,
              min_notice_hours::float as min_notice_hours, meeting_location, headline from public.profiles where id = $1`, [mentorId]);
    if (!s) return null;
    const rules = await tx.q<WeeklyRule>(`select weekday, left(start_time::text, 5) as start_time, left(end_time::text, 5) as end_time from public.availability_rules where mentor_id = $1 and is_active order by weekday, start_time`, [mentorId]);
    const dates = await tx.q<DateRule>(`select date::text, left(start_time::text, 5) as start_time, left(end_time::text, 5) as end_time, required_call_number from public.availability_dates where mentor_id = $1 and is_active and date >= current_date order by date, start_time`, [mentorId]);
    return { settings: s, rules, dates };
  });
}

export async function saveSettings(mentorId: string, s: Pick<MentorSettings, "session_duration_minutes" | "buffer_minutes" | "booking_window_days" | "min_notice_hours" | "meeting_location" | "headline">) {
  await sys((tx) => tx.q(
    `update public.profiles set session_duration_minutes = $2, buffer_minutes = $3, booking_window_days = $4, min_notice_hours = $5, meeting_location = $6, headline = $7 where id = $1`,
    [mentorId, s.session_duration_minutes, s.buffer_minutes, s.booking_window_days, s.min_notice_hours, s.meeting_location, s.headline]));
}

/** Igual ao saveAvailability do scheduler: recria a semana sem nº de chamada e grava o liga/desliga. */
export async function saveWeekly(mentorId: string, recurring: boolean, rules: WeeklyRule[]) {
  await sys(async (tx) => {
    await tx.q(`delete from public.availability_rules where mentor_id = $1`, [mentorId]);
    for (const r of rules) await tx.q(`insert into public.availability_rules (mentor_id, weekday, start_time, end_time, is_active) values ($1, $2, $3, $4, true)`, [mentorId, r.weekday, r.start_time, r.end_time]);
    await tx.q(`update public.profiles set recurring_enabled = $2 where id = $1`, [mentorId, recurring]);
  });
}

/** Igual ao saveDateOverrides: recria as datas (de hoje em diante), mantém nº de chamada, recusa janela que já passou. */
export async function saveDates(mentorId: string, dates: DateRule[]) {
  return sys(async (tx) => {
    const [m] = await tx.q<{ timezone: string }>(`select timezone from public.profiles where id = $1`, [mentorId]);
    const tz = m?.timezone ?? "America/Sao_Paulo";
    const now = Date.now();
    const past = dates.find((d) => zonedDateTime(d.date, d.end_time, tz).getTime() <= now);
    if (past) return { ok: false as const, error: `A janela de ${past.date.split("-").reverse().join("/")} ${past.start_time}–${past.end_time} já passou.` };
    await tx.q(`delete from public.availability_dates where mentor_id = $1 and date >= current_date`, [mentorId]);
    for (const d of dates) {
      await tx.q(`insert into public.availability_dates (mentor_id, date, start_time, end_time, is_active, required_call_number) values ($1, $2, $3, $4, true, $5)`,
        [mentorId, d.date, d.start_time, d.end_time, d.required_call_number]);
    }
    return { ok: true as const };
  });
}

export async function listTeam() {
  return sys((tx) => tx.q<{ id: string; full_name: string }>(`select id, full_name from public.profiles order by full_name`));
}

/* ------------------------------------------------------------------- planos */

export interface PlanRow { id: string; name: string; calls_per_week: number | null; calls_per_month: number | null; total_calls: number | null; duration_days: number | null; mentees: number }

export async function listPlans() {
  return sys((tx) => tx.q<PlanRow>(
    `select p.id, p.name, p.calls_per_week, p.calls_per_month, p.total_calls, p.duration_days,
            (select count(*)::int from public.approved_mentees a where a.plan_id = p.id and a.status = 'approved') as mentees
       from public.plans p order by p.created_at`));
}

export async function savePlan(input: { id?: string; name: string; calls_per_week: number | null; calls_per_month: number | null; total_calls: number | null; duration_days: number | null }) {
  await sys((tx) => input.id
    ? tx.q(`update public.plans set name = $2, calls_per_week = $3, calls_per_month = $4, total_calls = $5, duration_days = $6 where id = $1`,
        [input.id, input.name, input.calls_per_week, input.calls_per_month, input.total_calls, input.duration_days])
    : tx.q(`insert into public.plans (name, calls_per_week, calls_per_month, total_calls, duration_days) values ($1, $2, $3, $4, $5)`,
        [input.name, input.calls_per_week, input.calls_per_month, input.total_calls, input.duration_days]));
}

export async function deletePlan(id: string) {
  return sys(async (tx) => {
    const [n] = await tx.q<{ n: number }>(`select count(*)::int as n from public.approved_mentees where plan_id = $1`, [id]);
    if (n && n.n > 0) return { ok: false as const, error: `Há ${n.n} mentorado(s) neste plano. Troque o plano deles antes.` };
    await tx.q(`delete from public.plans where id = $1`, [id]);
    return { ok: true as const };
  });
}

/* --------------------------------------------------------------- créditos */

export interface CreditRow {
  email: string; full_name: string | null; status: string; plan_id: string | null; plan_name: string | null; starts_at: string;
  total_calls_override: number | null; duration_days_override: number | null;
  total_calls: number | null; duration_days: number | null; used: number; booked: number; next_call: string | null;
}

/** Uso por mentorado: "usadas" = realizadas + ausências (como nas telas do scheduler); "marcadas" = confirmadas futuras. */
export async function credits(email?: string) {
  return sys((tx) => tx.q<CreditRow>(
    `select a.email, a.full_name, a.status, a.plan_id, p.name as plan_name, a.starts_at::text, a.total_calls_override, a.duration_days_override,
            coalesce(a.total_calls_override, p.total_calls) as total_calls, coalesce(a.duration_days_override, p.duration_days) as duration_days,
            ((select count(*)::int from public.bookings b where b.mentee_email = a.email and b.status in ('concluida', 'no_show')) + a.calls_adjust) as used,
            (select count(*)::int from public.bookings b where b.mentee_email = a.email and b.status = 'confirmada' and b.starts_at > now()) as booked,
            (select min(b.starts_at)::text from public.bookings b where b.mentee_email = a.email and b.status = 'confirmada' and b.starts_at > now()) as next_call
       from public.approved_mentees a left join public.plans p on p.id = a.plan_id
      where a.role = 'mentee' and ($1::text is null or a.email = lower($1)) order by a.status, a.full_name nulls last`, [email ?? null]));
}

export async function setMenteePlan(email: string, input: { planId: string | null; startsAt: string; totalOverride: number | null; durationOverride: number | null }) {
  await sys((tx) => tx.q(
    `update public.approved_mentees set plan_id = $2, starts_at = $3, total_calls_override = $4, duration_days_override = $5 where email = $1`,
    [email.toLowerCase(), input.planId, input.startsAt, input.totalOverride, input.durationOverride]));
}

/**
 * Ajuste manual: define quantas chamadas o mentorado já fez e quantas restam.
 * Feitas = chamadas reais + ajuste; total (só dele) = feitas + restantes.
 */
export async function setMenteeCalls(email: string, feitas: number, restantes: number) {
  return sys(async (tx) => {
    const e = email.toLowerCase();
    const [r] = await tx.q<{ n: number }>(`select count(*)::int as n from public.bookings where mentee_email = $1 and status in ('concluida', 'no_show')`, [e]);
    const [a] = await tx.q(`select 1 from public.approved_mentees where email = $1`, [e]);
    if (!a) return { ok: false as const, error: "Mentorado não encontrado no agendamento." };
    await tx.q(`update public.approved_mentees set calls_adjust = $2, total_calls_override = $3 where email = $1`, [e, feitas - (r?.n ?? 0), feitas + restantes]);
    return { ok: true as const };
  });
}

/** Bloqueio manual do acesso ao agendamento: "duration" (prazo), "calls" (chamadas) ou null para liberar. */
export async function setAccessBlock(email: string, block: "duration" | "calls" | null, note: string | null) {
  await sys((tx) => tx.q(`update public.approved_mentees set access_block = $2, access_block_note = $3 where email = $1`, [email.toLowerCase(), block, block ? note : null]));
}

/** Chamadas marcadas (confirmadas, de agora em diante) do mentorado. */
export async function menteeUpcoming(email: string) {
  return sys((tx) => tx.q<StaffBooking>(
    `select b.id, b.mentor_id, p.full_name as mentor_name, b.mentee_name, b.mentee_email, b.mentee_phone, b.notes,
            b.starts_at::text, b.ends_at::text, b.status, coalesce(p.timezone, 'America/Sao_Paulo') as timezone
       from public.bookings b left join public.profiles p on p.id = b.mentor_id
      where b.mentee_email = $1 and b.status = 'confirmada' and b.ends_at > now() order by b.starts_at`, [email.toLowerCase()]));
}
