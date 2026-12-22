"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarDays, CalendarPlus, Check, Clock, Loader2, Pencil, Plus, Settings2, Trash2, Undo2, X } from "lucide-react";
import { Badge, Button, Field, Input } from "@/components/ui/primitives";
import { saveDateAvailability, saveMentorSettings, saveWeeklyAvailability } from "@/app/admin/mentorias-actions";
import { cn } from "@/lib/utils";

type Res = { ok: true } | { ok: false; error: string };
type Slot = { k: string; date: string; start_time: string; end_time: string; required_call_number: number | null };
type WSlot = { k: string; weekday: number; start_time: string; end_time: string };
type Settings = { timezone?: string; session_duration_minutes: number; buffer_minutes: number; booking_window_days: number; min_notice_hours: number; meeting_location: string | null; headline: string | null; recurring_enabled: boolean };

let seq = 0;
const key = () => `k${++seq}`;
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const addDays = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dur = (a: string, b: string) => { const m = toMin(b) - toMin(a); if (m <= 0) return "—"; const h = Math.floor(m / 60), r = m % 60; return h ? (r ? `${h}h${String(r).padStart(2, "0")}` : `${h}h`) : `${r}min`; };
const long = (d: string) => new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const WEEK = [{ d: 1, n: "Segunda-feira" }, { d: 2, n: "Terça-feira" }, { d: 3, n: "Quarta-feira" }, { d: 4, n: "Quinta-feira" }, { d: 5, n: "Sexta-feira" }, { d: 6, n: "Sábado" }, { d: 0, n: "Domingo" }];

function nowIn(tz: string) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return { date: `${g("year")}-${g("month")}-${g("day")}`, min: (Number(g("hour")) % 24) * 60 + Number(g("minute")) };
}

function useRun() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<Res>, msg: string, after?: () => void) => start(async () => {
    const r = await fn();
    if (r.ok) { toast.success(msg); after?.(); router.refresh(); } else toast.error(r.error);
  });
  return { pending, run };
}

/* ---------------------------------------------------------------- linha de horário */

function TimeRow({ start, end, call, past, editing, onEdit, onDone, onChange, onRemove, withCall }: {
  start: string; end: string; call?: number | null; past?: boolean; editing: boolean; withCall: boolean;
  onEdit: () => void; onDone: () => void; onChange: (p: { start_time?: string; end_time?: string; required_call_number?: number | null }) => void; onRemove: () => void;
}) {
  const bad = toMin(end) <= toMin(start);
  if (editing) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-gold/50 bg-gold-ghost px-4 py-2.5">
        <Clock size={15} className="text-gold-light" />
        <Input type="time" value={start} onChange={(e) => onChange({ start_time: e.target.value })} className="w-[116px]" aria-label="Início" />
        <span className="text-[13px] text-fg-3">até</span>
        <Input type="time" value={end} onChange={(e) => onChange({ end_time: e.target.value })} className={cn("w-[116px]", bad && "border-bad")} aria-label="Fim" />
        {withCall && (
          <Input type="number" min={1} placeholder="Qualquer chamada" value={call ?? ""} onChange={(e) => onChange({ required_call_number: e.target.value ? Number(e.target.value) : null })} className="w-[170px]" aria-label="Só para a chamada nº" />
        )}
        {bad && <span className="text-[12px] text-bad">O fim precisa ser depois do início.</span>}
        <button type="button" onClick={onDone} disabled={bad} aria-label="Concluir" className="ml-auto grid size-8 place-items-center rounded-lg bg-gold text-on-gold disabled:opacity-40"><Check size={15} /></button>
      </div>
    );
  }
  return (
    <div className={cn("group flex items-center gap-3 rounded-xl border border-line bg-bg-2 px-4 py-3 transition-colors hover:border-[#3a3430]", past && "opacity-50")}>
      <Clock size={16} className="shrink-0 text-fg-3" />
      <span className="text-[15px] font-medium num">{start} <span className="text-fg-3">até</span> {end}</span>
      <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] text-fg-3 num">{dur(start, end)}</span>
      {withCall && call != null && <Badge tone="gold">Só chamada nº {call}</Badge>}
      {past && <Badge>Já passou</Badge>}
      <div className="ml-auto flex items-center gap-0.5">
        <button type="button" onClick={onEdit} aria-label="Editar horário" className="grid size-8 place-items-center rounded-lg text-fg-3 hover:bg-hover hover:text-fg"><Pencil size={14} /></button>
        <button type="button" onClick={onRemove} aria-label="Remover horário" className="grid size-8 place-items-center rounded-lg text-fg-3 hover:bg-bad-ghost hover:text-bad"><Trash2 size={14} /></button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------- tela */

export function AvailabilityStudio({ mentorId, settings, rules: initialRules, dates: initialDates }: {
  mentorId: string; settings: Settings; rules: { weekday: number; start_time: string; end_time: string }[]; dates: { date: string; start_time: string; end_time: string; required_call_number: number | null }[];
}) {
  const tz = settings.timezone ?? "America/Sao_Paulo";
  const now = useMemo(() => nowIn(tz), [tz]);
  const { pending, run } = useRun();
  const [tab, setTab] = useState<"datas" | "semana" | "chamada">("datas");
  const mk = (d: typeof initialDates): Slot[] => d.map((x) => ({ ...x, k: key() }));
  const mkw = (r: typeof initialRules): WSlot[] => r.map((x) => ({ ...x, k: key() }));
  const [dates, setDates] = useState<Slot[]>(() => mk(initialDates));
  const [rules, setRules] = useState<WSlot[]>(() => mkw(initialRules));
  const [recurring, setRecurring] = useState(settings.recurring_enabled);
  const [editing, setEditing] = useState<string | null>(null);
  const base = useRef({ d: JSON.stringify(initialDates), w: JSON.stringify(initialRules), r: settings.recurring_enabled });
  const strip = <T extends { k: string }>(l: T[]) => JSON.stringify(l.map(({ k: _k, ...r }) => { void _k; return r; }));
  const datesDirty = strip(dates) !== base.current.d;
  const weekDirty = strip(rules) !== base.current.w || recurring !== base.current.r;

  const ended = (s: Slot) => s.date < now.date || (s.date === now.date && toMin(s.end_time) <= now.min);
  const groups = useMemo(() => {
    const m = new Map<string, Slot[]>();
    for (const s of [...dates].sort((a, b) => a.date.localeCompare(b.date) || a.start_time.localeCompare(b.start_time))) m.set(s.date, [...(m.get(s.date) ?? []), s]);
    return [...m.entries()];
  }, [dates]);
  const totalSlots = dates.filter((s) => !ended(s)).length;
  const next = groups.find(([d]) => d >= now.date)?.[0];

  const updDate = (k: string, p: Partial<Slot>) => setDates((l) => l.map((s) => (s.k === k ? { ...s, ...p } : s)));
  const addSlot = (date: string) => {
    const mine = dates.filter((s) => s.date === date);
    const lastEnd = mine.length ? Math.max(...mine.map((s) => toMin(s.end_time))) : 9 * 60;
    const st = Math.min(lastEnd, 22 * 60), s: Slot = { k: key(), date, start_time: fromMin(st), end_time: fromMin(Math.min(st + 60, 23 * 60 + 59)), required_call_number: null };
    setDates((l) => [...l, s]); setEditing(s.k);
  };
  const addDate = () => {
    const used = new Set(dates.map((s) => s.date));
    let d = now.date; while (used.has(d)) d = addDays(d, 1);
    addSlot(d);
  };
  const moveDate = (from: string, to: string) => { if (to) setDates((l) => l.map((s) => (s.date === from ? { ...s, date: to } : s))); };
  const rel = (d: string) => (d === now.date ? "Hoje" : d === addDays(now.date, 1) ? "Amanhã" : d < now.date ? "Passou" : `Em ${Math.round((new Date(d).getTime() - new Date(now.date).getTime()) / 86400000)} dias`);

  function saveDates() {
    const live = dates.filter((s) => !ended(s));
    for (const s of live) if (toMin(s.end_time) <= toMin(s.start_time)) { toast.error(`Em ${s.date.split("-").reverse().join("/")}, o fim precisa ser depois do início.`); return; }
    for (const [d, list] of groups) {
      const l = list.filter((s) => !ended(s)).sort((a, b) => a.start_time.localeCompare(b.start_time));
      for (let i = 1; i < l.length; i++) if (toMin(l[i]!.start_time) < toMin(l[i - 1]!.end_time)) { toast.error(`Horários sobrepostos em ${d.split("-").reverse().join("/")}.`); return; }
    }
    const payload = live.map(({ k: _k, ...r }) => { void _k; return r; });
    run(() => saveDateAvailability(mentorId, payload), "Datas salvas.", () => { setEditing(null); setDates(mk(payload)); base.current.d = JSON.stringify(payload); });
  }
  function saveWeek() {
    for (const r of rules) if (toMin(r.end_time) <= toMin(r.start_time)) { toast.error("Em cada janela, o fim precisa ser depois do início."); return; }
    const payload = rules.map(({ k: _k, ...r }) => { void _k; return r; });
    run(() => saveWeeklyAvailability(mentorId, recurring, payload), "Semana salva.", () => { setEditing(null); base.current.w = JSON.stringify(payload); base.current.r = recurring; });
  }

  const tabs = [
    { id: "datas" as const, label: "Datas abertas", icon: CalendarDays, badge: totalSlots },
    { id: "semana" as const, label: "Semana padrão", icon: Clock, badge: recurring ? rules.length : 0 },
    { id: "chamada" as const, label: "Configurar chamada", icon: Settings2, badge: 0 },
  ];

  return (
    <div className="space-y-5 pb-20">
      <div className="inline-flex flex-wrap gap-1 rounded-2xl border border-line bg-surface p-1">
        {tabs.map(({ id, label, icon: Icon, badge }) => (
          <button key={id} type="button" onClick={() => { setTab(id); setEditing(null); }}
            className={cn("flex h-10 items-center gap-2 rounded-xl px-4 text-[13.5px] font-medium transition-colors", tab === id ? "bg-gold text-on-gold" : "text-fg-2 hover:bg-elevated hover:text-fg")}>
            <Icon size={15} /> {label}
            {badge > 0 && <span className={cn("rounded-full px-1.5 text-[11px] num", tab === id ? "bg-black/20" : "bg-elevated text-fg-3")}>{badge}</span>}
          </button>
        ))}
      </div>

      {/* ----------------------------------------------------------- datas abertas */}
      {tab === "datas" && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-gold/30 bg-gradient-to-br from-gold-ghost to-transparent px-6 py-5">
            <div>
              <div className="text-[15px] font-semibold">Quando você recebe mentorias</div>
              <p className="mt-1 max-w-xl text-[13px] text-fg-2">Cada data tem os seus horários. Quem está escolhendo horário vê as mudanças assim que você salva. Horários exibidos em <span className="text-fg">{tz.replace("_", " ")}</span>.</p>
              <div className="mt-3 flex flex-wrap gap-2 text-[12px]">
                <span className="rounded-full border border-line bg-bg-2 px-3 py-1 text-fg-2"><span className="font-semibold text-fg num">{groups.filter(([d]) => d >= now.date).length}</span> datas abertas</span>
                <span className="rounded-full border border-line bg-bg-2 px-3 py-1 text-fg-2"><span className="font-semibold text-fg num">{totalSlots}</span> horários</span>
                {next && <span className="rounded-full border border-line bg-bg-2 px-3 py-1 text-fg-2">Próxima: <span className="font-semibold text-fg">{rel(next)}</span></span>}
              </div>
            </div>
            <Button variant="primary" onClick={addDate}><CalendarPlus size={15} /> Nova data</Button>
          </div>

          {groups.length === 0 && (
            <div className="rounded-2xl border border-dashed border-line px-6 py-14 text-center">
              <div className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-gold-ghost text-gold-light"><CalendarDays size={20} /></div>
              <div className="text-[15px] font-semibold">Nenhuma data aberta</div>
              <p className="mx-auto mt-1 max-w-sm text-[13px] text-fg-3">Abra uma data e os horários que você atende nela. Os mentorados passam a ver na hora.</p>
              <Button className="mt-4" variant="primary" onClick={addDate}><Plus size={15} /> Abrir primeira data</Button>
            </div>
          )}

          <div className="space-y-4">
            {groups.map(([d, list]) => {
              const gone = d < now.date;
              return (
                <section key={d} className={cn("overflow-hidden rounded-2xl border bg-surface", d === now.date ? "border-gold/40" : "border-line", gone && "opacity-60")}>
                  <header className="flex flex-wrap items-center gap-4 border-b border-line-soft px-5 py-4">
                    <div className={cn("grid size-11 shrink-0 place-items-center rounded-full border", d === now.date ? "border-gold/50 bg-gold-ghost text-gold-light" : "border-line bg-bg-2 text-fg-2")}><CalendarDays size={19} /></div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-[16px] font-semibold">{cap(long(d))}</h3>
                        <Badge tone={d === now.date ? "gold" : "neutral"}>{rel(d)}</Badge>
                      </div>
                      <div className="mt-0.5 text-[12.5px] text-fg-3">{list.length} {list.length === 1 ? "horário" : "horários"}</div>
                    </div>
                    <label className="flex items-center gap-2 text-[12px] text-fg-3">Mudar data
                      <input type="date" min={now.date} value={d} onChange={(e) => moveDate(d, e.target.value)} className="h-9 rounded-lg border border-line bg-bg-2 px-2 text-[13px] text-fg-2" />
                    </label>
                    <button type="button" onClick={() => setDates((l) => l.filter((s) => s.date !== d))} aria-label="Remover a data inteira" title="Remover a data inteira"
                      className="grid size-9 place-items-center rounded-lg text-fg-3 hover:bg-bad-ghost hover:text-bad"><X size={16} /></button>
                  </header>
                  <div className="space-y-2 p-4">
                    {list.map((s) => (
                      <TimeRow key={s.k} start={s.start_time} end={s.end_time} call={s.required_call_number} past={ended(s)} withCall
                        editing={editing === s.k} onEdit={() => setEditing(s.k)} onDone={() => setEditing(null)}
                        onChange={(p) => updDate(s.k, p)} onRemove={() => setDates((l) => l.filter((x) => x.k !== s.k))} />
                    ))}
                    <button type="button" onClick={() => addSlot(d)} className="flex h-10 w-full items-center gap-2 rounded-xl border border-dashed border-line px-4 text-[13px] text-fg-3 transition-colors hover:border-gold/50 hover:text-gold-light">
                      <Plus size={15} /> Adicionar horário
                    </button>
                  </div>
                </section>
              );
            })}
          </div>
          <p className="text-[12px] text-fg-3">Use “Só chamada nº” (ao editar um horário) para reservar um horário a quem está, por exemplo, na 1ª chamada. Vazio vale para todos.</p>
        </>
      )}

      {/* ----------------------------------------------------------- semana padrão */}
      {tab === "semana" && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface px-6 py-5">
            <div>
              <div className="text-[15px] font-semibold">Semana padrão</div>
              <p className="mt-1 max-w-xl text-[13px] text-fg-2">Horários que se repetem toda semana. Desligado, só valem as datas abertas. Salvar a semana zera qualquer restrição de nº de chamada nela.</p>
            </div>
            <button type="button" role="switch" aria-checked={recurring} onClick={() => setRecurring((v) => !v)}
              className={cn("flex h-10 items-center gap-3 rounded-full border px-4 text-[13px] font-medium", recurring ? "border-gold bg-gold-ghost text-gold-light" : "border-line text-fg-2")}>
              <span className={cn("relative h-5 w-9 rounded-full transition-colors", recurring ? "bg-gold" : "bg-line")}><span className={cn("absolute top-0.5 size-4 rounded-full bg-white transition-all", recurring ? "left-[18px]" : "left-0.5")} /></span>
              Repetir toda semana
            </button>
          </div>
          <div className={cn("space-y-3", !recurring && "opacity-50")}>
            {WEEK.map(({ d, n }) => {
              const list = rules.filter((r) => r.weekday === d).sort((a, b) => a.start_time.localeCompare(b.start_time));
              return (
                <section key={d} className="rounded-2xl border border-line bg-surface p-4">
                  <div className="mb-3 flex items-center gap-3 px-1">
                    <div className={cn("grid size-9 place-items-center rounded-full text-[12px] font-semibold uppercase", list.length ? "bg-gold-ghost text-gold-light" : "bg-bg-2 text-fg-3")}>{n.slice(0, 3)}</div>
                    <h3 className="text-[14.5px] font-semibold">{n}</h3>
                    {!list.length && <span className="text-[12.5px] text-fg-3">Sem atendimento</span>}
                  </div>
                  <div className="space-y-2">
                    {list.map((r) => (
                      <TimeRow key={r.k} start={r.start_time} end={r.end_time} withCall={false} editing={editing === r.k} onEdit={() => setEditing(r.k)} onDone={() => setEditing(null)}
                        onChange={(p) => setRules((l) => l.map((x) => (x.k === r.k ? { ...x, ...p } : x)))} onRemove={() => setRules((l) => l.filter((x) => x.k !== r.k))} />
                    ))}
                    <button type="button" onClick={() => { const e = list.length ? Math.min(Math.max(...list.map((x) => toMin(x.end_time))), 22 * 60) : 9 * 60; const s: WSlot = { k: key(), weekday: d, start_time: fromMin(e), end_time: fromMin(Math.min(e + 180, 23 * 60 + 59)) }; setRules((l) => [...l, s]); setEditing(s.k); }}
                      className="flex h-10 w-full items-center gap-2 rounded-xl border border-dashed border-line px-4 text-[13px] text-fg-3 transition-colors hover:border-gold/50 hover:text-gold-light"><Plus size={15} /> Adicionar horário</button>
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}

      {/* --------------------------------------------------------------- chamada */}
      {tab === "chamada" && (
        <form className="rounded-2xl border border-line bg-surface p-6" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const n = (k: string) => Number(f.get(k));
          run(() => saveMentorSettings(mentorId, { session_duration_minutes: n("dur"), buffer_minutes: n("buf"), booking_window_days: n("win"), min_notice_hours: n("notice"), meeting_location: String(f.get("loc") || "") || null, headline: String(f.get("head") || "") || null }), "Configurações salvas.");
        }}>
          <div className="mb-5"><div className="text-[15px] font-semibold">Como é a sua chamada</div><p className="mt-1 text-[13px] text-fg-2">Define o tamanho dos horários que o mentorado enxerga e com quanta antecedência ele pode marcar.</p></div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Duração (min)" htmlFor="s-dur"><Input id="s-dur" name="dur" type="number" min={15} max={240} defaultValue={settings.session_duration_minutes} /></Field>
            <Field label="Intervalo entre chamadas (min)" htmlFor="s-buf"><Input id="s-buf" name="buf" type="number" min={0} max={120} defaultValue={settings.buffer_minutes} /></Field>
            <Field label="Antecedência mínima (h)" htmlFor="s-not"><Input id="s-not" name="notice" type="number" min={0} max={168} step={0.5} defaultValue={settings.min_notice_hours} /></Field>
            <Field label="Agenda aberta por (dias)" htmlFor="s-win"><Input id="s-win" name="win" type="number" min={1} max={365} defaultValue={settings.booking_window_days} /></Field>
            <div className="sm:col-span-2"><Field label="Local" htmlFor="s-loc"><Input id="s-loc" name="loc" defaultValue={settings.meeting_location ?? ""} maxLength={120} /></Field></div>
            <div className="sm:col-span-2"><Field label="Especialidade" htmlFor="s-head"><Input id="s-head" name="head" defaultValue={settings.headline ?? ""} maxLength={160} /></Field></div>
          </div>
          <div className="mt-5 flex justify-end"><Button type="submit" variant="primary" disabled={pending}>{pending && <Loader2 size={14} className="animate-spin" />} Salvar configurações</Button></div>
        </form>
      )}

      {/* barra de salvar */}
      {((tab === "datas" && datesDirty) || (tab === "semana" && weekDirty)) && (
        <div className="sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gold/40 bg-elevated px-5 py-3 shadow-2xl shadow-black/50">
          <span className="text-[13px] text-fg-2">Você tem alterações <span className="font-semibold text-fg">não salvas</span>. Os mentorados só veem depois que você salvar.</span>
          <div className="flex gap-2">
            <Button variant="ghost" disabled={pending} onClick={() => { if (tab === "datas") setDates(mk(JSON.parse(base.current.d))); else { setRules(mkw(JSON.parse(base.current.w))); setRecurring(base.current.r); } setEditing(null); }}><Undo2 size={14} /> Descartar</Button>
            <Button variant="primary" disabled={pending} onClick={tab === "datas" ? saveDates : saveWeek}>{pending && <Loader2 size={14} className="animate-spin" />} {tab === "datas" ? "Salvar datas" : "Salvar semana"}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
