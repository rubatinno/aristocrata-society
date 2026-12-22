import "server-only";
import { txRun as sys } from "./service";
import { Regra } from "./pessoas";
import type { StaffBooking } from "./equipe";

/** Gestão, financeiro, controle, chamadas gerais, Discord e perfil do mentor: mesmas contas do agendamento. */
const q = <T>(text: string, params: unknown[] = []) => sys((tx) => tx.q<T>(text, params));

const BOOKING = `select b.id, b.mentor_id, coalesce(p.full_name, 'Mentor removido') as mentor_name, b.mentee_name, b.mentee_email, b.mentee_phone, b.notes,
  b.starts_at::text, b.ends_at::text, b.status, coalesce(p.timezone, 'America/Sao_Paulo') as timezone
  from public.bookings b left join public.profiles p on p.id = b.mentor_id`;
const SP = "America/Sao_Paulo";

export const mentores = () => q<{ id: string; full_name: string }>(`select id, coalesce(nullif(full_name, ''), slug) as full_name from public.profiles order by full_name`);

export const chamadasDoDia = (day: string, tz: string) => q<StaffBooking>(
  `${BOOKING} where b.starts_at >= ($1::date)::timestamp at time zone $2 and b.starts_at < ($1::date + 1)::timestamp at time zone $2 order by b.starts_at`, [day, tz]);

export interface ChamadaDetalhada extends StaffBooking {
  mentor_avatar: string | null; plan_name: string | null; plan_total: number | null; per_month: number | null;
  numero: number; feitas: number; no_mes: number;
}
/** Chamadas do dia com o contexto do mentorado: número da chamada no plano, total do plano e uso do mês (horário de Brasília). */
export const chamadasDoDiaDetalhadas = (day: string, tz: string) => q<ChamadaDetalhada>(
  `select b.id, b.mentor_id, coalesce(p.full_name, 'Mentor removido') as mentor_name, p.avatar_url as mentor_avatar, b.mentee_name, b.mentee_email, b.mentee_phone, b.notes,
          b.starts_at::text, b.ends_at::text, b.status, coalesce(p.timezone, 'America/Sao_Paulo') as timezone,
          pl.name as plan_name, coalesce(a.total_calls_override, pl.total_calls) as plan_total, pl.calls_per_month as per_month,
          (select count(*)::int from public.bookings x where lower(x.mentee_email) = lower(b.mentee_email) and x.status <> 'cancelada' and x.starts_at <= b.starts_at) as numero,
          (select count(*)::int from public.bookings x where lower(x.mentee_email) = lower(b.mentee_email) and x.status in ('concluida', 'no_show')) as feitas,
          (select count(*)::int from public.bookings x where lower(x.mentee_email) = lower(b.mentee_email) and x.status <> 'cancelada' and x.starts_at <= b.starts_at
              and to_char(x.starts_at at time zone '${SP}', 'YYYY-MM') = to_char(b.starts_at at time zone '${SP}', 'YYYY-MM')) as no_mes
     from public.bookings b left join public.profiles p on p.id = b.mentor_id
     left join public.approved_mentees a on lower(a.email) = lower(b.mentee_email) left join public.plans pl on pl.id = a.plan_id
    where b.starts_at >= ($1::date)::timestamp at time zone $2 and b.starts_at < ($1::date + 1)::timestamp at time zone $2 order by b.starts_at`, [day, tz]);

/** Todas as chamadas, filtradas por busca, período e status (o mentor é filtrado na tela, para o resumo comparar a equipe). */
export const chamadasFinanceiro = (f: { busca: string; de: string; ate: string; status: string }) => q<StaffBooking>(
  `${BOOKING} where ($1 = '' or lower(b.mentee_name || ' ' || b.mentee_email) like '%' || lower($1) || '%')
     and ($2 = '' or (b.starts_at at time zone '${SP}')::date >= $2::date) and ($3 = '' or (b.starts_at at time zone '${SP}')::date <= $3::date)
     and ($4 = '' or b.status = $4) order by b.starts_at desc`, [f.busca, f.de, f.ate, f.status]);

/* ------------------------------------------------------------------ gestão */
export interface Insight {
  id: string; name: string; email: string; plan: string | null; total: number | null; done: number; noShow: number; pending: number;
  last: string | null; upcoming: boolean; lastPending: boolean; days: number | null; expired: boolean; attendance: number | null; mentor: string | null;
}
export async function insights(): Promise<Insight[]> {
  const rows = await q<{ id: string; name: string; email: string; plan: string | null; total: number | null; past_deadline: boolean; done: number; no_show: number; pending: number; last: string | null; last_status: string | null; mentor: string | null }>(
    `select a.id, coalesce(nullif(a.full_name, ''), a.email) as name, a.email, pl.name as plan, coalesce(a.total_calls_override, pl.total_calls) as total,
            coalesce(a.starts_at + coalesce(a.duration_days_override, pl.duration_days) < current_date, false) as past_deadline,
            (select count(*)::int from public.bookings b where b.mentee_email = a.email and b.status in ('concluida', 'no_show')) as done,
            (select count(*)::int from public.bookings b where b.mentee_email = a.email and b.status = 'no_show') as no_show,
            (select count(*)::int from public.bookings b where b.mentee_email = a.email and b.status = 'confirmada' and b.starts_at < now()) as pending,
            l.starts_at::text as last, l.status as last_status, p.full_name as mentor
       from public.approved_mentees a left join public.plans pl on pl.id = a.plan_id
       left join lateral (select * from public.bookings b where b.mentee_email = a.email and b.status <> 'cancelada' order by starts_at desc limit 1) l on true
       left join public.profiles p on p.id = l.mentor_id
      where a.status = 'approved' and a.role = 'mentee'`);
  const now = Date.now();
  return rows.map((r) => {
    const t = r.last ? new Date(r.last).getTime() : null;
    const upcoming = t != null && t > now;
    return {
      id: r.id, name: r.name, email: r.email, plan: r.plan, total: r.total, done: r.done, noShow: r.no_show, pending: r.pending, last: r.last, upcoming,
      lastPending: r.last_status === "confirmada" && !upcoming, days: t == null ? null : Math.floor((now - t) / 86_400_000),
      expired: r.past_deadline || (r.total != null && r.done >= r.total),
      attendance: r.done ? Math.round(((r.done - r.no_show) / r.done) * 100) : null, mentor: r.mentor,
    };
  }).sort((a, b) => (b.days ?? 1e9) - (a.days ?? 1e9));
}

/* ------------------------------------------------------------------ controle de pagamentos */
/** O controle de pagamento só acompanha esses dois mentores (pedido do admin no agendamento). */
export const CONTROLE_MENTOR_IDS = ["f7fe3dab-22fe-4645-8c49-2d2a1732319a", "e9f09881-3a3a-4a2e-9305-535e2d996b07"];

export interface Pagamento { id: string; amount: number; paid_through: string; notes: string | null }
export interface Discord { id: string; call_date: string; quantity: number; completed: boolean; notes: string | null }
export interface Entrada { id: string; date: string; who: string; email: string; quantity: number; discord: boolean }

export async function controle() {
  const ms = await q<{ id: string; name: string; rate: number | null }>(
    `select id, coalesce(nullif(full_name, ''), slug) as name, rate_per_call::float as rate from public.profiles where id = any($1::uuid[]) order by full_name`, [`{${CONTROLE_MENTOR_IDS.join(",")}}`]);
  return Promise.all(ms.map(async (m) => {
    const payments = await q<Pagamento>(`select id, amount::float as amount, paid_through::text, notes from public.mentor_payments where mentor_id = $1 order by paid_through desc`, [m.id]);
    const discord = await discordDe(m.id);
    const last = payments[0]?.paid_through ?? "";
    const unpaid = await entradas(m.id, last, "9999-12-31");
    const calls = unpaid.reduce((a, e) => a + e.quantity, 0);
    return { ...m, payments, discord, last, unpaid, calls, discordCalls: unpaid.filter((e) => e.discord).reduce((a, e) => a + e.quantity, 0), owed: m.rate ? calls * m.rate : null };
  }));
}

/** Chamadas concluídas (individuais + Discord realizadas) depois de `after` e até `until`, como no relatório antigo (dia em UTC). */
export async function entradas(mentorId: string, after: string, until: string): Promise<Entrada[]> {
  const rows = await q<Entrada>(
    `select id, starts_at::text as date, mentee_name as who, mentee_email as email, 1 as quantity, false as discord from public.bookings
      where mentor_id = $1 and status = 'concluida' and ($2 = '' or (starts_at at time zone 'UTC')::date > $2::date) and (starts_at at time zone 'UTC')::date <= $3::date
     union all
     select id, call_date::text, 'Chamada em grupo (Discord)' || coalesce(' — ' || notes, ''), '', quantity, true from public.mentor_discord_calls
      where mentor_id = $1 and completed and ($2 = '' or call_date > $2::date) and call_date <= $3::date`, [mentorId, after, until]);
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}
export const mentorPorId = async (id: string) => (await q<{ name: string; rate: number | null }>(`select coalesce(nullif(full_name, ''), slug) as name, rate_per_call::float as rate from public.profiles where id = $1`, [id]))[0] ?? null;

export const definirValor = (mentorId: string, rate: number | null) => q(`update public.profiles set rate_per_call = $2 where id = $1`, [mentorId, rate]);
export async function novoPagamento(mentorId: string, amount: number, paidThrough: string, notes: string, by: string) {
  if (!(amount > 0)) throw new Regra("Informe um valor válido.");
  if (!paidThrough) throw new Regra("Informe até qual data foi pago.");
  await q(`insert into public.mentor_payments (mentor_id, amount, paid_through, notes, added_by) values ($1, $2, $3, $4, (select id from public.profiles where id = $5))`, [mentorId, amount, paidThrough, notes || null, by]);
}
export const apagarPagamento = (id: string) => q(`delete from public.mentor_payments where id = $1`, [id]);

/* ------------------------------------------------------------------ Discord */
export const discordDe = (mentorId: string) => q<Discord>(`select id, call_date::text, quantity, completed, notes from public.mentor_discord_calls where mentor_id = $1 order by call_date desc`, [mentorId]);
export async function novaDiscord(mentorId: string, date: string, quantity: number, completed: boolean, notes: string, by: string) {
  if (!date) throw new Regra("Informe a data da chamada.");
  if (!(quantity > 0)) throw new Regra("Informe uma quantidade válida.");
  if (!(await q(`select 1 from public.profiles where id = $1`, [mentorId])).length) throw new Regra("Só quem é mentor registra chamadas.");
  await q(`insert into public.mentor_discord_calls (mentor_id, call_date, quantity, completed, notes, added_by) values ($1, $2, $3, $4, $5, (select id from public.profiles where id = $6))`, [mentorId, date, quantity, completed, notes || null, by]);
}
/** `onlyMentor`: mentor só mexe nas próprias; admin (null) em todas. */
export const atualizarDiscord = (id: string, completed: boolean, onlyMentor: string | null) => q(`update public.mentor_discord_calls set completed = $2 where id = $1 and ($3::uuid is null or mentor_id = $3)`, [id, completed, onlyMentor]);
export const apagarDiscord = (id: string, onlyMentor: string | null) => q(`delete from public.mentor_discord_calls where id = $1 and ($2::uuid is null or mentor_id = $2)`, [id, onlyMentor]);

/* ------------------------------------------------------------------ perfil do mentor (Configurações) */
export interface PerfilMentor {
  full_name: string; headline: string | null; slug: string; timezone: string; meeting_location: string | null; booking_instructions: string | null; avatar_url: string | null;
  session_duration_minutes: number; buffer_minutes: number; booking_window_days: number; min_notice_hours: number;
}
export const perfilMentor = async (id: string) => (await q<PerfilMentor>(
  `select full_name, headline, slug, timezone, meeting_location, booking_instructions, avatar_url, session_duration_minutes, buffer_minutes, booking_window_days, min_notice_hours::float as min_notice_hours from public.profiles where id = $1`, [id]))[0] ?? null;

export async function salvarPerfilMentor(id: string, p: PerfilMentor) {
  if (!p.full_name) throw new Regra("Informe seu nome.");
  if (p.slug.length < 3) throw new Regra("Escolha um link com pelo menos 3 caracteres.");
  if (!(p.booking_window_days >= 1 && p.booking_window_days <= 365)) throw new Regra("A antecedência máxima deve ser entre 1 e 365 dias.");
  if (!(p.min_notice_hours >= 0 && p.min_notice_hours <= 168)) throw new Regra("A antecedência mínima deve ser entre 0 e 168 horas.");
  if (!(p.session_duration_minutes > 0 && p.buffer_minutes >= 0)) throw new Regra("Duração inválida.");
  if ((await q(`select 1 from public.profiles where slug = $1 and id <> $2`, [p.slug, id])).length) throw new Regra("Esse link já está em uso, escolha outro.");
  await q(`update public.profiles set full_name = $2, headline = $3, slug = $4, timezone = $5, meeting_location = $6, booking_instructions = $7, avatar_url = $8,
             session_duration_minutes = $9, buffer_minutes = $10, booking_window_days = $11, min_notice_hours = $12 where id = $1`,
    [id, p.full_name, p.headline, p.slug, p.timezone, p.meeting_location, p.booking_instructions, p.avatar_url, p.session_duration_minutes, p.buffer_minutes, p.booking_window_days, p.min_notice_hours]);
  await q(`update society.profiles set full_name = $2, timezone = $3, updated_at = now() where id = $1`, [id, p.full_name.slice(0, 120), p.timezone]);
}
