"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, ExternalLink, Loader2, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { Badge, Button, Card, Field, Input, Textarea } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { deleteDocument, saveDocument, submitDocument } from "@/app/app/workspace-actions";
import { relativeTime } from "@/lib/utils";
import { DOC_STATUS } from "@/lib/workspace/modules";

export interface DocRow {
  id: string; title: string; description: string | null; link_url: string | null; file_name: string | null; file_size: number | null;
  status: "draft" | "submitted" | "needs_fix" | "approved"; review_comment: string | null; reviewer: string | null; updated_at: string;
}

const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function DocForm({ initial, onDone }: { initial?: DocRow; onDone: () => void }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      if (initial) fd.set("id", initial.id);
      const file = fd.get("file");
      if (file instanceof File && file.size > 5 * 1024 * 1024) { setError("Arquivo acima de 5 MB. Envie um link do Drive no lugar."); return; }
      start(async () => {
        const r = await saveDocument(fd);
        if (r.ok) { toast.success("Documento salvo."); onDone(); router.refresh(); } else setError(r.error);
      });
    }}>
      <Field label="Título" htmlFor="d-title"><Input id="d-title" name="title" required maxLength={200} defaultValue={initial?.title} autoFocus={!initial} placeholder="Ex.: Página de vendas da oferta X" /></Field>
      <Field label="Arquivo (até 5 MB)" htmlFor="d-file" hint={initial?.file_name ? `Atual: ${initial.file_name}. Envie outro para substituir.` : "PDF, imagem, planilha ou documento."}>
        <input id="d-file" name="file" type="file" className="block w-full text-[13px] text-fg-2 file:mr-3 file:rounded-lg file:border file:border-line file:bg-bg-2 file:px-3 file:py-1.5 file:text-fg" />
      </Field>
      <Field label="Link (Drive, Docs, página)" htmlFor="d-link"><Input id="d-link" name="link" type="url" maxLength={600} defaultValue={initial?.link_url ?? ""} placeholder="https://" /></Field>
      <Field label="Descrição ou conteúdo" htmlFor="d-desc"><Textarea id="d-desc" name="description" rows={4} maxLength={3000} defaultValue={initial?.description ?? ""} className="min-h-0" placeholder="O que é, o que você quer que o mentor avalie…" /></Field>
      {error && <p className="text-[12.5px] text-bad">{error}</p>}
      <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onDone}>Cancelar</Button><Button type="submit" variant="primary" disabled={pending}>{pending && <Loader2 size={14} className="animate-spin" />} Salvar</Button></div>
    </form>
  );
}

export function NewDocumentButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}><Plus size={16} /> Novo documento</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Novo documento" wide>{open && <DocForm onDone={() => setOpen(false)} />}</Dialog>
    </>
  );
}

export function DocumentCards({ docs }: { docs: DocRow[] }) {
  const [editing, setEditing] = useState<DocRow | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) =>
    start(async () => { const r = await fn(); if (r.ok) { toast.success(msg); router.refresh(); } else toast.error(r.error ?? "Não foi possível."); });
  return (
    <>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {docs.map((d) => (
          <Card key={d.id} className="flex flex-col p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="break-words text-[15px] font-semibold leading-snug">{d.title}</div>
                <div className="mt-2 flex items-center gap-2"><Badge tone={DOC_STATUS[d.status].tone}>{DOC_STATUS[d.status].label}</Badge><span className="text-[12px] text-fg-3">{relativeTime(d.updated_at)}</span></div>
              </div>
              {d.status !== "submitted" && (
                <div className="flex shrink-0 gap-0.5">
                  <button onClick={() => setEditing(d)} aria-label="Editar" className="rounded-lg p-1.5 text-fg-3 hover:bg-hover hover:text-fg"><Pencil size={14} /></button>
                  <button disabled={pending} onClick={() => run(() => deleteDocument(d.id), "Excluído.")} aria-label="Excluir" className="rounded-lg p-1.5 text-fg-3 hover:bg-hover hover:text-bad"><Trash2 size={14} /></button>
                </div>
              )}
            </div>
            {d.description && <p className="mt-3 whitespace-pre-wrap text-[13px] leading-relaxed text-fg-2 line-clamp-5">{d.description}</p>}
            <div className="mt-3 flex flex-wrap gap-3 text-[12.5px]">
              {d.file_name && <a href={`/app/documentos/${d.id}/arquivo`} className="inline-flex items-center gap-1 text-gold-light hover:underline"><Download size={12} /> {d.file_name}{d.file_size ? ` · ${kb(d.file_size)}` : ""}</a>}
              {d.link_url && <a href={d.link_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-gold-light hover:underline"><ExternalLink size={12} /> Abrir link</a>}
            </div>
            {d.review_comment && (
              <div className={`mt-4 rounded-xl border p-3 text-[13px] ${d.status === "needs_fix" ? "border-bad/30 bg-bad-ghost" : "border-ok/30 bg-ok-ghost"}`}>
                <div className="mb-1 text-[11.5px] font-semibold text-fg-2">{d.reviewer ?? "Mentor"}</div>
                <p className="whitespace-pre-wrap text-fg">{d.review_comment}</p>
              </div>
            )}
            {(d.status === "draft" || d.status === "needs_fix") && (
              <div className="mt-auto pt-4">
                <Button size="sm" disabled={pending} onClick={() => run(() => submitDocument(d.id), "Enviado para o seu mentor.")}><Send size={13} /> {d.status === "needs_fix" ? "Reenviar para avaliação" : "Enviar para avaliação"}</Button>
              </div>
            )}
          </Card>
        ))}
      </div>
      <Dialog open={editing != null} onClose={() => setEditing(null)} title="Editar documento" wide>{editing && <DocForm initial={editing} onDone={() => setEditing(null)} />}</Dialog>
    </>
  );
}
