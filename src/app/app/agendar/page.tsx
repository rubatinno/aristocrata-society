import { CalendarPlus, Lock } from "lucide-react";
import { menteeStanding, onboardingDisponivel } from "@/lib/mentorias/service";
import { requireStudent } from "@/lib/auth/session";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { BookingFlow } from "@/components/meetings/booking-flow";
import { listMentors, schedulerConfigured } from "@/lib/scheduler/client";

export const metadata = { title: "Agendar chamada" };

export default async function BookPage() {
  const user = await requireStudent();
  let mentors: Awaited<ReturnType<typeof listMentors>> = [];
  let error: string | null = null;
  // Plano encerrado (validade vencida ou todas as chamadas feitas): sem agendamento.
  const standing = await menteeStanding(user.email).catch(() => null);
  if (standing?.ended) {
    return (
      <>
        <PageHeader title="Agendar chamada" description="Horários reais dos mentores, com as regras do seu plano." />
        <Card><EmptyState icon={<Lock size={20} />} title="Sua mentoria chegou ao fim"
          description={<span className="whitespace-pre-line">{standing.ended.message.split("\n").slice(1).join("\n").trim()}</span>}
          action={<a href="https://delfrancco.com/whatsapp" target="_blank" rel="noopener noreferrer" className="inline-flex rounded-full bg-gold px-5 py-2.5 text-[13.5px] font-semibold text-[#14110a] hover:opacity-90">Renovar minha mentoria</a>} /></Card>
      </>
    );
  }
  const onboarding = await onboardingDisponivel(user.email).catch(() => false);
  if (!schedulerConfigured()) error = "Agendamento indisponível.";
  else {
    try { mentors = await listMentors(user.email); } catch (e) { error = (e as Error).message; }
  }
  return (
    <>
      <PageHeader title="Agendar chamada" description="Horários reais dos mentores, com as regras do seu plano." />
      {error ? <Card><EmptyState icon={<CalendarPlus size={20} />} title="Agendamento indisponível" description={error} /></Card>
        : mentors.length === 0 ? <Card><EmptyState icon={<CalendarPlus size={20} />} title="Nenhum mentor com agenda ativa" description="Assim que um mentor abrir horários, eles aparecem aqui." /></Card>
        : <BookingFlow mentors={mentors} tz={user.timezone} onboarding={onboarding} />}
    </>
  );
}
