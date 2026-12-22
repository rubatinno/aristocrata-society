import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { chamadasDoDia, mentores } from "@/lib/mentorias/gestao";
import { BookingActions } from "@/components/admin/mentorias-ui";
import { Badge, Button, Card, EmptyState, Input, PageHeader, Select, buttonClass } from "@/components/ui/primitives";
import { STATUS_LABEL } from "@/lib/scheduler/client";
import { addDays, localDate } from "@/lib/utils";

export const metadata = { title: "Chamadas gerais" };

export default async function AllCallsPage({ searchParams }: { searchParams: Promise<{ data?: string; mentor?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const tz = admin.timezone || "America/Sao_Paulo";
  const today = localDate(tz);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.data ?? "") ? sp.data! : today;
  const [all, team] = await Promise.all([chamadasDoDia(day, tz), mentores()]);
  const list = all.filter((b) => !sp.mentor || b.mentor_id === sp.mentor);
  const active = list.filter((b) => b.status !== "cancelada");
  const count = (id: string) => all.filter((b) => b.mentor_id === id && b.status !== "cancelada").length;
  const hora = (iso: string) => new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(iso));
  const link = (d: string) => `/admin/chamadas?data=${d}${sp.mentor ? `&mentor=${sp.mentor}` : ""}`;
  return (
    <>
      <PageHeader title="Chamadas gerais" description={`Todas as chamadas do dia, de todos os mentores. Horários no fuso ${tz}.`} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={link(addDays(day, -1))} className={buttonClass("outline", "sm")}>Anterior</Link>
        <Link href={link(today)} className={buttonClass("outline", "sm")}>Hoje</Link>
        <Link href={link(addDays(day, 1))} className={buttonClass("outline", "sm")}>Próximo</Link>
        <form className="flex flex-wrap gap-2">
          <Input name="data" type="date" defaultValue={day} className="w-44" />
          <Select name="mentor" defaultValue={sp.mentor ?? ""} className="w-64" aria-label="Mentor">
            <option value="">Todos os mentores · {all.filter((b) => b.status !== "cancelada").length}</option>
            {team.map((m) => <option key={m.id} value={m.id}>{m.full_name} · {count(m.id)}</option>)}
          </Select>
          <Button type="submit">Ver</Button>
        </form>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[["Marcadas", active.length], ["A realizar", active.filter((b) => b.status === "confirmada" && new Date(b.starts_at) >= new Date()).length], ["Realizadas", active.filter((b) => b.status === "concluida").length], ["Não compareceu", active.filter((b) => b.status === "no_show").length]].map(([l, v]) => (
          <Card key={l} className="px-4 py-3"><div className="text-[12px] text-fg-3">{l}</div><div className="text-[24px] font-semibold num">{v}</div></Card>
        ))}
      </div>
      <Card>
        {!list.length ? <EmptyState title="Nenhuma chamada nesse dia" /> : (
          <ul className="divide-y divide-line-soft">
            {[...active, ...list.filter((b) => b.status === "cancelada")].map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <span className="w-24 text-[13px] font-medium num">{hora(b.starts_at)}–{hora(b.ends_at)}</span>
                <span className="min-w-0 flex-1 text-[13.5px]">{b.mentee_name} <span className="text-fg-3">· com {b.mentor_name} · {b.mentee_email}{b.notes ? ` · ${b.notes}` : ""}</span></span>
                <Badge tone={b.status === "confirmada" ? "gold" : b.status === "concluida" ? "ok" : b.status === "no_show" ? "bad" : "neutral"}>{b.status === "confirmada" && new Date(b.starts_at) < new Date() ? "Aguardando resolução" : STATUS_LABEL[b.status]}</Badge>
                <BookingActions id={b.id} status={b.status} startsAt={b.starts_at} mentorId={b.mentor_id} mentors={team} isAdmin />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
