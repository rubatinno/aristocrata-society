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
      <PageHeader title="Society" description="Cadastre o link do nosso encontro e o horário. Os mentorados veem o cronômetro no dia e o banner “Estamos ao vivo” quando começa. Cada chamada cadastrada aqui já conta como chamada em grupo realizada no controle de pagamento do mentor (no valor por chamada dele)." />
      <LiveManager lives={await listLives()} today={today} />
    </>
  );
}
