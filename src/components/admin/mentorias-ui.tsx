"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarClock, Check, Loader2, Plus, Trash2, UserX, X } from "lucide-react";
import { Button, Card, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import {
  createManualBooking, deletePlanAction, rescheduleBooking, saveDateAvailability, saveMentorSettings,
  savePlanAction, saveWeeklyAvailability, setAccessBlockAction, setBookingStatus, setMenteeCallsAction, setMenteePlanAction,
} from "@/app/admin/mentorias-actions";
import { WEEKDAYS } from "@/lib/utils";

type Res = { ok: true } | { ok: false; error: string };
function useRun() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<Res>, msg: string, after?: () => void) => start(async () => {
    const r = await fn();
    if (r.ok) { toast.success(msg); after?.(); router.refresh(); } else toast.error(r.error);
  });
  return { pending, run };
}
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/* ------------------------------------------------------------- agenda */

export function BookingActions({ id, status, startsAt, mentorId, mentors, isAdmin }: {
  id: string; status: string; startsAt: string; mentorId: string; mentors: { id: string; full_name: string }[]; isAdmin: boolean;
}) {
  const { pending, run } = useRun();
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState(toLocalInput(startsAt));
  const [mentor, setMentor] = useState(mentorId);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {status === "confirmada" && <>
        <Button size="sm" disabled={pending} onClick={() => run(() => setBookingStatus(id, "concluida"), "Marcada como realizada.")}><Check size={13} /> Realizada</Button>
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setBookingStatus(id, "no_show"), "Marcada como ausência.")}><UserX size={13} /> Ausência</Button>
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => setOpen(true)}><CalendarClock size={13} /> Reagendar</Button>
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setBookingStatus(id, "cancelada"), "Chamada cancelada. O crédito volta para o mentorado.")}><X size={13} /> Cancelar</Button>
      </>}
      {status !== "confirmada" && (
        <select disabled={pending} value={status} aria-label="Status" onChange={(e) => run(() => setBookingStatus(id, e.target.value as "concluida"), "Status atualizado.")}
          className="h-8 rounded-lg border border-line bg-bg-2 px-2 text-[12px] text-fg-2">
          <option value="concluida">Realizada</option><option value="no_show">Ausência</option><option value="cancelada">Cancelada</option><option value="confirmada">Confirmada</option>
        </select>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title="Reagendar chamada" description="Mantém a duração. O novo horário precisa ser no futuro e não pode bater com outra chamada do mentor.">
        <div className="space-y-4">
          <Field label="Novo horário" htmlFor={`rs-${id}`}><Input id={`rs-${id}`} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
          {isAdmin && <Field label="Mentor" htmlFor={`rm-${id}`}><Select id={`rm-${id}`} value={mentor} onChange={(e) => setMentor(e.target.value)}>{mentors.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}</Select></Field>}
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setOpen(false)}>Voltar</Button>
            <Button variant="primary" disabled={pending} onClick={() => run(() => rescheduleBooking(id, new Date(when).toISOString(), mentor !== mentorId ? mentor : undefined), "Chamada reagendada.", () => setOpen(false))}>{pending && <Loader2 size={14} className="animate-spin" />} Salvar</Button></div>
        </div>
      </Dialog>
    </div>
  );
}

export function ManualBookingButton({ mentors, defaultMentor, isAdmin }: { mentors: { id: string; full_name: string }[]; defaultMentor: string | null; isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useRun();
  if (!defaultMentor && !isAdmin) return null;
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}><Plus size={15} /> Lançar chamada</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Lançar chamada" description="Para chamadas combinadas fora do agendamento. Não passa pelas regras do plano.">
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          run(() => createManualBooking({ mentorId: String(f.get("mentor")), menteeEmail: String(f.get("email")), startsAt: new Date(String(f.get("when"))).toISOString(), status: f.get("status") as "confirmada", notes: String(f.get("notes") ?? ""), durationMinutes: Number(f.get("duration")) || undefined }), "Chamada lançada.", () => setOpen(false));
        }}>
          {isAdmin ? <Field label="Mentor" htmlFor="mb-m"><Select id="mb-m" name="mentor" defaultValue={defaultMentor ?? mentors[0]?.id}>{mentors.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}</Select></Field>
            : <input type="hidden" name="mentor" value={defaultMentor ?? ""} />}
          <Field label="E-mail do mentorado" htmlFor="mb-e"><Input id="mb-e" name="email" type="email" required /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Data e hora" htmlFor="mb-w"><Input id="mb-w" name="when" type="datetime-local" required /></Field>
            <Field label="Situação" htmlFor="mb-s"><Select id="mb-s" name="status" defaultValue="concluida"><option value="concluida">Já realizada</option><option value="confirmada">Agendada</option></Select></Field>
          </div>
          <Field label="Duração em minutos" htmlFor="mb-d" hint="Em branco usa a duração padrão do mentor."><Input id="mb-d" name="duration" type="number" min={5} max={600} /></Field>
          <Field label="Observação" htmlFor="mb-n"><Textarea id="mb-n" name="notes" rows={2} className="min-h-0" maxLength={1500} /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button><Button type="submit" variant="primary" disabled={pending}>{pending && <Loader2 size={14} className="animate-spin" />} Lançar</Button></div>
        </form>
      </Dialog>
    </>
  );
}

/* ---------------------------------------------------------- disponibilidade */

type Rule = { weekday: number; start_time: string; end_time: string };
type DateRule = { date: string; start_time: string; end_time: string; required_call_number: number | null };
type Settings = { session_duration_minutes: number; buffer_minutes: number; booking_window_days: number; min_notice_hours: number; meeting_location: string | null; headline: string | null; recurring_enabled: boolean };

export function AvailabilityEditor({ mentorId, settings, rules: initialRules, dates: initialDates }: { mentorId: string; settings: Settings; rules: Rule[]; dates: DateRule[] }) {
  const { pending, run } = useRun();
  const [recurring, setRecurring] = useState(settings.recurring_enabled);
  const [rules, setRules] = useState<Rule[]>(initialRules);
  const [dates, setDates] = useState<DateRule[]>(initialDates);
  const updRule = (i: number, patch: Partial<Rule>) => setRules((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const updDate = (i: number, patch: Partial<DateRule>) => setDates((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="space-y-6">
      <Card className="p-6">
        <div className="mb-4 text-[15px] font-semibold">Chamada</div>
        <form className="grid gap-3 sm:grid-cols-3" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const n = (k: string) => Number(f.get(k));
          run(() => saveMentorSettings(mentorId, { session_duration_minutes: n("dur"), buffer_minutes: n("buf"), booking_window_days: n("win"), min_notice_hours: n("notice"), meeting_location: String(f.get("loc") || "") || null, headline: String(f.get("head") || "") || null }), "Configurações salvas.");
        }}>
          <Field label="Duração (min)" htmlFor="s-dur"><Input id="s-dur" name="dur" type="number" min={15} max={240} defaultValue={settings.session_duration_minutes} /></Field>
          <Field label="Intervalo entre chamadas (min)" htmlFor="s-buf"><Input id="s-buf" name="buf" type="number" min={0} max={120} defaultValue={settings.buffer_minutes} /></Field>
          <Field label="Antecedência mínima (h)" htmlFor="s-not"><Input id="s-not" name="notice" type="number" min={0} max={168} step={0.5} defaultValue={settings.min_notice_hours} /></Field>
          <Field label="Agenda aberta por (dias)" htmlFor="s-win"><Input id="s-win" name="win" type="number" min={1} max={365} defaultValue={settings.booking_window_days} /></Field>
          <Field label="Local" htmlFor="s-loc"><Input id="s-loc" name="loc" defaultValue={settings.meeting_location ?? ""} maxLength={120} /></Field>
          <Field label="Especialidade" htmlFor="s-head"><Input id="s-head" name="head" defaultValue={settings.headline ?? ""} maxLength={160} /></Field>
          <div className="flex justify-end sm:col-span-3"><Button type="submit" variant="primary" disabled={pending}>Salvar</Button></div>
        </form>
      </Card>

      <Card className="p-6">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
          <div className="text-[15px] font-semibold">Semana padrão</div>
          <label className="flex items-center gap-2 text-[13px] text-fg-2"><input type="checkbox" checked={recurring} onChange={(e) => setRecurring(e.target.checked)} className="h-4 w-4 accent-[#c8455c]" /> Repetir toda semana</label>
        </div>
        <p className="mb-4 text-[12.5px] text-fg-3">Desligado, só valem as datas avulsas abaixo. Salvar a semana zera qualquer restrição de nº de chamada nela.</p>
        <div className="space-y-2">
          {rules.map((r, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <Select value={r.weekday} onChange={(e) => updRule(i, { weekday: Number(e.target.value) })} className="w-40">{WEEKDAYS.map((w, d) => <option key={d} value={d}>{w}</option>)}</Select>
              <Input type="time" value={r.start_time} onChange={(e) => updRule(i, { start_time: e.target.value })} className="w-32" /><span className="text-fg-3">às</span>
              <Input type="time" value={r.end_time} onChange={(e) => updRule(i, { end_time: e.target.value })} className="w-32" />
              <button onClick={() => setRules((x) => x.filter((_, j) => j !== i))} aria-label="Remover" className="rounded-lg p-2 text-fg-3 hover:bg-hover hover:text-bad"><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
        <div className="mt-4 flex justify-between">
          <Button variant="ghost" onClick={() => setRules((x) => [...x, { weekday: 1, start_time: "09:00", end_time: "12:00" }])}><Plus size={14} /> Janela</Button>
          <Button variant="primary" disabled={pending} onClick={() => run(() => saveWeeklyAvailability(mentorId, recurring, rules), "Semana salva.")}>Salvar semana</Button>
        </div>
      </Card>

      <Card className="p-6">
        <div className="mb-1 text-[15px] font-semibold">Datas avulsas</div>
        <p className="mb-4 text-[12.5px] text-fg-3">Somam-se à semana. Use "só para a chamada nº" para reservar um horário para quem está, por exemplo, na 1ª chamada.</p>
        <div className="space-y-2">
          {dates.map((d, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <Input type="date" min={today} value={d.date} onChange={(e) => updDate(i, { date: e.target.value })} className="w-44" />
              <Input type="time" value={d.start_time} onChange={(e) => updDate(i, { start_time: e.target.value })} className="w-32" /><span className="text-fg-3">às</span>
              <Input type="time" value={d.end_time} onChange={(e) => updDate(i, { end_time: e.target.value })} className="w-32" />
              <Input type="number" min={1} placeholder="nº chamada" value={d.required_call_number ?? ""} onChange={(e) => updDate(i, { required_call_number: e.target.value ? Number(e.target.value) : null })} className="w-32" aria-label="Só para a chamada nº" />
              <button onClick={() => setDates((x) => x.filter((_, j) => j !== i))} aria-label="Remover" className="rounded-lg p-2 text-fg-3 hover:bg-hover hover:text-bad"><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
        <div className="mt-4 flex justify-between">
          <Button variant="ghost" onClick={() => setDates((x) => [...x, { date: today, start_time: "09:00", end_time: "12:00", required_call_number: null }])}><Plus size={14} /> Data</Button>
          <Button variant="primary" disabled={pending} onClick={() => run(() => saveDateAvailability(mentorId, dates), "Datas salvas.")}>Salvar datas</Button>
        </div>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ planos */

type Plan = { id: string; name: string; calls_per_week: number | null; calls_per_month: number | null; total_calls: number | null; duration_days: number | null; mentees: number };
const numOrNull = (v: FormDataEntryValue | null) => (v === null || String(v).trim() === "" ? null : Number(v));

export function PlanDialogButton({ plan }: { plan?: Plan }) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useRun();
  return (
    <>
      {plan ? <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>Editar</Button> : <Button variant="primary" onClick={() => setOpen(true)}><Plus size={15} /> Novo plano</Button>}
      <Dialog open={open} onClose={() => setOpen(false)} title={plan ? "Editar plano" : "Novo plano"} description="Campo vazio = sem limite. Sem limite semanal, vale 1 por semana.">
        <form className="grid grid-cols-2 gap-3" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          run(() => savePlanAction({ id: plan?.id, name: String(f.get("name")), calls_per_week: numOrNull(f.get("w")), calls_per_month: numOrNull(f.get("m")), total_calls: numOrNull(f.get("t")), duration_days: numOrNull(f.get("d")) }), "Plano salvo.", () => setOpen(false));
        }}>
          <div className="col-span-2"><Field label="Nome" htmlFor="p-n"><Input id="p-n" name="name" required defaultValue={plan?.name} maxLength={120} /></Field></div>
          <Field label="Chamadas por semana" htmlFor="p-w"><Input id="p-w" name="w" type="number" min={1} defaultValue={plan?.calls_per_week ?? ""} /></Field>
          <Field label="Chamadas por mês" htmlFor="p-m"><Input id="p-m" name="m" type="number" min={1} defaultValue={plan?.calls_per_month ?? ""} /></Field>
          <Field label="Total de chamadas" htmlFor="p-t"><Input id="p-t" name="t" type="number" min={1} defaultValue={plan?.total_calls ?? ""} /></Field>
          <Field label="Duração (dias)" htmlFor="p-d"><Input id="p-d" name="d" type="number" min={1} defaultValue={plan?.duration_days ?? ""} /></Field>
          <div className="col-span-2 flex justify-between pt-1">
            {plan ? <Button type="button" variant="ghost" disabled={pending} onClick={() => run(() => deletePlanAction(plan.id), "Plano excluído.", () => setOpen(false))}><Trash2 size={14} /> Excluir</Button> : <span />}
            <Button type="submit" variant="primary" disabled={pending}>Salvar</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

/* --------------------------------------------------------- plano do mentorado */

export function MenteePlanButton({ email, current, plans }: { email: string; current: { planId: string | null; startsAt: string; totalOverride: number | null; durationOverride: number | null }; plans: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useRun();
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Alterar plano e validade</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Plano do mentorado" description={email}>
        <form className="grid grid-cols-2 gap-3" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          run(() => setMenteePlanAction(email, { planId: String(f.get("plan")) || null, startsAt: String(f.get("start")), totalOverride: numOrNull(f.get("t")), durationOverride: numOrNull(f.get("d")) }), "Plano atualizado.", () => setOpen(false));
        }}>
          <div className="col-span-2"><Field label="Plano" htmlFor="mp-p"><Select id="mp-p" name="plan" defaultValue={current.planId ?? ""}><option value="">Sem plano</option>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field></div>
          <Field label="Início" htmlFor="mp-s"><Input id="mp-s" name="start" type="date" required defaultValue={current.startsAt} /></Field>
          <span />
          <Field label="Total de chamadas (só dele)" htmlFor="mp-t" hint="Vazio = o do plano"><Input id="mp-t" name="t" type="number" min={1} defaultValue={current.totalOverride ?? ""} /></Field>
          <Field label="Duração em dias (só dele)" htmlFor="mp-d" hint="Vazio = o do plano"><Input id="mp-d" name="d" type="number" min={1} defaultValue={current.durationOverride ?? ""} /></Field>
          <div className="col-span-2 flex justify-end pt-1"><Button type="submit" variant="primary" disabled={pending}>Salvar</Button></div>
        </form>
      </Dialog>
    </>
  );
}

/* ---------------------------------------- chamadas e acesso do mentorado */

export function MenteeCallsButton({ email, feitas, restantes }: { email: string; feitas: number; restantes: number | null }) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useRun();
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Ajustar chamadas</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Ajustar chamadas" description={`${email} · o total do plano deste mentorado passa a ser feitas + restantes.`}>
        <form className="grid grid-cols-2 gap-3" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          run(() => setMenteeCallsAction(email, Number(f.get("feitas")), Number(f.get("rest"))), "Chamadas atualizadas.", () => setOpen(false));
        }}>
          <Field label="Chamadas realizadas" htmlFor="mc-f"><Input id="mc-f" name="feitas" type="number" min={0} max={500} required defaultValue={feitas} /></Field>
          <Field label="Chamadas restantes" htmlFor="mc-r"><Input id="mc-r" name="rest" type="number" min={0} max={500} required defaultValue={restantes ?? 0} /></Field>
          <p className="col-span-2 text-[12px] text-fg-3">Mexer aqui não cria nem apaga chamadas: ajusta só a contagem. Chamadas reais continuam somando.</p>
          <div className="col-span-2 flex justify-end pt-1"><Button type="submit" variant="primary" disabled={pending}>Salvar</Button></div>
        </form>
      </Dialog>
    </>
  );
}

export function MenteeAccessButton({ email, block, note }: { email: string; block: "duration" | "calls" | null; note: string | null }) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useRun();
  return (
    <>
      <Button size="sm" variant={block ? "primary" : "outline"} onClick={() => setOpen(true)}>{block ? "Acesso restrito · editar" : "Restringir acesso"}</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Acesso ao agendamento" description={`${email} · o mentorado vê a mensagem de mentoria encerrada e não marca novas chamadas.`}>
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const v = String(f.get("block"));
          run(() => setAccessBlockAction(email, v === "" ? null : (v as "duration"), String(f.get("note") ?? "")), v === "" ? "Acesso liberado." : "Acesso restrito.", () => setOpen(false));
        }}>
          <Field label="Situação" htmlFor="ma-b">
            <Select id="ma-b" name="block" defaultValue={block ?? ""}>
              <option value="">Liberado (segue as regras do plano)</option>
              <option value="duration">Restrito: prazo esgotado</option>
              <option value="calls">Restrito: número de chamadas esgotado</option>
            </Select>
          </Field>
          <Field label="Mensagem para o mentorado (opcional)" htmlFor="ma-n" hint="Vazio = mensagem padrão do motivo escolhido"><Textarea id="ma-n" name="note" rows={3} maxLength={400} defaultValue={note ?? ""} /></Field>
          <div className="flex justify-end"><Button type="submit" variant="primary" disabled={pending}>Salvar</Button></div>
        </form>
      </Dialog>
    </>
  );
}
