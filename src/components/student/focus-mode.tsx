"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Check, Pause, Play, Plus, SkipForward, Square, Timer, X } from "lucide-react";
import { toast } from "sonner";
import { logFocus } from "@/app/app/workspace-actions";
import { cn, localDate } from "@/lib/utils";

type Task = { id: string; text: string; done: boolean };
type Cfg = { focus: number; pause: number; cycles: number };
type Phase = "focus" | "pause";
const KEY = "society:modo-foco:v1";
const DEFAULT: Cfg = { focus: 25, pause: 5, cycles: 4 };
const PHASE_LABEL: Record<Phase, string> = { focus: "Foco", pause: "Pausa" };
const uid = () => Math.random().toString(36).slice(2, 10);
const mmss = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };

function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    [0, 0.28, 0.56].forEach((t) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.22);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.25);
    });
  } catch { /* sem áudio: segue sem som */ }
}

function Help({ text }: { text: string }) {
  const [on, setOn] = useState(false);
  return (
    <span className="relative inline-flex">
      <button type="button" aria-label="Como funciona" onClick={() => setOn((v) => !v)} onBlur={() => setOn(false)}
        className="grid size-[18px] place-items-center rounded-full border border-line text-[11px] font-semibold leading-none text-fg-3 hover:border-gold/60 hover:text-gold-light">?</button>
      {on && <span role="tooltip" className="absolute left-1/2 top-full z-10 mt-2 w-60 -translate-x-1/2 rounded-xl border border-line bg-elevated p-3 text-left text-[12.5px] font-normal leading-snug text-fg-2 shadow-xl">{text}</span>}
    </span>
  );
}

function Num({ label, help, value, onChange, min, max }: { label: string; help: string; value: number; onChange: (n: number) => void; min: number; max: number }) {
  return (
    <div className="block">
      <span className="mb-1.5 flex items-center gap-1.5 text-[12px] text-fg-3">{label}<Help text={help} /></span>
      <input type="number" min={min} max={max} value={value} onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value) || min)))}
        className="h-11 w-full rounded-xl border border-line bg-bg-2 px-3 text-[15px] num text-fg" />
    </div>
  );
}

/** Cartão do painel + o modo foco em tela cheia: só o cronômetro, com pomodoro e tarefas definidos pelo mentorado. */
export function FocusModeCard({ timezone, autoOpen = false, onExit }: { timezone: string; autoOpen?: boolean; onExit?: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(autoOpen);
  const [cfg, setCfg] = useState<Cfg>(DEFAULT);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [stage, setStage] = useState<"setup" | "run">("setup");
  const [phase, setPhase] = useState<Phase>("focus");
  const [cycle, setCycle] = useState(1);
  const [running, setRunning] = useState(false);
  const [endAt, setEndAt] = useState(0);
  const [left, setLeft] = useState(0);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as { cfg?: Partial<Cfg> & { short?: number }; tasks?: Task[]; current?: string | null } | null;
      if (raw?.cfg) setCfg({ focus: raw.cfg.focus ?? DEFAULT.focus, pause: raw.cfg.pause ?? raw.cfg.short ?? DEFAULT.pause, cycles: Math.min(12, raw.cfg.cycles ?? DEFAULT.cycles) });
      if (raw?.tasks) setTasks(raw.tasks);
      if (raw?.current) setCurrent(raw.current);
    } catch { /* primeira vez */ }
  }, []);
  useEffect(() => { if (mounted) localStorage.setItem(KEY, JSON.stringify({ cfg, tasks, current })); }, [mounted, cfg, tasks, current]);

  const curTask = tasks.find((t) => t.id === current && !t.done) ?? null;
  const total = (p: Phase) => (p === "focus" ? cfg.focus : cfg.pause) * 60_000;

  const save = useCallback(async (minutes: number) => {
    if (minutes < 5) return;
    const r = await logFocus(curTask?.text ?? "Modo foco", Math.min(720, minutes), localDate(timezone), "");
    if (r.ok) router.refresh(); else toast.error(r.error);
  }, [curTask, timezone, router]);

  const begin = useCallback((p: Phase, c: number) => {
    setPhase(p); setCycle(c); setConfirmEnd(false);
    const ms = total(p); setLeft(ms); setEndAt(Date.now() + ms); setRunning(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg]);

  const finishAll = useCallback(() => {
    setRunning(false); setStage("setup"); setConfirmEnd(false);
    toast.success(`Modo foco concluído: ${cfg.cycles} ${cfg.cycles === 1 ? "ciclo" : "ciclos"} feitos.`);
  }, [cfg.cycles]);

  const next = useCallback((finished: boolean) => {
    if (phase === "focus") {
      void save(finished ? cfg.focus : Math.round((total("focus") - Math.max(0, running ? endAt - Date.now() : left)) / 60_000));
      if (cycle >= cfg.cycles) { beep(); finishAll(); return; } // último ciclo: acabou, sem pausa no fim
      begin("pause", cycle);
    } else begin("focus", cycle + 1);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, cycle, cfg, save, begin, running, endAt, left, finishAll]);

  // relógio: sempre calculado pelo horário final, então aba em segundo plano não atrasa
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      const rest = endAt - Date.now();
      setLeft(rest);
      if (rest <= 0) { beep(); toast.success(phase === "focus" ? "Ciclo de foco concluído." : "Pausa terminou. Hora de voltar."); next(true); }
    }, 250);
    return () => clearInterval(t);
  }, [running, endAt, phase, next]);

  useEffect(() => {
    if (!open) return;
    const prev = document.title;
    if (stage === "run") document.title = `${mmss(left)} · ${PHASE_LABEL[phase]}`;
    return () => { document.title = prev; };
  }, [open, stage, left, phase]);
  useEffect(() => {
    if (!open) return;
    const o = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = o; };
  }, [open]);

  const start = () => { setStage("run"); begin("focus", 1); };
  const pause = () => { setRunning(false); setLeft(Math.max(0, endAt - Date.now())); };
  const resume = () => { setEndAt(Date.now() + left); setRunning(true); };
  const finishTask = () => { if (curTask) { setTasks((l) => l.map((t) => (t.id === curTask.id ? { ...t, done: true } : t))); setCurrent(tasks.find((t) => !t.done && t.id !== curTask.id)?.id ?? null); toast.success("Tarefa concluída."); } };
  const end = async () => {
    const elapsed = phase === "focus" ? Math.round((total("focus") - Math.max(0, running ? endAt - Date.now() : left)) / 60_000) : 0;
    setRunning(false); setStage("setup"); setConfirmEnd(false);
    await save(elapsed);
  };
  const close = () => { if (stage === "run") return; if (onExit) onExit(); else setOpen(false); };
  const addTask = () => { const t = draft.trim(); if (!t) return; const task = { id: uid(), text: t.slice(0, 120), done: false }; setTasks((l) => [...l, task]); setCurrent((c) => c ?? task.id); setDraft(""); };
  const pending = useMemo(() => tasks.filter((t) => !t.done), [tasks]);

  const pct = stage === "run" ? Math.min(100, Math.max(0, 100 - (left / total(phase)) * 100)) : 0;

  const overlay = open && (
    <div className="fixed inset-0 z-[100] flex flex-col overflow-y-auto bg-bg text-fg" role="dialog" aria-label="Modo foco">
      {stage === "setup" ? (
        <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-6 py-10">
          <div className="mb-8 flex items-start justify-between">
            <div><div className="flex items-center gap-2 text-[12px] uppercase tracking-[0.14em] text-gold-light"><Timer size={15} /> Modo foco</div>
              <h2 className="mt-2 text-[28px] font-semibold tracking-tight">Defina seu pomodoro</h2>
              <p className="mt-1.5 text-[14px] text-fg-2">Ao começar, a tela mostra só o cronômetro.</p></div>
            <button type="button" onClick={close} aria-label="Fechar" className="grid size-10 place-items-center rounded-xl border border-line text-fg-2 hover:text-fg"><X size={18} /></button>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-5">
            <div className="mb-3 text-[13px] font-semibold text-fg-2">Tempo de foco</div>
            <div className="mb-4 flex flex-wrap gap-2">
              {[15, 25, 30, 45, 50, 90].map((m) => (
                <button key={m} type="button" onClick={() => setCfg((c) => ({ ...c, focus: m }))}
                  className={cn("h-10 rounded-full border px-4 text-[13.5px] num", cfg.focus === m ? "border-gold bg-gold text-on-gold" : "border-line text-fg-2 hover:text-fg")}>{m} min</button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Num label="Foco (min)" help="Quanto tempo você trabalha sem parar e sem trocar de aba. 25 min é o pomodoro clássico; aumente se já tem prática." value={cfg.focus} min={5} max={180} onChange={(n) => setCfg((c) => ({ ...c, focus: n }))} />
              <Num label="Pausa (min)" help="Descanso entre um foco e outro: levante, beba água, descanse a vista. Cerca de 5 min costuma ser o ideal." value={cfg.pause} min={1} max={60} onChange={(n) => setCfg((c) => ({ ...c, pause: n }))} />
              <Num label="Ciclos" help="Quantas vezes você quer repetir foco + pausa. Ex.: 4 ciclos de 25 min = 4 focos com pausa entre eles. Ao terminar o último foco, o modo foco encerra sozinho." value={cfg.cycles} min={1} max={12} onChange={(n) => setCfg((c) => ({ ...c, cycles: n }))} />
            </div>
          </div>

          <div className="mt-4 rounded-2xl border border-line bg-surface p-5">
            <div className="mb-3 flex items-baseline justify-between"><div className="text-[13px] font-semibold text-fg-2">Tarefas</div><div className="text-[12px] text-fg-3">{pending.length ? "Toque para escolher em qual vai focar" : "Opcional"}</div></div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); addTask(); }}>
              <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="O que você vai fazer?" maxLength={120} className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-bg-2 px-4 text-[14px] text-fg placeholder:text-fg-3" />
              <button type="submit" className="flex h-11 items-center gap-1.5 rounded-xl border border-line px-4 text-[13.5px] text-fg-2 hover:text-fg"><Plus size={15} /> Adicionar</button>
            </form>
            {tasks.length > 0 && (
              <ul className="mt-3 space-y-1.5">
                {tasks.map((t) => (
                  <li key={t.id} className={cn("flex items-center gap-3 rounded-xl border px-3 py-2.5", current === t.id && !t.done ? "border-gold/60 bg-gold-ghost" : "border-line bg-bg-2")}>
                    <button type="button" aria-label={t.done ? "Reabrir" : "Concluir"} onClick={() => setTasks((l) => l.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))}
                      className={cn("grid size-6 shrink-0 place-items-center rounded-md border", t.done ? "border-ok bg-ok text-bg" : "border-line text-transparent hover:text-fg-3")}><Check size={14} /></button>
                    <button type="button" disabled={t.done} onClick={() => setCurrent(t.id)} className={cn("min-w-0 flex-1 truncate text-left text-[14px]", t.done && "text-fg-3 line-through")}>{t.text}</button>
                    {current === t.id && !t.done && <span className="text-[11px] font-medium uppercase tracking-wide text-gold-light">Agora</span>}
                    <button type="button" aria-label="Remover" onClick={() => { setTasks((l) => l.filter((x) => x.id !== t.id)); if (current === t.id) setCurrent(null); }} className="text-fg-3 hover:text-bad"><X size={15} /></button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <button type="button" onClick={start} className="btn-gold mt-6 flex h-14 items-center justify-center gap-2 rounded-2xl text-[16px] font-semibold"><Play size={18} /> Começar {cfg.focus} min de foco</button>
        </div>
      ) : (
        <div className="relative flex flex-1 flex-col items-center justify-center px-6 text-center">
          <div className="absolute inset-x-0 top-0 h-1 bg-line-soft"><div className={cn("h-full transition-[width] duration-300", phase === "focus" ? "bg-gold" : "bg-ok")} style={{ width: `${pct}%` }} /></div>
          <div className="text-[13px] uppercase tracking-[0.2em] text-fg-3">{PHASE_LABEL[phase]} · {cycle} de {cfg.cycles}</div>
          <div className={cn("mt-4 font-semibold leading-none tracking-tight num", "text-[min(26vw,200px)]", phase === "focus" ? "text-fg" : "text-[#8fc0a2]", !running && "opacity-60")}>{mmss(left)}</div>
          <div className="mt-6 min-h-[28px] max-w-xl text-[18px] text-fg-2">{phase === "focus" ? (curTask?.text ?? "") : "Respire. Levante, beba água."}</div>
          {!running && <div className="mt-2 text-[13px] text-fg-3">Pausado</div>}

          <div className="absolute inset-x-0 bottom-8 flex flex-wrap items-center justify-center gap-3">
            {confirmEnd ? (
              <>
                <span className="text-[13px] text-fg-2">Encerrar o modo foco? {phase === "focus" ? "O tempo já feito é registrado." : ""}</span>
                <button type="button" onClick={end} className="h-10 rounded-full bg-bad-ghost px-5 text-[13px] font-medium text-bad">Encerrar</button>
                <button type="button" onClick={() => setConfirmEnd(false)} className="h-10 rounded-full border border-line px-5 text-[13px] text-fg-2">Continuar</button>
              </>
            ) : (
              <>
                <button type="button" onClick={running ? pause : resume} className="flex h-11 items-center gap-2 rounded-full border border-line px-5 text-[13.5px] text-fg-2 hover:text-fg">{running ? <><Pause size={15} /> Pausar</> : <><Play size={15} /> Retomar</>}</button>
                {phase === "focus" && curTask && <button type="button" onClick={finishTask} className="flex h-11 items-center gap-2 rounded-full border border-line px-5 text-[13.5px] text-fg-2 hover:text-fg"><Check size={15} /> Concluí a tarefa</button>}
                <button type="button" onClick={() => next(false)} className="flex h-11 items-center gap-2 rounded-full border border-line px-5 text-[13.5px] text-fg-2 hover:text-fg"><SkipForward size={15} /> Pular</button>
                <button type="button" onClick={() => setConfirmEnd(true)} className="flex h-11 items-center gap-2 rounded-full border border-line px-5 text-[13.5px] text-fg-3 hover:text-bad"><Square size={14} /> Encerrar</button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {!autoOpen && (
      <div className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-5">
        <div className="flex h-[84px] w-[84px] shrink-0 items-center justify-center rounded-2xl bg-gold-ghost text-gold-light"><Timer size={34} /></div>
        <div className="min-w-0">
          <div className="text-[15px] font-semibold">Modo foco</div>
          <div className="mt-1 text-[12.5px] leading-snug text-fg-3">Só o cronômetro, com pomodoro e tarefas</div>
          <button type="button" onClick={() => { setStage("setup"); setOpen(true); }} className="btn-gold mt-3 inline-flex h-9 items-center gap-2 rounded-xl px-4 text-[13px] font-semibold"><Play size={14} /> Entrar</button>
        </div>
      </div>
      )}
      {mounted && overlay ? createPortal(overlay, document.body) : null}
    </>
  );
}

/** Página do menu lateral: abre o modo foco direto; ao fechar, volta para o painel. */
export function FocusModePage({ timezone }: { timezone: string }) {
  const router = useRouter();
  return <FocusModeCard timezone={timezone} autoOpen onExit={() => router.push("/app")} />;
}
