"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, Target } from "lucide-react";
import { Progress } from "@/components/ui/primitives";
import { listGoalsAction, toggleGoalAction } from "@/app/app/progresso/actions";
import type { Goal } from "@/lib/mentee-area/types";
import { cn } from "@/lib/utils";

const SECTIONS = [
  { kind: "tarefa", title: "Tarefas", empty: "Seu mentor ainda não adicionou tarefas." },
  { kind: "meta", title: "Metas", empty: "Seu mentor ainda não definiu metas." },
] as const;

/** O mentorado não cria nem remove: só marca como feito, como no agendamento. */
export function GoalsWorkspace({ initialGoals }: { initialGoals: Goal[] }) {
  const [goals, setGoals] = useState(initialGoals);
  const pending = useRef(0);

  useEffect(() => {
    const id = setInterval(async () => {
      if (document.hidden || pending.current) return;
      const r = await listGoalsAction().catch(() => null);
      if (r?.ok && !pending.current) setGoals(r.data);
    }, 10_000);
    return () => clearInterval(id);
  }, []);

  async function toggle(goal: Goal) {
    const set = (v: boolean) => setGoals((prev) => prev.map((g) => (g.id === goal.id ? { ...g, is_completed: v } : g)));
    set(!goal.is_completed);
    pending.current++;
    const r = await toggleGoalAction(goal.id, !goal.is_completed).catch(() => null);
    pending.current--;
    if (!r?.ok) {
      set(goal.is_completed);
      toast.error(r?.error ?? "Não foi possível atualizar o item.");
    }
  }

  return (
    <div className="flex flex-col gap-8">
      {SECTIONS.map((section) => {
        const items = goals.filter((g) => g.kind === section.kind);
        const done = items.filter((g) => g.is_completed).length;
        const percent = items.length ? Math.round((done / items.length) * 100) : 0;
        return (
          <div key={section.kind}>
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold">{section.title}</span>
              {items.length > 0 && <span className="text-fg-3">{done}/{items.length} · {percent}%</span>}
            </div>
            {items.length > 0 && <Progress value={percent} className="mt-2" />}
            {items.length === 0 ? (
              <div className="mt-3 flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line py-8 text-center">
                <Target className="size-6 text-fg-3" />
                <p className="max-w-xs text-xs text-fg-3">{section.empty}</p>
              </div>
            ) : (
              <div className="mt-3 space-y-1.5">
                {items.map((goal) => (
                  <div key={goal.id} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5">
                    <button type="button" role="checkbox" aria-checked={goal.is_completed} aria-label={goal.title} onClick={() => toggle(goal)}
                      className={cn("flex size-5 shrink-0 items-center justify-center rounded-full border-2", goal.is_completed ? "border-gold bg-gold text-on-gold" : "border-fg-3/50")}>
                      {goal.is_completed && <Check className="size-3" strokeWidth={3} />}
                    </button>
                    <span className={cn("min-w-0 flex-1 text-sm", goal.is_completed && "text-fg-3 line-through")}>{goal.title}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
