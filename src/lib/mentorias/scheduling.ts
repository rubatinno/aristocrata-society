/**
 * Geração de horários — cópia fiel de mentoria-scheduler/src/lib/scheduling.ts
 * (mesmo comportamento do societyagendamentos.app). Funções puras.
 */
import { addDays, addMinutes, areIntervalsOverlapping, isBefore } from "date-fns";
import { fromZonedTime } from "date-fns-tz";

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface Window {
  start_time: string; // HH:mm[:ss]
  end_time: string;
  is_active: boolean;
  required_call_number: number | null;
}
export interface RuleWindow extends Window { weekday: number }
export interface DateWindow extends Window { date: string }

export interface BusyRange { starts_at: string; ends_at: string }
export interface Slot { startsAt: Date; endsAt: Date }

export function dateKey(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export function weekdayFromDateKey(key: string): Weekday {
  return new Date(`${key}T12:00:00Z`).getUTCDay() as Weekday;
}

/** `required` null = horário aberto a qualquer mentorado; senão, só para quem está exatamente nessa Nª chamada. */
export function matchesCallNumber(required: number | null, menteeCallNumber: number): boolean {
  return required === null || required === menteeCallNumber;
}

/** Próximos `days` dias (yyyy-MM-dd) no calendário do mentor, começando hoje. */
export function listCandidateDateKeys(days: number, timeZone: string, from: Date = new Date()): string[] {
  const anchor = new Date(`${dateKey(from, timeZone)}T12:00:00Z`);
  return Array.from({ length: days }, (_, i) => addDays(anchor, i).toISOString().slice(0, 10));
}

export function zonedDateTime(day: string, time: string, timeZone: string): Date {
  return fromZonedTime(`${day}T${time.slice(0, 5)}`, timeZone);
}

/** Horários livres de um dia, já em UTC. O buffer separa slots; não é somado aos horários ocupados. */
export function buildDaySlots(input: {
  dateKey: string;
  weekday: Weekday;
  rules: RuleWindow[];
  dateRules?: DateWindow[];
  timeZone: string;
  sessionDurationMinutes: number;
  bufferMinutes: number;
  busyRanges: BusyRange[];
  now?: Date;
  minNoticeMinutes?: number;
}): Slot[] {
  const { dateKey: day, weekday, rules, dateRules = [], timeZone, sessionDurationMinutes, bufferMinutes, busyRanges, now = new Date(), minNoticeMinutes = 60 } = input;
  const step = sessionDurationMinutes + bufferMinutes;
  const earliestStart = addMinutes(now, minNoticeMinutes);
  const busy = busyRanges.map((b) => ({ start: new Date(b.starts_at), end: new Date(b.ends_at) }));
  const windows = [
    ...rules.filter((r) => r.is_active && r.weekday === weekday),
    ...dateRules.filter((d) => d.is_active && d.date === day),
  ];
  const slots: Slot[] = [];
  for (const w of windows) {
    let cursor = zonedDateTime(day, w.start_time, timeZone);
    const windowEnd = zonedDateTime(day, w.end_time, timeZone);
    while (true) {
      const slotEnd = addMinutes(cursor, sessionDurationMinutes);
      if (slotEnd > windowEnd) break;
      const overlaps = busy.some((b) => areIntervalsOverlapping({ start: cursor, end: slotEnd }, b, { inclusive: false }));
      if (!isBefore(cursor, earliestStart) && !overlaps) slots.push({ startsAt: cursor, endsAt: slotEnd });
      cursor = addMinutes(cursor, step);
    }
  }
  return slots.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

/* -------- Datas "do servidor": em produção o agendamento roda em UTC; aqui fixamos UTC. -------- */

/** Domingo 00:00 UTC da semana de `d` (o limite semanal libera todo domingo). */
export function startOfWeekUtc(d: Date): Date {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  x.setUTCDate(x.getUTCDate() - x.getUTCDay());
  return x;
}
export function startOfMonthUtc(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}
/** Igual a addDays(endOfMonth(d), 1) em UTC: dia 1º do mês seguinte às 23:59:59.999 (sim, o 1º entra na conta, como no agendamento). */
export function monthLimitEndUtc(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 2) - 1);
}
/** `${starts_at}T00:00:00` no relógio do servidor (UTC) + dias de plano. */
export function planEndUtc(startsAt: string, durationDays: number): Date {
  const x = new Date(`${startsAt}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + durationDays);
  return x;
}
