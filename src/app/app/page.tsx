import Link from "next/link";
import { ArrowRight, ArrowUpRight, ArrowDownRight, CalendarCheck2, CalendarDays, CalendarPlus, Check, ChevronLeft, ChevronRight, Clock, Flag, Lock, Sparkles, Target, TrendingUp, Video } from "lucide-react";
import { requireStudent } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { blocksBetween, dashboardData, dashboardExtras, recommendation, weekStart } from "@/lib/student/queries";
import { Card, EmptyState, buttonClass } from "@/components/ui/primitives";
import { Donut, LineArea } from "@/components/ui/charts";
import { MissionList } from "@/components/student/block-ui";
import { nextMeeting } from "@/lib/scheduler/next";
import { ensureMeetingBlocks } from "@/lib/scheduler/sync";
import { FocusModeCard } from "@/components/student/focus-mode";
import { DIFFICULTIES, labelOf } from "@/lib/diagnosis/schema";
import { WEEKDAYS_SHORT, addDays, cn, fmtDateShort, fmtMinutes, fmtTime, localDate, localMinuteOfDay, weekdayOf } from "@/lib/utils";

export const metadata = { title: "Visão geral" };

function greeting(minute: number) {
  if (minute < 12 * 60) return "Bom dia";
  if (minute < 18 * 60) return "Boa tarde";
  return "Boa noite";
}

export default async function StudentHome({ searchParams }: { searchParams: Promise<{ dia?: string }> }) {
  const user = await requireStudent();
  const sp = await searchParams;
  const today = localDate(user.timezone);
  const now = localMinuteOfDay(user.timezone);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.dia ?? "") ? sp.dia! : today;
  const ws = weekStart(day);
  await ensureMeetingBlocks(user); // chamadas marcadas aparecem em Missões de hoje

  const [d, x, dayBlocks, weekBlocks] = await asUser(user.id, async (tx) => [
    await dashboardData(tx, user.id, today),
    await dashboardExtras(tx, user.id, today),
    await blocksBetween(tx, user.id, day, day),
    await blocksBetween(tx, user.id, ws, addDays(ws, 6)),
  ] as const);
  const { next: call, error: callError } = await nextMeeting(user.email);
  const rec = recommendation(d);

  const first = user.fullName.split(" ")[0];
  const focus = x.diag ? [x.diag.priority_difficulty, ...x.diag.difficulties.filter((v) => v !== x.diag!.priority_difficulty)].filter(Boolean).slice(0, 3).map((v) => labelOf(DIFFICULTIES, v).replace(/ de ofertas$/, "")) : [];
  const delta = x.lastWeekExecuted ? Math.round(((d.executed - x.lastWeekExecuted) / x.lastWeekExecuted) * 100) : null;
  const weekRates = x.weeks.map((w) => w.rate);
  const lastTwo = weekRates.slice(-2);
  const rateDelta = lastTwo[0] != null && lastTwo[1] != null ? lastTwo[1]! - lastTwo[0]! : null;
  const dayLink = (dd: string) => (dd === today ? "/app" : `/app?dia=${dd}`);
  const monthLabel = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));

  // Roadmap: fase anterior, atual e as próximas (até 5 marcos).
  const startIdx = Math.max(0, Math.min(x.currentIdx - 1, x.phases.length - 5));
  const road = x.phases.slice(startIdx, startIdx + 5);

  return (
    <div className="space-y-5">
      {user.jornadaOpcional && !user.onboardingCompletedAt && (
        <div className="mb-5 flex flex-col gap-4 rounded-2xl border border-gold/40 bg-gold-ghost px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gold-light">Novo</p>
              <p className="mt-1 text-[17px] font-semibold text-fg">Faça o seu diagnóstico de aulas</p>
              <p className="mt-1 max-w-xl text-[13px] text-fg-2">Responda o diagnóstico rápido sobre o seu momento e receba as aulas da Aristocrata University na ordem certa pra você. Suas chamadas, anotações e produtos continuam normais.</p>
            </div>
            <Link href="/onboarding" className="btn-gold inline-flex h-11 shrink-0 items-center justify-center rounded-xl px-6 text-[14px] font-semibold">Fazer meu diagnóstico</Link>
          </div>
      )}
      <div className="mb-2">
        <h1 className="text-[30px] font-semibold tracking-[-0.03em] md:text-[34px]">{greeting(now)}, {first}.</h1>
        <p className="mt-1.5 text-[14.5px] text-fg-2">Vamos ver como está o seu dia.</p>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-5">
          <div className="flex items-center gap-2 text-[13px] text-fg-2"><Target size={16} className="text-gold" /> Sua trajetória</div>
          <div className="mt-2 text-[22px] font-semibold tracking-[-0.02em]">{d.track?.track ?? "A definir"}</div>
          <div className="mt-1 truncate text-[12.5px] text-fg-3">{focus.length ? `Foco: ${focus.join(", ")}` : "Defina o foco com seu mentor"}</div>
        </Card>
        <Card className="flex items-center gap-4 p-5">
          <Donut value={x.overall} />
          <div><div className="text-[15px] font-semibold">Progresso geral</div><div className="mt-1 text-[12.5px] leading-snug text-fg-3">Avanço na sua trajetória</div></div>
        </Card>
        <Card className="flex items-center gap-4 p-5">
          <Donut value={d.executionRate} tone="ok" />
          <div><div className="text-[15px] font-semibold">Execução semanal</div><div className="mt-1 text-[12.5px] leading-snug text-fg-3">Do planejado da semana até hoje</div></div>
        </Card>
        <FocusModeCard timezone={user.timezone} />
      </div>

      {/* Missões + calendário + mentoria */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card className="min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-3 px-6 pt-5">
            <div className="flex items-start gap-3">
              <CalendarCheck2 size={20} className="mt-1 text-gold" />
              <div><h2 className="text-[20px] font-semibold tracking-[-0.02em]">Missões {day === today ? "de hoje" : "do dia"}</h2><p className="mt-0.5 text-[13px] text-fg-3">Sua rotina de aulas e execução prática.</p></div>
            </div>
            <div className="flex items-center gap-1 rounded-xl border border-line bg-bg-2 p-1">
              <Link href={dayLink(addDays(day, -1))} className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-2 hover:bg-hover hover:text-fg" aria-label="Dia anterior"><ChevronLeft size={16} /></Link>
              <span className="min-w-28 px-1 text-center text-[13px] font-medium">{WEEKDAYS_SHORT[weekdayOf(day)]}, {fmtDateShort(day)}</span>
              <Link href={dayLink(addDays(day, 1))} className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-2 hover:bg-hover hover:text-fg" aria-label="Próximo dia"><ChevronRight size={16} /></Link>
            </div>
          </div>
          <MissionList blocks={dayBlocks} today={today} nowMinute={now}
            empty={<EmptyState icon={<CalendarCheck2 size={20} />} title={day === today ? "Nada planejado para hoje" : "Nada planejado neste dia"}
              description="Dia de descanso ou protocolo do dia já cumprido. Veja a semana inteira na sua rotina."
              action={<Link href="/app/rotina" className={buttonClass("secondary", "sm")}>Ver minha rotina</Link>} />} />
        </Card>

        <div className="space-y-5">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-[16px] font-semibold"><CalendarDays size={18} className="text-gold" /> Calendário da semana</div>
              <span className="text-[12.5px] text-fg-3">{monthLabel.replace(".", "").replace(/^./, (c) => c.toUpperCase())}</span>
            </div>
            <div className="mt-4 grid grid-cols-7 gap-1">
              {Array.from({ length: 7 }, (_, i) => addDays(ws, i)).map((dd) => {
                const list = weekBlocks.filter((b) => b.day === dd);
                const allDone = list.length > 0 && list.every((b) => b.status === "done");
                return (
                  <Link key={dd} href={dayLink(dd)} className={cn("flex flex-col items-center rounded-xl py-2.5 transition-colors", dd === day ? "bg-gold text-on-gold" : "hover:bg-elevated")}>
                    <span className={cn("text-[11.5px]", dd === day ? "font-semibold" : "text-fg-3")}>{WEEKDAYS_SHORT[weekdayOf(dd)]}</span>
                    <span className={cn("mt-0.5 text-[16px] font-semibold num", dd !== day && dd === today && "text-gold-light")}>{dd.slice(8)}</span>
                    <span className={cn("mt-1.5 h-1.5 w-1.5 rounded-full", !list.length ? "bg-transparent" : allDone ? (dd === day ? "bg-[#160d0e]" : "bg-ok") : dd === day ? "bg-[#160d0e]/60" : "bg-gold/70")} />
                  </Link>
                );
              })}
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-[16px] font-semibold"><Video size={18} className="text-gold" /> Próxima mentoria</div>
              <Link href="/app/mentorias" className="flex items-center gap-1 text-[12.5px] text-fg-2 hover:text-fg">Ver todas <ArrowRight size={13} /></Link>
            </div>
            {call ? (
              <div className="mt-4 flex items-center gap-3.5 rounded-2xl border border-line bg-bg-2 p-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gold-ghost text-gold"><CalendarDays size={18} /></div>
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-semibold">{new Intl.DateTimeFormat("pt-BR", { timeZone: user.timezone, weekday: "short", day: "2-digit", month: "short" }).format(new Date(call.startsAt))} · {fmtTime(call.startsAt, user.timezone)} ({Math.round((new Date(call.endsAt).getTime() - new Date(call.startsAt).getTime()) / 60000)} min)</div>
                  <div className="mt-0.5 truncate text-[12.5px] text-fg-3">com {call.mentorName ?? "seu mentor"}</div>
                </div>
                {call.meetingLink && <a href={call.meetingLink} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm")}>Entrar</a>}
              </div>
            ) : (
              <p className="mt-4 rounded-2xl border border-dashed border-line px-4 py-4 text-[13px] text-fg-3">{callError ?? "Nenhuma chamada agendada."}</p>
            )}
            <Link href="/app/agendar" className="mt-4 flex h-12 items-center justify-center gap-2 rounded-2xl bg-gold text-[14.5px] font-semibold text-on-gold transition-colors hover:bg-gold-light"><CalendarPlus size={17} /> Agendar chamada</Link>
          </Card>

          {rec && (
            <div className="rounded-2xl border border-gold/25 bg-gold-ghost p-5">
              <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.1em] text-gold"><Sparkles size={14} /> Recomendação</div>
              <p className="mt-2 text-[13.5px] leading-relaxed">{rec.text}</p>
              <p className="mt-2 text-[11.5px] text-fg-3">Baseada em: {rec.reason}</p>
            </div>
          )}
        </div>
      </div>

      {/* Evolução + roadmap */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <Card className="p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 text-[16px] font-semibold"><TrendingUp size={18} className="text-gold" /> Sua evolução semanal</div>
            <span className="rounded-xl border border-line px-3 py-1.5 text-[12px] text-fg-2">Execução</span>
          </div>
          <div className="mt-4 grid items-center gap-4 sm:grid-cols-[130px_minmax(0,1fr)]">
            <div>
              <div className={cn("text-[34px] font-semibold leading-none tracking-[-0.03em] num", rateDelta == null ? "text-fg-3" : rateDelta >= 0 ? "text-[#8fc0a2]" : "text-[#e59393]")}>{rateDelta == null ? "—" : `${rateDelta >= 0 ? "+" : ""}${rateDelta}`}<span className="text-[18px]">{rateDelta == null ? "" : " pts"}</span></div>
              <div className="mt-2 text-[12.5px] leading-snug text-fg-3">{rateDelta == null ? "Precisa de duas semanas com plano para comparar" : "em relação à semana anterior"}</div>
            </div>
            <LineArea points={weekRates} labels={x.weeks.map((w, i) => (i === x.weeks.length - 1 ? "Atual" : fmtDateShort(w.from)))} />
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex items-start gap-2.5"><Flag size={18} className="mt-0.5 text-gold" /><div><div className="text-[16px] font-semibold">Roadmap da sua trajetória</div><div className="mt-0.5 text-[12.5px] text-fg-3">Etapas da sua jornada{d.track ? ` no ${d.track.track}` : ""}.</div></div></div>
          {road.length === 0 ? <p className="mt-6 text-[13px] text-fg-3">Sua trajetória será definida com o mentor.</p> : (
            <div className="relative mt-8 grid" style={{ gridTemplateColumns: `repeat(${road.length}, minmax(0, 1fr))` }}>
              <div className="absolute left-[10%] right-[10%] top-5 h-px bg-line" />
              {road.map((p) => {
                const idx = x.phases.indexOf(p);
                const state = idx < x.currentIdx ? "done" : idx === x.currentIdx ? "current" : "next";
                return (
                  <div key={p.id} className="relative flex flex-col items-center px-1 text-center">
                    {state === "done" && <div className="absolute left-1/2 top-5 h-px w-full bg-gold" />}
                    <span className={cn("relative z-[1] flex h-10 w-10 items-center justify-center rounded-full border-2",
                      state === "done" ? "border-gold bg-gold text-on-gold" : state === "current" ? "border-gold bg-bg" : "border-line bg-bg-2 text-fg-3")}>
                      {state === "done" ? <Check size={16} strokeWidth={3} /> : state === "current" ? <span className="h-3.5 w-3.5 rounded-full bg-gold" /> : <Lock size={14} />}
                    </span>
                    <span className="mt-3 text-[12.5px] font-semibold leading-tight">{p.name}</span>
                    <span className={cn("mt-1 text-[11.5px]", state === "done" ? "text-[#8fc0a2]" : "text-fg-3")}>
                      {state === "done" ? "Concluída" : state === "current" ? `Em andamento${x.phaseFraction ? ` (${Math.round(x.phaseFraction * 100)}%)` : ""}` : "Em breve"}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          <Link href="/app/trajetoria" className="mt-6 inline-flex items-center gap-1 text-[12.5px] text-fg-2 hover:text-fg">Ver trajetória completa <ArrowRight size={13} /></Link>
        </Card>
      </div>
    </div>
  );
}
