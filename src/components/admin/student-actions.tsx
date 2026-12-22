"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Lock, LockOpen, Plus, RefreshCcw, ChevronsRight, CalendarCheck, Ban, CircleCheck, RotateCcw } from "lucide-react";
import { Button, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { advancePhase, assignMentor, createMentorTask, provisionInScheduler, decideApproval, resetDiagnosis, setSuspended, staffRegenerate, toggleBlockLock } from "@/app/admin/actions";

function useRun() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if (r.ok) { toast.success(ok); after?.(); router.refresh(); } else toast.error(r.error ?? "Não foi possível.");
    });
  return { pending, run };
}

export function RegenerateButton({ studentId }: { studentId: string }) {
  const { pending, run } = useRun();
  return <Button variant="secondary" disabled={pending} onClick={() => run(() => staffRegenerate(studentId), "Cronograma regerado. O mentorado foi notificado.")}>{pending ? <Loader2 size={14} className="animate-spin" /> : <RefreshCcw size={14} />} Regerar cronograma</Button>;
}

export function ApprovalButtons({ studentId }: { studentId: string }) {
  const { pending, run } = useRun();
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t); }, [armed]);
  return (
    <div className="flex shrink-0 gap-2">
      <Button variant={armed ? "danger" : "ghost"} disabled={pending} onClick={() => { if (!armed) return setArmed(true); setArmed(false); run(() => decideApproval(studentId, false), "Cadastro recusado."); }}>
        {armed ? "Confirmar recusa" : "Recusar"}
      </Button>
      <Button variant="primary" disabled={pending} onClick={() => run(() => decideApproval(studentId, true), "Aprovado. A área e o agendamento foram liberados.")}>
        {pending ? <Loader2 size={14} className="animate-spin" /> : <CircleCheck size={14} />} Aprovar
      </Button>
    </div>
  );
}

export function ResetDiagnosisButton({ studentId }: { studentId: string }) {
  const { pending, run } = useRun();
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t); }, [armed]);
  return (
    <Button variant={armed ? "danger" : "ghost"} disabled={pending} title="O mentorado responde o questionário de novo no próximo acesso. O diagnóstico anterior fica no histórico."
      onClick={() => { if (!armed) return setArmed(true); setArmed(false); run(() => resetDiagnosis(studentId), "Pronto: no próximo acesso ele responde o diagnóstico de novo."); }}>
      {pending ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />} {armed ? "Confirmar: refazer diagnóstico?" : "Refazer diagnóstico"}
    </Button>
  );
}

export function LockToggle({ blockId, locked }: { blockId: string; locked: boolean }) {
  const { pending, run } = useRun();
  return (
    <button disabled={pending} onClick={() => run(() => toggleBlockLock(blockId), locked ? "Bloco destravado." : "Bloco travado: o motor não vai mexer nele.")}
      className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-3 hover:bg-hover hover:text-fg" aria-label={locked ? "Destravar" : "Travar"} title={locked ? "Destravar" : "Travar (preservar em reorganizações)"}>
      {pending ? <Loader2 size={14} className="animate-spin" /> : locked ? <Lock size={14} className="text-gold" /> : <LockOpen size={14} />}
    </button>
  );
}

export function MentorTaskButton({ studentId }: { studentId: string }) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useRun();
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}><Plus size={15} /> Atribuir tarefa</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Atribuir tarefa">
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          run(() => createMentorTask({ studentId, title: String(f.get("title")), description: String(f.get("description") ?? ""), dueOn: String(f.get("dueOn") ?? ""), priority: String(f.get("priority")), mandatory: f.get("mandatory") === "on" }), "Tarefa atribuída e mentorado notificado.", () => setOpen(false));
        }}>
          <Field label="Título" htmlFor="mt-title"><Input id="mt-title" name="title" required autoFocus /></Field>
          <Field label="Descrição" htmlFor="mt-desc"><Textarea id="mt-desc" name="description" rows={3} className="min-h-0" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Prazo" htmlFor="mt-due"><Input id="mt-due" name="dueOn" type="date" /></Field>
            <Field label="Prioridade" htmlFor="mt-prio"><Select id="mt-prio" name="priority" defaultValue="high"><option value="low">Baixa</option><option value="medium">Média</option><option value="high">Alta</option><option value="urgent">Urgente</option></Select></Field>
          </div>
          <label className="flex items-center gap-2.5 text-[13px] text-fg-2"><input type="checkbox" name="mandatory" defaultChecked className="accent-[#c8455c]" /> Obrigatória (o mentorado não pode excluir nem cancelar)</label>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button><Button type="submit" variant="primary" disabled={pending}>{pending && <Loader2 size={14} className="animate-spin" />} Atribuir</Button></div>
        </form>
      </Dialog>
    </>
  );
}

export function AdvancePhaseButton({ studentId, trackId, nextName }: { studentId: string; trackId: string; nextName: string | null }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const { pending, run } = useRun();
  if (!nextName) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}><ChevronsRight size={15} /> Aprovar avanço</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={`Avançar para “${nextName}”?`} description="O avanço fica registrado com seu nome e o mentorado é notificado."
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button><Button variant="primary" disabled={pending} onClick={() => run(() => advancePhase(studentId, trackId, note), "Fase avançada.", () => setOpen(false))}>{pending && <Loader2 size={14} className="animate-spin" />} Aprovar avanço</Button></>}>
        <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Justificativa (opcional): entregas aprovadas, critérios cumpridos…" />
      </Dialog>
    </>
  );
}

export function MentorSelect({ studentId, mentors, current }: { studentId: string; mentors: { id: string; full_name: string }[]; current: string | null }) {
  const { pending, run } = useRun();
  return (
    <Select value={current ?? ""} disabled={pending} onChange={(e) => e.target.value && run(() => assignMentor(studentId, e.target.value), "Mentor atualizado.")} className="h-9 w-56">
      <option value="" disabled>Sem mentor</option>
      {mentors.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
    </Select>
  );
}

export function ProvisionButton({ studentId }: { studentId: string }) {
  const { pending, run } = useRun();
  return <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => provisionInScheduler(studentId), "Acesso ao agendamento liberado.")}>{pending ? <Loader2 size={13} className="animate-spin" /> : <CalendarCheck size={13} />} Liberar no agendamento</Button>;
}

export function SuspendButton({ studentId, suspended }: { studentId: string; suspended: boolean }) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useRun();
  return (
    <>
      <Button variant={suspended ? "outline" : "ghost"} size="sm" onClick={() => setOpen(true)}>{suspended ? <CircleCheck size={13} /> : <Ban size={13} />} {suspended ? "Reativar acesso" : "Suspender acesso"}</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={suspended ? "Reativar acesso?" : "Suspender acesso?"} description={suspended ? "A pessoa volta a conseguir entrar." : "As sessões abertas são encerradas e o login fica bloqueado. Nenhum dado é apagado."}
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button><Button variant={suspended ? "primary" : "danger"} disabled={pending} onClick={() => run(() => setSuspended(studentId, !suspended), suspended ? "Acesso reativado." : "Acesso suspenso.", () => setOpen(false))}>{pending && <Loader2 size={14} className="animate-spin" />} Confirmar</Button></>}>
        <span />
      </Dialog>
    </>
  );
}
