"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { Loader2, NotebookPen, Plus, Trash2 } from "lucide-react";
import { Button, Card } from "@/components/ui/primitives";
import { createNoteAction, deleteNoteAction, listNotesAction, updateNoteAction } from "@/app/app/anotacoes/actions";
import type { Note } from "@/lib/mentee-area/types";
import { cn } from "@/lib/utils";

// O editor (Tiptap) é pesado: carrega só quando a tela é usada.
const RichNoteEditor = dynamic(() => import("./rich-note-editor").then((m) => m.RichNoteEditor), {
  ssr: false,
  loading: () => <div className="min-h-0 flex-1 animate-pulse bg-bg-2" />,
});

const REFRESH_MS = 8000;
const updated = (iso: string) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export function NotesWorkspace({ initialNotes }: { initialNotes: Note[] }) {
  const [notes, setNotes] = useState(initialNotes);
  const [draft, setDraft] = useState<Note | null>(initialNotes[0] ?? null);
  const [saving, setSaving] = useState(false);
  const [isPending, startTransition] = useTransition();
  // Um timer por nota: digitar em outra não descarta o salvamento pendente da anterior.
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const inFlight = useRef(0);
  const draftRef = useRef(draft);
  useEffect(() => { draftRef.current = draft; }, [draft]);

  // O mentor edita as mesmas anotações: busca de novo de tempos em tempos, sem passar por cima do que está sendo digitado.
  useEffect(() => {
    const id = setInterval(async () => {
      if (document.hidden || timers.current.size || inFlight.current) return;
      const r = await listNotesAction().catch(() => null);
      if (!r?.ok || timers.current.size || inFlight.current) return;
      setNotes(r.data);
      const current = draftRef.current;
      if (!current) return;
      const fresh = r.data.find((n) => n.id === current.id);
      if (!fresh) setDraft(null);
      else if (fresh.updated_at !== current.updated_at) setDraft(fresh);
    }, REFRESH_MS);
    return () => clearInterval(id);
  }, []);

  function edit(patch: Partial<Pick<Note, "title" | "content">>) {
    if (!draftRef.current) return;
    const next = { ...draftRef.current, ...patch };
    draftRef.current = next;
    setDraft(next);
    setNotes((prev) => prev.map((n) => (n.id === next.id ? next : n)));
    clearTimeout(timers.current.get(next.id));
    timers.current.set(next.id, setTimeout(async () => {
      timers.current.delete(next.id);
      inFlight.current++;
      setSaving(true);
      const r = await updateNoteAction(next.id, next.title, next.content).catch(() => null);
      inFlight.current--;
      setSaving(inFlight.current > 0);
      if (!r?.ok) return void toast.error(r?.error ?? "Não foi possível salvar a anotação.");
      setDraft((d) => (d?.id === next.id ? { ...d, updated_at: r.data.updated_at } : d));
      setNotes((prev) => prev.map((n) => (n.id === next.id ? { ...n, updated_at: r.data.updated_at } : n)));
    }, 700));
  }

  function create() {
    startTransition(async () => {
      const r = await createNoteAction();
      if (!r.ok) return void toast.error(r.error);
      setNotes((prev) => [r.data, ...prev]);
      setDraft(r.data);
    });
  }

  function remove(id: string) {
    startTransition(async () => {
      clearTimeout(timers.current.get(id));
      timers.current.delete(id);
      const r = await deleteNoteAction(id);
      if (!r.ok) return void toast.error(r.error);
      setNotes((prev) => prev.filter((n) => n.id !== id));
      setDraft((d) => (d?.id === id ? null : d));
    });
  }

  return (
    <Card className="flex min-h-[70dvh] flex-col overflow-hidden lg:h-[75dvh] lg:flex-row">
      <div className="flex max-h-64 w-full shrink-0 flex-col border-b border-line lg:max-h-none lg:w-64 lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between px-4 py-4">
          <h2 className="text-sm font-semibold">Anotações</h2>
          <Button size="sm" onClick={create} disabled={isPending}><Plus size={14} /> Nova</Button>
        </div>
        <div className="flex-1 space-y-1 overflow-y-auto px-2 pb-4">
          {notes.length === 0 && <p className="px-2 py-6 text-center text-xs text-fg-3">Nenhuma anotação ainda. Crie a primeira.</p>}
          {notes.map((n) => (
            <button key={n.id} type="button" onClick={() => setDraft(n)}
              className={cn("flex w-full flex-col gap-0.5 rounded-lg px-3 py-2 text-left", draft?.id === n.id ? "bg-hover" : "hover:bg-elevated")}>
              <span className="truncate text-sm font-medium">{n.title || "Sem título"}</span>
              <span className="truncate text-xs text-fg-3" suppressHydrationWarning>{updated(n.updated_at)}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="flex min-h-[50dvh] min-w-0 flex-1 flex-col lg:min-h-0">
        {draft ? (
          <>
            <div className="flex items-center justify-between gap-3 border-b border-line px-6 py-4">
              <input value={draft.title} onChange={(e) => edit({ title: e.target.value })} placeholder="Título"
                className="w-full bg-transparent text-lg font-semibold outline-none placeholder:text-fg-3" />
              <div className="flex shrink-0 items-center gap-3">
                {saving && <span className="flex items-center gap-1 text-xs text-fg-3"><Loader2 className="size-3 animate-spin" /> Salvando</span>}
                <Button variant="ghost" size="icon" onClick={() => remove(draft.id)} aria-label="Remover anotação"><Trash2 size={16} /></Button>
              </div>
            </div>
            <RichNoteEditor key={draft.id} content={draft.content} onChange={(content) => edit({ content })} />
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <NotebookPen className="size-8 text-fg-3" />
            <p className="text-sm font-medium">Nenhuma anotação selecionada</p>
            <p className="max-w-xs text-sm text-fg-3">Crie uma nova anotação ou escolha uma na lista.</p>
          </div>
        )}
      </div>
    </Card>
  );
}
