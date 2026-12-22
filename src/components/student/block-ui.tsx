"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ExternalLink, Info, Lock, MoreHorizontal, Play, SkipForward, CalendarClock, X, Loader2 } from "lucide-react";
import { KIND } from "./kinds";
import { Badge, Button, Input, Textarea } from "@/components/ui/primitives";
import { cn, fmtClock, fmtMinutes, parseClock, fmtDateLong } from "@/lib/utils";
import { setBlockStatus, rescheduleBlock } from "@/app/app/actions";
import { SKIP_REASONS, type SkipReason } from "@/lib/student/constants";
import type { Block } from "@/lib/student/queries";

export { KIND };

const STATUS: Record<string, { label: string; tone: "neutral" | "gold" | "ok" | "bad" | "info" | "review" }> = {
  planned: { label: "Planejado", tone: "neutral" },
  in_progress: { label: "Em andamento", tone: "gold" },
  done: { label: "Concluído", tone: "ok" },
  skipped: { label: "Não realizado", tone: "bad" },
  rescheduled: { label: "Reagendado", tone: "neutral" },
};

const PRIORITY = { 1: "Alta", 2: "Média", 3: "Baixa" } as Record<number, string>;

export function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? STATUS.planned!;
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

export function MissionList({ blocks, today, nowMinute, empty }: { blocks: Block[]; today: string; nowMinute: number; empty?: React.ReactNode }) {
  const [open, setOpen] = useState<Block | null>(null);
  if (!blocks.length) return <>{empty}</>;
  return (
    <>
      <ul className="space-y-2 p-4">
        {blocks.map((b) => (
          <MissionRow key={b.id} b={b} isNow={b.day === today && nowMinute >= b.start_minute && nowMinute < b.start_minute + b.duration_minutes} onOpen={() => setOpen(b)} />
        ))}
      </ul>
      {open && <BlockDrawer b={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function MissionRow({ b, isNow, onOpen }: { b: Block; isNow: boolean; onOpen: () => void }) {
  const [pending, start] = useTransition();
  const [menu, setMenu] = useState<false | "menu" | "skip" | "move">(false);
  const router = useRouter();
  const k = KIND[b.kind] ?? KIND.practice!;
  const done = b.status === "done";

  const set = (status: "done" | "in_progress" | "planned") =>
    start(async () => {
      const r = await setBlockStatus(b.id, status);
      if (!r.ok) toast.error(r.error);
      else {
        if (status === "done") toast.success("Bloco concluído.");
        router.refresh();
      }
    });

  return (
    <li className={cn("group relative flex items-center gap-3 rounded-2xl border border-line bg-bg-2 px-4 py-3.5 transition-colors hover:border-[#3a3430] sm:gap-4", isNow && "border-gold/40", done && "opacity-70")}>
      
      <button
        onClick={() => set(done ? "planned" : "done")}
        disabled={pending}
        aria-label={done ? "Desmarcar conclusão" : "Marcar como concluído"}
        className={cn(
          "flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-all duration-150",
          done ? "border-gold bg-gold text-on-gold" : "border-[#423b36] hover:border-gold",
        )}
      >
        {pending ? <Loader2 size={11} className="animate-spin text-fg-2" /> : done ? <Check size={12} strokeWidth={3} /> : null}
      </button>
      <div className="hidden w-[104px] shrink-0 text-[13px] font-medium text-fg-2 num sm:block">{fmtClock(b.start_minute)} – {fmtClock(b.start_minute + b.duration_minutes)}</div>
      <button onClick={onOpen} className="min-w-0 flex-1 text-left">
        <div className={cn("flex items-center gap-2 text-[14px] font-semibold", done ? "text-fg-3 line-through decoration-fg-3/50" : "text-fg")}>
          <span className="truncate">{b.title}</span>
          {b.locked && <Lock size={12} className="shrink-0 text-fg-3" aria-label="Travado pelo mentor" />}
        </div>
        <div className="mt-0.5 flex items-center gap-2 text-[11.5px] text-fg-3">
          <span className={cn("h-1.5 w-1.5 rounded-full", k.dot)} />
          <span className="sm:hidden num">{fmtClock(b.start_minute)} ·</span>
          <span>{b.kind === "lesson" ? "Aristocrata University" : b.kind === "meeting" ? "Mentoria" : b.kind === "review" ? "Rotina" : "Tarefa prática"}</span>
          {b.skill_name && <><span>•</span><span>{b.skill_name}</span></>}

        </div>
      </button>
      <div className="hidden sm:block">{b.status === "planned" ? (b.kind === "lesson" ? null : <Badge tone={b.kind === "delivery" ? "gold" : b.kind === "meeting" ? "info" : "neutral"}>{k.label}</Badge>) : <StatusBadge status={b.status} />}</div>
      <div className="flex items-center gap-1">
        {b.kind === "lesson" && b.lesson_url && !done && (
          <a href={b.lesson_url} target="_blank" rel="noopener noreferrer" onClick={() => b.status === "planned" && set("in_progress")}
            aria-label="Assistir aula" title="Assistir na University"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface text-fg hover:border-gold/50 hover:text-gold-light transition-colors">
            <Play size={14} fill="currentColor" />
          </a>
        )}
        {b.kind !== "lesson" && b.status === "planned" && (
          <Button size="sm" variant="ghost" className="hidden md:inline-flex" onClick={() => set("in_progress")} disabled={pending}><Play size={12} /> Iniciar</Button>
        )}
        <div className="relative">
          <button onClick={() => setMenu(menu ? false : "menu")} aria-label="Mais ações" className="flex h-7 w-7 items-center justify-center rounded-md text-fg-3 hover:bg-hover hover:text-fg transition-colors"><MoreHorizontal size={15} /></button>
          {menu && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenu(false)} />
              <div className="absolute right-0 top-8 z-50 w-64 rounded-lg border border-line bg-elevated p-1 shadow-[0_16px_40px_-12px_rgb(0_0_0/0.6)] animate-rise">
                {menu === "menu" && (
                  <>
                    <MenuItem icon={<Info size={14} />} label="Detalhes e justificativa" onClick={() => { setMenu(false); onOpen(); }} />
                    {b.kind === "lesson" && b.lesson_url && <MenuItem icon={<ExternalLink size={14} />} label="Assistir na University" onClick={() => { window.open(b.lesson_url!, "_blank", "noopener"); setMenu(false); }} />}
                    {b.status === "planned" && <MenuItem icon={<Play size={14} />} label="Iniciar" onClick={() => { setMenu(false); set("in_progress"); }} />}
                    {!b.locked && <MenuItem icon={<CalendarClock size={14} />} label="Reagendar" onClick={() => setMenu("move")} />}
                    {!done && b.status !== "skipped" && <MenuItem icon={<SkipForward size={14} />} label="Não consegui fazer" onClick={() => setMenu("skip")} />}
                  </>
                )}
                {menu === "skip" && <SkipForm b={b} onDone={() => { setMenu(false); router.refresh(); }} />}
                {menu === "move" && <MoveForm b={b} onDone={() => { setMenu(false); router.refresh(); }} />}
              </div>
            </>
          )}
        </div>
      </div>
    </li>
  );
}

function MenuItem({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] text-fg-2 hover:bg-hover hover:text-fg transition-colors">
      <span className="text-fg-3">{icon}</span>{label}
    </button>
  );
}

function SkipForm({ b, onDone }: { b: Block; onDone: () => void }) {
  const [reason, setReason] = useState<SkipReason | null>(null);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="p-2">
      <div className="mb-2 px-0.5 text-[12px] font-medium text-fg-2">O que aconteceu?</div>
      <div className="space-y-0.5">
        {(Object.keys(SKIP_REASONS) as SkipReason[]).map((r) => (
          <button key={r} onClick={() => setReason(r)} className={cn("flex h-7 w-full items-center gap-2 rounded px-2 text-left text-[12.5px] transition-colors", reason === r ? "bg-gold-ghost text-gold-light" : "text-fg-2 hover:bg-hover")}>
            <span className={cn("h-3 w-3 rounded-full border", reason === r ? "border-gold bg-gold" : "border-[#3d3d42]")} />{SKIP_REASONS[r]}
          </button>
        ))}
      </div>
      {reason === "other" && <Input className="mt-2 h-8" placeholder="Conte rapidamente" value={note} onChange={(e) => setNote(e.target.value)} />}
      <p className="mt-2 px-0.5 text-[11.5px] leading-snug text-fg-3">Sem penalidade. O motivo ajuda a reorganizar a semana e aparece para o seu mentor.</p>
      <Button size="sm" variant="primary" className="mt-2 w-full justify-center" disabled={!reason || pending}
        onClick={() => start(async () => {
          const r = await setBlockStatus(b.id, "skipped", reason!, note);
          if (r.ok) {
            toast.success(reason === "understanding" ? "Registrado. Considere revisar a aula ou pedir ajuda ao mentor." : "Registrado. Você pode reorganizar a semana na Rotina.");
            onDone();
          } else toast.error(r.error);
        })}>Registrar</Button>
    </div>
  );
}

function MoveForm({ b, onDone }: { b: Block; onDone: () => void }) {
  const [day, setDay] = useState(b.day);
  const [time, setTime] = useState(fmtClock(b.start_minute));
  const [dur, setDur] = useState(String(b.duration_minutes));
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2 p-2">
      <div className="text-[12px] font-medium text-fg-2">Reagendar bloco</div>
      <Input type="date" className="h-8" value={day} onChange={(e) => setDay(e.target.value)} />
      <div className="flex gap-2">
        <Input className="h-8 num" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Horário" />
        <Input className="h-8 num" value={dur} onChange={(e) => setDur(e.target.value)} aria-label="Duração (min)" />
      </div>
      <Button size="sm" variant="primary" className="w-full justify-center" disabled={pending}
        onClick={() => start(async () => {
          const m = parseClock(time);
          if (m == null) return void toast.error("Horário inválido (use HH:MM).");
          const r = await rescheduleBlock(b.id, day, m, Number(dur) || b.duration_minutes);
          if (r.ok) {
            toast.success("Bloco reagendado.");
            onDone();
          } else toast.error(r.error);
        })}>{pending && <Loader2 size={13} className="animate-spin" />} Salvar</Button>
    </div>
  );
}

export function BlockDrawer({ b, onClose }: { b: Block; onClose: () => void }) {
  const k = KIND[b.kind] ?? KIND.practice!;
  const Icon = k.icon;
  return (
    <div className="fixed inset-0 z-[55]">
      <div className="absolute inset-0 bg-black/50 animate-fade-in" onClick={onClose} />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-[440px] flex-col border-l border-line bg-bg-2 shadow-2xl animate-rise">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2 text-[12.5px] text-fg-2"><Icon size={14} className="text-fg-3" /> {k.label}</div>
          <button onClick={onClose} aria-label="Fechar" className="rounded-md p-1.5 text-fg-3 hover:bg-elevated hover:text-fg"><X size={16} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-5">
          <h2 className="text-[18px] font-semibold leading-snug">{b.title}</h2>
          <div className="mt-2 text-[12.5px] text-fg-3">{fmtDateLong(b.day)} · {fmtClock(b.start_minute)}–{fmtClock(b.start_minute + b.duration_minutes)} · {fmtMinutes(b.duration_minutes)}</div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <StatusBadge status={b.status} />
            <Badge>{PRIORITY[b.priority]}</Badge>
            {b.skill_name && <Badge>{b.skill_name}</Badge>}
            <Badge tone={b.origin === "mentor" ? "info" : b.origin === "student" ? "neutral" : "gold"}>
              {b.origin === "mentor" ? "Definido pelo mentor" : b.origin === "student" ? "Ajustado por você" : "Gerado pela Society"}
            </Badge>
            {b.locked && <Badge><Lock size={10} /> Travado</Badge>}
          </div>
          {b.description && <Section title="O que fazer">{b.description}</Section>}
          {b.objective && <Section title="Objetivo">{b.objective}</Section>}
          {b.completion_criteria && <Section title="Critério de conclusão">{b.completion_criteria}</Section>}
          {b.rationale && <Section title="Por que isso está no seu protocolo">{b.rationale}</Section>}
          {b.skip_reason && <Section title="Motivo registrado">{b.skip_reason}</Section>}
        </div>
        {b.kind === "lesson" && b.lesson_url && (
          <div className="border-t border-line p-4">
            <a href={b.lesson_url} target="_blank" rel="noopener noreferrer" className="flex h-10 items-center justify-center gap-2 rounded-lg bg-gold text-[13.5px] font-medium text-bg hover:bg-gold-light transition-colors">
              Assistir aula na University <ExternalLink size={14} />
            </a>
          </div>
        )}
      </aside>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-6">
      <div className="mb-1.5 text-[11px] uppercase tracking-[0.12em] text-fg-3">{title}</div>
      <div className="text-[13.5px] leading-relaxed text-fg-2">{children}</div>
    </div>
  );
}

export function NoteArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <Textarea {...props} />;
}
