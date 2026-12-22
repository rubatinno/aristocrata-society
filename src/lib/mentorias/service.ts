import "server-only";
import { addDays } from "date-fns";
import { eventOnBooked } from "@/lib/google/booking-events";
import { sys, type Tx } from "@/lib/db/client";
import {
  buildDaySlots, dateKey, listCandidateDateKeys, matchesCallNumber, monthLimitEndUtc, planEndUtc,
  startOfMonthUtc, startOfWeekUtc, weekdayFromDateKey, zonedDateTime, type DateWindow, type RuleWindow,
} from "./scheduling";

/**
 * Mentorias direto nas tabelas do agendamento (schema public do Supabase).
 * Regras copiadas de mentoria-scheduler/src/lib/booking-service.ts e app/agendar:
 * qualquer mudança aqui precisa continuar idêntica ao que o societyagendamentos.app faz.
 * Roda como sistema (equivale ao service role do scheduler): quem chama confere quem é o usuário.
 */

const DEFAULT_CALLS_PER_WEEK = 1;

/** Executor de transação (sistema). Os testes trocam por uma réplica em memória. */
let run: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T> = sys;
export function __useTxRunner(r: typeof run) { run = r; }
/** Transação de sistema usada por todo o módulo de mentorias. */
export function txRun<T>(fn: (tx: Tx) => Promise<T>) { return run(fn); }

export const MSG = {
  pending: "Sua conta ainda não foi aprovada por um mentor, então esse horário não ficou reservado. Envie uma mensagem no grupo da mentoria solicitando acesso e, assim que for aprovado, volte aqui e marque novamente — a aprovação não agenda automaticamente o horário que você escolheu agora.",
  rejected: "Seu acesso não foi aprovado. Envie um e-mail para o grupo da mentoria para mais informações.",
  gone: "Esse horário não está mais disponível.",
  taken: "Esse horário acabou de ser reservado. Escolha outro.",
  wrongCall: "Esse horário não está mais disponível pro seu momento atual de mentoria. Escolha outro.",
  month: "Você atingiu o limite de chamadas deste mês no seu plano.",
  failed: "Não foi possível confirmar o agendamento. Tente novamente.",
};
const weekMsg = (limit: number) => limit === 1
  ? "Só é permitida uma mentoria por semana. Você já tem uma chamada marcada nesta semana — você poderá marcar a próxima a partir de domingo."
  : `Você atingiu o limite de ${limit} chamadas por semana do seu plano. Você poderá marcar novamente a partir de domingo.`;

const longDate = (d: Date) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" }).format(d);
function expiredMsg(i: { reason: "duration" | "calls"; startsAt: string; endDate: Date | null; used?: number; limit?: number; note?: string | null }) {
  const start = longDate(new Date(`${i.startsAt}T12:00:00Z`));
  const periodo = i.endDate ? `${start} até ${longDate(i.endDate)}` : `Início em ${start}`;
  const motivo = i.note?.trim() ? i.note.trim() : i.reason === "duration" ? "o prazo da sua mentoria chegou ao fim." : `o número de chamadas do seu plano foi atingido (${i.used} de ${i.limit} chamadas realizadas).`;
  return ["Sua mentoria chegou ao fim.", "", `Período: ${periodo}`, `Motivo: ${motivo}`, "", "Obrigado por todo esse tempo com a gente e por confiar na Aristocrata Society!", "Para renovar, fale com a gente: https://delfrancco.com/whatsapp"].join("\n");
}

export interface MentorRow {
  id: string; full_name: string; headline: string | null; slug: string | null; timezone: string;
  session_duration_minutes: number; buffer_minutes: number; meeting_location: string | null;
  recurring_enabled: boolean; booking_window_days: number; min_notice_hours: string | number; avatar_url?: string | null;
}
interface Approval {
  id: string; email: string; full_name: string | null; phone: string | null; status: "pending" | "approved" | "rejected";
  role: string; plan_id: string | null; starts_at: string; total_calls_override: number | null; duration_days_override: number | null;
  calls_adjust: number; access_block: "duration" | "calls" | null; access_block_note: string | null;
}
interface Plan { calls_per_week: number | null; calls_per_month: number | null; total_calls: number | null; duration_days: number | null }

const norm = (e: string) => e.trim().toLowerCase();

async function approvalOf(tx: Tx, email: string) {
  const [a] = await tx.q<Approval>(`select id, email, full_name, phone, status, role, plan_id, starts_at::text, total_calls_override, duration_days_override, calls_adjust, access_block, access_block_note from public.approved_mentees where email = $1`, [norm(email)]);
  return a ?? null;
}
async function planOf(tx: Tx, id: string | null) {
  if (!id) return null;
  const [p] = await tx.q<Plan>(`select calls_per_week, calls_per_month, total_calls, duration_days from public.plans where id = $1`, [id]);
  return p ?? null;
}
async function countBookings(tx: Tx, email: string, from?: Date, to?: Date) {
  const [r] = await tx.q<{ n: number }>(
    `select count(*)::int as n from public.bookings where mentee_email = $1 and status <> 'cancelada'
       and ($2::timestamptz is null or starts_at >= $2) and ($3::timestamptz is null or starts_at < $3)`,
    [norm(email), from?.toISOString() ?? null, to?.toISOString() ?? null]);
  return r?.n ?? 0;
}
export async function callNumberOf(tx: Tx, email: string) {
  const [r] = await tx.q<{ n: number }>(
    `select (count(*) + coalesce((select calls_adjust from public.approved_mentees where email = $1), 0))::int as n from public.bookings where mentee_email = $1 and status in ('concluida', 'no_show')`, [norm(email)]);
  return (r?.n ?? 0) + 1;
}
async function mentorRow(tx: Tx, id: string) {
  const [m] = await tx.q<MentorRow>(
    `select id, full_name, headline, slug, timezone, session_duration_minutes, buffer_minutes, meeting_location,
            recurring_enabled, booking_window_days, min_notice_hours from public.profiles where id = $1`, [id]);
  return m ?? null;
}
async function windowsOf(tx: Tx, mentorId: string) {
  const rules = await tx.q<RuleWindow>(`select weekday, start_time::text, end_time::text, is_active, required_call_number from public.availability_rules where mentor_id = $1 and is_active`, [mentorId]);
  const dates = await tx.q<DateWindow>(`select date::text, start_time::text, end_time::text, is_active, required_call_number from public.availability_dates where mentor_id = $1 and is_active and date >= current_date - 1`, [mentorId]);
  return { rules, dates };
}

/** Mentores que têm horário para este mentorado (mesma regra da tela /agendar). */
export async function listMentors(email?: string) {
  return run(async (tx) => {
    const callNumber = email ? await callNumberOf(tx, email) : null;
    const mentors = await tx.q<MentorRow>(
      `select id, full_name, headline, slug, timezone, session_duration_minutes, buffer_minutes, meeting_location,
              recurring_enabled, booking_window_days, min_notice_hours, avatar_url from public.profiles
        where exists (select 1 from society.user_roles r where r.user_id = public.profiles.id and r.role = 'mentor') order by full_name`);
    const out: MentorRow[] = [];
    for (const m of mentors) {
      const { rules, dates } = await windowsOf(tx, m.id);
      const eligible = [...(m.recurring_enabled ? rules : []), ...dates].filter((w) => callNumber == null || matchesCallNumber(w.required_call_number, callNumber));
      if (eligible.length) out.push(m);
    }
    return out;
  });
}

export type AvailabilityStatus = "ok" | "pending" | "rejected" | "week_limit" | "ended";

/**
 * Plano encerrado: passou da validade ou já tem todas as chamadas do plano
 * (marcadas ou feitas, sem contar canceladas). Encerrado não agenda mais.
 */
async function planEnded(tx: Tx, a: Approval, plan: Awaited<ReturnType<typeof planOf>>, now: Date) {
  const durationDays = a.duration_days_override ?? plan?.duration_days ?? null;
  const totalCalls = a.total_calls_override ?? plan?.total_calls ?? null;
  const planEnd = durationDays ? planEndUtc(a.starts_at, durationDays) : null;
  // Bloqueio manual da equipe: vale mesmo com prazo e chamadas sobrando.
  if (a.access_block) return { reason: a.access_block, message: expiredMsg({ reason: a.access_block, startsAt: a.starts_at, endDate: planEnd, used: (await countBookings(tx, a.email)) + a.calls_adjust, limit: totalCalls ?? undefined, note: a.access_block_note }) };
  if (planEnd && now > planEnd) return { reason: "duration" as const, message: expiredMsg({ reason: "duration", startsAt: a.starts_at, endDate: planEnd }) };
  if (totalCalls) {
    const total = (await countBookings(tx, a.email)) + a.calls_adjust;
    if (total >= totalCalls) return { reason: "calls" as const, message: expiredMsg({ reason: "calls", startsAt: a.starts_at, endDate: planEnd, used: total, limit: totalCalls }) };
  }
  return null;
}

/** Horários livres do mentor para este mentorado. Pendente/reprovado não recebe horários. */
export async function getAvailability(mentorId: string, email: string, now = new Date()) {
  return run(async (tx) => {
    const m = await mentorRow(tx, mentorId);
    if (!m) return null;
    const approval = await approvalOf(tx, email);
    const callNumber = await callNumberOf(tx, email);
    const base = { mentor: m, callNumber, days: [] as { date: string; slots: { startsAt: string; endsAt: string }[] }[] };
    if (!approval || approval.status === "pending") return { ...base, status: "pending" as AvailabilityStatus };
    if (approval.status === "rejected") return { ...base, status: "rejected" as AvailabilityStatus };
    const plan = await planOf(tx, approval.plan_id);
    const ended = await planEnded(tx, approval, plan, now);
    if (ended) return { ...base, status: "ended" as AvailabilityStatus, endedMessage: ended.message };
    const weekStart = startOfWeekUtc(now);
    const weekLimit = plan?.calls_per_week ?? DEFAULT_CALLS_PER_WEEK;
    const weekReached = (await countBookings(tx, email, weekStart, addDays(weekStart, 7))) >= weekLimit;

    const { rules, dates } = await windowsOf(tx, m.id);
    const ok = <T extends { required_call_number: number | null }>(w: T) => matchesCallNumber(w.required_call_number, callNumber);
    const windowDays = m.booking_window_days;
    const busy = await tx.q<{ starts_at: string; ends_at: string }>(
      `select starts_at::text, ends_at::text from public.bookings where mentor_id = $1 and status <> 'cancelada' and starts_at < $3 and ends_at > $2`,
      [m.id, now.toISOString(), addDays(now, windowDays + 1).toISOString()]);
    const days = listCandidateDateKeys(windowDays, m.timezone, now).map((key) => ({
      date: key,
      slots: buildDaySlots({
        dateKey: key, weekday: weekdayFromDateKey(key),
        rules: m.recurring_enabled ? rules.filter(ok) : [], dateRules: dates.filter(ok),
        timeZone: m.timezone, sessionDurationMinutes: m.session_duration_minutes, bufferMinutes: m.buffer_minutes,
        busyRanges: busy, now, minNoticeMinutes: Math.round(Number(m.min_notice_hours) * 60),
      }).map((s) => ({ startsAt: s.startsAt.toISOString(), endsAt: s.endsAt.toISOString() })),
    })).filter((d) => d.slots.length);
    return { ...base, status: (weekReached ? "week_limit" : "ok") as AvailabilityStatus, weekLimit, days };
  });
}

export type BookingResult = { ok: true; bookingId: string } | { ok: false; message: string; needsApproval?: boolean; expired?: boolean };

/** Mesmas checagens de createBookingForMentee, na mesma ordem. */
export async function createBooking(input: { mentorId: string; menteeEmail: string; startsAt: string; endsAt: string; notes: string }, now = new Date()): Promise<BookingResult> {
  const result = await insertBooking(input, now);
  if (result.ok) await eventOnBooked(result.bookingId); // depois do commit
  return result;
}

async function insertBooking(input: { mentorId: string; menteeEmail: string; startsAt: string; endsAt: string; notes: string }, now = new Date()): Promise<BookingResult> {
  if (new Date(input.startsAt) <= now) return { ok: false, message: MSG.gone };
  const email = norm(input.menteeEmail);
  return run(async (tx) => {
    const approval = await approvalOf(tx, email);
    if (!approval || approval.status === "pending") return { ok: false, needsApproval: true, message: MSG.pending };
    if (approval.status === "rejected") return { ok: false, needsApproval: true, message: MSG.rejected };
    const plan = await planOf(tx, approval.plan_id);
    const start = new Date(input.startsAt);
    const ended = await planEnded(tx, approval, plan, now);
    if (ended) return { ok: false, expired: true, message: ended.message };
    if (plan?.calls_per_month && (await countBookings(tx, email, startOfMonthUtc(start), monthLimitEndUtc(start))) >= plan.calls_per_month) {
      return { ok: false, message: MSG.month };
    }
    const weekLimit = plan?.calls_per_week ?? DEFAULT_CALLS_PER_WEEK;
    const ws = startOfWeekUtc(start);
    if ((await countBookings(tx, email, ws, addDays(ws, 7))) >= weekLimit) return { ok: false, message: weekMsg(weekLimit) };

    const m = await mentorRow(tx, input.mentorId);
    if (m) {
      const callNumber = await callNumberOf(tx, email);
      const key = dateKey(start, m.timezone);
      const wd = weekdayFromDateKey(key);
      const { rules, dates } = await windowsOf(tx, m.id);
      const candidates = [...dates.filter((d) => d.date === key), ...(m.recurring_enabled ? rules.filter((r) => r.weekday === wd) : [])];
      const eligible = candidates.some((w) => matchesCallNumber(w.required_call_number, callNumber)
        && start >= zonedDateTime(key, w.start_time, m.timezone) && start < zonedDateTime(key, w.end_time, m.timezone));
      if (!eligible) return { ok: false, message: MSG.wrongCall };
    }
    const busy = await tx.q(`select 1 from public.bookings where mentor_id = $1 and status <> 'cancelada' and starts_at < $3 and ends_at > $2 limit 1`, [input.mentorId, input.startsAt, input.endsAt]);
    if (busy.length) return { ok: false, message: MSG.taken };

    const [mp] = await tx.q<{ id: string; full_name: string | null; phone: string | null }>(`select id, full_name, phone from public.mentee_profiles where lower(email) = $1 limit 1`, [email]);
    try {
      await tx.q(`savepoint book`);
      const [row] = await tx.q<{ id: string }>(
        `insert into public.bookings (mentor_id, mentee_id, mentee_name, mentee_email, mentee_phone, notes, starts_at, ends_at, status, meeting_link)
         values ($1, $2, $3, $4, $5, $6, $7, $8, 'confirmada', null) returning id`,
        [input.mentorId, mp?.id ?? null, mp?.full_name ?? approval.full_name ?? email, email, mp?.phone ?? approval.phone ?? "", input.notes.trim() || null, input.startsAt, input.endsAt]);
      await tx.q(`release savepoint book`);
      return { ok: true, bookingId: row!.id };
    } catch (err) {
      await tx.q(`rollback to savepoint book`);
      if (String((err as { code?: string }).code ?? (err as Error).message).includes("23P01") || String((err as Error).message).includes("bookings_no_overlap")) return { ok: false, message: MSG.taken };
      console.error("[mentorias] falha ao gravar reserva", err);
      return { ok: false, message: MSG.failed };
    }
  });
}

export interface BookingView { id: string; mentorId: string; mentorName: string | null; startsAt: string; endsAt: string; status: string; meetingLink: string | null; notes: string | null }

export async function listBookings(email: string): Promise<BookingView[]> {
  return run((tx) => tx.q<BookingView>(
    `select b.id, b.mentor_id as "mentorId", p.full_name as "mentorName", b.starts_at::text as "startsAt", b.ends_at::text as "endsAt",
            b.status, b.meeting_link as "meetingLink", b.notes
       from public.bookings b left join public.profiles p on p.id = b.mentor_id
      where b.mentee_email = $1 order by b.starts_at desc`, [norm(email)]));
}

/**
 * "Onboarding" é sempre a primeira chamada: só pode ser marcada por quem ainda não fez nenhuma
 * (realizada ou ausência) e não tem outro onboarding marcado.
 */
export async function onboardingDisponivel(email: string): Promise<boolean> {
  return run(async (tx) => {
    const [r] = await tx.q<{ n: number }>(
      `select count(*)::int as n from public.bookings
        where mentee_email = $1
          and (status in ('concluida', 'no_show')
               or (status = 'confirmada' and notes ~* '^\\[Aristocrata (Society|Protocol)\\] Onboarding( — |$)'))`, [norm(email)]);
    return (r?.n ?? 0) === 0;
  });
}

/** Situação do mentorado no agendamento (aprovação + plano + uso), para as telas. */
export async function menteeStanding(email: string, now = new Date()) {
  return run(async (tx) => {
    const a = await approvalOf(tx, email);
    if (!a) return null;
    const plan = await planOf(tx, a.plan_id);
    const ended = a.status === "approved" ? await planEnded(tx, a, plan, now) : null;
    const [used] = await tx.q<{ n: number }>(`select count(*)::int as n from public.bookings where mentee_email = $1 and status in ('concluida', 'no_show')`, [norm(email)]);
    const usedTotal = (used?.n ?? 0) + a.calls_adjust;
    const [planName] = a.plan_id ? await tx.q<{ name: string }>(`select name from public.plans where id = $1`, [a.plan_id]) : [];
    const durationDays = a.duration_days_override ?? plan?.duration_days ?? null;
    return {
      status: a.status, role: a.role, planName: planName?.name ?? null,
      totalCalls: a.total_calls_override ?? plan?.total_calls ?? null, used: usedTotal, adjust: a.calls_adjust, realUsed: used?.n ?? 0,
      block: a.access_block, blockNote: a.access_block_note,
      callsPerWeek: plan?.calls_per_week ?? DEFAULT_CALLS_PER_WEEK,
      callsPerMonth: plan?.calls_per_month ?? null,
      startsAt: a.starts_at, endsAt: durationDays ? planEndUtc(a.starts_at, durationDays).toISOString().slice(0, 10) : null,
      ended, // { reason: "duration" | "calls", message } quando o plano acabou
    };
  });
}

/** Links que a equipe deixou para o mentorado (mentee_links) + link do grupo (approved_mentees.group_link). */
export async function menteeLinks(email: string) {
  return run(async (tx) => {
    const [a] = await tx.q<{ id: string; group_link: string | null }>(`select id, group_link from public.approved_mentees where email = $1`, [norm(email)]);
    if (!a) return { group: null as string | null, links: [] as { id: string; title: string; url: string }[] };
    const links = await tx.q<{ id: string; title: string; url: string }>(`select id, title, url from public.mentee_links where mentee_id = $1 order by created_at`, [a.id]);
    return { group: a.group_link, links };
  });
}

export interface MesChamadas { mes: string; realizadas: number; ausencias: number; canceladas: number; marcadas: number; lista: { startsAt: string; status: string; mentor: string | null }[] }

/** Chamadas do mentorado agrupadas por mês de calendário (horário de Brasília), de `from` a `to` (YYYY-MM-DD). */
export async function chamadasPorMes(email: string, from: string, to: string): Promise<MesChamadas[]> {
  return run(async (tx) => {
    const rows = await tx.q<{ starts_at: string; status: string; mentor: string | null; mes: string }>(
      `select b.starts_at::text, b.status, m.full_name as mentor, to_char(b.starts_at at time zone 'America/Sao_Paulo', 'YYYY-MM') as mes
         from public.bookings b left join public.profiles m on m.id = b.mentor_id
        where b.mentee_email = $1
          and (b.starts_at at time zone 'America/Sao_Paulo')::date between $2::date and $3::date
        order by b.starts_at`, [norm(email), from, to]);
    const by = new Map<string, MesChamadas>();
    for (const r of rows) {
      const m = by.get(r.mes) ?? { mes: r.mes, realizadas: 0, ausencias: 0, canceladas: 0, marcadas: 0, lista: [] };
      if (r.status === "concluida") m.realizadas++;
      else if (r.status === "no_show") m.ausencias++;
      else if (r.status === "cancelada") m.canceladas++;
      else m.marcadas++;
      m.lista.push({ startsAt: r.starts_at, status: r.status, mentor: r.mentor });
      by.set(r.mes, m);
    }
    return [...by.values()];
  });
}
