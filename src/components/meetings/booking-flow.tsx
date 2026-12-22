"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, CircleAlert, Loader2, MapPin, Video } from "lucide-react";
import { Avatar, Button, Card, Select, Textarea } from "@/components/ui/primitives";
import { availabilityAction, bookCallAction } from "@/app/app/mentorias/actions";
import { cn } from "@/lib/utils";

interface Mentor { id: string; name: string; headline?: string | null; sessionDurationMinutes: number; meetingLocation?: string | null; avatarUrl?: string | null }
type Day = { date: string; slots: { startsAt: string; endsAt: string }[] };

const TOPICS = ["Onboarding", "Mineração de Anúncios", "Definição de Oferta", "Criação de Estrutura", "Criação de Criativo", "Montagem de Contingência", "Introdução Tráfego Pago", "Otimização Tráfego Pago", "Acompanhamento"];
const STEPS = ["Mentor", "Data e horário", "Observações", "Revisão"];

export function BookingFlow({ mentors, tz, onboarding = false }: { mentors: Mentor[]; tz: string; onboarding?: boolean }) {
  // Onboarding é sempre a 1ª chamada: some da lista para quem já fez ou já marcou uma.
  const topics = onboarding ? TOPICS : TOPICS.filter((t) => t !== "Onboarding");
  const [step, setStep] = useState(0);
  const [mentor, setMentor] = useState<Mentor | null>(null);
  const [days, setDays] = useState<Day[] | null>(null);
  const [callNumber, setCallNumber] = useState<number | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<Day["slots"][number] | null>(null);
  const [topic, setTopic] = useState(topics[0]!);
  const [agenda, setAgenda] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", { timeZone: tz, ...o }).format(new Date(iso));
  const dayLabel = (d: string) => { const v = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "short", day: "2-digit", month: "short" }).format(new Date(`${d}T12:00:00Z`)); return v.charAt(0).toUpperCase() + v.slice(1); };

  const pickMentor = (m: Mentor) => {
    setMentor(m); setDays(null); setDay(null); setSlot(null); setError(null); setStep(1);
    start(async () => {
      const r = await availabilityAction(m.id);
      if (!r.ok) { setError(r.error); setDays([]); return; }
      setDays(r.days); setCallNumber(r.callNumber); setDay(r.days[0]?.date ?? null);
    });
  };

  const confirm = () => start(async () => {
    setError(null);
    const r = await bookCallAction({ mentorId: mentor!.id, startsAt: slot!.startsAt, endsAt: slot!.endsAt, agenda, topic });
    if (r.ok) { toast.success("Mentoria agendada."); router.push("/app/mentorias"); router.refresh(); }
    else { setError(r.error); if (r.error.includes("disponível") || r.error.includes("reservado")) { setStep(1); pickMentor(mentor!); } }
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
      <ol className="flex gap-2 overflow-x-auto lg:flex-col">
        {STEPS.map((s, i) => (
          <li key={s} className={cn("flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px]", i === step ? "bg-surface font-semibold text-fg" : i < step ? "text-fg-2" : "text-fg-3")}>
            <span className={cn("flex h-7 w-7 items-center justify-center rounded-full text-[12px] font-semibold num", i < step ? "bg-ok text-bg" : i === step ? "bg-gold text-on-gold" : "border border-line")}>{i < step ? <Check size={13} strokeWidth={3} /> : i + 1}</span>{s}
          </li>
        ))}
      </ol>

      <div className="min-w-0">
        {error && <div role="alert" className="mb-4 flex gap-2 rounded-2xl border border-bad/30 bg-bad-ghost px-4 py-3 text-[13px] text-[#e8a0a0]"><CircleAlert size={16} className="mt-px shrink-0" />{error}</div>}

        {step === 0 && (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {mentors.map((m) => (
              <button key={m.id} onClick={() => pickMentor(m)} className="group rounded-2xl border border-line bg-surface p-5 text-left transition-[border-color,transform] hover:-translate-y-0.5 hover:border-gold/50">
                <div className="flex items-center gap-3"><Avatar name={m.name} src={m.avatarUrl} size={52} /><div className="min-w-0"><div className="truncate text-[15px] font-semibold">{m.name}</div>{m.headline && <div className="truncate text-[12px] text-fg-3">{m.headline}</div>}</div></div>
                {m.meetingLocation && <div className="mt-4 flex flex-wrap gap-3 text-[12px] text-fg-3"><span className="flex items-center gap-1"><MapPin size={13} />{m.meetingLocation}</span></div>}
              </button>
            ))}
          </div>
        )}

        {step === 1 && mentor && (
          <Card className="p-6">
            <div className="mb-5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3"><Avatar name={mentor.name} src={mentor.avatarUrl} size={44} /><div><div className="text-[15px] font-semibold">{mentor.name}</div><div className="text-[12px] text-fg-3">{mentor.meetingLocation ?? "online"}{callNumber ? ` · sua ${callNumber}ª chamada` : ""}</div></div></div>
              <Button variant="ghost" size="sm" onClick={() => setStep(0)}><ArrowLeft size={14} /> Trocar</Button>
            </div>
            {days === null || pending ? (
              <div className="space-y-3"><div className="skeleton h-14" /><div className="skeleton h-28" /></div>
            ) : days.length === 0 ? (
              <div className="py-10 text-center"><p className="text-[14px] text-fg-2">Nenhum horário disponível para você com este mentor nas próximas semanas.</p>
                <p className="mx-auto mt-2 max-w-md text-[12.5px] text-fg-3">Pode ser agenda cheia, o limite do seu plano já atingido ou o seu acesso ao agendamento ainda não liberado pela equipe. Tente outro mentor ou fale com a equipe.</p></div>
            ) : (
              <>
                <div className="flex gap-2 overflow-x-auto pb-2">
                  {days.map((d) => (
                    <button key={d.date} onClick={() => { setDay(d.date); setSlot(null); }}
                      className={cn("flex shrink-0 flex-col items-center rounded-2xl border px-4 py-3 transition-colors", day === d.date ? "border-gold bg-gold text-on-gold" : "border-line bg-bg-2 text-fg-2 hover:border-[#3d3632]")}>
                      <span className="text-[12px] font-medium">{dayLabel(d.date)}</span>
                      <span className={cn("mt-0.5 text-[11px]", day === d.date ? "text-on-gold/70" : "text-fg-3")}>{d.slots.length} horário(s)</span>
                    </button>
                  ))}
                </div>
                <div className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {days.find((d) => d.date === day)?.slots.map((s) => (
                    <button key={s.startsAt} onClick={() => setSlot(s)}
                      className={cn("h-11 rounded-xl border text-[14px] font-medium num transition-colors", slot?.startsAt === s.startsAt ? "border-gold bg-gold-ghost text-gold-light" : "border-line text-fg-2 hover:border-[#3d3632] hover:text-fg")}>
                      {fmt(s.startsAt, { hour: "2-digit", minute: "2-digit" })}
                    </button>
                  ))}
                </div>
                <p className="mt-4 text-[12px] text-fg-3">Horários no seu fuso ({tz}). Já consideram o limite do seu plano e a sua etapa de chamadas.</p>
                <div className="mt-6 flex justify-end"><Button variant="primary" disabled={!slot} onClick={() => setStep(2)}>Continuar <ArrowRight size={15} /></Button></div>
              </>
            )}
          </Card>
        )}

        {step === 2 && (
          <Card className="space-y-5 p-6">
            <div><div className="mb-2 text-[13px] font-semibold text-fg-2">Tipo de chamada</div>
              <Select value={topic} onChange={(e) => setTopic(e.target.value)}>{topics.map((t) => <option key={t}>{t}</option>)}</Select></div>
            <div><div className="mb-2 text-[13px] font-semibold text-fg-2">Observações <span className="font-normal text-fg-3">(coloque algumas informações que vão ajudar o seu mentor)</span></div>
              <Textarea rows={6} value={agenda} maxLength={1500} onChange={(e) => setAgenda(e.target.value)} placeholder="Ex.: onde você está travado, o que já testou, o que precisa decidir. Links da oferta, da página ou dos criativos ajudam o mentor a chegar preparado." />
              <div className="mt-1.5 text-right text-[11.5px] text-fg-3 num">{agenda.length}/1500</div></div>
            <p className="text-[12px] text-fg-3">Anexos chegam com a Biblioteca de documentos (fase 3) — por enquanto, cole os links nas observações.</p>
            <div className="flex justify-between"><Button variant="ghost" onClick={() => setStep(1)}><ArrowLeft size={14} /> Voltar</Button><Button variant="primary" onClick={() => setStep(3)}>Revisar <ArrowRight size={15} /></Button></div>
          </Card>
        )}

        {step === 3 && mentor && slot && (
          <Card className="p-6">
            <div className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2">
              {[["Mentor", mentor.name], ["Quando", ((v: string) => v.charAt(0).toUpperCase() + v.slice(1))(fmt(slot.startsAt, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }))], ["Tipo", topic]].map(([k, v]) => (
                <div key={k} className="bg-surface px-5 py-4"><div className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-fg-3">{k}</div><div className="mt-1 text-[14px]">{v}</div></div>
              ))}
            </div>
            {agenda.trim() && <div className="mt-4 rounded-2xl border border-line bg-bg-2 px-5 py-4"><div className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-fg-3">Observações</div><p className="mt-1 whitespace-pre-wrap text-[13.5px] text-fg-2">{agenda}</p></div>}
            <p className="mt-4 flex items-center gap-2 text-[12px] text-fg-3"><Video size={14} /> Ao confirmar, a chamada é registrada no sistema de mentorias, entra na sua rotina e o mentor recebe suas observações.</p>
            <div className="mt-6 flex justify-between"><Button variant="ghost" onClick={() => setStep(2)}><ArrowLeft size={14} /> Voltar</Button>
              <Button variant="primary" size="lg" disabled={pending} onClick={confirm}>{pending && <Loader2 size={16} className="animate-spin" />} Confirmar agendamento</Button></div>
          </Card>
        )}
      </div>
    </div>
  );
}
