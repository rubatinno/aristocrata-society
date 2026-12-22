"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Send, Sparkles, Trash2, UserRound } from "lucide-react";
import { Button, Card, Textarea } from "@/components/ui/primitives";
import { askMentor, deleteQuestion } from "@/app/app/workspace-actions";
import { relativeTime } from "@/lib/utils";

export interface QuestionRow { id: string; question: string; answer: string | null; source: "ai" | "mentor" | null; answerer: string | null; created_at: string }

const SUGGESTIONS = [
  "Qual aula eu devo assistir primeiro para destravar minha dificuldade?",
  "Como sei se meu teste de criativos falhou ou só precisa de mais tempo?",
  "Tenho pouco tempo por dia. Como organizo a semana?",
];

export function AskBox({ ai }: { ai: boolean }) {
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const send = (q: string) => start(async () => {
    const r = await askMentor(q);
    if (!r.ok) { toast.error(r.error); return; }
    setText("");
    toast.success(r.answered ? "Resposta pronta." : "Pergunta enviada. Seu mentor responde por aqui.");
    router.refresh();
  });
  return (
    <Card className="p-5">
      <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={4000} className="min-h-0"
        placeholder={ai ? "Pergunte qualquer coisa sobre sua operação, suas aulas ou sua rotina…" : "Escreva sua dúvida. Ela vai para o seu mentor."}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && text.trim().length >= 3) send(text); }} />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => <button key={s} type="button" disabled={pending} onClick={() => setText(s)} className="rounded-full border border-line px-3 py-1 text-[12px] text-fg-3 hover:border-gold/40 hover:text-fg">{s}</button>)}
        </div>
        <Button variant="primary" disabled={pending || text.trim().length < 3} onClick={() => send(text)}>
          {pending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} {pending && ai ? "Pensando…" : "Perguntar"}
        </Button>
      </div>
    </Card>
  );
}

export function QuestionList({ items }: { items: QuestionRow[] }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div className="space-y-4">
      {items.map((q) => (
        <Card key={q.id} className="group p-5">
          <div className="flex items-start justify-between gap-3">
            <p className="whitespace-pre-wrap text-[14px] font-medium text-fg">{q.question}</p>
            <button disabled={pending} aria-label="Excluir" onClick={() => start(async () => { await deleteQuestion(q.id); router.refresh(); })}
              className="rounded-lg p-1.5 text-fg-3 opacity-0 transition-opacity hover:bg-hover hover:text-bad group-hover:opacity-100 focus:opacity-100"><Trash2 size={14} /></button>
          </div>
          <div className="mt-1 text-[12px] text-fg-3">{relativeTime(q.created_at)}</div>
          {q.answer ? (
            <div className="mt-4 rounded-xl border border-line bg-bg-2 p-4">
              <div className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold text-gold-light">
                {q.source === "ai" ? <><Sparkles size={13} /> Mentor IA</> : <><UserRound size={13} /> {q.answerer ?? "Seu mentor"}</>}
              </div>
              <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-fg-2">{q.answer}</p>
            </div>
          ) : <p className="mt-3 text-[12.5px] text-fg-3">Aguardando resposta do seu mentor.</p>}
        </Card>
      ))}
    </div>
  );
}
