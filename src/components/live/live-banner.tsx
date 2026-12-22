"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Radio, Timer } from "lucide-react";
import type { LiveCall } from "@/lib/live";
import { cn } from "@/lib/utils";

const hms = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return `${h ? `${String(h).padStart(2, "0")}:` : ""}${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
const hhmm = (iso: string) => new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(iso));

/** Faixa no topo de toda a área: cronômetro até começar e, durante, "Ao vivo" com o botão de entrada. */
export function LiveBanner({ live }: { live: LiveCall | null }) {
  const router = useRouter();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    const r = setInterval(() => router.refresh(), 60_000); // pega chamada nova ou encerrada pelo mentor
    return () => { clearInterval(t); clearInterval(r); };
  }, [router]);
  if (!live || now == null) return null;
  const start = Date.parse(live.startsAt), end = Date.parse(live.endsAt);
  if (now >= end) return null;
  const on = now >= start;
  return (
    <div className={cn("mb-5 flex flex-col gap-3 rounded-2xl border px-5 py-4 sm:flex-row sm:items-center sm:justify-between", on ? "border-bad/50 bg-bad-ghost" : "border-gold/40 bg-gold-ghost")} role="status">
      <div className="flex items-center gap-4">
        <div className={cn("grid size-11 shrink-0 place-items-center rounded-xl", on ? "bg-bad text-bg" : "bg-gold-ghost text-gold-light")}>{on ? <Radio size={20} className="animate-pulse" /> : <Timer size={20} />}</div>
        <div>
          <div className={cn("text-[11px] font-semibold uppercase tracking-[0.16em]", on ? "text-[#e59393]" : "text-gold-light")}>
            {on ? <span className="inline-flex items-center gap-1.5"><span className="size-2 animate-pulse rounded-full bg-bad" /> Estamos ao vivo</span> : `Hoje às ${hhmm(live.startsAt)}`}
          </div>
          <div className="mt-0.5 text-[16px] font-semibold text-fg">{live.title}{live.hostName ? <span className="font-normal text-fg-2"> · com {live.hostName}</span> : null}</div>
          <div className="mt-0.5 text-[12.5px] text-fg-2">{on ? `Termina às ${hhmm(live.endsAt)}` : `Começa às ${hhmm(live.startsAt)} e termina às ${hhmm(live.endsAt)}`}</div>
        </div>
      </div>
      <div className="flex items-center gap-4">
        <div className="text-right">
          <div className="text-[11px] uppercase tracking-wide text-fg-3">{on ? "Tempo restante" : "Começa em"}</div>
          <div className="num text-[26px] font-semibold leading-none">{hms(on ? end - now : start - now)}</div>
        </div>
        {on && (
          <a href={live.url} target="_blank" rel="noopener noreferrer" className="btn-gold inline-flex h-11 items-center gap-2 rounded-xl px-5 text-[14px] font-semibold">Entrar na chamada <ExternalLink size={15} /></a>
        )}
      </div>
    </div>
  );
}
