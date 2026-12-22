import "server-only";
import { txRun } from "@/lib/mentorias/service";
import {
  buildDaySlots, listCandidateDateKeys, matchesCallNumber, weekdayFromDateKey,
  type DateWindow, type RuleWindow,
} from "@/lib/mentorias/scheduling";

/** Leituras da API /api/v1, com o mesmo formato de resposta do scheduler. */

export async function apiMentors() {
  const rows = await txRun((tx) => tx.q<{
    id: string; full_name: string; slug: string | null; headline: string | null;
    session_duration_minutes: number; meeting_location: string | null; timezone: string;
  }>(`select id, full_name, slug, headline, session_duration_minutes, meeting_location, timezone from public.profiles where full_name <> '' order by full_name`));
  return rows.map((p) => ({
    id: p.id, slug: p.slug, name: p.full_name, headline: p.headline,
    sessionDurationMinutes: p.session_duration_minutes, meetingLocation: p.meeting_location, timezone: p.timezone,
  }));
}

export async function apiBookings(menteeEmail: string) {
  return txRun((tx) => tx.q(
    `select b.id, b.mentor_id as "mentorId", p.full_name as "mentorName", to_json(b.starts_at)#>>'{}' as "startsAt",
            to_json(b.ends_at)#>>'{}' as "endsAt", b.status, b.meeting_link as "meetingLink", b.notes
       from public.bookings b left join public.profiles p on p.id = b.mentor_id
      where b.mentee_email = $1 order by b.starts_at desc`, [menteeEmail]));
}

const MAX_DAYS = 31;

/** Como no scheduler: filtra por nº da chamada, mas não confere aprovação nem plano (isso é na reserva). */
export async function apiAvailability(mentorId: string, menteeEmail: string, daysParam: number) {
  return txRun(async (tx) => {
    const [p] = await tx.q<{
      timezone: string; recurring_enabled: boolean; booking_window_days: number; session_duration_minutes: number;
      buffer_minutes: number; min_notice_hours: string | number;
    }>(`select timezone, recurring_enabled, booking_window_days, session_duration_minutes, buffer_minutes, min_notice_hours from public.profiles where id::text = $1`, [mentorId]);
    if (!p) return null;
    const [c] = await tx.q<{ n: number }>(`select count(*)::int as n from public.bookings where mentee_email = $1 and status in ('concluida', 'no_show')`, [menteeEmail]);
    const menteeCallNumber = (c?.n ?? 0) + 1;

    const days = Math.min(Math.max(Number.isFinite(daysParam) ? daysParam : 14, 1), Math.min(p.booking_window_days, MAX_DAYS));
    const dateKeys = listCandidateDateKeys(days, p.timezone);
    const rules = p.recurring_enabled
      ? await tx.q<RuleWindow>(`select weekday, start_time::text, end_time::text, is_active, required_call_number from public.availability_rules where mentor_id = $1 and is_active`, [mentorId])
      : [];
    const dates = await tx.q<DateWindow>(`select date::text, start_time::text, end_time::text, is_active, required_call_number from public.availability_dates where mentor_id = $1 and is_active and date = any($2::text[]::date[])`, [mentorId, dateKeys]);
    const busy = await tx.q<{ starts_at: string; ends_at: string }>(
      `select to_json(starts_at)#>>'{}' as starts_at, to_json(ends_at)#>>'{}' as ends_at from public.get_busy_ranges($1, $2, $3)`,
      [mentorId, new Date().toISOString(), `${dateKeys[dateKeys.length - 1]}T23:59:59Z`]);

    const eligible = <T extends { required_call_number: number | null }>(w: T) => matchesCallNumber(w.required_call_number, menteeCallNumber);
    return {
      mentorId, menteeCallNumber, timezone: p.timezone, sessionDurationMinutes: p.session_duration_minutes,
      days: dateKeys.map((key) => ({
        date: key,
        slots: buildDaySlots({
          dateKey: key, weekday: weekdayFromDateKey(key), rules: rules.filter(eligible), dateRules: dates.filter(eligible),
          timeZone: p.timezone, sessionDurationMinutes: p.session_duration_minutes, bufferMinutes: p.buffer_minutes,
          busyRanges: busy, minNoticeMinutes: Number(p.min_notice_hours) * 60,
        }).map((s) => ({ startsAt: s.startsAt.toISOString(), endsAt: s.endsAt.toISOString() })),
      })),
    };
  });
}
