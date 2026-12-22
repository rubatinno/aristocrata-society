"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { buttonClass } from "@/components/ui/primitives";
import { addDays, cn } from "@/lib/utils";

const WD = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** Navegação da agenda: Hoje, setas, qualquer data, Dia/Semana e os 7 dias da semana como atalhos. */
export function AgendaNav({ refDay, modo, today, ver }: { refDay: string; modo: "dia" | "semana"; today: string; ver?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (p: { dia?: string; modo?: string }) => start(() => {
    const q = new URLSearchParams({ dia: p.dia ?? refDay, modo: p.modo ?? modo, ...(ver ? { ver } : {}) });
    router.push(`/admin/calendario?${q}`);
  });
  const step = modo === "semana" ? 7 : 1;
  const dow = new Date(`${refDay}T12:00:00Z`).getUTCDay();
  const week = Array.from({ length: 7 }, (_, i) => addDays(refDay, i - dow));
  return (
    <div className={cn("flex flex-wrap items-center gap-2", pending && "opacity-70")}>
      <button type="button" onClick={() => go({ dia: today })} className={buttonClass("outline", "sm")}>Hoje</button>
      <button type="button" onClick={() => go({ dia: addDays(refDay, -step) })} className={buttonClass("outline", "icon")} aria-label="Anterior"><ChevronLeft size={15} /></button>
      <button type="button" onClick={() => go({ dia: addDays(refDay, step) })} className={buttonClass("outline", "icon")} aria-label="Próximo"><ChevronRight size={15} /></button>
      <input
        type="date" value={refDay} aria-label="Ir para a data"
        onChange={(e) => e.target.value && go({ dia: e.target.value })}
        className="h-8 rounded-lg border border-line bg-bg-2 px-2 text-[12.5px] text-fg-2"
      />
      <div className="flex gap-1">
        {[["dia", "Dia"], ["semana", "Semana"]].map(([v, l]) => (
          <button key={v} type="button" onClick={() => go({ modo: v })} className={cn("flex h-8 items-center rounded-full border px-3 text-[12.5px]", modo === v ? "border-gold bg-gold text-on-gold" : "border-line text-fg-2")}>{l}</button>
        ))}
      </div>
      {pending && <Loader2 size={14} className="animate-spin text-fg-3" />}
      <div className="flex w-full gap-1 overflow-x-auto pt-1">
        {week.map((d, i) => {
          const sel = modo === "dia" && d === refDay;
          return (
            <button key={d} type="button" onClick={() => go({ dia: d, modo: "dia" })}
              className={cn("flex min-w-[58px] flex-col items-center rounded-xl border px-3 py-1.5 text-[11.5px] leading-tight",
                sel ? "border-gold bg-gold text-on-gold" : "border-line text-fg-2 hover:bg-surface", d === today && !sel && "border-gold/60 text-gold-light")}>
              <span className="uppercase">{d === today ? "hoje" : WD[i]}</span>
              <span className="text-[15px] font-semibold num">{Number(d.slice(8))}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
