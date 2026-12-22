"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Loader2, RotateCcw, Send } from "lucide-react";
import { Button, Textarea } from "@/components/ui/primitives";
import { answerQuestion, commentReport, reviewDocument } from "@/app/admin/workspace-actions";

function useRun() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, msg: string, after?: () => void) =>
    start(async () => { const r = await fn(); if (r.ok) { toast.success(msg); after?.(); router.refresh(); } else toast.error(r.error ?? "Não foi possível."); });
  return { pending, run };
}

export function ReviewBox({ id }: { id: string }) {
  const [comment, setComment] = useState("");
  const { pending, run } = useRun();
  return (
    <div className="mt-4 space-y-2">
      <Textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} maxLength={3000} className="min-h-0" placeholder="Comentário para o mentorado (obrigatório para pedir correção)" />
      <div className="flex justify-end gap-2">
        <Button size="sm" disabled={pending} onClick={() => run(() => reviewDocument(id, "needs_fix", comment), "Correção pedida.")}><RotateCcw size={13} /> Pedir correção</Button>
        <Button size="sm" variant="primary" disabled={pending} onClick={() => run(() => reviewDocument(id, "approved", comment), "Entrega aprovada.")}>{pending ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Aprovar</Button>
      </div>
    </div>
  );
}

export function AnswerBox({ id }: { id: string }) {
  const [text, setText] = useState("");
  const { pending, run } = useRun();
  return (
    <div className="mt-3 space-y-2">
      <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={12000} className="min-h-0" placeholder="Sua resposta" />
      <div className="flex justify-end"><Button size="sm" variant="primary" disabled={pending || text.trim().length < 2} onClick={() => run(() => answerQuestion(id, text), "Resposta enviada.", () => setText(""))}><Send size={13} /> Responder</Button></div>
    </div>
  );
}

export function CommentBox({ id, initial }: { id: string; initial: string | null }) {
  const [text, setText] = useState(initial ?? "");
  const { pending, run } = useRun();
  return (
    <div className="mt-4 space-y-2">
      <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={3000} className="min-h-0" placeholder="Comentário do mentor" />
      <div className="flex justify-end"><Button size="sm" variant="primary" disabled={pending || text.trim().length < 2} onClick={() => run(() => commentReport(id, text), "Comentário salvo.")}><Send size={13} /> {initial ? "Atualizar comentário" : "Comentar"}</Button></div>
    </div>
  );
}
