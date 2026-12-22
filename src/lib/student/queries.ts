import "server-only";
import type { Tx } from "@/lib/db/client";
import { addDays, weekdayOf } from "@/lib/utils";

export interface Block {
  id: string;
  day: string;
  start_minute: number;
  duration_minutes: number;
  kind: string;
  title: string;
  description: string | null;
  objective: string | null;
  priority: number;
  status: string;
  lesson_id: string | null;
  lesson_url: string | null;
  skill_name: string | null;
  completion_criteria: string | null;
  rationale: string | null;
  locked: boolean;
  origin: string;
  skip_reason: string | null;
  external_ref: string | null;
}

const BLOCK_COLS = `b.id, b.day::text, b.start_minute, b.duration_minutes, b.kind, b.title, b.description, b.objective,
  b.priority, b.status, b.lesson_id, l.url as lesson_url, s.name as skill_name, b.completion_criteria, b.rationale,
  b.locked, b.origin, b.skip_reason, b.external_ref`;

export async function blocksBetween(tx: Tx, studentId: string, from: string, to: string): Promise<Block[]> {
  return tx.q<Block>(
    `select ${BLOCK_COLS} from schedule_blocks b
       left join university_lessons l on l.id = b.lesson_id
       left join skills s on s.id = b.skill_id
      where b.student_id = $1 and b.day between $2::date and $3::date
      order by b.day, b.start_minute`,
    [studentId, from, to],
  );
}

/** Segunda-feira da semana de uma data. */
export function weekStart(isoDay: string): string {
  const wd = weekdayOf(isoDay);
  return addDays(isoDay, wd === 0 ? -6 : 1 - wd);
}

export async function dashboardData(tx: Tx, studentId: string, today: string) {
  const ws = weekStart(today);
  const week = await blocksBetween(tx, studentId, ws, addDays(ws, 6));
  const todayBlocks = week.filter((b) => b.day === today);
  const pastOrToday = week.filter((b) => b.day <= today && b.kind !== "rest");
  const planned = pastOrToday.reduce((a, b) => a + b.duration_minutes, 0);
  const executed = pastOrToday.filter((b) => b.status === "done").reduce((a, b) => a + b.duration_minutes, 0);

  const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i)).map((d) => {
    const list = week.filter((b) => b.day === d);
    return {
      day: d,
      planned: list.reduce((a, b) => a + b.duration_minutes, 0),
      executed: list.filter((b) => b.status === "done").reduce((a, b) => a + b.duration_minutes, 0),
    };
  });

  // Sequência: dias consecutivos (até hoje) com ao menos um bloco concluído; dias sem
  // nada planejado (descanso) não quebram a sequência.
  const hist = await tx.q<{ day: string; done: number; total: number }>(
    `select day::text, count(*) filter (where status = 'done')::int as done, count(*)::int as total
       from schedule_blocks where student_id = $1 and day between $2::date - 60 and $2::date
      group by day order by day desc`,
    [studentId, today],
  );
  let streak = 0;
  for (const h of hist) {
    if (h.done > 0) streak++;
    else if (h.day === today) continue; // hoje ainda está em andamento
    else break;
  }

  const [track] = await tx.q<{ track: string; phase: string | null; phase_sort: number | null; phases: number; phase_id: string | null }>(
    `select t.name as track, p.name as phase, p.sort as phase_sort, p.id as phase_id,
            (select count(*)::int from learning_phases x where x.track_id = t.id and x.active) as phases
       from student_tracks st join learning_tracks t on t.id = st.track_id
       left join learning_phases p on p.id = st.current_phase_id
      where st.student_id = $1 order by t.sort limit 1`,
    [studentId],
  );

  const [progress] = await tx.q<{ completed: number; total: number }>(
    `select count(*) filter (where lp.status = 'completed')::int as completed, count(distinct b.lesson_id)::int as total
       from schedule_blocks b
       left join lesson_progress lp on lp.lesson_id = b.lesson_id and lp.student_id = b.student_id
      where b.student_id = $1 and b.lesson_id is not null`,
    [studentId],
  );

  const [diag] = await tx.q<{ goals: Record<string, string>; main_goal: string | null }>(
    `select goals, main_goal from student_diagnostics where student_id = $1 order by version desc limit 1`,
    [studentId],
  );

  const [overdue] = await tx.q<{ n: number }>(
    `select count(*)::int as n from schedule_blocks where student_id = $1 and day < $2::date and status = 'planned'`,
    [studentId, today],
  );
  const [lessonsDoneWeek] = await tx.q<{ n: number }>(
    `select count(*)::int as n from schedule_blocks where student_id = $1 and day between $2::date and $3::date and kind = 'lesson' and status = 'done'`,
    [studentId, ws, today],
  );
  const [practiceDoneWeek] = await tx.q<{ n: number }>(
    `select count(*)::int as n from schedule_blocks where student_id = $1 and day between $2::date and $3::date and kind in ('practice','analysis','delivery') and status = 'done'`,
    [studentId, ws, today],
  );
  const [openTasks] = await tx.q<{ n: number; mandatory: number }>(
    `select count(*)::int as n, count(*) filter (where mandatory)::int as mandatory from tasks
      where student_id = $1 and deleted_at is null and status in ('pending','in_progress','needs_fix') and due_on < $2::date`,
    [studentId, today],
  );

  return {
    weekStart: ws,
    todayBlocks,
    days,
    planned,
    executed,
    executionRate: planned ? Math.round((executed / planned) * 100) : null,
    streak,
    track: track ?? null,
    lessonProgress: progress ?? { completed: 0, total: 0 },
    goal: diag?.goals?.d7 || null,
    overdue: overdue?.n ?? 0,
    lessonsDoneWeek: lessonsDoneWeek?.n ?? 0,
    practiceDoneWeek: practiceDoneWeek?.n ?? 0,
    overdueTasks: openTasks ?? { n: 0, mandatory: 0 },
  };
}

/** Recomendação por regras explícitas (não é IA — o Mentor IA chega na fase 5). */
export function recommendation(d: Awaited<ReturnType<typeof dashboardData>>): { text: string; reason: string } | null {
  if (d.overdueTasks.mandatory > 0)
    return { text: `Você tem ${d.overdueTasks.mandatory} tarefa(s) obrigatória(s) do mentor em atraso. Resolva antes de abrir novas frentes.`, reason: "Tarefas obrigatórias vencidas" };
  if (d.lessonsDoneWeek >= 2 && d.practiceDoneWeek === 0)
    return { text: "Você concluiu aulas esta semana, mas nenhum bloco de execução. Aplique o que estudou antes de avançar para a próxima aula.", reason: `${d.lessonsDoneWeek} aulas e 0 execuções concluídas na semana` };
  if (d.overdue >= 3)
    return { text: `${d.overdue} blocos ficaram para trás. Use “Reorganizar minha semana” para redistribuir sem acumular atrasos.`, reason: "Blocos passados não concluídos" };
  if (d.executionRate != null && d.executionRate >= 80 && d.planned >= 120)
    return { text: "Execução acima de 80% na semana. Mantenha o ritmo e registre suas dificuldades no fim do dia.", reason: `Taxa de execução: ${d.executionRate}%` };
  return null;
}

/** Indicadores extras do dashboard: evolução de 4 semanas, foco e roadmap. */
export async function dashboardExtras(tx: Tx, studentId: string, today: string) {
  const ws = weekStart(today);
  const weeks = [];
  for (let i = 3; i >= 0; i--) {
    const from = addDays(ws, -7 * i);
    const to = i === 0 ? today : addDays(from, 6);
    const [r] = await tx.q<{ planned: number; done: number }>(
      `select coalesce(sum(duration_minutes), 0)::int as planned,
              coalesce(sum(duration_minutes) filter (where status = 'done'), 0)::int as done
         from schedule_blocks where student_id = $1 and day between $2::date and $3::date and kind <> 'rest'`,
      [studentId, from, to],
    );
    weeks.push({ from, planned: r?.planned ?? 0, done: r?.done ?? 0, rate: r && r.planned ? Math.round((r.done / r.planned) * 100) : null });
  }
  const [diag] = await tx.q<{ difficulties: string[]; priority_difficulty: string | null }>(
    `select difficulties, priority_difficulty from student_diagnostics where student_id = $1 order by version desc limit 1`, [studentId]);
  const [track] = await tx.q<{ track_id: string; current_sort: number | null; phase_id: string | null }>(
    `select st.track_id, p.sort as current_sort, p.id as phase_id from student_tracks st
       join learning_tracks t on t.id = st.track_id left join learning_phases p on p.id = st.current_phase_id
      where st.student_id = $1 order by t.sort limit 1`, [studentId]);
  let phases: { id: string; name: string; sort: number }[] = [];
  let phaseFraction = 0;
  if (track) {
    phases = await tx.q(`select id, name, sort from learning_phases where track_id = $1 and active order by sort`, [track.track_id]);
    if (track.phase_id) {
      const [m] = await tx.q<{ total: number; done: number }>(
        `select count(*)::int as total, count(lp.lesson_id) filter (where lp.status = 'completed')::int as done
           from phase_lessons pl left join lesson_progress lp on lp.lesson_id = pl.lesson_id and lp.student_id = $2
          where pl.phase_id = $1 and pl.requirement = 'mandatory'`, [track.phase_id, studentId]);
      phaseFraction = m && m.total ? m.done / m.total : 0;
    }
  }
  const currentIdx = track?.current_sort ? phases.findIndex((p) => p.sort === track.current_sort) : -1;
  const overall = phases.length && currentIdx >= 0 ? Math.round(((currentIdx + phaseFraction) / phases.length) * 100) : 0;
  const lastWeekExecuted = weeks[2]?.done ?? 0;
  return { weeks, diag: diag ?? null, phases, currentIdx, phaseFraction, overall, lastWeekExecuted };
}
