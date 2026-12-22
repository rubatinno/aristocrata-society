"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Loader2, Lock, Plus, Trash2 } from "lucide-react";
import { Badge, Button, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { createTask, deleteTask, updateTaskStatus } from "@/app/app/actions";
import { cn, fmtDateShort } from "@/lib/utils";

export interface TaskRow {
  id: string; title: string; description: string | null; priority: string; status: string; kind: string; origin: string;
  mandatory: boolean; due_on: string | null; estimated_minutes: number | null; creator: string | null;
}

const PRIO: Record<string, { label: string; tone: "neutral" | "gold" | "bad" }> = {
  low: { label: "Baixa", tone: "neutral" }, medium: { label: "Média", tone: "neutral" }, high: { label: "Alta", tone: "gold" }, urgent: { label: "Urgente", tone: "bad" },
};
export const TASK_STATUS: Record<string, string> = {
  pending: "Pendente", in_progress: "Em andamento", awaiting_review: "Aguardando avaliação", needs_fix: "Necessita correção", done: "Concluída", cancelled: "Cancelada",
};
const ORIGIN: Record<string, { label: string; tone: "neutral" | "gold" | "info" | "review" }> = {
  student: { label: "Você", tone: "neutral" }, mentor: { label: "Mentor", tone: "info" }, ai: { label: "IA", tone: "review" }, system: { label: "Society", tone: "gold" },
};

export function NewTaskButton({ defaultOpen }: { defaultOpen?: boolean }) {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const close = () => { setOpen(false); setError(null); router.replace("/app/tarefas"); };
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}><Plus size={16} /> Nova tarefa</Button>
      <Dialog open={open} onClose={close} title="Nova tarefa">
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          start(async () => {
            const r = await createTask({
              title: String(f.get("title")), description: String(f.get("description") ?? ""), priority: f.get("priority") as "medium",
              dueOn: String(f.get("dueOn") ?? ""), estimated: f.get("estimated") ? Number(f.get("estimated")) : null, kind: f.get("kind") as "personal",
            });
            if (r.ok) { toast.success("Tarefa criada."); close(); router.refresh(); } else setError(r.error);
          });
        }}>
          <Field label="Título" htmlFor="t-title"><Input id="t-title" name="title" required autoFocus maxLength={200} /></Field>
          <Field label="Descrição" htmlFor="t-desc"><Textarea id="t-desc" name="description" rows={3} className="min-h-0" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tipo" htmlFor="t-kind"><Select id="t-kind" name="kind" defaultValue="personal"><option value="personal">Pessoal</option><option value="operational">Operacional</option></Select></Field>
            <Field label="Prioridade" htmlFor="t-prio"><Select id="t-prio" name="priority" defaultValue="medium">{Object.entries(PRIO).map(([v, p]) => <option key={v} value={v}>{p.label}</option>)}</Select></Field>
            <Field label="Prazo" htmlFor="t-due"><Input id="t-due" name="dueOn" type="date" /></Field>
            <Field label="Estimativa (min)" htmlFor="t-est"><Input id="t-est" name="estimated" type="number" min={5} max={720} step={5} /></Field>
          </div>
          {error && <p className="text-[12.5px] text-bad">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={close}>Cancelar</Button>
            <Button type="submit" variant="primary" disabled={pending}>{pending && <Loader2 size={14} className="animate-spin" />} Criar tarefa</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

function useTaskAction() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, okMsg?: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast.error(r.error ?? "Não foi possível.");
      else { if (okMsg) toast.success(okMsg); router.refresh(); }
    });
  return { pending, run };
}

export function TaskList({ tasks, today }: { tasks: TaskRow[]; today: string }) {
  return (
    <ul className="divide-y divide-line-soft">
      {tasks.map((t) => <TaskItem key={t.id} t={t} today={today} />)}
    </ul>
  );
}

function TaskItem({ t, today }: { t: TaskRow; today: string }) {
  const { pending, run } = useTaskAction();
  const done = t.status === "done";
  const late = !done && t.status !== "cancelled" && t.due_on && t.due_on < today;
  return (
    <li className="group flex items-center gap-4 px-6 py-4 hover:bg-elevated/40 transition-colors">
      <button disabled={pending} onClick={() => run(() => updateTaskStatus(t.id, done ? "pending" : "done"), done ? undefined : "Tarefa concluída.")}
        aria-label={done ? "Reabrir" : "Concluir"}
        className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors", done ? "border-ok bg-ok text-bg" : "border-[#423b36] hover:border-gold")}>
        {pending ? <Loader2 size={11} className="animate-spin" /> : done && <Check size={12} strokeWidth={3} />}
      </button>
      <div className="min-w-0 flex-1">
        <div className={cn("flex items-center gap-2 text-[14px] font-medium", done && "text-fg-3 line-through")}>
          <span className="truncate">{t.title}</span>
          {t.mandatory && <Lock size={12} className="shrink-0 text-fg-3" aria-label="Obrigatória" />}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-fg-3">
          <span>{t.kind === "personal" ? "Pessoal" : "Operacional"}</span>
          {t.due_on && <><span>·</span><span className={cn(late && "text-bad")}>{late ? "Atrasada · " : "Prazo "}{fmtDateShort(t.due_on)}</span></>}
          {t.estimated_minutes && <><span>·</span><span className="num">{t.estimated_minutes} min</span></>}
          {t.creator && t.origin === "mentor" && <><span>·</span><span>de {t.creator.split(" ")[0]}</span></>}
        </div>
      </div>
      <div className="hidden items-center gap-1.5 sm:flex">
        <Badge tone={ORIGIN[t.origin]?.tone}>{ORIGIN[t.origin]?.label}</Badge>
        <Badge tone={PRIO[t.priority]?.tone}>{PRIO[t.priority]?.label}</Badge>
        {t.mandatory && <Badge tone="info">Obrigatória</Badge>}
      </div>
      <select value={t.status} disabled={pending} onChange={(e) => run(() => updateTaskStatus(t.id, e.target.value as "pending"))}
        className="h-8 rounded-lg border border-line bg-bg-2 px-2 text-[12px] text-fg-2" aria-label="Status">
        {["pending", "in_progress", "awaiting_review", "done", ...(t.mandatory ? [] : ["cancelled"])].map((s) => <option key={s} value={s}>{TASK_STATUS[s]}</option>)}
        {t.status === "needs_fix" && <option value="needs_fix" disabled>{TASK_STATUS.needs_fix}</option>}
      </select>
      {!t.mandatory && (
        <button disabled={pending} onClick={() => run(() => deleteTask(t.id), "Tarefa excluída.")} aria-label="Excluir"
          className="rounded-lg p-1.5 text-fg-3 opacity-0 transition-opacity hover:bg-hover hover:text-bad group-hover:opacity-100 focus:opacity-100"><Trash2 size={14} /></button>
      )}
    </li>
  );
}

export function TaskKanban({ tasks }: { tasks: TaskRow[] }) {
  const cols = ["pending", "in_progress", "awaiting_review", "needs_fix", "done"];
  return (
    <div className="grid gap-4 overflow-x-auto md:grid-cols-5">
      {cols.map((c) => {
        const list = tasks.filter((t) => t.status === c);
        return (
          <div key={c} className="min-w-[220px] rounded-2xl border border-line bg-bg-2 p-3">
            <div className="mb-3 flex items-center justify-between px-1 text-[12.5px] font-semibold"><span>{TASK_STATUS[c]}</span><span className="text-fg-3 num">{list.length}</span></div>
            <div className="space-y-2">
              {list.map((t) => <KanbanCard key={t.id} t={t} cols={cols} />)}
              {!list.length && <div className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-[12px] text-fg-3">Vazio</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function KanbanCard({ t, cols }: { t: TaskRow; cols: string[] }) {
  const { pending, run } = useTaskAction();
  const i = cols.indexOf(t.status);
  return (
    <div className="rounded-xl border border-line bg-surface p-3">
      <div className="text-[13px] font-medium leading-snug">{t.title}</div>
      <div className="mt-2 flex flex-wrap gap-1"><Badge tone={ORIGIN[t.origin]?.tone}>{ORIGIN[t.origin]?.label}</Badge>{t.mandatory && <Badge tone="info">Obrigatória</Badge>}</div>
      <div className="mt-3 flex justify-between">
        <button disabled={pending || i <= 0} onClick={() => run(() => updateTaskStatus(t.id, cols[i - 1] as "pending"))} className="text-[11.5px] text-fg-3 hover:text-fg disabled:opacity-30">← Voltar</button>
        <button disabled={pending || i >= cols.length - 1 || cols[i + 1] === "needs_fix"} onClick={() => run(() => updateTaskStatus(t.id, (cols[i + 1] === "needs_fix" ? "done" : cols[i + 1]) as "pending"))} className="text-[11.5px] text-gold hover:text-gold-light disabled:opacity-30">Avançar →</button>
      </div>
    </div>
  );
}
