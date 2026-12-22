"use client";

import { useMemo, useState } from "react";
import { CalendarClock, ExternalLink, Mail, MessageCircle, NotebookText } from "lucide-react";
import { Badge } from "@/components/ui/primitives";
import { BookingActions } from "@/components/admin/mentorias-ui";
import { cn } from "@/lib/utils";

export interface AgendaBooking {
  id: string; mentor_id: string; mentor_name: string | null; mentee_name: string; mentee_email: string; mentee_phone: string | null;
  notes: string | null; starts_at: string; ends_at: string; status: string; group?: string | null;
}

const HOUR = 64; // px por hora
const GAP = 22; // separador entre horas sem chamada
const LABEL: Record<string, string> = { confirmada: "Agendada", concluida: "Realizada", no_show: "Ausência", cancelada: "Cancelada" };
const TONE: Record<string, "gold" | "ok" | "bad" | "neutral"> = { confirmada: "gold", concluida: "ok", no_show: "bad", cancelada: "neutral" };
const BOX: Record<string, string> = {
  confirmada: "border-gold/60 bg-gold-ghost hover:bg-gold/25",
  concluida: "border-ok/50 bg-ok-ghost hover:bg-ok/25",
  no_show: "border-bad/50 bg-bad-ghost hover:bg-bad/25",
  cancelada: "border-line bg-surface text-fg-3 line-through hover:bg-bg-2",
};

function parts(iso: string, tz: string) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(iso));
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return { day: `${g("year")}-${g("month")}-${g("day")}`, min: (Number(g("hour")) % 24) * 60 + Number(g("minute")) };
}
const hhmm = (iso: string, tz: string) => new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(iso));
const dayTitle = (d: string) => new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
const dayLong = (d: string) => new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

export function AgendaGrid({ bookings, days, today, tz, mentors, isAdmin, showMentor }: {
  bookings: AgendaBooking[]; days: string[]; today: string; tz: string; mentors: { id: string; full_name: string }[]; isAdmin: boolean; showMentor: boolean;
}) {
  const [selId, setSelId] = useState<string | null>(null);
  const items = useMemo(() => bookings.map((b) => {
    const s = parts(b.starts_at, tz), e = parts(b.ends_at, tz);
    return { b, day: s.day, start: s.min, end: e.day === s.day ? Math.max(e.min, s.min + 20) : 24 * 60 };
  }), [bookings, tz]);
  // Só as horas em que há chamada: horas vazias saem da grade (um separador marca o salto).
  const rows = useMemo(() => {
    const vis = new Set<number>();
    for (const i of items) for (let h = Math.floor(i.start / 60); h < Math.ceil(i.end / 60); h++) vis.add(h);
    const hs = [...vis].sort((a, b) => a - b);
    const out: { kind: "hour" | "gap"; h: number; top: number; height: number }[] = [];
    let top = 0;
    hs.forEach((h, idx) => {
      if (idx > 0 && h - hs[idx - 1]! > 1) { out.push({ kind: "gap", h, top, height: GAP }); top += GAP; }
      out.push({ kind: "hour", h, top, height: HOUR }); top += HOUR;
    });
    return { list: out, total: top };
  }, [items]);
  const topOf = (min: number) => {
    const r = rows.list.find((x) => x.kind === "hour" && x.h === Math.floor(min / 60));
    return r ? r.top + ((min % 60) / 60) * HOUR : 0;
  };

  // Colunas lado a lado quando duas chamadas se sobrepõem no mesmo dia (como no Google Agenda).
  const placed = useMemo(() => {
    const out = new Map<string, { lane: number; lanes: number }>();
    for (const d of days) {
      const list = items.filter((i) => i.day === d).sort((a, b) => a.start - b.start);
      let cluster: typeof list = [], clusterEnd = -1;
      const flush = () => { const n = Math.max(1, ...cluster.map((c) => (out.get(c.b.id)?.lane ?? 0) + 1)); for (const c of cluster) out.set(c.b.id, { lane: out.get(c.b.id)!.lane, lanes: n }); cluster = []; };
      for (const it of list) {
        if (cluster.length && it.start >= clusterEnd) flush();
        const used = new Set(cluster.filter((c) => c.end > it.start).map((c) => out.get(c.b.id)!.lane));
        let lane = 0; while (used.has(lane)) lane++;
        out.set(it.b.id, { lane, lanes: 1 }); cluster.push(it); clusterEnd = Math.max(clusterEnd, it.end);
      }
      if (cluster.length) flush();
    }
    return out;
  }, [items, days]);

  const sel = bookings.find((b) => b.id === selId) ?? null;
  const nowMin = parts(new Date().toISOString(), tz).min;
  const cols = `64px repeat(${days.length}, minmax(0, 1fr))`;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="grid border-b border-line" style={{ gridTemplateColumns: cols }}>
          <div />
          {days.map((d) => (
            <div key={d} className={cn("border-l border-line-soft px-2 py-2.5 text-center text-[12.5px] font-medium capitalize", d === today ? "text-gold-light" : "text-fg-2")}>
              {d === today && <span className="mr-1.5 inline-block size-1.5 rounded-full bg-gold align-middle" />}{dayTitle(d)}
            </div>
          ))}
        </div>
        {rows.list.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <div className="text-[15px] font-semibold">Nenhuma chamada {days.length > 1 ? "nesta semana" : "neste dia"}</div>
            <p className="mt-1 text-[13px] text-fg-3">Quando alguém agendar, o horário aparece aqui. Use os atalhos acima para ver outros dias.</p>
          </div>
        ) : (
        <div className="relative grid max-h-[72vh] overflow-y-auto" style={{ gridTemplateColumns: cols }}>
          <div className="relative" style={{ height: rows.total }}>
            {rows.list.map((r) => r.kind === "hour"
              ? <div key={`h${r.h}`} style={{ position: "absolute", top: r.top, height: r.height }} className="flex w-full items-center justify-center text-[12px] font-medium text-fg-3 num">{String(r.h).padStart(2, "0")}:00</div>
              : null)}
          </div>
          {days.map((d) => (
            <div key={d} className="relative border-l border-line-soft" style={{ height: rows.total }}>
              {rows.list.map((r) => r.kind === "hour"
                ? <div key={`l${r.h}`} style={{ position: "absolute", top: r.top, height: r.height }} className="w-full border-b border-line-soft" />
                : <div key={`g${r.h}`} style={{ position: "absolute", top: r.top, height: r.height }} className="grid w-full place-items-center bg-bg-2/60 text-[10px] tracking-[0.3em] text-fg-3">· · ·</div>)}
              {d === today && rows.list.some((r) => r.kind === "hour" && r.h === Math.floor(nowMin / 60)) && (
                <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: topOf(nowMin) }}>
                  <span className="-ml-1 size-2 rounded-full bg-gold" /><span className="h-px flex-1 bg-gold" />
                </div>
              )}
              {items.filter((i) => i.day === d).map(({ b, start, end }) => {
                const pl = placed.get(b.id) ?? { lane: 0, lanes: 1 };
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelId(b.id)}
                    title={`${b.mentee_name} · ${hhmm(b.starts_at, tz)}`}
                    className={cn("absolute flex flex-col items-center justify-center overflow-hidden rounded-lg border px-2 py-1 text-center text-[12px] leading-tight transition-colors", BOX[b.status] ?? BOX.cancelada, selId === b.id && "ring-2 ring-gold")}
                    style={{ top: topOf(start) + 1, height: Math.max(((end - start) / 60) * HOUR - 2, 26), left: `calc(${(pl.lane / pl.lanes) * 100}% + 2px)`, width: `calc(${100 / pl.lanes}% - 4px)` }}
                  >
                    <div className="w-full truncate text-[13px] font-semibold">{b.mentee_name}</div>
                    <div className="mt-0.5 w-full truncate text-fg-2 num">{hhmm(b.starts_at, tz)}–{hhmm(b.ends_at, tz)}{showMentor && b.mentor_name ? ` · ${b.mentor_name}` : ""}</div>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        )}
      </div>

      <aside className="lg:sticky lg:top-4 lg:self-start">
        {sel ? (
          <div className="rounded-2xl border border-line bg-surface p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><div className="truncate text-[16px] font-semibold">{sel.mentee_name}</div>
                <div className="mt-0.5 text-[13px] capitalize text-fg-2">{dayLong(parts(sel.starts_at, tz).day)}</div></div>
              <Badge tone={TONE[sel.status]}>{LABEL[sel.status] ?? sel.status}</Badge>
            </div>
            <div className="mt-3 flex items-center gap-2 text-[14px] num"><CalendarClock size={15} className="text-fg-3" />{hhmm(sel.starts_at, tz)} – {hhmm(sel.ends_at, tz)}</div>
            {showMentor && sel.mentor_name && <div className="mt-1.5 text-[13px] text-fg-2">Mentor: {sel.mentor_name}</div>}
            <div className="mt-3 space-y-1.5 text-[13px] text-fg-2">
              <div className="flex items-center gap-2"><Mail size={14} className="shrink-0 text-fg-3" /><span className="truncate">{sel.mentee_email}</span></div>
              {sel.mentee_phone && <div className="flex items-center gap-2"><MessageCircle size={14} className="shrink-0 text-fg-3" />{sel.mentee_phone}</div>}
              {sel.notes && <div className="flex items-start gap-2"><NotebookText size={14} className="mt-0.5 shrink-0 text-fg-3" /><span>{sel.notes.replace(/^\[Aristocrata (?:Protocol|Society)\]\s*/, "")}</span></div>}
              {sel.group && <a href={sel.group} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-gold-light hover:text-fg"><ExternalLink size={14} /> Grupo da mentoria</a>}
            </div>
            <div className="mt-5 border-t border-line-soft pt-4">
              <p className="mb-2.5 text-[12px] text-fg-3">{sel.status === "confirmada" ? "Depois da chamada, confirme se aconteceu. Você também pode reagendar ou cancelar." : "Mudar a situação desta chamada:"}</p>
              <BookingActions key={sel.id} id={sel.id} status={sel.status} startsAt={sel.starts_at} mentorId={sel.mentor_id} mentors={mentors} isAdmin={isAdmin} />
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-line p-6 text-center text-[13px] text-fg-3">Clique numa chamada da agenda para ver os dados e confirmar, reagendar ou cancelar.</div>
        )}
      </aside>
    </div>
  );
}
