import "server-only";
import type { Tx } from "@/lib/db/client";
import { addDays } from "@/lib/utils";
import { etapasDoAluno } from "@/lib/protocol/service";

/**
 * Relatório completo de um mentorado num período: execução da rotina,
 * aulas e etapas, competências, operação, rotina diária, tarefas, entregas
 * e mentorias, com pontos de atenção calculados. Roda na transação de quem
 * vê (RLS: só equipe com acesso ao mentorado).
 */
export interface Periodo { from: string; to: string; label: string; days: number }

const isoDay = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) ? v : null);

export function periodoDe(raw: string | undefined, today: string, de?: string, ate?: string): Periodo {
  const d1 = isoDay(de), d2 = isoDay(ate);
  if (d1 || d2) {
    let from = d1 ?? addDays(d2!, -29), to = d2 ?? today;
    if (from > to) [from, to] = [to, from];
    const days = Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1;
    return { from, to, label: "Período escolhido", days };
  }
  const n = raw === "7" ? 7 : raw === "90" ? 90 : raw === "tudo" ? 3650 : 30;
  const label = n === 7 ? "Últimos 7 dias" : n === 90 ? "Últimos 90 dias" : n === 3650 ? "Desde o início" : "Últimos 30 dias";
  return { from: addDays(today, -(n - 1)), to: today, label, days: n };
}

async function montar(tx: Tx, studentId: string, per: Periodo) {
  const P = [studentId, per.from, per.to] as const;

  const [exec] = await tx.q<{ planned: number; done: number; skipped: number; lessons_planned: number; lessons_done: number; blocks: number; done_blocks: number }>(
    `select coalesce(sum(duration_minutes), 0)::int as planned,
            coalesce(sum(duration_minutes) filter (where status = 'done'), 0)::int as done,
            count(*) filter (where status = 'skipped')::int as skipped,
            count(*) filter (where kind = 'lesson')::int as lessons_planned,
            count(*) filter (where kind = 'lesson' and status = 'done')::int as lessons_done,
            count(*)::int as blocks, count(*) filter (where status = 'done')::int as done_blocks
       from schedule_blocks where student_id = $1 and day between $2::date and $3::date and (day < current_date or (day = current_date and status <> 'planned'))`, [...P]);

  const semanas = await tx.q<{ week: string; planned: number; done: number }>(
    `select date_trunc('week', day)::date::text as week,
            coalesce(sum(duration_minutes), 0)::int as planned,
            coalesce(sum(duration_minutes) filter (where status = 'done'), 0)::int as done
       from schedule_blocks where student_id = $1 and day between $2::date and $3::date and (day < current_date or (day = current_date and status <> 'planned'))
      group by 1 order by 1`, [...P]);

  const porTipo = await tx.q<{ kind: string; planned: number; done: number }>(
    `select kind, coalesce(sum(duration_minutes), 0)::int as planned, coalesce(sum(duration_minutes) filter (where status = 'done'), 0)::int as done
       from schedule_blocks where student_id = $1 and day between $2::date and $3::date and (day < current_date or (day = current_date and status <> 'planned'))
      group by kind order by planned desc`, [...P]);

  const motivos = await tx.q<{ reason: string; n: number }>(
    `select skip_reason as reason, count(*)::int as n from schedule_blocks
      where student_id = $1 and status = 'skipped' and skip_reason is not null and day between $2::date and $3::date
      group by 1 order by 2 desc limit 6`, [...P]);

  const aulas = await tx.q<{ title: string; completed_at: string; minutes: number }>(
    `select l.title, p.completed_at::text, l.duration_minutes as minutes from lesson_progress p join university_lessons l on l.id = p.lesson_id
      where p.student_id = $1 and p.status = 'completed' and p.completed_at::date between $2::date and $3::date
      order by p.completed_at desc`, [...P]);
  const [aulasTotal] = await tx.q<{ n: number; minutes: number }>(
    `select count(*)::int as n, coalesce(sum(l.duration_minutes), 0)::int as minutes from lesson_progress p join university_lessons l on l.id = p.lesson_id
      where p.student_id = $1 and p.status = 'completed'`, [studentId]);

  const [foco] = await tx.q<{ sessions: number; minutes: number }>(
    `select count(*)::int as sessions, coalesce(sum(minutes), 0)::int as minutes from focus_sessions
      where student_id = $1 and started_at::date between $2::date and $3::date`, [...P]);

  const focoDias = await tx.q<{ day: string; sessions: number; minutes: number }>(
    `select started_at::date::text as day, count(*)::int as sessions, coalesce(sum(minutes), 0)::int as minutes from focus_sessions
      where student_id = $1 and started_at::date between $2::date and $3::date group by 1 order by 1 desc`, [...P]);
  const tarefasFeitas = await tx.q<{ title: string; completed_at: string; mandatory: boolean }>(
    `select title, completed_at::date::text as completed_at, mandatory from tasks
      where student_id = $1 and deleted_at is null and status = 'done' and completed_at::date between $2::date and $3::date
      order by completed_at desc limit 200`, [...P]);
  const tarefasNaoCumpridas = await tx.q<{ title: string; due_on: string; mandatory: boolean }>(
    `select title, coalesce(due_on, created_at::date)::text as due_on, mandatory from tasks
      where student_id = $1 and deleted_at is null and status not in ('done', 'cancelled')
        and coalesce(due_on, created_at::date) < current_date and coalesce(due_on, created_at::date) between $2::date and $3::date
      order by 2 limit 200`, [...P]);

  const [checkins] = await tx.q<{ days: number; energy: number | null; available: number | null }>(
    `select count(*)::int as days, round(avg(energy), 1)::float as energy, round(avg(available_minutes))::int as available
       from daily_checkins where student_id = $1 and day between $2::date and $3::date`, [...P]);
  const [checkouts] = await tx.q<{ days: number; worked: number; help: number }>(
    `select count(*)::int as days, coalesce(sum(worked_minutes), 0)::int as worked, count(*) filter (where needs_help)::int as help
       from daily_checkouts where student_id = $1 and day between $2::date and $3::date`, [...P]);
  const travas = await tx.q<{ day: string; text: string }>(
    `select day::text, text from (
        select day, blocker as text from daily_checkins where student_id = $1 and blocker is not null and blocker <> '' and day between $2::date and $3::date
        union all
        select day, coalesce(nullif(difficulties, ''), blocked_task) from daily_checkouts where student_id = $1 and coalesce(nullif(difficulties, ''), blocked_task) is not null and day between $2::date and $3::date
      ) t order by day desc limit 8`, [...P]);

  const [tarefas] = await tx.q<{ open: number; overdue: number; mandatory_open: number; done_period: number; review: number }>(
    `select count(*) filter (where status not in ('done', 'cancelled'))::int as open,
            count(*) filter (where status not in ('done', 'cancelled') and due_on < current_date)::int as overdue,
            count(*) filter (where status not in ('done', 'cancelled') and mandatory)::int as mandatory_open,
            count(*) filter (where status = 'done' and completed_at::date between $2::date and $3::date)::int as done_period,
            count(*) filter (where status = 'awaiting_review')::int as review
       from tasks where student_id = $1 and deleted_at is null`, [...P]);
  const atrasadas = await tx.q<{ title: string; due_on: string; mandatory: boolean }>(
    `select title, due_on::text, mandatory from tasks where student_id = $1 and deleted_at is null
        and status not in ('done', 'cancelled') and due_on < current_date order by mandatory desc, due_on limit 6`, [studentId]);

  const ofertas = await tx.q<{ name: string; status: string; niche: string | null; price_cents: number | null; updated_at: string; page_url: string | null; creatives_url: string | null }>(
    `select name, status, niche, price_cents, updated_at::text, page_url, creatives_url from student_offers where student_id = $1 order by updated_at desc limit 12`, [studentId]);
  const conquistas = await tx.q<{ title: string; category: string; achieved_on: string; value_cents: number | null }>(
    `select title, category, achieved_on::text, value_cents from student_achievements where student_id = $1 order by achieved_on desc limit 10`, [studentId]);
  const [docs] = await tx.q<{ total: number; submitted: number; needs_fix: number; approved: number }>(
    `select count(*)::int as total, count(*) filter (where status = 'submitted')::int as submitted,
            count(*) filter (where status = 'needs_fix')::int as needs_fix, count(*) filter (where status = 'approved')::int as approved
       from student_documents where student_id = $1`, [studentId]);
  const [perguntas] = await tx.q<{ total: number; open: number }>(
    `select count(*)::int as total, count(*) filter (where answered_at is null)::int as open from mentor_questions
      where student_id = $1 and created_at::date between $2::date and $3::date`, [...P]);
  const semanais = await tx.q<{ week_start: string; score: number | null; wins: string | null; challenges: string | null; mentor_comment: string | null }>(
    `select week_start::text, score, wins, challenges, mentor_comment from student_reports
      where student_id = $1 and week_start between $2::date - 6 and $3::date order by week_start desc limit 8`, [...P]);

  // Competências: primeira autoavaliação x a mais recente do aluno x a do mentor.
  const competencias = await tx.q<{ name: string; inicial: number | null; atual: number | null; mentor: number | null }>(
    `select s.name,
            (select a.score::float from skill_assessments a where a.student_id = $1 and a.skill_id = s.id and a.source = 'self_initial' order by a.created_at limit 1) as inicial,
            (select a.score::float from skill_assessments a where a.student_id = $1 and a.skill_id = s.id and a.source in ('self', 'self_initial') order by a.created_at desc limit 1) as atual,
            (select a.score::float from skill_assessments a where a.student_id = $1 and a.skill_id = s.id and a.source = 'mentor' order by a.created_at desc limit 1) as mentor
       from skills s
      where exists (select 1 from skill_assessments a where a.student_id = $1 and a.skill_id = s.id)
      order by s.sort, s.name`, [studentId]);

  const [acesso] = await tx.q<{ last_seen_at: string | null; created_at: string; onboarding_completed_at: string | null; versions: number }>(
    `select p.last_seen_at::text, p.created_at::text, p.onboarding_completed_at::text,
            (select count(*)::int from protocol_versions v where v.student_id = p.id) as versions
       from profiles p where p.id = $1`, [studentId]);

  const etapas = await etapasDoAluno(tx, studentId);

  const r = {
    periodo: per,
    execucao: { ...exec!, pct: exec!.planned ? Math.round((100 * exec!.done) / exec!.planned) : null },
    semanas, porTipo, motivos,
    aulas: { periodo: aulas, total: aulasTotal!.n, totalMinutes: aulasTotal!.minutes },
    foco: foco!, focoDias, tarefasFeitas, tarefasNaoCumpridas, checkins: checkins!, checkouts: checkouts!, travas,
    tarefas: tarefas!, atrasadas,
    ofertas, conquistas, docs: docs!, perguntas: perguntas!, semanais,
    competencias, acesso: acesso!, etapas,
  };
  return r;
}

type Base = Awaited<ReturnType<typeof montar>>;

export async function relatorioDoMentorado(tx: Tx, studentId: string, per: Periodo) {
  const r = await montar(tx, studentId, per);
  return { ...r, atencao: pontosDeAtencao(r) };
}
export type Relatorio = Awaited<ReturnType<typeof relatorioDoMentorado>>;

/** Sinais objetivos de risco ou de destaque, do mais grave para o mais leve. */
function pontosDeAtencao(r: Base): { tone: "bad" | "gold" | "ok"; text: string }[] {
  const out: { tone: "bad" | "gold" | "ok"; text: string }[] = [];
  const dias = (iso: string | null) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000) : null);
  const semAcesso = dias(r.acesso.last_seen_at);
  if (semAcesso == null) out.push({ tone: "bad", text: "Nunca entrou no sistema." });
  else if (semAcesso >= 7) out.push({ tone: "bad", text: `Sem acessar há ${semAcesso} dias.` });
  if (!r.acesso.onboarding_completed_at) out.push({ tone: "bad", text: "Ainda não terminou o diagnóstico: sem rotina gerada." });
  const pct = r.execucao.pct;
  if (pct != null && r.execucao.planned >= 120) {
    if (pct < 40) out.push({ tone: "bad", text: `Executou só ${pct}% do que foi planejado no período.` });
    else if (pct < 70) out.push({ tone: "gold", text: `Execução de ${pct}%: abaixo dos 70% esperados.` });
    else out.push({ tone: "ok", text: `Execução forte: ${pct}% do planejado.` });
  }
  const ult = r.semanas.slice(-2);
  if (ult.length === 2 && ult[0]!.planned && ult[1]!.planned) {
    const a = ult[0]!.done / ult[0]!.planned, b = ult[1]!.done / ult[1]!.planned;
    if (b < a - 0.2) out.push({ tone: "gold", text: `Queda na última semana: ${Math.round(a * 100)}% → ${Math.round(b * 100)}%.` });
  }
  if (r.tarefas.mandatory_open && r.atrasadas.some((t) => t.mandatory)) out.push({ tone: "bad", text: `${r.atrasadas.filter((t) => t.mandatory).length} tarefa(s) obrigatória(s) atrasada(s).` });
  else if (r.tarefas.overdue) out.push({ tone: "gold", text: `${r.tarefas.overdue} tarefa(s) atrasada(s).` });
  if (r.checkouts.help) out.push({ tone: "bad", text: `Pediu ajuda ${r.checkouts.help}x no fechamento do dia.` });
  if (r.perguntas.open) out.push({ tone: "gold", text: `${r.perguntas.open} pergunta(s) sem resposta.` });
  if (r.docs.submitted) out.push({ tone: "gold", text: `${r.docs.submitted} entrega(s) esperando revisão.` });
  if (r.checkins.energy != null && r.checkins.energy <= 2.5 && r.checkins.days >= 3) out.push({ tone: "gold", text: `Energia média baixa nos check-ins (${r.checkins.energy}/5).` });
  const prio = r.etapas?.find((e) => e.mode === "prioridade" && !e.fixa);
  if (prio && prio.total && prio.done === 0 && r.periodo.days >= 30) out.push({ tone: "gold", text: `Nenhuma aula concluída em ${prio.nome}, a etapa de maior defasagem.` });
  if (r.ofertas.some((o) => o.status === "active")) out.push({ tone: "ok", text: `Tem oferta rodando: ${r.ofertas.filter((o) => o.status === "active").map((o) => o.name).slice(0, 2).join(", ")}.` });
  if (r.conquistas.some((c) => c.category === "sale" || c.category === "revenue")) out.push({ tone: "ok", text: "Já registrou vendas/faturamento." });
  return out.sort((a, b) => ["bad", "gold", "ok"].indexOf(a.tone) - ["bad", "gold", "ok"].indexOf(b.tone));
}
