import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Lock } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { asUser, isDemo, isLocal } from "@/lib/db/client";
import { BookingActions, MenteeAccessButton, MenteeCallsButton, MenteePlanButton } from "@/components/admin/mentorias-ui";
import { credits, listPlans, menteeUpcoming } from "@/lib/mentorias/equipe";
import { chamadasPorMes, menteeStanding, type MesChamadas } from "@/lib/mentorias/service";
import { historicoAgendamento } from "@/lib/mentorias/historico";
import { periodoDe, relatorioDoMentorado } from "@/lib/student/relatorio";
import { RelatorioMentorado } from "@/components/admin/relatorio-mentorado";
import { blocksBetween } from "@/lib/student/queries";
import { Avatar, Badge, Card, CardHeader, EmptyState, Progress, Stat } from "@/components/ui/primitives";
import { ResendInviteButton } from "@/components/admin/people-forms";
import { AdvancePhaseButton, LockToggle, MentorSelect, MentorTaskButton, ApprovalButtons, ProvisionButton, RegenerateButton, ResetDiagnosisButton, SuspendButton } from "@/components/admin/student-actions";
import { KIND } from "@/components/student/kinds";
import { TASK_STATUS } from "@/components/student/tasks-ui";
import { BUDGETS, DIFFICULTIES, EXPERIENCE, GOALS, PERIODS, TRACKS, labelOf } from "@/lib/diagnosis/schema";
import { listBookings, schedulerConfigured, STATUS_LABEL, type SchedulerBooking } from "@/lib/scheduler/client";
import { addDays, cn, fmtClock, fmtDateShort, fmtDateTime, fmtMinutes, localDate, relativeTime, WEEKDAYS } from "@/lib/utils";

export const metadata = { title: "Mentorado" };

const TABS = [["geral", "Visão geral"], ["relatorio", "Relatório"], ["diagnostico", "Diagnóstico"], ["cronograma", "Cronograma"], ["tarefas", "Tarefas"], ["mentorias", "Mentorias"], ["agendamento", "Anotações e metas"], ["historico", "Histórico"]] as const;

export default async function StudentDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; periodo?: string; de?: string; ate?: string }> }) {
  const staff = await requireStaff();
  const { id } = await params;
  const { tab: rawTab, periodo: rawPeriodo, de: rawDe, ate: rawAte } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const tab = TABS.some(([t]) => t === rawTab) ? rawTab! : "geral";

  const data = await asUser(staff.id, async (tx) => {
    const [p] = await tx.q<{ id: string; full_name: string; email: string; avatar_url: string | null; status: string; approval: string; phone: string | null; timezone: string; onboarding_completed_at: Date | null; last_seen_at: Date | null; created_at: Date; is_demo: boolean }>(
      `select id, full_name, email, avatar_url, status, approval, phone, timezone, onboarding_completed_at, last_seen_at, created_at, is_demo from profiles where id = $1 and deleted_at is null`, [id]);
    if (!p) return null;
    const isStudent = (await tx.q(`select 1 from user_roles where user_id = $1 and role = 'student'`, [id])).length > 0;
    if (!isStudent) return null;
    const today = localDate(p.timezone);
    const [mentor] = await tx.q<{ id: string; full_name: string }>(`select m.id, m.full_name from mentor_assignments a join profiles m on m.id = a.mentor_id where a.student_id = $1 and a.active and a.kind = 'primary' limit 1`, [id]);
    const mentors = staff.isAdmin ? await tx.q<{ id: string; full_name: string }>(`select p.id, p.full_name from profiles p join user_roles r on r.user_id = p.id and r.role = 'mentor' where p.deleted_at is null order by p.full_name`) : [];
    const [diag] = await tx.q<Record<string, unknown> & { version: number; created_at: Date; difficulties: string[]; goals: Record<string, string>; context: Record<string, string>; results: Record<string, number | boolean | null>; structure: string[]; tools: string[] }>(
      `select * from student_diagnostics where student_id = $1 order by version desc limit 1`, [id]);
    const tracks = await tx.q<{ track_id: string; track: string; phase: string | null; sort: number | null; total: number; next_name: string | null }>(
      `select t.id as track_id, t.name as track, p.name as phase, p.sort,
              (select count(*)::int from learning_phases x where x.track_id = t.id and x.active) as total,
              (select x.name from learning_phases x where x.track_id = t.id and x.active and x.sort > coalesce(p.sort, 0) order by x.sort limit 1) as next_name
         from student_tracks st join learning_tracks t on t.id = st.track_id left join learning_phases p on p.id = st.current_phase_id where st.student_id = $1 order by t.sort`, [id]);
    const recent = await blocksBetween(tx, id, addDays(today, -7), addDays(today, 7));
    const tasks = await tx.q<{ id: string; title: string; status: string; origin: string; mandatory: boolean; due_on: string | null; priority: string }>(
      `select id, title, status, origin, mandatory, due_on::text, priority from tasks where student_id = $1 and deleted_at is null order by (status in ('done','cancelled')), due_on nulls last, created_at desc limit 60`, [id]);
    const history = staff.isAdmin ? await tx.q<{ action: string; created_at: Date; actor: string | null; data: Record<string, unknown> }>(
      `select a.action, a.created_at, p.full_name as actor, a.data from audit_logs a left join profiles p on p.id = a.actor_id
        where a.entity_id = $1::text or a.actor_id = $1::uuid order by a.created_at desc limit 50`, [id]) : [];
    const versions = await tx.q<{ version: number; generator: string; created_at: Date; by: string | null; reason: string | null }>(
      `select v.version, v.generator, v.created_at, p.full_name as by, v.summary->>'reason' as reason from protocol_versions v left join profiles p on p.id = v.created_by where v.student_id = $1 order by v.version desc limit 10`, [id]);
    const relatorio = tab === "relatorio" ? await relatorioDoMentorado(tx, id, periodoDe(rawPeriodo, today, rawDe, rawAte)) : null;
    return { p, today, mentor: mentor ?? null, mentors, diag: diag ?? null, tracks, recent, tasks, history, versions, relatorio };
  });
  if (!data) notFound();
  const { p, today } = data;
  const hist = tab === "agendamento" ? await historicoAgendamento(p.id, p.email) : null;

  let bookings: SchedulerBooking[] | null = null;
  let bookingsError: string | null = null;
  if (tab === "mentorias" || tab === "geral" || tab === "relatorio") {
    if (p.is_demo && !isLocal) bookingsError = "Conta de demonstração: não é consultada no sistema de mentorias real.";
    else if (!schedulerConfigured()) bookingsError = "Integração com o agendamento não configurada.";
    else bookings = await listBookings(p.email).catch(() => { bookingsError = "Não foi possível consultar o agendamento."; return null; });
  }

  // Plano no agendamento: situação (encerrado?) e dados para trocar plano/validade.
  const [standing, planRow, plans, upcoming] = await Promise.all([
    menteeStanding(p.email).catch(() => null),
    staff.isAdmin ? credits(p.email).then((r) => r[0] ?? null).catch(() => null) : null,
    staff.isAdmin ? listPlans().catch(() => []) : [],
    menteeUpcoming(p.email).catch(() => []),
  ]);
  let meses: MesChamadas[] = [];
  if (tab === "relatorio" && data.relatorio) {
    const per = data.relatorio.periodo;
    const got = await chamadasPorMes(p.email, per.from, per.to).catch(() => []);
    const byMes = new Map(got.map((m) => [m.mes, m]));
    const ini = standing?.startsAt?.slice(0, 7) ?? "0000-00";
    for (let y = Number(per.from.slice(0, 4)), m = Number(per.from.slice(5, 7)); `${y}-${String(m).padStart(2, "0")}` <= per.to.slice(0, 7); m === 12 ? (y++, m = 1) : m++) {
      const k = `${y}-${String(m).padStart(2, "0")}`;
      if (k < ini) continue;
      meses.push(byMes.get(k) ?? { mes: k, realizadas: 0, ausencias: 0, canceladas: 0, marcadas: 0, lista: [] });
    }
  }
  const past = data.recent.filter((b) => b.day < today || (b.day === today && b.status !== "planned"));
  const planned = past.reduce((a, b) => a + b.duration_minutes, 0);
  const done = past.filter((b) => b.status === "done").reduce((a, b) => a + b.duration_minutes, 0);
  const skips = data.recent.filter((b) => b.status === "skipped" && b.skip_reason);
  const nextCall = bookings?.filter((b) => b.status === "confirmada" && new Date(b.endsAt).getTime() > Date.now()).sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  const d = data.diag;

  return (
    <>
      <Link href="/admin/mentorados" className="mb-5 inline-flex print:hidden items-center gap-1.5 text-[13px] text-fg-3 hover:text-fg"><ArrowLeft size={14} /> Mentorados</Link>
      <div className="mb-6 flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-4">
          <Avatar name={p.full_name} src={p.avatar_url} size={56} />
          <div>
            <h1 className="text-[28px] font-semibold tracking-[-0.025em]">{p.full_name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-fg-3">
              <span>{p.email}</span>{p.phone && <>·<span>{p.phone}</span></>}·<span>último acesso {relativeTime(p.last_seen_at)}</span>
              {p.status === "invited" && <Badge>Convite pendente</Badge>}{p.status === "suspended" && <Badge tone="bad">Suspenso</Badge>}
              {p.status === "active" && !p.onboarding_completed_at && <Badge>Jornada não personalizada</Badge>}{p.is_demo && <Badge tone="gold">Demo</Badge>}
              {p.approval === "pending" && <Badge tone="gold">Aguardando aprovação</Badge>}{p.approval === "rejected" && <Badge tone="bad">Recusado</Badge>}
              {standing?.ended && <Badge tone="bad">{standing.block ? "Acesso restrito · " : ""}{standing.ended.reason === "calls" ? "Chamadas do plano esgotadas" : "Plano vencido"}</Badge>}
            </div>
            {standing && (
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
                <span><span className="text-fg-3">Plano </span><span className="font-medium text-fg">{standing.planName ?? (standing.totalCalls ? "Personalizado" : "Sem plano")}</span></span>
                <span><span className="text-fg-3">Chamadas feitas </span><span className="font-medium text-fg num">{standing.used}{standing.totalCalls ? ` de ${standing.totalCalls}` : ""}</span></span>
                {standing.totalCalls != null && <span><span className="text-fg-3">Restantes </span><span className="font-semibold text-gold-light num">{Math.max(0, standing.totalCalls - standing.used)}</span></span>}
                {standing.endsAt && <span><span className="text-fg-3">Validade </span><span className="font-medium text-fg num">{new Date(standing.endsAt + "T12:00:00").toLocaleDateString("pt-BR")}</span></span>}
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {p.approval !== "approved" && <ApprovalButtons studentId={p.id} />}
          {staff.isAdmin && <MentorSelect studentId={p.id} mentors={data.mentors} current={data.mentor?.id ?? null} />}
          {staff.isAdmin && standing && <MenteeCallsButton email={p.email} feitas={standing.used} restantes={standing.totalCalls != null ? Math.max(0, standing.totalCalls - standing.used) : null} />}
          {staff.isAdmin && standing && <MenteeAccessButton email={p.email} block={standing.block} note={standing.blockNote} />}
          {d && <RegenerateButton studentId={p.id} />}
          {staff.isAdmin && <ResetDiagnosisButton studentId={p.id} />}
          <MentorTaskButton studentId={p.id} />
        </div>
      </div>

      {upcoming.length > 0 && (
        <Card className="mb-6 p-5 print:hidden">
          <div className="mb-3 text-[15px] font-semibold">Chamadas marcadas <span className="text-fg-3 num">({upcoming.length})</span></div>
          <div className="divide-y divide-line">
            {upcoming.map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div>
                  <div className="text-[14px] font-medium">{new Date(b.starts_at).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}</div>
                  <div className="text-[12.5px] text-fg-3">com {b.mentor_name ?? "Mentor"}</div>
                </div>
                <BookingActions id={b.id} status={b.status} startsAt={b.starts_at} mentorId={b.mentor_id} mentors={data.mentors} isAdmin={staff.isAdmin} />
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="mb-6 flex gap-1 overflow-x-auto border-b border-line print:hidden">
        {TABS.filter(([t]) => t !== "historico" || staff.isAdmin).map(([t, l]) => (
          <Link key={t} href={`/admin/mentorados/${p.id}${t === "geral" ? "" : `?tab=${t}`}`} className={cn("relative whitespace-nowrap px-4 pb-3 text-[13.5px] font-medium transition-colors", tab === t ? "text-fg" : "text-fg-3 hover:text-fg-2")}>
            {l}{tab === t && <span className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-gold" />}
          </Link>
        ))}
      </div>

      {tab === "geral" && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 [&>div]:rounded-2xl [&>div]:border [&>div]:border-line">
            <div className="bg-surface p-5"><Stat label="Execução 7 dias" value={planned ? `${Math.round((done / planned) * 100)}%` : "—"} hint={`${fmtMinutes(done)} de ${fmtMinutes(planned)}`} /></div>
            <div className="bg-surface p-5"><Stat label="Tarefas abertas" value={data.tasks.filter((t) => !["done", "cancelled"].includes(t.status)).length} hint={`${data.tasks.filter((t) => t.mandatory && !["done", "cancelled"].includes(t.status)).length} obrigatória(s)`} /></div>
            <div className="bg-surface p-5"><Stat label="Não realizados (7d)" value={skips.length} hint="com motivo registrado" /></div>
            <div className="bg-surface p-5"><Stat label="Próxima chamada" value={nextCall ? fmtDateShort(localDate(p.timezone, new Date(nextCall.startsAt))) : "—"} hint={nextCall ? nextCall.mentorName ?? "" : bookingsError ?? "nenhuma marcada"} /></div>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="p-6">
              <div className="text-[16px] font-semibold">Trajetória</div>
              {data.tracks.length === 0 ? <p className="mt-3 text-[13px] text-fg-3">Trajetória ainda não definida.</p> : data.tracks.map((t) => (
                <div key={t.track_id} className="mt-4">
                  <div className="flex items-center justify-between gap-3"><div><div className="text-[14.5px] font-medium">{t.track}</div><div className="text-[12.5px] text-fg-3">Fase {t.sort} de {t.total} · {t.phase}</div></div>
                    <AdvancePhaseButton studentId={p.id} trackId={t.track_id} nextName={t.next_name} /></div>
                  <Progress className="mt-3 h-1.5" value={t.sort && t.total ? ((t.sort - 1) / t.total) * 100 : 0} />
                </div>
              ))}
            </Card>
            <Card className="p-6">
              <div className="text-[16px] font-semibold">Dificuldades recentes</div>
              {skips.length === 0 ? <p className="mt-3 text-[13px] text-fg-3">Nenhum bloco deixado de lado nos últimos 7 dias.</p> : (
                <ul className="mt-3 space-y-2">{skips.slice(0, 6).map((b) => <li key={b.id} className="text-[13px]"><span className="text-fg">{b.title}</span> <span className="text-fg-3">· {fmtDateShort(b.day)} · {b.skip_reason}</span></li>)}</ul>
              )}
            </Card>
          </div>
          <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
            <div className="text-[13px] text-fg-2">Acesso e integrações</div>
            <div className="flex flex-wrap gap-2">
              {staff.isAdmin && p.status === "invited" && <ResendInviteButton userId={p.id} />}
              {staff.isAdmin && !p.is_demo && schedulerConfigured() && <ProvisionButton studentId={p.id} />}
              {staff.isAdmin && p.status !== "invited" && <SuspendButton studentId={p.id} suspended={p.status === "suspended"} />}
            </div>
          </Card>
        </div>
      )}

      {tab === "diagnostico" && (!d ? <Card><EmptyState title="Diagnóstico ainda não concluído" description="Assim que o mentorado concluir o onboarding, as respostas aparecem aqui." /></Card> : (
        <div className="space-y-5">
          <p className="text-[12.5px] text-fg-3">Versão {d.version} · {new Date(d.created_at).toLocaleDateString("pt-BR")} · Tudo nesta aba foi <span className="text-fg-2">declarado pelo mentorado</span>.</p>
          <div className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line md:grid-cols-3">
            {[
              ["Trajetória", labelOf(TRACKS, d.track as string)], ["Experiência", labelOf(EXPERIENCE, d.experience_level as string)],
              ["Dificuldade prioritária", labelOf(DIFFICULTIES, d.priority_difficulty as string)],
              ["Outras dificuldades", d.difficulties.filter((x) => x !== d.priority_difficulty).map((x) => labelOf(DIFFICULTIES, x)).join(", ") || "—"],
              ["Tempo", `${fmtMinutes(d.daily_minutes as number)}/dia · ${fmtMinutes(d.weekly_minutes as number)}/semana`], ["Período produtivo", labelOf(PERIODS, d.productive_period as string)],
              ["Orçamento disponível", labelOf(BUDGETS, d.budget_available as string)],
              ["Objetivo principal", labelOf(GOALS, d.main_goal as string)],
              ["Estrutura atual", d.structure.join(", ") || "—"],
              ["Contexto", [d.context?.otherJob === "yes" ? "Tem outro emprego" : d.context?.otherJob === "part" ? "Meio período em outro emprego" : "Sem outro emprego", d.context?.team === "team" ? "tem equipe" : "trabalha sozinho", d.context?.niche && `nicho: ${d.context.niche}`].filter(Boolean).join(" · ")],
            ].map(([k, v]) => <div key={k} className="bg-surface px-5 py-4"><div className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-fg-3">{k}</div><div className="mt-1 text-[13.5px]">{v}</div></div>)}
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <Card className="p-6"><div className="text-[15px] font-semibold">Resultados declarados</div>
              {d.results?.none ? <p className="mt-3 text-[13px] text-fg-3">Declarou ainda não ter resultados.</p> : (
                <ul className="mt-3 space-y-1.5 text-[13px]">{[["Maior mês", "bestMonth"], ["Faturamento 30d", "last30Revenue"], ["Investimento 30d", "last30AdSpend"], ["Lucro estimado", "estimatedProfit"]].map(([l, k]) => <li key={k}><span className="text-fg-3">{l}:</span> {d.results?.[k] != null ? `R$ ${Number(d.results[k]).toLocaleString("pt-BR")}` : "—"}</li>)}</ul>)}</Card>
          </div>
          {Boolean(d.context?.obstacle || d.context?.limitation || d.notes) && (
            <Card className="space-y-3 p-6 text-[13.5px]">
              {d.context?.obstacle && <div><div className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-fg-3">Maior obstáculo</div><p className="mt-1">{d.context.obstacle}</p></div>}
              {d.context?.limitation && <div><div className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-fg-3">Limitações</div><p className="mt-1">{d.context.limitation}</p></div>}
              {Boolean(d.notes) && <div><div className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-fg-3">Informações adicionais</div><p className="mt-1 whitespace-pre-wrap">{String(d.notes)}</p></div>}
            </Card>
          )}
        </div>
      ))}

      {tab === "cronograma" && (
        <div className="space-y-5">
          <Card className="overflow-hidden">
            <CardHeader title="Últimos e próximos 7 dias" description="Trave um bloco para preservá-lo quando o motor reorganizar a semana." />
            {data.recent.length === 0 ? <EmptyState title="Sem blocos no período" /> : (
              <ul className="divide-y divide-line-soft border-t border-line-soft">
                {data.recent.map((b) => {
                  const k = KIND[b.kind] ?? KIND.practice!;
                  return (
                    <li key={b.id} className={cn("flex items-center gap-4 px-6 py-3", b.day === today && "bg-gold/[0.03]")}>
                      <span className="w-28 shrink-0 text-[12.5px] text-fg-3 num">{WEEKDAYS[new Date(`${b.day}T12:00:00Z`).getUTCDay()]!.slice(0, 3)} {fmtDateShort(b.day)} · {fmtClock(b.start_minute)}</span>
                      <span className={cn("h-2 w-2 shrink-0 rounded-full", k.dot)} />
                      <div className="min-w-0 flex-1"><div className="truncate text-[13.5px]">{b.title}</div><div className="text-[12px] text-fg-3">{k.label} · {fmtMinutes(b.duration_minutes)}{b.skip_reason ? ` · ${b.skip_reason}` : ""}</div></div>
                      <Badge tone={b.status === "done" ? "ok" : b.status === "skipped" ? "bad" : "neutral"}>{b.status === "done" ? "Feito" : b.status === "skipped" ? "Não feito" : b.status === "in_progress" ? "Em andamento" : b.status === "rescheduled" ? "Reagendado" : "Planejado"}</Badge>
                      {b.external_ref ? <span title="Chamada do sistema de mentorias"><Lock size={14} className="text-fg-3" /></span> : <LockToggle blockId={b.id} locked={b.locked} />}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          <Card className="p-6">
            <div className="text-[15px] font-semibold">Versões do protocolo</div>
            <ul className="mt-3 space-y-1.5 text-[13px]">{data.versions.map((v) => <li key={v.version} className="text-fg-2"><span className="text-fg num">v{v.version}</span> · {new Date(v.created_at).toLocaleString("pt-BR")} · {v.by ?? "sistema"} · {v.reason ?? v.generator}</li>)}</ul>
          </Card>
        </div>
      )}

      {tab === "tarefas" && (
        <Card className="overflow-hidden">
          {data.tasks.length === 0 ? <EmptyState title="Nenhuma tarefa" description="Atribua tarefas (obrigatórias ou não) pelo botão no topo." /> : (
            <ul className="divide-y divide-line-soft">
              {data.tasks.map((t) => (
                <li key={t.id} className="flex items-center gap-4 px-6 py-3.5">
                  <div className="min-w-0 flex-1"><div className={cn("truncate text-[13.5px]", t.status === "done" && "text-fg-3 line-through")}>{t.title}</div><div className="text-[12px] text-fg-3">{t.due_on ? `Prazo ${fmtDateShort(t.due_on)}` : "Sem prazo"}{t.due_on && t.due_on < today && !["done", "cancelled"].includes(t.status) ? " · atrasada" : ""}</div></div>
                  <Badge tone={t.origin === "mentor" ? "info" : t.origin === "student" ? "neutral" : "gold"}>{t.origin === "mentor" ? "Mentor" : t.origin === "student" ? "Mentorado" : t.origin === "ai" ? "IA" : "Society"}</Badge>
                  {t.mandatory && <Badge tone="info">Obrigatória</Badge>}
                  <Badge tone={t.status === "done" ? "ok" : t.status === "needs_fix" ? "bad" : "neutral"}>{TASK_STATUS[t.status]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {tab === "relatorio" && data.relatorio && (
        <RelatorioMentorado r={data.relatorio} studentId={p.id} nome={p.full_name} periodoRaw={rawDe || rawAte ? "custom" : ["7", "30", "90", "tudo"].includes(rawPeriodo ?? "") ? rawPeriodo! : "30"} meses={meses} callsPerMonth={standing?.callsPerMonth ?? null}
          mentoria={standing ? {
            planName: standing.planName, used: standing.used, totalCalls: standing.totalCalls, endsAt: standing.endsAt, ended: Boolean(standing.ended),
            realizadas: bookings?.filter((b) => b.status === "concluida").length ?? standing.used,
            ausencias: bookings?.filter((b) => b.status === "no_show").length ?? 0,
            canceladas: bookings?.filter((b) => b.status === "cancelada").length ?? 0,
            proximas: bookings?.filter((b) => b.status === "confirmada" && new Date(b.startsAt).getTime() > Date.now()).length ?? 0,
          } : null} />
      )}
      {tab === "mentorias" && standing && (
        <Card className="mb-4 flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-[13px]">
            <span><span className="text-fg-3">Plano </span><span className="font-medium">{standing.planName ?? "Sem plano"}</span></span>
            <span><span className="text-fg-3">Chamadas </span><span className="font-medium num">{standing.used}{standing.totalCalls ? ` de ${standing.totalCalls}` : ""}</span></span>
            <span><span className="text-fg-3">Por semana </span><span className="font-medium num">{standing.callsPerWeek}</span></span>
            <span><span className="text-fg-3">Início </span><span className="font-medium">{fmtDateShort(standing.startsAt)}</span></span>
            {standing.endsAt && <span><span className="text-fg-3">Válido até </span><span className="font-medium">{fmtDateShort(standing.endsAt)}</span></span>}
            {standing.ended && <Badge tone="bad">{standing.ended.reason === "calls" ? "Todas as chamadas feitas: não agenda mais" : "Plano vencido: não agenda mais"}</Badge>}
          </div>
          {planRow && <MenteePlanButton email={p.email} plans={plans} current={{ planId: planRow.plan_id, startsAt: planRow.starts_at, totalOverride: planRow.total_calls_override, durationOverride: planRow.duration_days_override }} />}
        </Card>
      )}
      {tab === "mentorias" && (
        bookingsError || !bookings ? <Card><EmptyState title="Mentorias indisponíveis" description={bookingsError ?? "Sem dados."} /></Card>
          : bookings.length === 0 ? <Card><EmptyState title="Nenhuma chamada no sistema de mentorias" description="Se o mentorado não consegue ver horários, libere o acesso dele no agendamento (Visão geral)." /></Card> : (
            <Card className="overflow-hidden">
              <ul className="divide-y divide-line-soft">
                {bookings.map((b) => (
                  <li key={b.id} className="flex items-center gap-4 px-6 py-4">
                    <div className="min-w-0 flex-1"><div className="text-[14px] font-medium">{fmtDateTime(b.startsAt, staff.timezone)}</div><div className="text-[12.5px] text-fg-3">com {b.mentorName ?? "mentor"}</div>
                      {b.notes && <p className="mt-1.5 text-[12.5px] text-fg-2">{b.notes.replace(/^\[Aristocrata (?:Protocol|Society)\]\s*/, "")}</p>}</div>
                    <Badge tone={b.status === "confirmada" ? "gold" : b.status === "concluida" ? "ok" : b.status === "no_show" ? "bad" : "neutral"}>{STATUS_LABEL[b.status] ?? b.status}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )
      )}

      {tab === "agendamento" && hist && (
        <div className="grid gap-5">
          <p className="text-[12.5px] text-fg-3">Tudo o que a equipe registrou para este mentorado no agendamento: resumo, anotações das chamadas, metas e ofertas.</p>
          <Card>
            <CardHeader title="Resumo do mentorado" />
            {hist.resumo?.texto ? <p className="whitespace-pre-wrap px-6 pb-5 text-[13.5px] leading-relaxed text-fg-2">{hist.resumo.texto}</p> : <EmptyState title="Sem resumo" />}
          </Card>
          <Card>
            <CardHeader title={`Anotações das chamadas (${hist.notas.length})`} />
            {hist.notas.length === 0 ? <EmptyState title="Sem anotações" /> : (
              <ul className="divide-y divide-line-soft">{hist.notas.map((n) => (
                <li key={n.id} className="px-6 py-4">
                  <div className="flex items-baseline justify-between gap-4"><span className="text-[14px] font-semibold text-fg">{n.titulo}</span><span className="shrink-0 text-[12px] text-fg-3 num">{new Date(n.criado).toLocaleDateString("pt-BR")}</span></div>
                  <p className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-fg-2">{n.texto || "—"}</p>
                </li>
              ))}</ul>
            )}
          </Card>
          <Card>
            <CardHeader title={`Metas e tarefas (${hist.metas.filter((m) => m.feita).length}/${hist.metas.length} concluídas)`} />
            {hist.metas.length === 0 ? <EmptyState title="Sem metas" /> : (
              <ul className="divide-y divide-line-soft">{hist.metas.map((m) => (
                <li key={m.id} className="flex items-center gap-3 px-6 py-3 text-[13px]">
                  <span className={cn("h-2 w-2 shrink-0 rounded-full", m.feita ? "bg-ok" : "bg-fg-3")} />
                  <span className={cn("flex-1", m.feita ? "text-fg-3 line-through" : "text-fg")}>{m.titulo}</span>
                  {m.tipo && <Badge>{m.tipo}</Badge>}
                  <span className="w-24 shrink-0 text-right text-[12px] text-fg-3 num">{m.feita && m.feitaEm ? new Date(m.feitaEm).toLocaleDateString("pt-BR") : ""}</span>
                </li>
              ))}</ul>
            )}
          </Card>
          <Card>
            <CardHeader title={`Ofertas (${hist.ofertas.length})`} />
            {hist.ofertas.length === 0 ? <EmptyState title="Sem ofertas cadastradas" /> : (
              <ul className="divide-y divide-line-soft">{hist.ofertas.map((o) => (
                <li key={o.id} className="px-6 py-4 text-[13px]">
                  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                    <span className="text-[14px] font-semibold text-fg">{o.nome}</span>
                    {o.pagina && <a href={o.pagina} target="_blank" rel="noreferrer" className="text-gold-light hover:text-fg">Página</a>}
                    {o.drive && <a href={o.drive} target="_blank" rel="noreferrer" className="text-gold-light hover:text-fg">Criativos</a>}
                    <span className="text-[12px] text-fg-3 num">{new Date(o.criado).toLocaleDateString("pt-BR")}</span>
                  </div>
                  {o.criativos.length > 0 && (
                    <ul className="mt-2 grid gap-1 text-[12.5px] text-fg-2">{o.criativos.map((c, i) => (
                      <li key={i}>• {c.link ? <a href={c.link} target="_blank" rel="noreferrer" className="hover:text-fg">{c.titulo}</a> : c.titulo}{c.teste ? ` · teste ${new Date(c.teste + "T12:00:00").toLocaleDateString("pt-BR")}` : ""} · {c.vendas} vendas{c.validado ? " · validado" : ""}</li>
                    ))}</ul>
                  )}
                </li>
              ))}</ul>
            )}
          </Card>
          {hist.links.length > 0 && (
            <Card>
              <CardHeader title="Links do mentorado" />
              <ul className="divide-y divide-line-soft">{hist.links.map((l, i) => (
                <li key={i} className="px-6 py-3 text-[13px]"><a href={l.url} target="_blank" rel="noreferrer" className="text-gold-light hover:text-fg">{l.titulo}</a></li>
              ))}</ul>
            </Card>
          )}
        </div>
      )}

      {tab === "historico" && (
        <Card className="overflow-hidden">
          {data.history.length === 0 ? <EmptyState title="Sem registros" /> : (
            <ul className="divide-y divide-line-soft">{data.history.map((h, i) => (
              <li key={i} className="flex gap-4 px-6 py-3 text-[13px]"><span className="w-36 shrink-0 text-fg-3 num">{new Date(h.created_at).toLocaleString("pt-BR")}</span><span className="font-mono text-[12px] text-gold-light">{h.action}</span><span className="text-fg-2">{h.actor ?? "sistema"}</span></li>
            ))}</ul>
          )}
        </Card>
      )}
    </>
  );
}
