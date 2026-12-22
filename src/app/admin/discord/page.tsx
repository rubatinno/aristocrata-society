import { requireMentor } from "@/lib/auth/session";
import { discordDe } from "@/lib/mentorias/gestao";
import { isMentor } from "@/lib/mentorias/equipe";
import { ActionButton, ActionForm } from "@/components/admin/action-form";
import { Button, Card, EmptyState, Input, PageHeader, buttonClass } from "@/components/ui/primitives";
import { apagarDiscord, marcarDiscord, novaDiscord } from "@/app/admin/paridade-actions";

export const metadata = { title: "Discord" };

export default async function DiscordPage() {
  const staff = await requireMentor();
  const mentor = await isMentor(staff.id);
  const calls = mentor ? await discordDe(staff.id) : [];
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageHeader title="Discord" description="Registre as chamadas em grupo: data e se aconteceu. Contam junto com as individuais no fechamento em Controle."
        actions={<a href="https://discord.gg/guzFgznCPD" target="_blank" rel="noreferrer" className={buttonClass("outline", "sm")}>Discord oficial</a>} />
      {!mentor ? <Card><EmptyState title="Você ainda não é mentor" /></Card> : (
        <div className="max-w-2xl space-y-4">
          <Card className="p-5">
            <ActionForm action={novaDiscord} reset className="flex flex-wrap items-end gap-3 text-[12px]">
              <label>Data<Input name="date" type="date" defaultValue={today} required className="w-44" /></label>
              <label>Observação<Input name="notes" className="w-64" /></label>
              <label className="flex h-10 items-center gap-1.5"><input type="checkbox" name="completed" defaultChecked /> Aconteceu</label>
              <Button type="submit" variant="primary">Registrar</Button>
            </ActionForm>
          </Card>
          <Card>
            {!calls.length ? <EmptyState title="Nenhuma chamada registrada" /> : (
              <ul className="divide-y divide-line-soft">{calls.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13px]">
                  <span className="flex-1">{c.call_date.split("-").reverse().join("/")}{c.quantity > 1 ? ` · ${c.quantity} chamadas` : ""}{c.notes ? ` · ${c.notes}` : ""}{!c.completed && <span className="text-bad"> · não realizada</span>}</span>
                  <ActionButton action={marcarDiscord} fields={{ id: c.id, on: c.completed ? "0" : "1" }} variant="ghost" label={c.completed ? "Marcar não realizada" : "Marcar realizada"} />
                  <ActionButton action={apagarDiscord} fields={{ id: c.id }} variant="ghost" label="Remover" confirm="Remover esta chamada?" />
                </li>
              ))}</ul>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
