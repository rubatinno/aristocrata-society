"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowLeft, BadgeCheck, Bookmark, Check, Download, FileText, Lock } from "lucide-react";
import { Button, Card, Progress } from "@/components/ui/primitives";
import { setLessonProgressAction } from "@/app/app/aulas-mentoria/actions";
import { daysUntil } from "@/lib/mentee-area/drip";
import type { CourseModule, Lesson } from "@/lib/mentee-area/types";
import { cn } from "@/lib/utils";
import { VideoPlayer } from "./video-player";

export function LessonPlayer({ module, lesson }: { module: CourseModule; lesson: Lesson }) {
  const [state, setState] = useState({ completed: lesson.completed, bookmarked: lesson.bookmarked });
  const total = module.lessons.length;
  const done = module.lessons.filter((l) => l.completed).length;
  const index = module.lessons.findIndex((l) => l.id === lesson.id);

  async function toggle(field: "completed" | "bookmarked") {
    const next = !state[field];
    setState((s) => ({ ...s, [field]: next }));
    const r = await setLessonProgressAction(lesson.id, field, next).catch(() => null);
    if (!r?.ok) {
      setState((s) => ({ ...s, [field]: !next }));
      toast.error(r?.error ?? "Não foi possível salvar.");
    }
  }

  return (
    <div className="space-y-6">
      <Link href="/app/aulas-mentoria" className="inline-flex items-center gap-1.5 text-sm text-fg-3 hover:text-fg"><ArrowLeft className="size-4" /> Todos os módulos</Link>
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <div className="aspect-video w-full overflow-hidden rounded-2xl border border-line bg-black">
          <VideoPlayer videoUrl={lesson.video_url} title={lesson.title} />
        </div>
        <Card className="flex max-h-[28rem] flex-col">
          <div className="space-y-2 border-b border-line p-4">
            <p className="truncate text-xs font-semibold uppercase tracking-wide text-fg-3">{module.title}</p>
            <Progress value={total ? (done / total) * 100 : 0} />
            <p className="text-xs text-fg-3">{done}/{total}</p>
          </div>
          <div className="flex-1 space-y-1 overflow-y-auto p-2">
            {module.lessons.map((l, i) => {
              const row = "flex items-center gap-3 rounded-xl px-3 py-2.5";
              const body = (
                <>
                  <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold", l.id === lesson.id ? "bg-gold text-on-gold" : "bg-elevated text-fg-3")}>{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{l.title}</span>
                  {l.locked
                    ? <><span className="text-xs text-fg-3">{daysUntil(new Date(l.unlocksAt!))}d</span><Lock className="size-4 shrink-0 text-fg-3" /></>
                    : <>{l.duration_label && <span className="text-xs text-fg-3">{l.duration_label}</span>}{l.completed && <BadgeCheck className="size-4 shrink-0 text-ok" />}</>}
                </>
              );
              return l.locked
                ? <div key={l.id} className={cn(row, "cursor-not-allowed opacity-60")}>{body}</div>
                : <Link key={l.id} href={`/app/aulas-mentoria/${module.id}/${l.id}`} className={cn(row, l.id === lesson.id ? "bg-gold-ghost" : "hover:bg-elevated")}>{body}</Link>;
            })}
          </div>
        </Card>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4 border-t border-line pt-4">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold uppercase tracking-wide text-fg-3">{module.title} · Aula {index + 1}</p>
          <h1 className="mt-1 text-2xl font-semibold">{lesson.title}</h1>
          {lesson.duration_label && <p className="mt-1 text-sm text-fg-3">{lesson.duration_label}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant={state.completed ? "outline" : "primary"} size="sm" onClick={() => toggle("completed")}><Check size={14} /> {state.completed ? "Concluída" : "Marcar como concluída"}</Button>
          <Button variant="outline" size="icon" onClick={() => toggle("bookmarked")} aria-label="Favoritar" aria-pressed={state.bookmarked}>
            <Bookmark className={cn("size-4", state.bookmarked && "fill-gold text-gold")} />
          </Button>
        </div>
      </div>

      {lesson.materials.length > 0 && (
        <Card className="space-y-2 p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-fg-3">Materiais da aula</p>
          {lesson.materials.map((m) => (
            <a key={m.id} href={m.file_url} target="_blank" rel="noopener noreferrer" download className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5 text-sm hover:bg-elevated">
              <FileText className="size-4 shrink-0 text-gold-light" />
              <span className="min-w-0 flex-1 truncate font-medium">{m.title}</span>
              <Download className="size-4 shrink-0 text-fg-3" />
            </a>
          ))}
        </Card>
      )}
    </div>
  );
}
