"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Radio, Trash2 } from "lucide-react";
import { deleteLiveAction, endLiveAction, saveLiveAction } from "@/app/admin/society-actions";
import type { LiveCall } from "@/lib/live";
import { cn } from "@/lib/utils";

const fmt = (iso: string) => new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(iso));
const field = "h-11 w-full rounded-xl border border-line bg-bg-2 px-3 text-[14px] text-fg placeholder:text-fg-3";

export function LiveManager({ lives, today }: { lives: LiveCall[]; today: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [f, setF] = useState({ title: "Imersão em Grupo (Ao Vivo)", url: "", day: today, start: "20:00", end: "21:00" });
  const now = Date.now();
  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, okMsg: string) => start(async () => {
    const r = await fn();
    if (r.ok) { toast.success(okMsg); router.refresh(); } else toast.error(r.error);
  });
  return (
    <div className="space-y-6">
      <form className="rounded-2xl border border-line bg-surface p-5" onSubmit={(e) => { e.preventDefault(); run(() => saveLiveAction(f), "Chamada salva. O banner já aparece para todos no dia."); }}>
        <div className="mb-4 flex items-center gap-2 text-[15px] font-semibold"><Radio size={16} className="text-gold-light" /> Nova chamada do Society</div>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="block text-[12px] text-fg-3">Título<input className={cn(field, "mt-1.5")} value={f.title} maxLength={120} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
          <label className="block text-[12px] text-fg-3">Link da chamada<input className={cn(field, "mt-1.5")} value={f.url} placeholder="https://meet.google.com/..." onChange={(e) => setF({ ...f, url: e.target.value })} /></label>
          <label className="block text-[12px] text-fg-3">Dia<input type="date" className={cn(field, "mt-1.5")} value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-[12px] text-fg-3">Começa às<input type="time" className={cn(field, "mt-1.5")} value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></label>
            <label className="block text-[12px] text-fg-3">Termina às<input type="time" className={cn(field, "mt-1.5")} value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></label>
          </div>
        </div>
        <p className="mt-3 text-[12.5px] text-fg-3">Horário de Brasília. No dia, todos veem o cronômetro no topo; quando chega a hora, o banner vira "Estamos ao vivo" com o botão de entrada.</p>
        <button type="submit" disabled={pending || !f.url} className="btn-gold mt-4 h-11 rounded-xl px-6 text-[14px] font-semibold disabled:opacity-50">Salvar chamada</button>
      </form>

      <div className="rounded-2xl border border-line bg-surface p-5">
        <div className="mb-3 text-[15px] font-semibold">Chamadas</div>
        {lives.length === 0 ? <p className="text-[13px] text-fg-3">Nenhuma chamada cadastrada.</p> : (
          <ul className="divide-y divide-line-soft">
            {lives.map((l) => {
              const live = !l.endedAt && Date.parse(l.startsAt) <= now && Date.parse(l.endsAt) > now;
              const done = !!l.endedAt || Date.parse(l.endsAt) <= now;
              return (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[14px] font-medium">{l.title}
                      {live && <span className="rounded-full bg-bad px-2 py-0.5 text-[10.5px] font-semibold uppercase text-bg">Ao vivo</span>}
                      {done && <span className="rounded-full border border-line px-2 py-0.5 text-[10.5px] uppercase text-fg-3">Encerrada</span>}
                    </div>
                    <div className="mt-0.5 text-[12.5px] text-fg-3 num">{fmt(l.startsAt)} até {new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(l.endsAt))}{l.hostName ? ` · ${l.hostName}` : ""}</div>
                    <a href={l.url} target="_blank" rel="noopener noreferrer" className="mt-0.5 block max-w-[420px] truncate text-[12.5px] text-gold-light hover:underline">{l.url}</a>
                  </div>
                  <div className="flex gap-2">
                    {!done && <button type="button" disabled={pending} onClick={() => run(() => endLiveAction(l.id), "Chamada encerrada.")} className="h-9 rounded-lg border border-line px-3 text-[12.5px] text-fg-2 hover:text-fg">Encerrar agora</button>}
                    <button type="button" aria-label="Excluir" disabled={pending} onClick={() => { if (confirm("Excluir esta chamada?")) run(() => deleteLiveAction(l.id), "Chamada excluída."); }} className="grid size-9 place-items-center rounded-lg border border-line text-fg-3 hover:text-bad"><Trash2 size={15} /></button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
