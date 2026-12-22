"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Check, CircleAlert, Loader2 } from "lucide-react";
import { Crest } from "@/components/brand/logo";
import { Button, Input, Textarea } from "@/components/ui/primitives";
import { cn, fmtClock, fmtMinutes, parseClock, WEEKDAYS, fmtDateLong } from "@/lib/utils";
import {
  TRACKS, EXPERIENCE, DIFFICULTIES, PERIODS, BUDGETS, STRUCTURE, STRUCTURE_EXCLUSIVE, STRUCTURE_NONE, GOALS, SELF_SKILLS, defaultWeek, weeklyMinutes,
  type Diagnosis,
} from "@/lib/diagnosis/schema";
import { saveOnboardingDraft, completeOnboarding, requestAdjustment, type CompleteResult } from "@/app/onboarding/actions";
import { toast } from "sonner";

type A = Partial<Diagnosis>;

const TOTAL = 15; // 0..14
/** Telas que não são mais mostradas (disponibilidade saiu em 30/11/2026): 4 = horas por dia, 5 = dias da semana. */
const HIDDEN = new Set([5]); // dias e horários: não perguntamos mais (a rotina usa o tempo por dia + período produtivo)
const QUESTIONS = TOTAL - 2 - HIDDEN.size;
const shownIndex = (step: number) => step - [...HIDDEN].filter((h) => h < step).length;

const emptyResults: Diagnosis["results"] = { none: false, bestMonth: null, last30Revenue: null, last30AdSpend: null, estimatedProfit: null, offersTested: null, offersValidated: null };

function withDefaults(a: A): A {
  return {
    difficulties: [], structure: [], tools: [], selfAssessment: {}, notes: "", customGoal: "",
    goals: { d7: "", d30: "", d60: "", d90: "" },
    context: { otherJob: "no", team: "solo", niche: "", skill: "", obstacle: "", limitation: "" },
    results: emptyResults, week: defaultWeek(),
    ...a,
  };
}

function canAdvance(step: number, a: A): string | null {
  switch (step) {
    case 1: return a.track ? null : "Escolha uma trajetória.";
    case 2: return a.experience ? null : "Escolha seu nível.";
    case 3:
      if (!a.difficulties?.length) return "Selecione ao menos uma dificuldade.";
      return a.priorityDifficulty && a.difficulties.includes(a.priorityDifficulty) ? null : "Marque qual é a prioritária.";
    case 5: {
      const w = a.week ?? [];
      if (!w.some((d) => d.enabled)) return "Selecione ao menos um dia.";
      return w.every((d) => !d.enabled || d.end > d.start) ? null : "O horário final precisa ser depois do inicial.";
    }
    case 4: return a.dailyMinutes ? null : "Escolha quanto tempo você tem por dia.";
    case 6: return a.period ? null : "Escolha um período.";
    case 7: return a.budgetAvailable ? null : "Escolha uma opção.";
    case 8: return a.structure?.length ? null : `Marque o que já tem ou “${STRUCTURE_NONE}”.`;
    case 10: return a.mainGoal ? (a.mainGoal === "custom" && !a.customGoal?.trim() ? "Descreva seu objetivo." : null) : "Escolha seu objetivo principal.";
    default: return null;
  }
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const StepNo = createContext(0);

/** Opções editáveis no painel (Personalização › Diagnóstico). Sem elas, valem as do código. */
export interface OnboardingOptions { dificuldades: { value: string; label: string }[]; estrutura: string[]; exclusivos: Record<string, string>; minutos: number[] }
const DEFAULT_OPTIONS: OnboardingOptions = { dificuldades: [...DIFFICULTIES], estrutura: [...STRUCTURE], exclusivos: STRUCTURE_EXCLUSIVE, minutos: [30, 60, 90, 120, 180, 240, 360] };
const minutosLabel = (m: number) => (m < 60 ? `${m} minutos` : m % 60 ? `${Math.floor(m / 60)}h${m % 60}` : m === 60 ? "1 hora" : `${m / 60} horas`);
const OptionsCtx = createContext<OnboardingOptions>(DEFAULT_OPTIONS);

export function OnboardingFlow({ firstName, initialStep, initialAnswers, options = DEFAULT_OPTIONS }: { firstName: string; initialStep: number; initialAnswers: A; options?: OnboardingOptions }) {
  const [step, setStep] = useState(() => { let s = Math.min(initialStep, 13); while (HIDDEN.has(s)) s++; return s; });
  const [dir, setDir] = useState(1);
  const [a, setA] = useState<A>(() => withDefaults(initialAnswers));
  const [saved, setSaved] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const first = useRef(true);
  // Referências sempre atuais: o avanço automático roda num timeout depois do clique.
  const aRef = useRef(a);
  const stepRef = useRef(step);
  const advancing = useRef(false);
  aRef.current = a;
  stepRef.current = step;

  const persist = useCallback((s: number, ans: A) => {
    setSaved("saving");
    saveOnboardingDraft(s, ans as Record<string, unknown>)
      .then((r) => setSaved(r.ok ? "saved" : "error"))
      .catch(() => setSaved("error"));
  }, []);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => persist(step, a), 700);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [a, step, persist]);

  useEffect(() => {
    advancing.current = false;
  }, [step]);

  // Qualquer mudança na resposta apaga o aviso anterior.
  useEffect(() => {
    setError(null);
  }, [a]);

  const set = <K extends keyof A>(k: K, v: A[K]) => setA((p) => ({ ...p, [k]: v }));

  const go = useCallback((delta: number) => {
    if (delta > 0) {
      const err = canAdvance(stepRef.current, aRef.current);
      if (err) {
        setError(err);
        return;
      }
    }
    setError(null);
    setDir(delta);
    setStep((s) => {
      let n = Math.max(0, Math.min(TOTAL - 1, s + delta));
      while (HIDDEN.has(n)) n += delta > 0 ? 1 : -1;
      return Math.max(0, Math.min(TOTAL - 1, n));
    });
  }, []);

  /** Escolha única: marca e segue sozinho, no ritmo de um formulário de uma pergunta por tela. */
  const next = useCallback(() => {
    if (advancing.current) return;
    advancing.current = true;
    setTimeout(() => {
      advancing.current = false;
      go(1);
    }, 260);
  }, [go]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.key === "Enter" && tag !== "TEXTAREA" && step < 14) {
        e.preventDefault();
        go(1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, go]);

  const progress = (shownIndex(step) / (QUESTIONS + 1)) * 100;
  const asking = step > 0 && step < 14;
  // Perguntas de uma resposta: escolher já avança, então não há rodapé (só a seta de voltar no topo).
  const autoStep = AUTO_STEPS.has(step) && !(step === 10 && a.mainGoal === "custom");

  return (
    <div className="relative min-h-dvh flex flex-col overflow-x-hidden">
      {/* brilho dourado de fundo */}
      <div aria-hidden className="pointer-events-none fixed inset-0"
        style={{ background: "radial-gradient(60% 45% at 50% 0%, rgb(200 69 92 / 0.11), transparent 70%), radial-gradient(40% 35% at 85% 100%, rgb(200 69 92 / 0.05), transparent 70%)" }} />

      <header className="relative z-10 px-5 pt-5 md:px-10 md:pt-7">
        <div className="mx-auto flex max-w-[760px] items-center justify-between">
          <div className="flex items-center gap-2.5">
            {asking && autoStep && (
              <button type="button" onClick={() => go(-1)} aria-label="Voltar"
                className="-ml-2 mr-1 flex h-8 w-8 items-center justify-center rounded-full text-fg-3 transition-colors hover:bg-hover hover:text-fg">
                <ArrowLeft size={16} />
              </button>
            )}
            <Crest size={22} />
            <span className="hidden font-serif text-[18px] font-semibold leading-none sm:inline">Society</span>
          </div>
          {step < 14 && (
            <div className="flex items-center gap-3 text-[12px] text-fg-3">
              {asking && (
                <span className="font-serif text-[16px] italic">
                  <span className="text-gold">{String(shownIndex(step)).padStart(2, "0")}</span> de {QUESTIONS}
                </span>
              )}
              {asking && <span className="h-3 w-px bg-line" />}
              <span className="flex items-center gap-1.5" aria-live="polite">
                {saved === "saving" && <><Loader2 size={12} className="animate-spin" /> Salvando</>}
                {saved === "saved" && <><Check size={12} className="text-ok" /> Progresso salvo</>}
                {saved === "error" && <><CircleAlert size={12} className="text-bad" /> Falha ao salvar</>}
                {saved === "idle" && "Salvo automaticamente"}
              </span>
            </div>
          )}
        </div>
        <div className="mx-auto mt-4 h-px max-w-[760px] bg-gold/15">
          <div className="h-px transition-[width] duration-700 ease-out"
            style={{ width: `${progress}%`, background: "linear-gradient(90deg, rgb(200 69 92 / 0.3), #c8455c)", boxShadow: progress ? "0 0 10px rgb(200 69 92 / 0.6)" : "none" }} />
        </div>
      </header>

      <main className="relative z-10 flex flex-1 items-start justify-center px-5 pt-[7vh] pb-36 md:pt-[10vh]">
        <div className="w-full max-w-[680px]">
          <AnimatePresence mode="wait" custom={dir} initial={false}>
            <motion.div
              key={step}
              custom={dir}
              initial={{ opacity: 0, y: dir > 0 ? 56 : -56 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.2, 0.75, 0.2, 1] } }}
              exit={{ opacity: 0, y: dir > 0 ? -48 : 48, transition: { duration: 0.2, ease: "easeIn" } }}
            >
              <StepNo.Provider value={step}>
                <OptionsCtx.Provider value={options}><StepView step={step} a={a} set={set} setA={setA} firstName={firstName} onStart={() => go(1)} next={next} /></OptionsCtx.Provider>
              </StepNo.Provider>
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {asking && autoStep && error && (
        <div role="alert" className="fixed inset-x-0 bottom-6 z-20 flex justify-center px-5">
          <span key={error} className="flex items-center gap-1.5 rounded-full border border-bad/30 bg-bg/90 px-4 py-2 text-[12px] text-[#e59393] animate-fade-in"><CircleAlert size={13} /> {error}</span>
        </div>
      )}
      {asking && !autoStep && (
        <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-line-soft bg-bg/85 backdrop-blur-md">
          <div className="mx-auto flex max-w-[680px] items-center justify-between px-5 py-4">
            <button type="button" onClick={() => go(-1)}
              className="flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.28em] text-fg-3 transition-colors hover:text-gold-light">
              <ArrowLeft size={14} /> Voltar
            </button>
            <div className="flex items-center gap-4">
              {error ? (
                <span key={error} role="alert" className="flex max-w-[190px] items-center gap-1.5 text-[12px] leading-tight text-[#e59393] animate-fade-in sm:max-w-none"><CircleAlert size={13} className="shrink-0" /> {error}</span>
              ) : (
                <span className="hidden text-[11.5px] text-fg-3 sm:inline">pressione <kbd className="font-sans text-fg-2">Enter ↵</kbd></span>
              )}
              <button type="button" onClick={() => go(1)}
                className="btn-gold group inline-flex items-center gap-2.5 rounded-full px-6 py-3 text-[11.5px] font-extrabold uppercase tracking-[0.2em]">
                {step === 13 ? "Gerar meu protocolo" : "Continuar"}
                <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
              </button>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}

/* ======================================================================== */

/** Passos com <Q kind="one"> que avançam sozinhos ao escolher. */
const AUTO_STEPS = new Set([1, 2, 4, 6, 7, 10]);

type QKind = "one" | "many" | "write" | "adjust" | "optional";
const KIND_LABEL: Record<QKind, string> = {
  one: "Escolha uma",
  many: "Marque quantas quiser",
  write: "Sua resposta",
  adjust: "Ajuste",
  optional: "Opcional",
};

function Q({ eyebrow, kind, title, subtitle, children }: { eyebrow?: string; kind?: QKind; title: React.ReactNode; subtitle?: string; children?: React.ReactNode }) {
  const n = useContext(StepNo);
  return (
    <section>
      {eyebrow ? (
        <p className="ob-in text-[10.5px] font-bold uppercase tracking-[0.3em] text-gold">{eyebrow}</p>
      ) : kind ? (
        <p className="ob-in flex items-center gap-3 text-[10.5px] font-bold uppercase tracking-[0.3em] text-gold">
          <span className="font-serif text-[18px] normal-case italic tracking-normal">{String(n).padStart(2, "0")}</span>
          <span className="h-px w-6 bg-gold/50" />
          {KIND_LABEL[kind]}
        </p>
      ) : null}
      <h1 className="ob-in-2 mt-3 font-serif text-[32px] font-semibold leading-[1.08] tracking-[-0.005em] text-fg md:mt-4 md:text-[42px]">{title}</h1>
      {subtitle && <p className="ob-in-2 mt-3 max-w-[560px] text-[14px] leading-relaxed text-fg-2">{subtitle}</p>}
      {children && <div className="ob-in-3 mt-7 md:mt-9">{children}</div>}
    </section>
  );
}

function Choice({ selected, onClick, title, description, compact, badge, letter, reserve }: { selected: boolean; onClick: () => void; title: string; description?: string; compact?: boolean; badge?: React.ReactNode; letter?: string; reserve?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        "group relative w-full rounded-xl border text-left transition-[border-color,background,box-shadow,transform] duration-150 active:scale-[0.985]",
        compact ? "px-3.5 py-3" : "px-4 py-4",
        reserve && "pr-32",
        selected
          ? "border-gold/80 bg-gold/[0.09] shadow-[0_0_0_1px_rgb(200_69_92/0.25),0_10px_30px_-14px_rgb(200_69_92/0.45)]"
          : "border-line bg-surface hover:border-gold/45 hover:bg-elevated",
      )}
    >
      <div className={cn("flex gap-3.5", description ? "items-start" : "items-center")}>
        {letter ? (
          <span className={cn(
            "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-[11px] font-bold transition-colors",
            selected ? "border-transparent bg-gold text-bg" : "border-gold/35 text-gold-light group-hover:border-gold/60",
          )}>{letter}</span>
        ) : (
          <span className={cn("flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-md border transition-colors", selected ? "border-gold bg-gold text-bg" : "border-[#3d3632]")}>
            {selected && <Check size={11} strokeWidth={3} className="ob-pop" />}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className={cn("flex items-center gap-2 text-[14.5px] font-medium leading-snug", selected ? "text-fg" : "text-fg/90")}>{title}{badge}</span>
          {description && <span className="mt-1 block text-[12.5px] leading-snug text-fg-3">{description}</span>}
        </span>
        {selected && letter && !reserve && <Check size={16} strokeWidth={2.4} className="ob-pop shrink-0 text-gold" />}
      </div>
    </button>
  );
}

/** Letras do teclado escolhem a opção (A, B, C…), como no formulário de aplicação. */
function useLetterKeys(count: number, onPick: (i: number) => void) {
  const pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => {
    if (!count) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1) return;
      const t = e.target as HTMLElement | null;
      if (t && (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) || t.isContentEditable)) return;
      const i = LETTERS.indexOf(e.key.toUpperCase());
      if (i >= 0 && i < count) {
        e.preventDefault();
        pick.current(i);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count]);
}

type Opt = { value: string; label: string; description?: string };

function Options({ items, isOn, onPick, cols = 2, compact = true, keys = true, decorate }: {
  items: readonly Opt[];
  isOn: (v: string) => boolean;
  onPick: (v: string) => void;
  cols?: 1 | 2 | 3;
  compact?: boolean;
  keys?: boolean;
  decorate?: (v: string, on: boolean) => { badge?: React.ReactNode; aside?: React.ReactNode };
}) {
  useLetterKeys(keys ? items.length : 0, (i) => onPick(items[i]!.value));
  return (
    <div className={cn("grid gap-2.5", cols === 2 && "sm:grid-cols-2", cols === 3 && "grid-cols-3")}>
      {items.map((o, i) => {
        const on = isOn(o.value);
        const d = decorate?.(o.value, on);
        return (
          <div key={o.value} className="relative">
            <Choice compact={compact} letter={keys ? LETTERS[i] : undefined} selected={on} onClick={() => onPick(o.value)} title={o.label} description={o.description} badge={d?.badge} reserve={!!d?.aside} />
            {d?.aside}
          </div>
        );
      })}
    </div>
  );
}

function KeyHint({ many }: { many?: boolean }) {
  return (
    <p className="mt-4 hidden text-[11.5px] text-fg-3 sm:block">
      {many ? "Clique ou pressione as letras para marcar · Enter ↵ para continuar" : "Clique na opção ou pressione A, B, C…"}
    </p>
  );
}

function toggle<T>(arr: T[] | undefined, v: T): T[] {
  const s = arr ?? [];
  return s.includes(v) ? s.filter((x) => x !== v) : [...s, v];
}

function Range({ value, min, max, step, onChange, label }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; label: string }) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <input type="range" className="range w-full" aria-label={label} min={min} max={max} step={step} value={value}
      style={{ ["--fill" as string]: `${fill}%` }} onChange={(e) => onChange(Number(e.target.value))} />
  );
}

function TimeInput({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  const [text, setText] = useState(fmtClock(value));
  useEffect(() => setText(fmtClock(value)), [value]);
  return (
    <Input aria-label={label} value={text} inputMode="numeric" className="h-8 w-[72px] text-center num"
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const v = parseClock(text === "24:00" ? "24:00" : text);
        if (v == null) setText(fmtClock(value));
        else onChange(v);
      }} />
  );
}

function MoneyField({ label, value, onChange, allowNegative }: { label: string; value: number | null; onChange: (v: number | null) => void; allowNegative?: boolean }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[12.5px] text-fg-2">{label}</span>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-fg-3">R$</span>
        <Input inputMode="decimal" className="pl-9 num" value={value ?? ""} placeholder="0"
          onChange={(e) => {
            const raw = e.target.value.replace(/[^\d,-]/g, "").replace(",", ".");
            if (raw === "" || raw === "-") return onChange(null);
            const n = Number(raw);
            if (!Number.isNaN(n)) onChange(allowNegative ? n : Math.abs(n));
          }} />
      </div>
    </label>
  );
}

function StepView({ step, a, set, setA, firstName, onStart, next }: { step: number; a: A; set: <K extends keyof A>(k: K, v: A[K]) => void; setA: React.Dispatch<React.SetStateAction<A>>; firstName: string; onStart: () => void; next: () => void }) {
  const opts = useContext(OptionsCtx);
  switch (step) {
    case 0:
      return <Welcome firstName={firstName} onStart={onStart} />;
    case 1:
      return (
        <Q kind="one" title="Qual trajetória você deseja iniciar?">
          <Options items={TRACKS} cols={1} compact={false} isOn={(v) => a.track === v}
            onPick={(v) => { set("track", v as Diagnosis["track"]); next(); }} />
          <KeyHint />
        </Q>
      );
    case 2:
      return (
        <Q kind="one" title="Qual é o seu nível de experiência no mercado digital?">
          <Options items={EXPERIENCE} cols={1} isOn={(v) => a.experience === v}
            onPick={(v) => { set("experience", v as Diagnosis["experience"]); next(); }} />
          <KeyHint />
        </Q>
      );
    case 3:
      return (
        <Q kind="many" title="Em quais áreas você sente mais dificuldade?" subtitle="Marque todas que se aplicam. Depois, escolha qual delas mais trava você hoje.">
          <Options items={opts.dificuldades} isOn={(v) => a.difficulties?.includes(v as never) ?? false}
            onPick={(v) => setA((p) => {
              const nextList = toggle(p.difficulties, v as never);
              return { ...p, difficulties: nextList, priorityDifficulty: nextList.includes(p.priorityDifficulty!) ? p.priorityDifficulty : nextList.length === 1 ? nextList[0] : undefined };
            })}
            decorate={(v, on) => {
              const prio = a.priorityDifficulty === v;
              return {
                badge: prio ? <span className="rounded bg-gold px-1.5 py-px text-[9.5px] font-bold tracking-[0.08em] text-bg">PRIORITÁRIA</span> : undefined,
                aside: on && !prio ? (
                  <button type="button" onClick={() => set("priorityDifficulty", v as never)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-[11px] text-fg-3 transition-colors hover:bg-hover hover:text-gold">
                    tornar prioritária
                  </button>
                ) : undefined,
              };
            }} />
          <KeyHint many />
        </Q>
      );
    case 4:
      return (
        <Q kind="one" title="Quanto tempo por dia você tem para a sua rotina?" subtitle="Seja realista. A rotina é montada dentro desse tempo e nunca passa dele.">
          <Options items={opts.minutos.map((m) => ({ value: String(m), label: minutosLabel(m) }))} isOn={(v) => a.dailyMinutes === Number(v)}
            onPick={(v) => { set("dailyMinutes", Number(v)); next(); }} />
          <KeyHint />
        </Q>
      );
    case 5: {
      const week = a.week ?? defaultWeek();
      const upd = (i: number, patch: Partial<Diagnosis["week"][number]>) => set("week", week.map((w, j) => (j === i ? { ...w, ...patch } : w)));
      const order = [1, 2, 3, 4, 5, 6, 0];
      const total = weeklyMinutes(week, a.dailyMinutes ?? 720);
      return (
        <Q kind="adjust" title="Quais dias da semana você consegue trabalhar na sua operação?" subtitle="Defina a janela de cada dia. Dias desmarcados são respeitados como descanso.">
          <div className="divide-y divide-line-soft rounded-2xl border border-line bg-surface">
            {order.map((i) => {
              const w = week[i]!;
              return (
                <div key={i} className="flex items-center gap-3 px-4 py-2.5">
                  <button type="button" onClick={() => upd(i, { enabled: !w.enabled })} aria-pressed={w.enabled}
                    className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors", w.enabled ? "bg-gold" : "bg-[#2b2623]")}>
                    <span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-fg transition-[left] duration-150", w.enabled ? "left-[18px]" : "left-0.5")} />
                    <span className="sr-only">{WEEKDAYS[i]}</span>
                  </button>
                  <span className={cn("w-24 text-[13.5px]", w.enabled ? "text-fg" : "text-fg-3")}>{WEEKDAYS[i]}</span>
                  {w.enabled ? (
                    <div className="ml-auto flex items-center gap-2 text-[12.5px] text-fg-3">
                      <TimeInput label={`Início ${WEEKDAYS[i]}`} value={w.start} onChange={(v) => upd(i, { start: v })} />
                      <span>às</span>
                      <TimeInput label={`Fim ${WEEKDAYS[i]}`} value={w.end} onChange={(v) => upd(i, { end: v })} />
                      <span className={cn("hidden w-14 text-right num sm:inline", w.end <= w.start && "text-bad")}>{w.end > w.start ? fmtMinutes(w.end - w.start) : "inválido"}</span>
                    </div>
                  ) : (
                    <span className="ml-auto text-[12.5px] italic text-fg-3">Descanso</span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="mt-4 flex items-baseline justify-between rounded-xl border border-gold/25 bg-gold/[0.06] px-4 py-3 text-[13px]">
            <span className="text-fg-2">Disponibilidade semanal real</span>
            <span className="font-serif text-[20px] font-semibold text-gold-light num">{fmtMinutes(total)}</span>
          </div>
          <p className="mt-2 text-[12px] text-fg-3">Considera o limite diário de {fmtMinutes(a.dailyMinutes ?? 120)} definido na etapa anterior.</p>
        </Q>
      );
    }
    case 6:
      return (
        <Q kind="one" title="Em qual período você costuma ser mais produtivo?">
          <Options items={PERIODS} isOn={(v) => a.period === v} onPick={(v) => { set("period", v as Diagnosis["period"]); next(); }} />
          <KeyHint />
        </Q>
      );
    case 7:
      return (
        <Q kind="one" title="Quanto você possui disponível para investir inicialmente na sua operação?" subtitle="O protocolo não recomenda nenhum investimento acima do que você declarar aqui.">
          <Options items={BUDGETS} isOn={(v) => a.budgetAvailable === v} onPick={(v) => { set("budgetAvailable", v as Diagnosis["budgetAvailable"]); next(); }} />
          <KeyHint />
        </Q>
      );
    case 8:
      return (
        <Q kind="many" title="O que você já possui estruturado?" subtitle={`Marque tudo o que já existe hoje. Se ainda não tem nada, marque “${STRUCTURE_NONE}”.`}>
          <Options items={[...opts.estrutura, STRUCTURE_NONE].map((s) => ({ value: s, label: s }))} isOn={(s) => a.structure?.includes(s) ?? false}
            onPick={(s) => {
              // “Nada ainda” exclui as outras opções, e qualquer outra opção tira o “Nada ainda”.
              if (s === STRUCTURE_NONE) {
                const on = !a.structure?.includes(s);
                setA((p) => ({ ...p, structure: on ? [s] : [] }));
                if (on) next();
                return;
              }
              setA((p) => ({ ...p, structure: toggle(p.structure, s).filter((x) => x !== STRUCTURE_NONE && (x !== opts.exclusivos[s] || !!p.structure?.includes(s))) }));
            }} />
          <KeyHint many />
        </Q>
      );
    case 9: {
      const r = a.results ?? emptyResults;
      const upd = (patch: Partial<Diagnosis["results"]>) => set("results", { ...r, ...patch });
      return (
        <Q kind="write" title="Qual é o seu histórico de resultados?" subtitle="Valores aproximados bastam. Isso só serve para calibrar seu ponto de partida.">
          <Choice compact selected={r.none} onClick={() => upd({ none: !r.none })} title="Ainda não possuo resultados" />
          <AnimatePresence initial={false}>
            {!r.none && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.25 }} className="overflow-hidden">
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <MoneyField label="Maior faturamento mensal" value={r.bestMonth} onChange={(v) => upd({ bestMonth: v })} />
                  <MoneyField label="Faturamento dos últimos 30 dias" value={r.last30Revenue} onChange={(v) => upd({ last30Revenue: v })} />
                  <MoneyField label="Investimento em tráfego (30 dias)" value={r.last30AdSpend} onChange={(v) => upd({ last30AdSpend: v })} />
                  <MoneyField label="Lucro estimado (30 dias)" value={r.estimatedProfit} onChange={(v) => upd({ estimatedProfit: v })} allowNegative />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </Q>
      );
    }
    case 10:
      return (
        <Q kind="one" title="Qual é o seu principal objetivo neste momento?" subtitle="Objetivos financeiros são metas de direção, nunca resultados garantidos.">
          <Options items={GOALS} isOn={(v) => a.mainGoal === v}
            onPick={(v) => { set("mainGoal", v as Diagnosis["mainGoal"]); if (v !== "custom") next(); }} />
          {a.mainGoal === "custom" && <Input className="mt-4" autoFocus placeholder="Descreva seu objetivo" value={a.customGoal ?? ""} onChange={(e) => set("customGoal", e.target.value)} maxLength={300} />}
          <KeyHint />
        </Q>
      );
    case 11: {
      const c = a.context ?? { otherJob: "no", team: "solo", niche: "", skill: "", obstacle: "", limitation: "" };
      const upd = (patch: Partial<Diagnosis["context"]>) => set("context", { ...c, ...patch });
      const label = "mb-2 block text-[10.5px] font-bold uppercase tracking-[0.22em] text-fg-3";
      return (
        <Q kind="write" title="Conte um pouco sobre seu contexto.">
          <div className="space-y-6">
            <div>
              <div className={label}>Você trabalha em outro emprego?</div>
              <Options keys={false} cols={3} items={[{ value: "no", label: "Não" }, { value: "part", label: "Meio período" }, { value: "yes", label: "Sim, integral" }]}
                isOn={(v) => c.otherJob === v} onPick={(v) => upd({ otherJob: v as Diagnosis["context"]["otherJob"] })} />
            </div>
            <div>
              <div className={label}>Trabalha sozinho ou possui equipe?</div>
              <Options keys={false} items={[{ value: "solo", label: "Sozinho" }, { value: "team", label: "Tenho equipe" }]}
                isOn={(v) => c.team === v} onPick={(v) => upd({ team: v as Diagnosis["context"]["team"] })} />
            </div>
            <label className="block"><span className={label}>Possui experiência em alguma habilidade específica?</span><Input value={c.skill} maxLength={300} onChange={(e) => upd({ skill: e.target.value })} /></label>
            <label className="block"><span className={label}>Qual é seu maior obstáculo atualmente?</span><Textarea rows={2} className="min-h-0" value={c.obstacle} maxLength={600} onChange={(e) => upd({ obstacle: e.target.value })} /></label>
            <label className="block"><span className={label}>Existe alguma limitação técnica ou operacional?</span><Textarea rows={2} className="min-h-0" value={c.limitation} maxLength={600} onChange={(e) => upd({ limitation: e.target.value })} /></label>
          </div>
        </Q>
      );
    }
    case 12: {
      const s = a.selfAssessment ?? {};
      return (
        <Q kind="adjust" title="Como você avalia seu domínio hoje?" subtitle="De 0 a 10. É sua percepção e fica registrada como autoavaliação, separada das avaliações do mentor e das entregas.">
          <div className="divide-y divide-line-soft rounded-2xl border border-line bg-surface">
            {SELF_SKILLS.map(([slug, label]) => {
              const v = s[slug] ?? 0;
              return (
                <div key={slug} className="flex items-center gap-4 px-4 py-3.5">
                  <span className="w-40 shrink-0 text-[13px] text-fg-2">{label}</span>
                  <Range label={label} value={v} min={0} max={10} step={1} onChange={(n) => set("selfAssessment", { ...s, [slug]: n })} />
                  <span className={cn("w-7 text-right font-serif text-[20px] font-semibold num", v ? "text-gold-light" : "text-fg-3")}>{v}</span>
                </div>
              );
            })}
          </div>
        </Q>
      );
    }
    case 13:
      return (
        <Q kind="optional" title="Existe alguma informação importante que devemos conhecer para construir seu protocolo?" subtitle="Rotina, saúde, compromissos fixos, preferências: o que ajudar.">
          <Textarea rows={6} value={a.notes ?? ""} maxLength={4000} onChange={(e) => set("notes", e.target.value)} placeholder="Escreva livremente…" />
        </Q>
      );
    default:
      return <Generation answers={a} />;
  }
}

function Welcome({ firstName, onStart }: { firstName: string; onStart: () => void }) {
  return (
    <section className="md:pt-[2vh]">
      <div className="ob-in flex items-center gap-3">
        <span className="h-px w-8 bg-gradient-to-r from-transparent to-gold/60" />
        <span className="h-[5px] w-[5px] rotate-45 bg-gold" />
        <span className="text-[10.5px] font-bold uppercase tracking-[0.34em] text-gold">Diagnóstico · Primeiro acesso</span>
      </div>
      <h1 className="ob-in-2 mt-5 font-serif text-[44px] font-semibold leading-[1.02] md:text-[62px]">
        Bem-vindo, {firstName}.
        <br />
        <em className="font-medium text-gold-light">Seu protocolo começa aqui.</em>
      </h1>
      <div className="ob-in-3">
        <p className="mt-5 max-w-[520px] text-[15px] leading-[1.7] text-fg-2">
          <span className="text-fg">Vamos entender sua realidade, seus objetivos e suas dificuldades</span>{" "}
          para construir uma trajetória personalizada de estudo e execução, feita só para você.
        </p>
        <div className="mt-8 grid gap-2.5 sm:grid-cols-3">
          {[[String(QUESTIONS), "perguntas", "uma por tela"], ["~6", "minutos", "salvo a cada resposta"], ["∞", "pausas", "retome de onde parou"]].map(([n, t, d]) => (
            <div key={t} className="rounded-xl border border-line bg-surface/70 px-4 py-3.5">
              <div className="flex items-baseline gap-2"><span className="font-serif text-[26px] font-semibold leading-none text-gold-light">{n}</span><span className="text-[13px] text-fg">{t}</span></div>
              <div className="mt-1 text-[12px] text-fg-3">{d}</div>
            </div>
          ))}
        </div>
        <button type="button" onClick={onStart}
          className="btn-gold group mt-10 inline-flex w-full items-center justify-center gap-3 rounded-full px-8 py-4 text-[12px] font-extrabold uppercase tracking-[0.24em] sm:w-auto">
          Começar diagnóstico <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />
        </button>
        <p className="mt-3 text-center text-[11.5px] text-fg-3 sm:text-left">
          Leva poucos minutos<span className="hidden sm:inline"> · pressione <span className="text-fg-2">Enter ↵</span></span>
        </p>
      </div>
    </section>
  );
}

/* ======================================================================== */

const STEP_LABELS = [
  "Analisando seu perfil", "Identificando suas principais dificuldades", "Consultando o catálogo da University",
  "Organizando suas prioridades", "Encaixando sua semana", "Construindo sua trajetória", "Preparando sua primeira semana",
];

const GENERATION_MS = 5000;

/** Barra contínua: anda sozinha até 90% enquanto monta e fecha em 100% no fim. */
function GenerationBar({ total, revealed }: { total: number; revealed: number }) {
  const [pct, setPct] = useState(4);
  useEffect(() => {
    const t0 = Date.now();
    const id = setInterval(() => setPct(Math.min(92, 4 + ((Date.now() - t0) / GENERATION_MS) * 88)), 80);
    return () => clearInterval(id);
  }, []);
  const v = revealed >= total ? 100 : Math.max(pct, (revealed / total) * 100);
  return (
    <div className="mb-6">
      <div className="h-1 overflow-hidden rounded-full bg-elevated">
        <div className="h-full rounded-full bg-gold transition-[width] duration-300 ease-out" style={{ width: `${v}%` }} />
      </div>
      <div className="mt-2 text-right text-[11.5px] text-fg-3 num">{Math.round(v)}%</div>
    </div>
  );
}

function Generation({ answers }: { answers: A }) {
  const [result, setResult] = useState<CompleteResult | null>(null);
  const [revealed, setRevealed] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const router = useRouter();
  const startedFor = useRef(-1);
  const startedAt = useRef(0);

  useEffect(() => {
    // Uma chamada por tentativa (o StrictMode do dev roda efeitos duas vezes).
    if (startedFor.current === attempt) return;
    startedFor.current = attempt;
    startedAt.current = Date.now();
    setResult(null);
    setRevealed(0);
    completeOnboarding(answers)
      .then(setResult)
      .catch(() => setResult({ ok: false, error: "Falha de conexão. Suas respostas estão salvas." }));
  }, [answers, attempt]);

  // Revela os passos já calculados, com os números reais de cada um, e a montagem
  // inteira leva ~5 s (o tempo do servidor conta): dá para acompanhar cada etapa.
  useEffect(() => {
    if (!result?.ok) return;
    const total = result.steps.length;
    if (revealed >= total) return;
    const left = Math.max(0, GENERATION_MS - (Date.now() - startedAt.current));
    const t = setTimeout(() => setRevealed((r) => r + 1), Math.max(180, Math.round(left / (total - revealed))));
    return () => clearTimeout(t);
  }, [result, revealed]);

  if (result && !result.ok) {
    return (
      <Q title="Não conseguimos gerar seu protocolo." subtitle={result.error}>
        <div className="flex gap-2">
          <Button variant="primary" onClick={() => setAttempt((n) => n + 1)}>Tentar novamente</Button>
          <Button variant="ghost" onClick={() => router.refresh()}>Revisar respostas</Button>
        </div>
      </Q>
    );
  }

  const done = result?.ok && revealed >= result.steps.length;
  if (done) return <ResultView r={result as Extract<CompleteResult, { ok: true }>} />;

  return (
    <Q eyebrow="Gerando seu protocolo" title="Construindo sua trajetória personalizada.">
      <GenerationBar total={STEP_LABELS.length} revealed={result?.ok ? revealed : 0} />
      <ol className="space-y-1">
        {STEP_LABELS.map((label, i) => {
          const s = result?.ok ? result.steps[i] : undefined;
          const isDone = s && i < revealed;
          const isActive = !result ? i === 0 : i === revealed;
          return (
            <li key={label} className={cn("flex items-center gap-3 rounded-md px-3 py-2.5 transition-colors", isActive && "bg-surface")}>
              <span className={cn("flex h-5 w-5 items-center justify-center rounded-full border", isDone ? "border-ok bg-ok-ghost text-ok" : isActive ? "border-gold/60" : "border-line")}>
                {isDone ? <Check size={11} strokeWidth={3} /> : isActive ? <Loader2 size={11} className="animate-spin text-gold" /> : null}
              </span>
              <span className={cn("text-[14px]", isDone || isActive ? "text-fg" : "text-fg-3")}>{label}</span>
              {isDone && <span className="ml-auto text-[12px] text-fg-3 num animate-fade-in">{s.detail}</span>}
            </li>
          );
        })}
      </ol>
    </Q>
  );
}

const KIND_TONE: Record<string, string> = { lesson: "bg-gold", practice: "bg-ok", review: "bg-review", analysis: "bg-review", meeting: "bg-info" };

function ResultView({ r }: { r: Extract<CompleteResult, { ok: true }> }) {
  const router = useRouter();
  const [adjusting, setAdjusting] = useState(false);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const kindLabel = useMemo(() => ({ lesson: "Aula", practice: "Execução", review: "Revisão", analysis: "Análise" } as Record<string, string>), []);

  if (r.pending) {
    return (
      <section>
        <p className="ob-in mb-3 text-[10.5px] font-bold uppercase tracking-[0.3em] text-gold">Trajetória criada</p>
        <h1 className="ob-in-2 font-serif text-[34px] font-semibold leading-[1.08] md:text-[42px]">Sua trajetória está pronta.</h1>
        <p className="mt-3 text-[14px] text-fg-2">{r.diagnosis.headline}</p>
        <div className="mt-6 grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2">
          {[["Ponto de partida", r.diagnosis.profile], ["Foco", r.diagnosis.focus], ["Tempo", r.diagnosis.time], ["Meta", r.diagnosis.goal ?? "—"]].map(([k, v]) => (
            <div key={k} className="bg-surface px-4 py-3.5">
              <div className="text-[11px] uppercase tracking-[0.12em] text-fg-3">{k}</div>
              <div className="mt-1 text-[13.5px] leading-snug text-fg">{v}</div>
            </div>
          ))}
        </div>
        <div className="mt-6 flex gap-3 rounded-xl border border-gold/30 bg-gold-ghost px-4 py-4 text-[13.5px] text-gold-light">
          <Loader2 size={16} className="mt-0.5 shrink-0 animate-spin" />
          <div>
            <div className="font-semibold text-fg">Aguardando a aprovação de um mentor</div>
            <p className="mt-1 text-fg-2">Assim que um mentor aceitar você na mentoria, suas aulas, sua rotina e o agendamento das chamadas são liberados. Você não precisa fazer mais nada: é só entrar de novo depois.</p>
          </div>
        </div>
        <div className="mt-8">
          <button type="button" onClick={() => router.push("/aguardando")} className="btn-gold group inline-flex items-center gap-3 rounded-full px-7 py-3.5 text-[12px] font-extrabold uppercase tracking-[0.22em]">Entendi <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" /></button>
        </div>
      </section>
    );
  }

  return (
    <section>
      <p className="ob-in mb-3 text-[10.5px] font-bold uppercase tracking-[0.3em] text-gold">Protocolo gerado</p>
      <h1 className="ob-in-2 font-serif text-[34px] font-semibold leading-[1.08] md:text-[42px]">{r.diagnosis.headline}</h1>
      <div className="mt-6 grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2">
        {[["Ponto de partida", r.diagnosis.profile], ["Foco", r.diagnosis.focus], ["Tempo", r.diagnosis.time], ["Meta", r.diagnosis.goal ?? "—"]].map(([k, v]) => (
          <div key={k} className="bg-surface px-4 py-3.5">
            <div className="text-[11px] uppercase tracking-[0.12em] text-fg-3">{k}</div>
            <div className="mt-1 text-[13.5px] leading-snug text-fg">{v}</div>
          </div>
        ))}
      </div>
      {r.warnings.length > 0 && (
        <ul className="mt-4 space-y-1.5">
          {r.warnings.map((w) => <li key={w} className="flex gap-2 rounded-md border border-gold/20 bg-gold-ghost px-3 py-2 text-[12.5px] text-gold-light"><CircleAlert size={14} className="mt-px shrink-0" />{w}</li>)}
        </ul>
      )}
      <h2 className="mt-9 mb-3 text-[13px] font-medium text-fg-2">Seus primeiros dias</h2>
      <div className="space-y-3">
        {r.firstDays.map((d) => (
          <div key={d.day} className="rounded-xl border border-line bg-surface">
            <div className="border-b border-line-soft px-4 py-2.5 text-[12.5px] text-fg-2">{fmtDateLong(d.day)}</div>
            <ul className="divide-y divide-line-soft">
              {d.items.map((it, i) => (
                <li key={i} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
                  <span className="w-11 text-fg-3 num">{fmtClock(it.start)}</span>
                  <span className={cn("h-1.5 w-1.5 rounded-full", KIND_TONE[it.kind] ?? "bg-fg-3")} />
                  <span className="min-w-0 flex-1 truncate text-fg">{it.title}</span>
                  <span className="hidden text-[12px] text-fg-3 sm:inline">{kindLabel[it.kind] ?? it.kind}</span>
                  <span className="w-14 text-right text-[12px] text-fg-3 num">{fmtMinutes(it.duration)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {r.firstDays.length === 0 && <p className="text-[13px] text-fg-3">Nenhum bloco nos próximos dias. Fale com seu mentor.</p>}
      </div>
      {adjusting ? (
        <div className="mt-8 rounded-xl border border-line bg-surface p-4">
          <Textarea autoFocus rows={3} value={msg} maxLength={1500} onChange={(e) => setMsg(e.target.value)} placeholder="O que você gostaria de ajustar? Ex.: não consigo estudar às segundas." />
          <div className="mt-3 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAdjusting(false)}>Cancelar</Button>
            <Button variant="primary" disabled={pending} onClick={() => start(async () => {
              const res = await requestAdjustment(msg);
              if (res.ok) {
                toast.success("Pedido enviado ao seu mentor.");
                setAdjusting(false);
                setMsg("");
              } else toast.error(res.error);
            })}>{pending && <Loader2 size={14} className="animate-spin" />} Enviar pedido</Button>
          </div>
        </div>
      ) : (
        <div className="mt-9 flex flex-wrap gap-2">
          <button type="button" onClick={() => router.push("/app")} className="btn-gold group inline-flex items-center gap-3 rounded-full px-7 py-3.5 text-[12px] font-extrabold uppercase tracking-[0.22em]">Abrir meu protocolo <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" /></button>
          <Button variant="ghost" size="lg" onClick={() => setAdjusting(true)}>Solicitar ajustes</Button>
        </div>
      )}
    </section>
  );
}
