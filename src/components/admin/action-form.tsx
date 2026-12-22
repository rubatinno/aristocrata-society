"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { RichNoteEditor } from "@/components/mentee-area/rich-note-editor";
import { useState } from "react";
import { enviarImagemNota, salvarNota, salvarResumo, type R } from "@/app/admin/paridade-actions";

type Action = (f: FormData) => Promise<R>;
type BtnProps = { variant?: "primary" | "secondary" | "ghost" | "danger" | "outline" };

function useAction() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<R>, after?: () => void) => start(async () => {
    const r = await fn();
    if (!r.ok) return void toast.error(r.error);
    // Mensagens longas (link de convite) ficam na tela até fechar.
    toast.success(r.message ?? "Salvo.", r.message ? { duration: 60_000, closeButton: true } : undefined);
    after?.();
    router.refresh();
  });
  return { pending, run };
}

/** Formulário ligado a uma server action que devolve ok/erro. */
export function ActionForm({ action, confirm, reset, className, children }: { action: Action; confirm?: string; reset?: boolean; className?: string; children: React.ReactNode }) {
  const { pending, run } = useAction();
  return (
    <form className={className} onSubmit={(e) => {
      e.preventDefault();
      const form = e.currentTarget;
      if (confirm && !window.confirm(confirm)) return;
      const data = new FormData(form, (e.nativeEvent as SubmitEvent).submitter);
      run(() => action(data), reset ? () => form.reset() : undefined);
    }}>
      <fieldset disabled={pending} className="contents">{children}</fieldset>
    </form>
  );
}

/** Botão solto: os campos vão escondidos. */
export function ActionButton({ action, fields, confirm, label, variant = "secondary" }: { action: Action; fields: Record<string, string>; confirm?: string; label: React.ReactNode } & BtnProps) {
  const { pending, run } = useAction();
  return (
    <Button type="button" size="sm" variant={variant} disabled={pending} onClick={() => {
      if (confirm && !window.confirm(confirm)) return;
      const f = new FormData();
      for (const [k, v] of Object.entries(fields)) f.set(k, v);
      run(() => action(f));
    }}>{pending && <Loader2 size={13} className="animate-spin" />}{label}</Button>
  );
}

/** Editor rico para anotação (com título) ou resumo do mentorado. */
export function RichSave({ menteeId, noteId, title: t0, content }: { menteeId: string; noteId?: string; title?: string; content: string }) {
  const { pending, run } = useAction();
  const [title, setTitle] = useState(t0 ?? "");
  const [html, setHtml] = useState(content);
  return (
    <div className="space-y-3">
      {noteId && <input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Título" className="h-10 w-full rounded-xl border border-line bg-bg-2 px-3.5 text-[13.5px]" />}
      <RichNoteEditor content={content} onChange={setHtml} upload={enviarImagemNota.bind(null, menteeId)} />
      <Button type="button" size="sm" variant="primary" disabled={pending} onClick={() => run(() => (noteId ? salvarNota(menteeId, noteId, title, html) : salvarResumo(menteeId, html)))}>
        {pending && <Loader2 size={13} className="animate-spin" />} Salvar
      </Button>
    </div>
  );
}
