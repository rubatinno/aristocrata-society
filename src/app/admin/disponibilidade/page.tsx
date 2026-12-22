import Link from "next/link";
import { Clock } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { AvailabilityStudio } from "@/components/admin/availability-studio";
import { GoogleCalendarCard } from "@/components/admin/google-calendar-card";
import { googleConnection } from "@/lib/google/connection";
import { listTeam, mentorAvailability } from "@/lib/mentorias/equipe";
import { cn } from "@/lib/utils";

export const metadata = { title: "Disponibilidade" };

export default async function AvailabilityPage({ searchParams }: { searchParams: Promise<{ mentor?: string }> }) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const team = await listTeam();
  const target = staff.isAdmin && sp.mentor && team.some((m) => m.id === sp.mentor) ? sp.mentor : team.some((m) => m.id === staff.id) ? staff.id : staff.isAdmin ? team[0]?.id : undefined;
  const data = target ? await mentorAvailability(target) : null;
  // Cada mentor conecta só a própria agenda.
  const google = data && target === staff.id ? await googleConnection(staff.id) : null;
  return (
    <>
      <PageHeader title="Disponibilidade" description="Horários em que os mentorados podem agendar. Mudou aqui, muda na hora para quem está escolhendo horário." />
      {staff.isAdmin && team.length > 1 && (
        <div className="mb-5 flex flex-wrap gap-1.5">
          {team.map((m) => <Link key={m.id} href={`/admin/disponibilidade?mentor=${m.id}`} className={cn("flex h-8 items-center rounded-full border px-3 text-[12.5px]", m.id === target ? "border-gold bg-gold text-on-gold" : "border-line text-fg-2 hover:text-fg")}>{m.full_name}</Link>)}
        </div>
      )}
      {google && <GoogleCalendarCard connected={google.connected} connectedEmail={google.email} />}
      {data ? <AvailabilityStudio key={target} mentorId={target!} settings={data.settings} rules={data.rules} dates={data.dates} />
        : <Card><EmptyState icon={<Clock size={20} />} title="Você ainda não tem agenda de mentor" description="Peça a um admin para liberar seu acesso como mentor." /></Card>}
    </>
  );
}
