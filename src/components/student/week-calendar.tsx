"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Lock, Shuffle, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { BlockDrawer } from "./block-ui";
import { KIND } from "./kinds";
import type { Block } from "@/lib/student/queries";
import { WEEKDAYS_SHORT, addDays, cn, fmtClock, fmtMinutes, fmtDateShort, weekdayOf } from "@/lib/utils";
import { applyReorganize, previewReorganize } from "@/app/app/actions";

const HOUR = 120; // px por hora
const MIN_BLOCK = 60; // altura mínima legível (título + horário), mesmo para aula de 3 min
const GAP = 4;

/** Posição de cada bloco: proporcional ao horário, mas nunca menor que MIN_BLOCK; se colar no anterior, desce. */
function layoutDay(list: Block[], minH: number) {
  let bottom = -Infinity;
  return [...list].sort((a, b) => a.start_minute - b.start_minute).map((b) => {
    const ideal = ((b.start_minute - minH * 60) / 60) * HOUR;
    const top = Math.max(ideal, bottom + GAP);
    const height = Math.max(MIN_BLOCK, (b.duration_minutes / 60) * HOUR - GAP);
    bottom = top + height;
    return { b, top, height };
  });
}

export function WeekCalendar({ blocks, weekStart, today, nowMinute, filters }: { blocks: Block[]; weekStart: string; today: string; nowMinute: number; filters: string[] }) {
  const [open, setOpen] = useState<Block | null>(null);
  const visible = blocks.filter((b) => !filters.length || filters.includes(b.kind));
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const [minH, maxH] = useMemo(() => {
    if (!blocks.length) return [8, 20];
    const s = Math.min(...blocks.map((b) => b.start_minute));
    const e = Math.max(...blocks.map((b) => b.start_minute + b.duration_minutes));
    return [Math.max(0, Math.floor(s / 60)), Math.min(24, Math.ceil(e / 60) + 1)];
  }, [blocks]);
  const hours = Array.from({ length: maxH - minH }, (_, i) => minH + i);
  const placed = useMemo(() => new Map(days.map((d) => [d, layoutDay(visible.filter((b) => b.day === d), minH)])), [visible, days, minH]);
  const height = Math.max((maxH - minH) * HOUR, ...[...placed.values()].flat().map((p) => p.top + p.height + 8));

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[1080px]">
        <div className="grid grid-cols-[52px_repeat(7,minmax(0,1fr))] border-b border-line">
          <div />
          {days.map((d) => (
            <div key={d} className={cn("px-2 py-2.5 text-center", d === today && "text-gold")}>
              <div className="text-[11px] uppercase tracking-[0.1em] text-fg-3">{WEEKDAYS_SHORT[weekdayOf(d)]}</div>
              <div className={cn("mt-0.5 text-[13px] num", d === today ? "text-gold-light" : "text-fg-2")}>{fmtDateShort(d)}</div>
            </div>
          ))}
        </div>
        <div className="relative grid grid-cols-[52px_repeat(7,minmax(0,1fr))]" style={{ height }}>
          <div className="relative">
            {hours.map((h) => (
              <div key={h} className={cn("absolute right-2 text-[10.5px] text-fg-3 num", h > minH ? "-translate-y-1/2" : "top-1")} style={h > minH ? { top: (h - minH) * HOUR } : undefined}>{`${String(h).padStart(2, "0")}:00`}</div>
            ))}
          </div>
          {days.map((d) => (
            <div key={d} className={cn("relative border-l border-line-soft", d === today && "bg-gold/[0.02]")}>
              {hours.map((h) => <div key={h} className="absolute inset-x-0 border-t border-line-soft/70" style={{ top: (h - minH) * HOUR }} />)}
              {d === today && nowMinute / 60 >= minH && nowMinute / 60 <= maxH && (
                <div className="absolute inset-x-0 z-10 h-px bg-gold" style={{ top: ((nowMinute - minH * 60) / 60) * HOUR }}><span className="absolute -left-1 -top-[3px] h-[7px] w-[7px] rounded-full bg-gold" /></div>
              )}
              {placed.get(d)!.map(({ b, top, height: h }) => {
                const k = KIND[b.kind] ?? KIND.practice!;
                return (
                  <button key={b.id} onClick={() => setOpen(b)}
                    className={cn("absolute inset-x-1.5 overflow-hidden rounded-lg border-l-[3px] px-2.5 py-1.5 text-left transition-[filter,transform] hover:brightness-125",
                      k.bar, b.status === "done" && "opacity-55", (b.status === "skipped" || b.status === "rescheduled") && "opacity-40 line-through")}
                    style={{ top, height: h }} title={`${b.title} · ${fmtClock(b.start_minute)} · ${fmtMinutes(b.duration_minutes)}`}>
                    <div className="flex items-start gap-1 text-[12px] font-medium leading-snug text-fg">
                      {b.locked && <Lock size={10} className="mt-[3px] shrink-0" />}<span className="line-clamp-2">{b.title}</span>
                    </div>
                    <div className="mt-0.5 text-[10.5px] text-fg-3 num">{fmtClock(b.start_minute)} · {fmtMinutes(b.duration_minutes)}</div>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      {open && <BlockDrawer b={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

type Preview = Awaited<ReturnType<typeof previewReorganize>>;

export function ReorganizeButton() {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <>
      <Button variant="primary" disabled={pending} onClick={() => start(async () => setPreview(await previewReorganize()))}>
        {pending && !preview ? <Loader2 size={14} className="animate-spin" /> : <Shuffle size={14} />} Reorganizar minha semana
      </Button>
      <Dialog open={!!preview} onClose={() => setPreview(null)} title="Prévia da reorganização" description="Nada muda até você confirmar."
        footer={preview?.ok && <>
          <Button variant="ghost" onClick={() => setPreview(null)}>Cancelar</Button>
          <Button variant="primary" disabled={pending} onClick={() => start(async () => {
            await applyReorganize();
            toast.success("Semana reorganizada. A versão anterior ficou salva no histórico.");
            setPreview(null);
            router.refresh();
          })}>{pending && <Loader2 size={14} className="animate-spin" />} Aplicar mudanças</Button>
        </>}>
        {preview && !preview.ok && <p className="text-[13px] text-bad">{preview.error}</p>}
        {preview?.ok && (
          <div className="space-y-4 text-[13px]">
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line">
              <div className="bg-surface p-3.5"><div className="text-[11px] uppercase tracking-[0.1em] text-fg-3">Hoje</div><div className="mt-1 text-fg num">{preview.replaced.n} blocos · {fmtMinutes(preview.replaced.minutes)}</div></div>
              <div className="bg-surface p-3.5"><div className="text-[11px] uppercase tracking-[0.1em] text-fg-3">Depois</div><div className="mt-1 text-gold-light num">{preview.next.n} blocos · {fmtMinutes(preview.next.minutes)}</div></div>
            </div>
            <ul className="space-y-1.5 text-fg-2">
              <li>· {preview.next.lessons} aula(s) redistribuídas conforme pré-requisitos e disponibilidade.</li>
              <li>· {preview.preserved} bloco(s) travados, concluídos ou criados por pessoas são preservados.</li>
              {preview.overdue > 0 && <li>· {preview.overdue} bloco(s) atrasados serão marcados como reagendados (o histórico fica salvo, sem acumular).</li>}
            </ul>
            {preview.warnings.map((w) => <p key={w} className="flex gap-2 text-[12.5px] text-gold-light"><AlertTriangle size={14} className="mt-px shrink-0" />{w}</p>)}
            {preview.sample.length > 0 && (
              <div className="rounded-lg border border-line">
                {preview.sample.map((s, i) => (
                  <div key={i} className="flex gap-3 border-b border-line-soft px-3 py-2 text-[12.5px] last:border-0">
                    <span className="w-24 text-fg-3 num">{fmtDateShort(s.day)} {fmtClock(s.start)}</span>
                    <span className="truncate text-fg">{s.title}</span>
                    <span className="ml-auto text-fg-3 num">{fmtMinutes(s.duration)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Dialog>
    </>
  );
}
