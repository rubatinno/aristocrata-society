"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ExternalLink, Loader2 } from "lucide-react";
import { markLesson } from "@/app/app/actions";
import { cn } from "@/lib/utils";

export function LessonActions({ id, url, completed }: { id: string; url: string | null; completed: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div className="flex items-center gap-2">
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gold px-3.5 text-[12.5px] font-semibold text-on-gold hover:bg-gold-light transition-colors">
          Assistir aula <ExternalLink size={13} />
        </a>
      ) : (
        <span className="text-[11.5px] text-fg-3" title="O link oficial chega com a integração da University">Sem link oficial</span>
      )}
      <button disabled={pending} onClick={() => start(async () => { await markLesson(id, !completed); toast.success(completed ? "Marcada como não assistida." : "Aula marcada como assistida."); router.refresh(); })}
        className={cn("inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-[12.5px] font-medium transition-colors", completed ? "border-ok/40 bg-ok-ghost text-[#9cc0aa]" : "border-line text-fg-2 hover:text-fg")}>
        {pending ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} {completed ? "Assistida" : "Marcar assistida"}
      </button>
    </div>
  );
}
