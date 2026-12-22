"use client";

import { useState } from "react";
import Link from "next/link";
import { BadgeCheck, BookOpen, CirclePlay, Lock, PlayCircle } from "lucide-react";
import { Card, EmptyState, Input, Progress, buttonClass } from "@/components/ui/primitives";
import { daysUntil } from "@/lib/mentee-area/drip";
import type { CourseModule } from "@/lib/mentee-area/types";
import { cn } from "@/lib/utils";

const inDays = (iso: string) => {
  const d = daysUntil(new Date(iso));
  return `Libera em ${d} dia${d === 1 ? "" : "s"}`;
};
const cover = (url: string | null) => (url ? { backgroundImage: `url(${JSON.stringify(url)})`, backgroundSize: "cover", backgroundPosition: "center" } : undefined);

export function AulasWorkspace({ modules }: { modules: CourseModule[] }) {
  const [selectedId, setSelectedId] = useState(modules[0]?.id ?? null);
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const filtered = term ? modules.filter((m) => m.title.toLowerCase().includes(term) || m.lessons.some((l) => l.title.toLowerCase().includes(term))) : modules;
  const selected = modules.find((m) => m.id === selectedId);

  if (!modules.length) {
    return <Card><EmptyState icon={<BookOpen size={20} />} title="Nenhuma aula publicada ainda" description="Assim que o time adicionar módulos e aulas, elas aparecem aqui." /></Card>;
  }
  return (
    <div className="space-y-6">
      <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar aulas, módulos ou tópicos..." className="max-w-xs" />
      <div className="flex gap-4 overflow-x-auto pb-2">
        {filtered.map((m) => (
          <button key={m.id} type="button" onClick={() => setSelectedId(m.id)} style={cover(m.cover_image_url)}
            className={cn("relative flex h-40 w-64 shrink-0 flex-col justify-end overflow-hidden rounded-xl border bg-surface p-4 text-left", m.id === selectedId ? "border-gold" : "border-line hover:border-gold/40")}>
            <span className="absolute inset-0 bg-gradient-to-t from-bg/95 via-bg/30 to-transparent" />
            {m.locked && <span className="absolute top-3 right-3 flex items-center gap-1 rounded-full bg-bg/90 px-2 py-1 text-xs"><Lock className="size-3" /> {daysUntil(new Date(m.unlocksAt!))}d</span>}
            <span className="relative text-xs font-semibold text-fg-3">{String(modules.indexOf(m) + 1).padStart(2, "0")}</span>
            <span className="relative truncate text-base font-semibold">{m.title}</span>
            <span className="relative text-xs text-fg-3">{m.lessons.length} aula{m.lessons.length === 1 ? "" : "s"}</span>
          </button>
        ))}
      </div>
      {selected && <ModuleDetail module={selected} index={modules.indexOf(selected)} />}
    </div>
  );
}

function ModuleDetail({ module, index }: { module: CourseModule; index: number }) {
  const total = module.lessons.length;
  const completed = module.lessons.filter((l) => l.completed).length;
  const percent = total ? Math.round((completed / total) * 100) : 0;
  const next = module.lessons.find((l) => !l.completed && !l.locked) ?? module.lessons.find((l) => !l.locked);
  return (
    <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
      <div style={cover(module.cover_image_url)} className="relative flex min-h-72 flex-col justify-end overflow-hidden rounded-2xl border border-line bg-surface p-6">
        <div className="absolute inset-0 bg-gradient-to-t from-bg via-bg/70 to-transparent" />
        <div className="relative space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-gold-light">Módulo {String(index + 1).padStart(2, "0")}</p>
          <h2 className="text-2xl font-semibold">{module.title}</h2>
          {total > 0 && <div className="max-w-xs space-y-1"><Progress value={percent} /><p className="text-xs text-fg-3">{percent}% concluído</p></div>}
          {module.description && <p className="max-w-md text-sm text-fg-2">{module.description}</p>}
          {module.locked
            ? <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg/80 px-4 py-2 text-sm text-fg-3"><Lock className="size-4" /> {inDays(module.unlocksAt!)}</span>
            : next && <Link href={`/app/aulas-mentoria/${module.id}/${next.id}`} className={buttonClass("primary")}><CirclePlay size={16} /> {completed > 0 ? "Continuar assistindo" : "Começar"}</Link>}
        </div>
      </div>
      <div className="max-h-96 space-y-1.5 overflow-y-auto rounded-2xl border border-line bg-surface p-2">
        {total === 0 && <p className="p-4 text-center text-sm text-fg-3">Nenhuma aula nesse módulo ainda.</p>}
        {module.lessons.map((l, i) => {
          const body = (
            <>
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-elevated text-xs font-semibold text-fg-3">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{l.title}</span>
              {l.locked ? <><span className="text-xs text-fg-3">{inDays(l.unlocksAt!)}</span><Lock className="size-4 shrink-0 text-fg-3" /></> : (
                <>
                  {l.duration_label && <span className="text-xs text-fg-3">{l.duration_label}</span>}
                  {l.completed ? <BadgeCheck className="size-4 shrink-0 text-ok" /> : <PlayCircle className="size-4 shrink-0 text-fg-3" />}
                </>
              )}
            </>
          );
          const row = "flex items-center gap-3 rounded-xl px-3 py-2.5";
          return l.locked
            ? <div key={l.id} className={cn(row, "cursor-not-allowed opacity-60")}>{body}</div>
            : <Link key={l.id} href={`/app/aulas-mentoria/${module.id}/${l.id}`} className={cn(row, "hover:bg-elevated")}>{body}</Link>;
        })}
      </div>
    </div>
  );
}
