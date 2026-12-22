import "server-only";
import type { Tx } from "@/lib/db/client";
import { generatePlan, validatePlan, keywordsOf, type CatalogLesson, type PlannerInput, type Plan, type StudentProfile } from "@/lib/engine/planner";
import { DIFFICULTIES, labelOf, EXPERIENCE, TRACKS, GOALS, type Diagnosis } from "@/lib/diagnosis/schema";
import { localDate, localMinuteOfDay } from "@/lib/utils";
import { aplicarEtapas, lerDefasagem, ordemDasEtapas, type EtapaDef } from "@/lib/engine/etapas";
import { getSettingTx } from "@/lib/settings";

export const HORIZON_DAYS = 7;

/** Catálogo publicado, com a sequência das etapas configuradas no painel aplicada. */
export async function loadCatalog(tx: Tx, etapas?: EtapaDef[]): Promise<CatalogLesson[]> {
  const lista = etapas ?? (await getSettingTx(tx, "etapas")).lista;
  const rows = await tx.q<{
    id: string; external_id: string | null; subject_id: string | null; title: string; duration_minutes: number; tracks: string[]; difficulty: CatalogLesson["difficulty"];
    priority: number; learning_objectives: string[]; tags: string[]; skills: string[] | null; prereqs: string[] | null; ord: number;
  }>(
    `select l.id, l.external_id, s.id::text as subject_id, l.title, l.duration_minutes, l.tracks, l.difficulty, l.priority, l.learning_objectives, l.tags,
            (select array_agg(s.slug) from lesson_skills ls join skills s on s.id = ls.skill_id where ls.lesson_id = l.id) as skills,
            (select array_agg(p.prerequisite_id::text) from lesson_prerequisites p where p.lesson_id = l.id) as prereqs,
            (row_number() over (order by coalesce(g.sort, 0), coalesce(c.sort, 0), coalesce(s.sort, 0), coalesce(m.sort, 0), l.sort, l.title))::int as ord
       from university_lessons l
       left join university_modules m on m.id = l.module_id
       left join university_subjects s on s.id = m.subject_id
       left join university_campuses c on c.id = s.campus_id
       left join university_graduations g on g.id = c.graduation_id
      where l.status = 'published' and l.recommendable`,
  );
  const loaded = rows.map((r) => ({
    id: r.id,
    externalId: r.external_id,
    moduleKey: r.subject_id,
    title: r.title,
    durationMinutes: r.duration_minutes,
    tracks: r.tracks ?? [],
    difficulty: r.difficulty,
    priority: r.priority,
    skills: r.skills ?? [],
    prerequisites: r.prereqs ?? [],
    order: r.ord,
    objectives: r.learning_objectives ?? [],
    tags: r.tags ?? [],
  }));
  return aplicarEtapas(loaded, lista).map(({ externalId: _e, moduleKey: _m, ...l }) => l);
}

interface DiagRow {
  track: Diagnosis["track"];
  experience_level: string;
  difficulties: string[];
  priority_difficulty: string | null;
  daily_minutes: number;
  budget_available: string | null;
}

export async function latestDiagnosis(tx: Tx, studentId: string) {
  const [d] = await tx.q<DiagRow & { id: string; version: number; weekly_minutes: number; main_goal: string | null; goals: Record<string, string>; context: Record<string, string>; results: Record<string, unknown>; structure: string[]; tools: string[]; productive_period: string | null; budget_monthly: string | null; notes: string | null; created_at: Date }>(
    `select * from student_diagnostics where student_id = $1 order by version desc limit 1`,
    [studentId],
  );
  return d ?? null;
}

const skillOf = (difficulty: string) => DIFFICULTIES.find((d) => d.value === difficulty)?.skill ?? null;

export async function buildPlannerInput(tx: Tx, studentId: string, tz: string, startDay?: string): Promise<{ input: PlannerInput; phases: { id: string; name: string }[] } | null> {
  const diag = await latestDiagnosis(tx, studentId);
  if (!diag) return null;
  const today = localDate(tz);
  const start = startDay ?? today;

  const avail = await tx.q<{ weekday: number; start_minute: number; end_minute: number }>(
    `select weekday, start_minute, end_minute from student_availability where student_id = $1`,
    [studentId],
  );
  const week = Array.from({ length: 7 }, (_, i) => {
    const a = avail.find((r) => r.weekday === i);
    return a ? { enabled: true, start: a.start_minute, end: a.end_minute } : { enabled: false, start: 0, end: 0 };
  });

  // Concluídas + aulas que já têm bloco preservado (feito, em andamento, travado ou criado por pessoa):
  // o gerador não mexe nesses blocos, então não pode agendar a mesma aula de novo.
  const completed = (await tx.q<{ lesson_id: string }>(
    `select lesson_id from lesson_progress where student_id = $1 and status = 'completed'
     union
     select lesson_id from schedule_blocks
      where student_id = $1 and lesson_id is not null and status <> 'skipped'
        and (locked or status in ('done', 'in_progress') or origin in ('mentor', 'student'))`, [studentId],
  )).map((r) => r.lesson_id);

  const phases = await tx.q<{ id: string; name: string }>(
    `select p.id, p.name from student_tracks st join learning_phases p on p.id = st.current_phase_id where st.student_id = $1`,
    [studentId],
  );
  const mandatory = phases.length
    ? (await tx.q<{ lesson_id: string }>(
        `select lesson_id from phase_lessons where phase_id = any($1::uuid[]) and requirement = 'mandatory'`,
        [phases.map((p) => p.id)],
      )).map((r) => r.lesson_id)
    : [];

  const end = new Date(`${start}T12:00:00Z`);
  end.setUTCDate(end.getUTCDate() + HORIZON_DAYS - 1);
  // Blocos que o gerador não pode mexer: travados, feitos/em andamento, ou criados por mentor/aluno.
  const locked = await tx.q<{ day: string; start_minute: number; duration_minutes: number; title: string }>(
    `select day::text, start_minute, duration_minutes, title from schedule_blocks
      where student_id = $1 and day between $2::date and $3::date
        and (locked or status in ('done', 'in_progress') or origin in ('mentor', 'student'))`,
    [studentId, start, end.toISOString().slice(0, 10)],
  );

  const etapasCfg = await getSettingTx(tx, "etapas");
  const difficulties = [...new Set(diag.difficulties.map(skillOf).filter(Boolean) as string[])];

  // Autoavaliação mais recente por competência (a do mentor vale mais que a do aluno quando existe).
  const selfRows = await tx.q<{ slug: string; score: string }>(
    `select distinct on (s.slug) s.slug, a.score::text as score
       from skill_assessments a join skills s on s.id = a.skill_id
      where a.student_id = $1 and a.source in ('self_initial', 'self', 'mentor')
      order by s.slug, (a.source = 'mentor') desc, a.created_at desc`,
    [studentId],
  );
  const ctx = (diag.context ?? {}) as Record<string, string>;
  const goals = (diag.goals ?? {}) as Record<string, string>;
  const profile: StudentProfile = {
    difficultyValues: diag.difficulties,
    priorityDifficulty: diag.priority_difficulty,
    selfScores: Object.fromEntries(selfRows.map((r) => [r.slug, Number(r.score)])),
    structure: diag.structure ?? [],
    goal: diag.main_goal,
    keywords: keywordsOf(ctx.niche, ctx.obstacle, ctx.limitation, ctx.skill, goals.d7, goals.d30, goals.d60, goals.d90, diag.notes),
  };
  return {
    phases,
    input: {
      track: diag.track,
      experience: diag.experience_level,
      difficulties,
      prioritySkill: diag.priority_difficulty ? skillOf(diag.priority_difficulty) : difficulties[0] ?? null,
      dailyMinutes: diag.daily_minutes,
      week,
      budget: diag.budget_available ?? "none",
      catalog: await loadCatalog(tx, etapasCfg.lista),
      etapas: etapasCfg,
      completed,
      phaseMandatory: mandatory,
      phaseName: phases[0]?.name ?? null,
      locked: locked.map((l) => ({ day: l.day, start: l.start_minute, duration: l.duration_minutes, title: l.title })),
      startDay: start,
      days: HORIZON_DAYS,
      startMinuteToday: start === today ? localMinuteOfDay(tz) : undefined,
      profile,
    },
  };
}

export interface GenerationReport {
  versionId: string;
  version: number;
  plan: Plan;
  steps: { key: string; label: string; detail: string }[];
}

/**
 * Gera e grava uma nova versão do protocolo. A versão anterior vira
 * "superseded" (fica para auditoria) e só os blocos futuros gerados pelo
 * sistema são substituídos — o que foi feito, travado ou criado por pessoas fica.
 */
export async function regenerateProtocol(tx: Tx, studentId: string, actorId: string, tz: string, reason: string): Promise<GenerationReport | null> {
  const built = await buildPlannerInput(tx, studentId, tz);
  if (!built) return null;
  const { input, phases } = built;
  const plan = generatePlan(input);
  const errors = validatePlan(plan.blocks, input);
  if (errors.length) throw new Error(`Plano inválido: ${errors.join("; ")}`);

  const [{ next }] = (await tx.q<{ next: number }>(
    `select coalesce(max(version), 0) + 1 as next from protocol_versions where student_id = $1`, [studentId],
  )) as [{ next: number }];

  await tx.q(`update protocol_versions set status = 'superseded' where student_id = $1 and status = 'active'`, [studentId]);
  await tx.q(
    `delete from schedule_blocks
      where student_id = $1 and day >= $2::date and status in ('planned', 'rescheduled')
        and not locked and origin in ('system', 'ai')`,
    [studentId, input.startDay],
  );

  const endDay = new Date(`${input.startDay}T12:00:00Z`);
  endDay.setUTCDate(endDay.getUTCDate() + HORIZON_DAYS - 1);
  const [v] = await tx.q<{ id: string }>(
    `insert into protocol_versions (student_id, version, status, generator, summary, input_snapshot, starts_on, ends_on, created_by)
     values ($1, $2, 'active', 'deterministic', $3, $4, $5, $6, $7) returning id`,
    [
      studentId, next,
      JSON.stringify({ ...plan.summary, reason }),
      JSON.stringify({ ...input, catalog: input.catalog.map((c) => c.id) }),
      input.startDay, endDay.toISOString().slice(0, 10), actorId,
    ],
  );

  const skillIds = new Map(
    (await tx.q<{ id: string; slug: string }>(`select id, slug from skills`)).map((s) => [s.slug, s.id]),
  );
  for (const b of plan.blocks) {
    await tx.q(
      `insert into schedule_blocks (student_id, protocol_version_id, day, start_minute, duration_minutes, kind, title,
         description, objective, priority, lesson_id, skill_id, completion_criteria, rationale, origin)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'system')`,
      [studentId, v!.id, b.day, b.start, b.duration, b.kind, b.title, b.description, b.objective, b.priority,
       b.lessonId, b.skill ? skillIds.get(b.skill) ?? null : null, b.completionCriteria, b.rationale],
    );
  }

  const s = plan.summary;
  const h = (m: number) => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
  return {
    versionId: v!.id,
    version: next,
    plan,
    steps: [
      { key: "profile", label: "Analisando seu perfil", detail: `Nível: ${labelOf(EXPERIENCE, input.experience).replace(/\.$/, "")}` },
      { key: "difficulties", label: "Identificando suas principais dificuldades", detail: `${input.difficulties.length} competência(s) priorizadas` },
      { key: "catalog", label: "Consultando o catálogo da University", detail: input.catalog.length ? `${input.catalog.length} aula(s) publicadas · ${s.lessonsConsidered} compatíveis` : "Catálogo ainda vazio" },
      { key: "priorities", label: "Organizando suas prioridades", detail: phases[0] ? `Fase atual: ${phases[0].name}` : "Prioridade pela dificuldade declarada" },
      { key: "availability", label: "Encaixando sua semana", detail: `${h(s.availableMinutes)} úteis em ${s.activeDays} dia(s)` },
      { key: "trajectory", label: "Construindo sua trajetória", detail: `${Math.round(s.distribution.study * 100)}% estudo · ${Math.round(s.distribution.practice * 100)}% execução · ${Math.round(s.distribution.review * 100)}% revisão` },
      { key: "week", label: "Preparando sua primeira semana", detail: `${plan.blocks.length} blocos · ${s.lessonsScheduled} aula(s)` },
    ],
  };
}

/** Leitura textual do diagnóstico — só reorganiza o que foi declarado, sem inferir promessas. */
export function describeDiagnosis(d: { track: string; experience_level: string; difficulties: string[]; priority_difficulty: string | null; main_goal: string | null; daily_minutes: number; weekly_minutes: number }) {
  const track = labelOf(TRACKS, d.track);
  const prio = labelOf(DIFFICULTIES, d.priority_difficulty);
  const others = d.difficulties.filter((x) => x !== d.priority_difficulty).map((x) => labelOf(DIFFICULTIES, x));
  return {
    headline: d.track === "undecided" ? "Trajetória a definir com o mentor" : `Trajetória recomendada: ${track}`,
    profile: labelOf(EXPERIENCE, d.experience_level),
    focus: `Foco inicial em ${prio}${others.length ? `, com apoio em ${others.slice(0, 3).join(", ")}` : ""}.`,
    goal: d.main_goal ? `${labelOf(GOALS, d.main_goal).replace(/\.$/, "")}, tratado como meta, não como resultado garantido.` : null,
    time: `${Math.round(d.weekly_minutes / 60)}h disponíveis por semana (até ${Math.round(d.daily_minutes / 6) / 10}h por dia).`,
  };
}

/** Leitura de defasagem por etapa + quantas aulas de cada etapa já foram concluídas. */
export async function etapasDoAluno(tx: Tx, studentId: string, experienceOverride?: string) {
  const diag = await latestDiagnosis(tx, studentId);
  if (!diag) return null;
  const selfRows = await tx.q<{ slug: string; score: string }>(
    `select distinct on (s.slug) s.slug, a.score::text as score
       from skill_assessments a join skills s on s.id = a.skill_id
      where a.student_id = $1 and a.source in ('self_initial', 'self', 'mentor')
      order by s.slug, (a.source = 'mentor') desc, a.created_at desc`, [studentId]);
  const cfg = await getSettingTx(tx, "etapas");
  const leitura = ordemDasEtapas(lerDefasagem({
    experience: experienceOverride ?? diag.experience_level,
    difficultyValues: diag.difficulties,
    priorityDifficulty: diag.priority_difficulty,
    selfScores: Object.fromEntries(selfRows.map((r) => [r.slug, Number(r.score)])),
    structure: diag.structure ?? [],
  }, cfg.lista, cfg.limiares));
  // Aulas publicadas de cada etapa, na ordem da etapa: feita? já está na rotina (próximo dia)?
  const lessons = await tx.q<{ id: string; external_id: string; title: string; minutes: number; url: string | null; done: boolean; next_day: string | null }>(
    `select l.id, l.external_id, l.title, l.duration_minutes as minutes, l.url,
            exists (select 1 from lesson_progress p where p.student_id = $1 and p.lesson_id = l.id and p.status = 'completed') as done,
            (select min(b.day)::text from schedule_blocks b where b.student_id = $1 and b.lesson_id = l.id and b.status in ('planned', 'in_progress') and b.day >= current_date) as next_day
       from university_lessons l where l.status = 'published' and l.external_id = any($2::text[])`,
    [studentId, cfg.lista.flatMap((e) => e.aulas)]);
  const byExt = new Map(lessons.map((l) => [l.external_id, l]));
  const aulasDa = (key: string) => (cfg.lista.find((e) => e.key === key)?.aulas ?? [])
    .map((ext) => byExt.get(ext)).filter((l): l is NonNullable<typeof l> => Boolean(l))
    .map((l) => ({ id: l.id, title: l.title, minutes: l.minutes, url: l.url, done: l.done, nextDay: l.next_day }));
  return leitura.map((e) => {
    const aulas = aulasDa(e.key);
    return { ...e, aulas, total: aulas.length, done: aulas.filter((a) => a.done).length };
  });
}
