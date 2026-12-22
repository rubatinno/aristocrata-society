import Link from "next/link";
import { AlertTriangle, CheckCircle2, CircleDot } from "lucide-react";
import { Badge, Card, Progress } from "@/components/ui/primitives";
import { MODE_LABEL } from "@/lib/engine/etapas";
import type { Relatorio } from "@/lib/student/relatorio";
import type { MesChamadas } from "@/lib/mentorias/service";
import { cn, fmtDateShort, fmtMinutes } from "@/lib/utils";
import { PrintButton } from "./print-button";

const KIND_LABEL: Record<string, string> = {
  lesson: "Aulas", practice: "Prática", review: "Revisão", research: "Pesquisa", analysis: "Análise",
  delivery: "Entregas", meeting: "Mentorias", personal: "Pessoal", rest: "Pausa",
};
const OFFER_LABEL: Record<string, [string, "neutral" | "gold" | "ok" | "bad" | "info"]> = {
  idea: ["Ideia", "neutral"], validating: ["Validando", "info"], active: ["Rodando", "ok"], paused: ["Pausada", "gold"], ended: ["Encerrada", "neutral"],
};
const brl = (c: number | null) => (c == null ? "" : (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }));
const PERIODOS = [["7", "7 dias"], ["30", "30 dias"], ["90", "90 dias"], ["tudo", "Tudo"]] as const;

export interface MentoriaResumo {
  planName: string | null; used: number; totalCalls: number | null; endsAt: string | null; ended: boolean;
  realizadas: number; ausencias: number; canceladas: number; proximas: number;
}

export function RelatorioMentorado({ r, studentId, nome, periodoRaw, mentoria, meses, callsPerMonth }: { r: Relatorio; studentId: string; nome: string; periodoRaw: string; mentoria: MentoriaResumo | null; meses: MesChamadas[]; callsPerMonth: number | null }) {
  const base = `/admin/mentorados/${studentId}?tab=relatorio`;
  const maxWeek = Math.max(1, ...r.semanas.map((w) => w.planned));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex gap-1 rounded-xl border border-line bg-bg-2 p-1">
          {PERIODOS.map(([k, l]) => (
            <Link key={k} href={`${base}&periodo=${k}`} className={cn("rounded-lg px-3 py-1.5 text-[12.5px] transition-colors", periodoRaw === k ? "bg-elevated text-fg" : "text-fg-3 hover:text-fg")}>{l}</Link>
          ))}
        </div>
        <form method="get" className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="tab" value="relatorio" />
          <label className="text-[11.5px] text-fg-3">De<input type="date" name="de" defaultValue={periodoRaw === "custom" ? r.periodo.from : ""} className="mt-1 block h-9 rounded-lg border border-line bg-bg-2 px-2 text-[13px] text-fg" /></label>
          <label className="text-[11.5px] text-fg-3">Até<input type="date" name="ate" defaultValue={periodoRaw === "custom" ? r.periodo.to : ""} className="mt-1 block h-9 rounded-lg border border-line bg-bg-2 px-2 text-[13px] text-fg" /></label>
          <button type="submit" className={cn("h-9 rounded-lg border px-4 text-[12.5px]", periodoRaw === "custom" ? "border-gold bg-gold text-on-gold" : "border-line text-fg-2 hover:text-fg")}>Filtrar</button>
        </form>
        <PrintButton />
      </div>
      <div className="hidden print:block">
        <div className="text-[20px] font-semibold">Relatório · {nome}</div>
        <div className="text-[12px] text-fg-3">{r.periodo.label} ({fmtDateShort(r.periodo.from)} a {fmtDateShort(r.periodo.to)})</div>
      </div>

      {/* Prestação de contas: chamadas realizadas x direito do plano */}
      <Card className="p-5">
        <div className="mb-1 flex items-baseline justify-between gap-2">
          <div className="text-[15px] font-semibold">Chamadas: realizadas x direito do plano</div>
          <div className="text-[12px] text-fg-3">{fmtDateShort(r.periodo.from)} a {fmtDateShort(r.periodo.to)}</div>
        </div>
        {mentoria && <p className="mb-3 text-[13px] text-fg-2">{mentoria.planName ?? "Sem plano"}: {mentoria.realizadas + mentoria.ausencias}{mentoria.totalCalls ? ` de ${mentoria.totalCalls}` : ""} chamadas usadas no total{callsPerMonth ? `, direito de ${callsPerMonth} por mês` : ""}. {mentoria.proximas ? `${mentoria.proximas} marcada(s) para os próximos dias.` : ""}</p>}
        {meses.length ? (
          <div className="space-y-3">
            {meses.map((m) => {
              const [y, mm] = m.mes.split("-");
              const nome = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(Number(y), Number(mm) - 1, 1)));
              const uso = m.realizadas + m.ausencias;
              const abaixo = callsPerMonth != null && m.realizadas < callsPerMonth;
              return (
                <div key={m.mes} className="rounded-xl border border-line bg-bg-2 p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="text-[14px] font-semibold capitalize">{nome} de {y}</div>
                    <div className={cn("text-[14px] num font-semibold", abaixo ? "text-[#e59393]" : "text-[#9cc0aa]")}>
                      Realizou {m.realizadas}{callsPerMonth != null ? ` de ${callsPerMonth} a que tem direito` : ""}
                    </div>
                  </div>
                  {callsPerMonth != null && <div className="mt-2"><Progress value={Math.min(100, Math.round((100 * m.realizadas) / callsPerMonth))} /></div>}
                  <p className="mt-2 text-[12.5px] text-fg-3 num">
                    Marcou {m.realizadas + m.ausencias + m.canceladas + m.marcadas}{callsPerMonth != null ? ` de ${callsPerMonth}` : ""} · {m.realizadas} realizada(s) · {m.ausencias} ausência(s) · {m.canceladas} cancelada(s) · {m.marcadas} ainda marcada(s)
                    {abaixo && uso < callsPerMonth! ? ` · deixou de marcar ${Math.max(0, callsPerMonth! - (m.realizadas + m.ausencias + m.canceladas + m.marcadas))}` : ""}
                  </p>
                  {m.lista.length > 0 && (
                    <ul className="mt-2 divide-y divide-line-soft text-[12.5px]">
                      {m.lista.map((c, i) => (
                        <li key={i} className="flex flex-wrap justify-between gap-2 py-1.5">
                          <span className="num">{new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(c.startsAt))}{c.mentor ? ` · ${c.mentor}` : ""}</span>
                          <span className={cn(c.status === "concluida" ? "text-[#9cc0aa]" : c.status === "no_show" ? "text-[#e59393]" : c.status === "cancelada" ? "text-fg-3" : "text-gold-light")}>
                            {c.status === "concluida" ? "Realizada" : c.status === "no_show" ? "Ausência" : c.status === "cancelada" ? "Cancelada" : "Marcada"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        ) : <p className="text-[13px] text-fg-3">Nenhum mês do plano dentro do período.</p>}
      </Card>

      {/* O que fez no período */}
      <Card className="p-5">
        <div className="mb-3 text-[15px] font-semibold">Foco e tarefas no período</div>
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Mini label="Tempo em foco" value={fmtMinutes(r.foco.minutes)} />
          <Mini label="Sessões de foco" value={String(r.foco.sessions)} />
          <Mini label="Tarefas realizadas" value={String(r.tarefasFeitas.length)} />
          <Mini label="Tarefas não cumpridas" value={String(r.tarefasNaoCumpridas.length)} bad={r.tarefasNaoCumpridas.length > 0} />
        </div>
        <div className="grid gap-5 lg:grid-cols-3">
          <div>
            <div className="mb-1.5 text-[12px] font-semibold text-fg-2">Foco por dia</div>
            {r.focoDias.length ? <ul className="divide-y divide-line-soft text-[12.5px]">{r.focoDias.map((d) => <li key={d.day} className="flex justify-between py-1.5"><span className="num">{fmtDateShort(d.day)}</span><span className="num text-fg-2">{fmtMinutes(d.minutes)} · {d.sessions} sessão(ões)</span></li>)}</ul> : <p className="text-[12.5px] text-fg-3">Nenhum foco registrado.</p>}
          </div>
          <div>
            <div className="mb-1.5 text-[12px] font-semibold text-fg-2">Tarefas realizadas</div>
            {r.tarefasFeitas.length ? <ul className="divide-y divide-line-soft text-[12.5px]">{r.tarefasFeitas.map((t, i) => <li key={i} className="flex justify-between gap-3 py-1.5"><span className="min-w-0 truncate">{t.title}</span><span className="shrink-0 num text-fg-3">{fmtDateShort(t.completed_at)}</span></li>)}</ul> : <p className="text-[12.5px] text-fg-3">Nenhuma tarefa concluída.</p>}
          </div>
          <div>
            <div className="mb-1.5 text-[12px] font-semibold text-fg-2">Tarefas não cumpridas</div>
            {r.tarefasNaoCumpridas.length ? <ul className="divide-y divide-line-soft text-[12.5px]">{r.tarefasNaoCumpridas.map((t, i) => <li key={i} className="flex justify-between gap-3 py-1.5"><span className="min-w-0 truncate">{t.title}{t.mandatory ? " · obrigatória" : ""}</span><span className="shrink-0 num text-[#e59393]">venceu {fmtDateShort(t.due_on)}</span></li>)}</ul> : <p className="text-[12.5px] text-fg-3">Nenhuma tarefa vencida sem cumprir.</p>}
          </div>
        </div>
      </Card>

      {/* Pontos de atenção */}
      <Card className="p-5">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <div className="text-[15px] font-semibold">Pontos de atenção</div>
          <div className="text-[12px] text-fg-3">{r.periodo.label}</div>
        </div>
        {r.atencao.length ? (
          <ul className="grid gap-2 md:grid-cols-2">
            {r.atencao.map((a, i) => (
              <li key={i} className={cn("flex items-start gap-2 rounded-xl border px-3 py-2 text-[13px]",
                a.tone === "bad" ? "border-bad/30 bg-bad-ghost text-[#e59393]" : a.tone === "gold" ? "border-gold/30 bg-gold-ghost text-gold-light" : "border-ok/30 bg-ok-ghost text-[#9cc0aa]")}>
                {a.tone === "ok" ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : a.tone === "bad" ? <AlertTriangle size={15} className="mt-0.5 shrink-0" /> : <CircleDot size={15} className="mt-0.5 shrink-0" />}
                {a.text}
              </li>
            ))}
          </ul>
        ) : <p className="text-[13px] text-fg-3">Nada fora do esperado no período.</p>}
      </Card>

      {/* Números principais */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Execução da rotina" value={r.execucao.pct != null ? `${r.execucao.pct}%` : "—"} hint={`${fmtMinutes(r.execucao.done)} de ${fmtMinutes(r.execucao.planned)} planejados`} />
        <Kpi label="Aulas concluídas" value={String(r.aulas.periodo.length)} hint={`${r.aulas.total} no total · ${fmtMinutes(r.aulas.totalMinutes)} de conteúdo`} />
        <Kpi label="Modo foco" value={fmtMinutes(r.foco.minutes)} hint={`${r.foco.sessions} sessão(ões)`} />
        <Kpi label="Blocos não feitos" value={String(r.execucao.skipped)} hint={`${r.execucao.done_blocks} de ${r.execucao.blocks} blocos concluídos`} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Execução por semana */}
        <Card className="p-5">
          <div className="mb-4 text-[15px] font-semibold">Execução por semana</div>
          {r.semanas.length ? (
            <div className="space-y-2.5">
              {r.semanas.map((w) => {
                const pct = w.planned ? Math.round((100 * w.done) / w.planned) : 0;
                return (
                  <div key={w.week} className="grid grid-cols-[70px_1fr_52px] items-center gap-3 text-[12.5px]">
                    <span className="text-fg-3">{fmtDateShort(w.week)}</span>
                    <div className="relative h-2.5 rounded-full bg-elevated" style={{ width: `${Math.max(8, (w.planned / maxWeek) * 100)}%` }}>
                      <div className={cn("absolute inset-y-0 left-0 rounded-full", pct >= 70 ? "bg-ok" : pct >= 40 ? "bg-gold" : "bg-bad")} style={{ width: `${pct}%` }} />
                    </div>
                    <span className="text-right num">{pct}%</span>
                  </div>
                );
              })}
              <div className="pt-1 text-[11.5px] text-fg-3">Barra = tempo planejado na semana; preenchido = o que foi feito.</div>
            </div>
          ) : <p className="text-[13px] text-fg-3">Sem rotina no período.</p>}
        </Card>

        {/* Onde o tempo foi */}
        <Card className="p-5">
          <div className="mb-4 text-[15px] font-semibold">Onde o tempo foi</div>
          {r.porTipo.length ? (
            <table className="w-full text-[12.5px]">
              <thead><tr className="text-left text-[11px] uppercase tracking-[0.08em] text-fg-3"><th className="pb-2 font-semibold">Tipo</th><th className="pb-2 text-right font-semibold">Planejado</th><th className="pb-2 text-right font-semibold">Feito</th><th className="pb-2 text-right font-semibold">%</th></tr></thead>
              <tbody className="divide-y divide-line-soft">
                {r.porTipo.map((k) => (
                  <tr key={k.kind}><td className="py-1.5">{KIND_LABEL[k.kind] ?? k.kind}</td><td className="py-1.5 text-right num">{fmtMinutes(k.planned)}</td><td className="py-1.5 text-right num">{fmtMinutes(k.done)}</td><td className="py-1.5 text-right num">{k.planned ? Math.round((100 * k.done) / k.planned) : 0}%</td></tr>
                ))}
              </tbody>
            </table>
          ) : <p className="text-[13px] text-fg-3">Sem rotina no período.</p>}
          {r.motivos.length > 0 && <>
            <div className="mb-1.5 mt-4 text-[12px] font-semibold text-fg-2">Motivos de não fazer</div>
            <ul className="space-y-1 text-[12.5px] text-fg-2">{r.motivos.map((m) => <li key={m.reason}>{m.reason} <span className="text-fg-3">· {m.n}x</span></li>)}</ul>
          </>}
        </Card>
      </div>

      {/* Etapas */}
      {r.etapas && (
        <Card className="p-5">
          <div className="mb-4 text-[15px] font-semibold">Etapas da mentoria</div>
          <div className="grid gap-3 md:grid-cols-[repeat(auto-fit,minmax(180px,1fr))]">
            {r.etapas.map((e, i) => (
              <div key={e.key} className="rounded-xl border border-line bg-bg-2 p-3.5">
                <div className="flex items-center justify-between gap-2 text-[12px] text-fg-3"><span>Etapa {i + 1}</span><span>{e.fixa ? "Começo" : MODE_LABEL[e.mode]}</span></div>
                <div className="mt-1 text-[13.5px] font-semibold">{e.nome}</div>
                {!e.fixa && <div className="mt-0.5 text-[11.5px] text-fg-3">Defasagem {e.defasagem}%</div>}
                <Progress className="mt-3 h-1.5" value={e.total ? (100 * e.done) / e.total : 0} tone={e.total && e.done === e.total ? "ok" : "gold"} />
                <div className="mt-1.5 text-[11.5px] text-fg-3 num">{e.done} de {e.total} aulas</div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Competências */}
        <Card className="p-5">
          <div className="mb-4 text-[15px] font-semibold">Competências</div>
          {r.competencias.length ? (
            <table className="w-full text-[12.5px]">
              <thead><tr className="text-left text-[11px] uppercase tracking-[0.08em] text-fg-3"><th className="pb-2 font-semibold">Competência</th><th className="pb-2 text-right font-semibold">Início</th><th className="pb-2 text-right font-semibold">Hoje</th><th className="pb-2 text-right font-semibold">Mentor</th></tr></thead>
              <tbody className="divide-y divide-line-soft">
                {r.competencias.map((c) => {
                  const delta = c.inicial != null && c.atual != null ? c.atual - c.inicial : 0;
                  return (
                    <tr key={c.name}><td className="py-1.5">{c.name}</td><td className="py-1.5 text-right num text-fg-3">{c.inicial ?? "—"}</td>
                      <td className="py-1.5 text-right num">{c.atual ?? "—"}{delta !== 0 && <span className={cn("ml-1 text-[11px]", delta > 0 ? "text-ok" : "text-bad")}>{delta > 0 ? "+" : ""}{delta}</span>}</td>
                      <td className="py-1.5 text-right num">{c.mentor ?? "—"}</td></tr>
                  );
                })}
              </tbody>
            </table>
          ) : <p className="text-[13px] text-fg-3">Sem autoavaliação registrada.</p>}
        </Card>

        {/* Rotina diária */}
        <Card className="p-5">
          <div className="mb-4 text-[15px] font-semibold">Check-in e fechamento do dia</div>
          <div className="grid grid-cols-3 gap-3 text-[12.5px]">
            <Mini label="Dias com check-in" value={String(r.checkins.days)} />
            <Mini label="Energia média" value={r.checkins.energy != null ? `${r.checkins.energy}/5` : "—"} />
            <Mini label="Horas declaradas" value={fmtMinutes(r.checkouts.worked)} />
          </div>
          {r.travas.length > 0 ? <>
            <div className="mb-1.5 mt-4 text-[12px] font-semibold text-fg-2">O que travou</div>
            <ul className="space-y-1.5 text-[12.5px] text-fg-2">{r.travas.map((t, i) => <li key={i}><span className="text-fg-3">{fmtDateShort(t.day)} · </span>{t.text}</li>)}</ul>
          </> : <p className="mt-4 text-[12.5px] text-fg-3">Nenhuma trava registrada no período.</p>}
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Operação */}
        <Card className="p-5">
          <div className="mb-4 text-[15px] font-semibold">Operação</div>
          {r.ofertas.length ? (
            <ul className="space-y-2">
              {r.ofertas.map((o, i) => (
                <li key={i} className="flex items-center justify-between gap-3 text-[13px]">
                  <div className="min-w-0"><div className="truncate">{o.name}</div><div className="text-[11.5px] text-fg-3">{[o.niche, brl(o.price_cents)].filter(Boolean).join(" · ") || "—"} · atualizada {fmtDateShort(o.updated_at.slice(0, 10))}</div>
                    {(o.page_url || o.creatives_url) && <div className="mt-0.5 flex gap-3 text-[11.5px] print:hidden">
                      {o.page_url && <a href={o.page_url} target="_blank" rel="noreferrer" className="text-gold-light hover:underline">Página</a>}
                      {o.creatives_url && <a href={o.creatives_url} target="_blank" rel="noreferrer" className="text-gold-light hover:underline">Drive de criativos</a>}
                    </div>}</div>
                  <Badge tone={OFFER_LABEL[o.status]?.[1] ?? "neutral"}>{OFFER_LABEL[o.status]?.[0] ?? o.status}</Badge>
                </li>
              ))}
            </ul>
          ) : <p className="text-[13px] text-fg-3">Nenhuma oferta cadastrada.</p>}
          {r.conquistas.length > 0 && <>
            <div className="mb-1.5 mt-4 text-[12px] font-semibold text-fg-2">Conquistas</div>
            <ul className="space-y-1 text-[12.5px]">{r.conquistas.map((c, i) => <li key={i}>{c.title}{c.value_cents ? <span className="text-ok"> · {brl(c.value_cents)}</span> : null} <span className="text-fg-3">· {fmtDateShort(c.achieved_on)}</span></li>)}</ul>
          </>}
        </Card>

        {/* Tarefas, entregas e mentorias */}
        <Card className="p-5">
          <div className="mb-4 text-[15px] font-semibold">Tarefas, entregas e mentorias</div>
          <div className="grid grid-cols-3 gap-3 text-[12.5px]">
            <Mini label="Tarefas abertas" value={String(r.tarefas.open)} />
            <Mini label="Atrasadas" value={String(r.tarefas.overdue)} bad={r.tarefas.overdue > 0} />
            <Mini label="Concluídas no período" value={String(r.tarefas.done_period)} />
            <Mini label="Entregas aprovadas" value={`${r.docs.approved}/${r.docs.total}`} />
            <Mini label="Para revisar" value={String(r.docs.submitted)} bad={r.docs.submitted > 0} />
            <Mini label="Perguntas no período" value={`${r.perguntas.total}${r.perguntas.open ? ` (${r.perguntas.open} abertas)` : ""}`} />
          </div>
          {r.atrasadas.length > 0 && <ul className="mt-3 space-y-1 text-[12.5px]">{r.atrasadas.map((t, i) => <li key={i}>{t.title}{t.mandatory && <span className="text-bad"> · obrigatória</span>} <span className="text-fg-3">· venceu {fmtDateShort(t.due_on)}</span></li>)}</ul>}
          {mentoria && <>
            <div className="mb-1.5 mt-4 text-[12px] font-semibold text-fg-2">Mentorias {mentoria.planName ? `· ${mentoria.planName}` : ""}</div>
            <div className="grid grid-cols-3 gap-3 text-[12.5px]">
              <Mini label="Realizadas" value={`${mentoria.realizadas}${mentoria.totalCalls ? ` de ${mentoria.totalCalls}` : ""}`} />
              <Mini label="Ausências" value={String(mentoria.ausencias)} bad={mentoria.ausencias > 0} />
              <Mini label="Marcadas" value={String(mentoria.proximas)} />
            </div>
            <div className="mt-2 text-[12px] text-fg-3">{mentoria.ended ? "Plano encerrado: não agenda mais" : mentoria.endsAt ? `Plano válido até ${fmtDateShort(mentoria.endsAt)}` : "Plano sem data de fim"}{mentoria.canceladas ? ` · ${mentoria.canceladas} cancelada(s)` : ""}</div>
          </>}
        </Card>
      </div>

      {/* Aulas concluídas */}
      <Card className="p-5">
        <div className="mb-3 text-[15px] font-semibold">Aulas concluídas no período</div>
        {r.aulas.periodo.length ? (
          <ul className="grid gap-x-6 gap-y-1.5 text-[12.5px] md:grid-cols-2">
            {r.aulas.periodo.map((a, i) => <li key={i} className="flex justify-between gap-3"><span className="truncate">{a.title}</span><span className="shrink-0 text-fg-3">{fmtDateShort(a.completed_at.slice(0, 10))}</span></li>)}
          </ul>
        ) : <p className="text-[13px] text-fg-3">Nenhuma aula concluída no período.</p>}
      </Card>

      {/* Relatórios semanais */}
      {r.semanais.length > 0 && (
        <Card className="p-5">
          <div className="mb-3 text-[15px] font-semibold">Relatórios semanais do mentorado</div>
          <div className="space-y-4">
            {r.semanais.map((s) => (
              <div key={s.week_start} className="text-[12.5px]">
                <div className="font-medium">Semana de {fmtDateShort(s.week_start)}{s.score ? ` · nota ${s.score}/10` : ""}</div>
                {s.wins && <p className="mt-0.5 text-fg-2"><span className="text-fg-3">Deu certo: </span>{s.wins}</p>}
                {s.challenges && <p className="mt-0.5 text-fg-2"><span className="text-fg-3">Travou: </span>{s.challenges}</p>}
                {s.mentor_comment ? <p className="mt-0.5 text-fg-2"><span className="text-fg-3">Mentor: </span>{s.mentor_comment}</p> : <p className="mt-0.5 text-gold-light">Sem comentário do mentor.</p>}
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="text-[11.5px] text-fg-3">
        Na casa desde {fmtDateShort(r.acesso.created_at.slice(0, 10))} · diagnóstico {r.acesso.onboarding_completed_at ? `concluído em ${fmtDateShort(r.acesso.onboarding_completed_at.slice(0, 10))}` : "pendente"} · {r.acesso.versions} versão(ões) de rotina gerada(s).
      </div>
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5">
      <div className="text-[12px] text-fg-3">{label}</div>
      <div className="mt-1.5 text-[26px] font-semibold leading-none num">{value}</div>
      <div className="mt-2 text-[12px] text-fg-3">{hint}</div>
    </div>
  );
}
function Mini({ label, value, bad }: { label: string; value: string; bad?: boolean }) {
  return (
    <div className="rounded-xl border border-line bg-bg-2 px-3 py-2">
      <div className="text-[11px] text-fg-3">{label}</div>
      <div className={cn("mt-0.5 text-[14px] font-semibold num", bad && "text-[#e59393]")}>{value}</div>
    </div>
  );
}
