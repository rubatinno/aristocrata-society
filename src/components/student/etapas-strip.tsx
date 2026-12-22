"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CalendarCheck2, Check, ChevronDown, PlayCircle } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { MODE_LABEL, type EtapaMode } from "@/lib/engine/etapas";
import { cn, fmtDateShort } from "@/lib/utils";

export interface AulaView { id: string; title: string; minutes: number; url: string | null; done: boolean; nextDay: string | null }
export interface EtapaView { key: string; nome: string; resumo: string; defasagem: number; mode: EtapaMode; fixa?: boolean; motivos: string[]; total: number; done: number; aulas?: AulaView[] }

const TONE: Record<EtapaMode, string> = {
  prioridade: "border-gold/40 bg-gold-ghost text-gold-light",
  reforco: "border-info/30 bg-info-ghost text-[#a6bde0]",
  revisao: "border-line bg-elevated text-fg-3",
};
const horas = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, "0") : ""}` : `${m} min`);

/**
 * Rota do mentorado por etapa: ordem em que entram na rotina + defasagem + motivo.
 * Clicar numa etapa abre as aulas dela, na ordem em que ele vai assistir.
 */
export function EtapasStrip({ etapas, title = "Sua rota", today }: { etapas: EtapaView[]; title?: string; today?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const sel = etapas.find((e) => e.key === open) ?? null;
  const selIdx = sel ? etapas.indexOf(sel) : -1;
  return (
    <Card className="mb-5 p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-[14px] font-semibold">{title}</div>
        <div className="text-[12px] text-fg-3">Clique numa etapa para ver as aulas. A rotina começa onde está a sua defasagem.</div>
      </div>
      <ol className="grid gap-3 md:grid-cols-[repeat(auto-fit,minmax(170px,1fr))]">
        {etapas.map((e, i) => {
          const active = open === e.key;
          return (
            <li key={e.key}>
              <button type="button" onClick={() => setOpen(active ? null : e.key)} aria-expanded={active}
                className={cn("flex h-full w-full flex-col rounded-xl border bg-bg-2 p-3.5 text-left transition-colors",
                  active ? "border-gold/60 ring-1 ring-gold/30" : "border-line hover:border-[#3a3430]")}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-3 num">{String(i + 1).padStart(2, "0")}</span>
                  <span className={cn("rounded-full border px-2 py-0.5 text-[10.5px] font-medium", TONE[e.mode])}>{e.fixa ? "Começo" : MODE_LABEL[e.mode]}</span>
                </div>
                <div className="mt-2 text-[13.5px] font-semibold leading-snug">{e.nome}</div>
                {!e.fixa && (
                  <div className="mt-2.5">
                    <div className="flex justify-between text-[11px] text-fg-3"><span>Defasagem</span><span className="num">{e.defasagem}%</span></div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-elevated">
                      <div className={cn("h-full rounded-full", e.mode === "prioridade" ? "bg-gold" : e.mode === "reforco" ? "bg-info" : "bg-fg-3/50")} style={{ width: `${Math.max(4, e.defasagem)}%` }} />
                    </div>
                  </div>
                )}
                <p className="mt-2.5 text-[12px] leading-snug text-fg-2">{e.motivos[0] ?? e.resumo}</p>
                <div className="mt-auto flex items-center justify-between gap-2 pt-2.5 text-[11px] text-fg-3">
                  <span className="num">{e.done} de {e.total} aulas</span>
                  <span className={cn("flex items-center gap-1", active ? "text-gold-light" : "text-fg-3")}>
                    {active ? "Fechar" : "Ver aulas"} <ChevronDown size={12} className={cn("transition-transform", active && "rotate-180")} />
                  </span>
                </div>
              </button>
            </li>
          );
        })}
      </ol>

      <AnimatePresence initial={false}>
        {sel && (
          <motion.div key={sel.key} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22 }} className="overflow-hidden">
            <div className="mt-4 rounded-xl border border-line bg-bg-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line-soft px-4 py-3">
                <div className="text-[13.5px] font-semibold">Etapa {selIdx + 1} · {sel.nome}</div>
                <div className="text-[12px] text-fg-3 num">
                  {sel.total} aulas · {horas((sel.aulas ?? []).reduce((a, x) => a + x.minutes, 0))}
                  {sel.done > 0 && ` · ${sel.done} feitas`}
                </div>
              </div>
              {sel.resumo && <p className="px-4 pt-3 text-[12.5px] text-fg-2">{sel.resumo}</p>}
              {(sel.aulas ?? []).length ? (
                <ol className="divide-y divide-line-soft">
                  {sel.aulas!.map((a, k) => (
                    <li key={a.id} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
                      <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] num",
                        a.done ? "border-ok/40 bg-ok-ghost text-[#9cc0aa]" : "border-line text-fg-3")}>
                        {a.done ? <Check size={12} /> : k + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className={cn("truncate", a.done && "text-fg-3 line-through decoration-fg-3/40")}>{a.title}</div>
                        <div className="flex flex-wrap items-center gap-x-2 text-[11.5px] text-fg-3">
                          <span className="num">{a.minutes} min</span>
                          {a.done ? <span className="text-[#9cc0aa]">assistida</span>
                            : a.nextDay ? <span className="flex items-center gap-1 text-gold-light"><CalendarCheck2 size={11} /> na sua rotina {a.nextDay === today ? "hoje" : `em ${fmtDateShort(a.nextDay)}`}</span>
                            : null}
                        </div>
                      </div>
                      {a.url && (
                        <a href={a.url} target="_blank" rel="noreferrer"
                          className="flex shrink-0 items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[12px] text-fg-2 transition-colors hover:border-gold/50 hover:text-fg">
                          <PlayCircle size={13} /> Assistir
                        </a>
                      )}
                    </li>
                  ))}
                </ol>
              ) : <p className="px-4 py-4 text-[12.5px] text-fg-3">As aulas desta etapa ainda não foram publicadas na University.</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}
