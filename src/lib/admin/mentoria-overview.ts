import "server-only";
import { sys } from "@/lib/db/client";

/**
 * Situação de cada mentorado no agendamento (planos e chamadas), para a Visão geral.
 * Mesmas regras do agendamento: o plano consome toda chamada não cancelada
 * (feitas + faltas + agendadas) e acaba no prazo (início + dias) ou no limite de chamadas.
 */
export interface MenteeCallRow {
  id: string | null; // society.profiles.id (null se a pessoa nunca teve login)
  email: string;
  name: string;
  status: "approved" | "pending" | "rejected";
  plan: string | null;
  startsAt: string | null;
  endsAt: string | null;
  total: number | null;
  done: number; // concluídas
  noShow: number; // faltas (contam como feitas para o plano)
  booked: number; // confirmadas no futuro
  cancelled: number;
  remaining: number | null;
  lastCall: string | null;
  nextCall: string | null;
  mentor: string | null;
  notes: number;
  goalsDone: number;
  goalsTotal: number;
  offers: number;
  jornada: boolean; // respondeu o "Personalizar sua Jornada"
  lastSeen: string | null;
  situacao: "ativo" | "prazo" | "chamadas" | "sem_plano" | "pendente" | "recusado";
}

export async function menteeCalls(staff: { id: string; isAdmin: boolean }): Promise<MenteeCallRow[]> {
  const rows = await sys((tx) => tx.q<Omit<MenteeCallRow, "situacao" | "remaining"> & { consumed: number }>(
    `with b as (
       select lower(mentee_email) as email,
              count(*) filter (where status = 'concluida')::int as done,
              count(*) filter (where status = 'no_show')::int as no_show,
              count(*) filter (where status = 'confirmada' and starts_at > now())::int as booked,
              count(*) filter (where status = 'cancelada')::int as cancelled,
              count(*) filter (where status <> 'cancelada')::int as consumed,
              max(starts_at) filter (where status in ('concluida', 'no_show'))::text as last_call,
              min(starts_at) filter (where status = 'confirmada' and starts_at > now())::text as next_call
         from public.bookings group by 1)
     select sp.id, a.email, coalesce(sp.full_name, a.full_name, a.email) as name, a.status, pl.name as plan,
            a.starts_at::text as "startsAt",
            case when coalesce(a.duration_days_override, pl.duration_days) is not null and a.starts_at is not null
                 then (a.starts_at + coalesce(a.duration_days_override, pl.duration_days))::text end as "endsAt",
            coalesce(a.total_calls_override, pl.total_calls) as total,
            coalesce(b.done, 0) as done, coalesce(b.no_show, 0) as "noShow", coalesce(b.booked, 0) as booked,
            coalesce(b.cancelled, 0) as cancelled, coalesce(b.consumed, 0) as consumed,
            b.last_call as "lastCall", b.next_call as "nextCall",
            (select m.full_name from society.mentor_assignments ma join society.profiles m on m.id = ma.mentor_id
              where ma.student_id = sp.id and ma.active and ma.kind = 'primary' limit 1) as mentor,
            (select count(*)::int from public.mentee_notes n where n.mentee_id = sp.id) as notes,
            (select count(*) filter (where g.is_completed)::int from public.mentee_goals g where g.mentee_id = sp.id) as "goalsDone",
            (select count(*)::int from public.mentee_goals g where g.mentee_id = sp.id) as "goalsTotal",
            (select count(*)::int from public.mentee_products p where p.mentee_id = sp.id) as offers,
            (sp.onboarding_completed_at is not null) as jornada, sp.last_seen_at::text as "lastSeen"
       from public.approved_mentees a
       left join public.plans pl on pl.id = a.plan_id
       left join b on b.email = lower(a.email)
       left join society.profiles sp on sp.email = lower(a.email) and sp.deleted_at is null
      where a.role = 'mentee'
        and ($1::boolean or exists (select 1 from society.mentor_assignments ma where ma.student_id = sp.id and ma.mentor_id = $2 and ma.active)
             or exists (select 1 from public.bookings x where lower(x.mentee_email) = lower(a.email) and x.mentor_id = $2))
      order by coalesce(sp.full_name, a.full_name, a.email)`,
    [staff.isAdmin, staff.id]));
  const today = new Date().toISOString().slice(0, 10);
  return rows.map(({ consumed, ...r }) => {
    const remaining = r.total == null ? null : Math.max(0, r.total - consumed);
    const situacao: MenteeCallRow["situacao"] =
      r.status === "pending" ? "pendente" : r.status === "rejected" ? "recusado"
      : !r.plan && r.total == null ? "sem_plano"
      : r.endsAt && r.endsAt <= today ? "prazo"
      : r.total != null && consumed >= r.total ? "chamadas" : "ativo";
    return { ...r, remaining, situacao };
  });
}
