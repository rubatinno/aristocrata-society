import { requireMentor } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/primitives";
import { LiveManager } from "@/components/live/live-manager";
import { listLives } from "@/lib/live";

export const metadata = { title: "Society" };

export default async function SocietyPage() {
  await requireMentor();
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
  return (
    <>
      <PageHeader title="Society" description="Cadastre o link do nosso encontro e o horário. Os mentorados veem o cronômetro no dia e o banner “Estamos ao vivo” quando começa." />
      <LiveManager lives={await listLives()} today={today} />
    </>
  );
}
