import "server-only";
import type { Tx } from "@/lib/db/client";

export interface StudentRow {
  approval: string;
  id: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
  status: string;
  onboarding_completed_at: Date | null;
  last_seen_at: Date | null;
  created_at: Date;
  mentor: string | null;
  track: string | null;
  phase: string | null;
  phase_sort: number | null;
  phases: number | null;
  planned7: number;
  done7: number;
  lessons_done: number;
  lessons_total: number;
}

/** Lista de mentorados visíveis ao usuário (RLS decide: admin vê todos, mentor vê os atribuídos). */
export async function listStudents(tx: Tx, opts: { q?: string; status?: string; sort?: string; page?: number; pageSize?: number }) {
  const where: string[] = [`exists (select 1 from user_roles r where r.user_id = p.id and r.role = 'student')`, `p.deleted_at is null`];
  const params: unknown[] = [];
  if (opts.q) {
    params.push(`%${opts.q.toLowerCase()}%`);
    where.push(`(lower(p.full_name) like $${params.length} or p.email like $${params.length})`);
  }
  if (opts.status === "invited") where.push(`p.status = 'invited'`);
  else if (opts.status === "onboarding") where.push(`p.status = 'active' and p.onboarding_completed_at is null`);
  else if (opts.status === "active") where.push(`p.status = 'active' and p.onboarding_completed_at is not null`);
  else if (opts.status === "suspended") where.push(`p.status = 'suspended'`);
  else if (opts.status === "pending") where.push(`p.approval = 'pending'`);

  const order =
    opts.sort === "execution" ? "case when planned7 = 0 then -1 else done7::float / planned7 end asc"
    : opts.sort === "last_seen" ? "p.last_seen_at asc nulls first"
    : opts.sort === "recent" ? "p.created_at desc"
    : "p.full_name asc";
  const size = opts.pageSize ?? 25;
  const page = Math.max(1, opts.page ?? 1);
  params.push(size, (page - 1) * size);

  const rows = await tx.q<StudentRow & { total: number }>(
    `select * from (
       select p.id, p.full_name, p.email, p.avatar_url, p.status, p.approval, p.onboarding_completed_at, p.last_seen_at, p.created_at,
              (select m.full_name from mentor_assignments a join profiles m on m.id = a.mentor_id
                where a.student_id = p.id and a.active and a.kind = 'primary' limit 1) as mentor,
              (select t.name from student_tracks st join learning_tracks t on t.id = st.track_id where st.student_id = p.id order by t.sort limit 1) as track,
              (select ph.name from student_tracks st join learning_phases ph on ph.id = st.current_phase_id join learning_tracks t on t.id = st.track_id where st.student_id = p.id order by t.sort limit 1) as phase,
              (select ph.sort from student_tracks st join learning_phases ph on ph.id = st.current_phase_id join learning_tracks t on t.id = st.track_id where st.student_id = p.id order by t.sort limit 1) as phase_sort,
              (select count(*)::int from student_tracks st join learning_phases ph on ph.track_id = st.track_id where st.student_id = p.id and ph.active) as phases,
              coalesce((select sum(duration_minutes)::int from schedule_blocks b where b.student_id = p.id and b.day between current_date - 6 and current_date), 0) as planned7,
              coalesce((select sum(duration_minutes)::int from schedule_blocks b where b.student_id = p.id and b.day between current_date - 6 and current_date and b.status = 'done'), 0) as done7,
              (select count(*)::int from lesson_progress lp where lp.student_id = p.id and lp.status = 'completed') as lessons_done,
              (select count(distinct lesson_id)::int from schedule_blocks b where b.student_id = p.id and b.lesson_id is not null) as lessons_total,
              count(*) over ()::int as total
         from profiles p
        where ${where.join(" and ")}
     ) p
     order by ${order}
     limit $${params.length - 1} offset $${params.length}`,
    params,
  );
  return { rows, total: rows[0]?.total ?? 0, page, pageSize: size };
}

export async function overview(tx: Tx) {
  const [c] = await tx.q<{ active: number; invited: number; onboarding: number; new30: number; suspended: number }>(
    `select count(*) filter (where p.status = 'active' and p.onboarding_completed_at is not null)::int as active,
            count(*) filter (where p.status = 'invited')::int as invited,
            count(*) filter (where p.status = 'active' and p.onboarding_completed_at is null)::int as onboarding,
            count(*) filter (where p.created_at > now() - interval '30 days')::int as new30,
            count(*) filter (where p.status = 'suspended')::int as suspended
       from profiles p
      where p.deleted_at is null and exists (select 1 from user_roles r where r.user_id = p.id and r.role = 'student')`,
  );
  const [exec] = await tx.q<{ planned: number; done: number }>(
    `select coalesce(sum(duration_minutes), 0)::int as planned,
            coalesce(sum(duration_minutes) filter (where status = 'done'), 0)::int as done
       from schedule_blocks where day between current_date - 6 and current_date`,
  );
  const tracks = await tx.q<{ name: string; n: number }>(
    `select t.name, count(distinct st.student_id)::int as n from learning_tracks t
       left join student_tracks st on st.track_id = t.id group by t.name, t.sort order by t.sort`,
  );
  const phases = await tx.q<{ track: string; phase: string; sort: number; n: number }>(
    `select t.name as track, ph.name as phase, ph.sort, count(*)::int as n from student_tracks st
       join learning_phases ph on ph.id = st.current_phase_id join learning_tracks t on t.id = st.track_id
      group by t.name, t.sort, ph.name, ph.sort order by t.sort, ph.sort`,
  );
  const attention = await tx.q<{ id: string; full_name: string; reason: string; detail: string }>(
    `with s as (
       select p.id, p.full_name, p.last_seen_at,
              coalesce((select sum(duration_minutes) from schedule_blocks b where b.student_id = p.id and b.day between current_date - 6 and current_date), 0) as planned,
              coalesce((select sum(duration_minutes) from schedule_blocks b where b.student_id = p.id and b.day between current_date - 6 and current_date and status = 'done'), 0) as done,
              (select count(*) from schedule_blocks b where b.student_id = p.id and b.day >= current_date - 14 and b.skip_reason like 'Dificuldade de compreensão%') as understanding,
              (select count(*) from tasks t where t.student_id = p.id and t.mandatory and t.deleted_at is null and t.status not in ('done','cancelled') and t.due_on < current_date) as late_mandatory
         from profiles p
        where p.status = 'active' and p.onboarding_completed_at is not null and p.deleted_at is null
          and exists (select 1 from user_roles r where r.user_id = p.id and r.role = 'student'))
     select id, full_name, 'Tarefa obrigatória atrasada' as reason, late_mandatory || ' tarefa(s) vencida(s)' as detail from s where late_mandatory > 0
     union all
     select id, full_name, 'Dificuldade recorrente', understanding || ' bloco(s) não feitos por dificuldade de compreensão em 14 dias' from s where understanding >= 2
     union all
     select id, full_name, 'Execução baixa na semana', round(100.0 * done / planned) || '% do planejado nos últimos 7 dias' from s where planned >= 120 and done::float / planned < 0.4
     union all
     select id, full_name, 'Sem acesso recente', coalesce('último acesso em ' || to_char(last_seen_at, 'DD/MM'), 'nunca acessou depois do diagnóstico') from s where last_seen_at is null or last_seen_at < now() - interval '5 days'
     limit 12`,
  );
  return {
    counts: c ?? { active: 0, invited: 0, onboarding: 0, new30: 0, suspended: 0 },
    executionRate: exec && exec.planned ? Math.round((exec.done / exec.planned) * 100) : null,
    tracks,
    phases,
    attention,
  };
}

/**
 * Cadastros abertos esperando aprovação. Vale para todo mentor (ainda não há
 * atribuição), por isso roda como sistema depois de checar que quem pede é equipe.
 */
export async function pendingApprovals(tx: Tx) {
  return tx.q<{ id: string; full_name: string; email: string; phone: string | null; created_at: Date; onboarding_completed_at: Date | null;
    track: string | null; experience_level: string | null; priority_difficulty: string | null; daily_minutes: number | null; main_goal: string | null }>(
    `select p.id, p.full_name, p.email, p.phone, p.created_at, p.onboarding_completed_at,
            d.track, d.experience_level, d.priority_difficulty, d.daily_minutes, d.main_goal
       from profiles p
       left join lateral (select * from student_diagnostics x where x.student_id = p.id order by x.version desc limit 1) d on true
      where p.approval = 'pending' and p.deleted_at is null
      order by (p.onboarding_completed_at is null), p.onboarding_completed_at, p.created_at`);
}
