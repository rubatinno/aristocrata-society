import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { chamadasFinanceiro, mentores } from "@/lib/mentorias/gestao";
import { BookingActions } from "@/components/admin/mentorias-ui";
import { Badge, Button, Card, EmptyState, Input, PageHeader, Select, buttonClass } from "@/components/ui/primitives";
import { STATUS_LABEL } from "@/lib/scheduler/client";
import { addDays, cn, localDate } from "@/lib/utils";

export const metadata = { title: "Financeiro" };
const day = (v?: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? "") ? v! : "");

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ q?: string; de?: string; ate?: string; status?: string; mentor?: string; page?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const f = { busca: (sp.q ?? "").slice(0, 100), de: day(sp.de), ate: day(sp.ate), status: sp.status && sp.status in STATUS_LABEL ? sp.status : "" };
  const [all, team] = await Promise.all([chamadasFinanceiro(f), mentores()]);
  const list = all.filter((b) => !sp.mentor || b.mentor_id === sp.mentor);
  const page = Math.max(1, Number(sp.page) || 1), pages = Math.max(1, Math.ceil(list.length / 100));
  const today = localDate("America/Sao_Paulo");
  const sunday = addDays(today, -new Date(`${today}T12:00:00Z`).getUTCDay());
  const url = (patch: Record<string, string>) => `/admin/financeiro?${new URLSearchParams(Object.entries({ q: f.busca, de: f.de, ate: f.ate, status: f.status, mentor: sp.mentor ?? "", ...patch }).filter(([, v]) => v))}`;
  return (
    <>
      <PageHeader title="Financeiro" description="Quantas chamadas cada mentor realizou, com a agenda completa da equipe." />
      <form className="mb-3 flex flex-wrap gap-2">
        <Input name="q" defaultValue={f.busca} placeholder="Buscar por mentorado" className="max-w-xs" />
        <Input name="de" type="date" defaultValue={f.de} className="w-40" aria-label="De" />
        <Input name="ate" type="date" defaultValue={f.ate} className="w-40" aria-label="Até" />
        <Select name="status" defaultValue={f.status} className="w-44" aria-label="Status"><option value="">Todos os status</option>{Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
        <Select name="mentor" defaultValue={sp.mentor ?? ""} className="w-52" aria-label="Mentor"><option value="">Todos os mentores</option>{team.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}</Select>
        <Button type="submit">Filtrar</Button>
      </form>
      <div className="mb-5 flex gap-2">
        <Link href={url({ de: sunday, ate: addDays(sunday, 6), page: "" })} className={buttonClass("outline", "sm")}>Esta semana</Link>
        <Link href={url({ de: addDays(sunday, -7), ate: addDays(sunday, -1), page: "" })} className={buttonClass("outline", "sm")}>Semana passada</Link>
        <Link href="/admin/financeiro" className={buttonClass("ghost", "sm")}>Limpar</Link>
      </div>
      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        {team.map((m) => {
          const mine = all.filter((b) => b.mentor_id === m.id), n = (s: string) => mine.filter((b) => b.status === s).length;
          return (
            <Link key={m.id} href={url({ mentor: sp.mentor === m.id ? "" : m.id, page: "" })}>
              <Card className={cn("flex items-center justify-between gap-3 p-4", sp.mentor === m.id && "border-gold")}>
                <div><div className="text-[13.5px] font-medium">{m.full_name}</div><div className="text-[12px] text-fg-3">{mine.length} no total · {n("cancelada")} canceladas · {n("no_show")} ausências</div></div>
                <div className="flex gap-1.5"><Badge tone="gold">{n("confirmada")} confirmadas</Badge><Badge tone="ok">{n("concluida")} realizadas</Badge></div>
              </Card>
            </Link>
          );
        })}
      </div>
      <Card>
        <div className="border-b border-line-soft px-5 py-3 text-[13px] font-semibold">Agenda detalhada ({list.length})</div>
        {!list.length ? <EmptyState title="Nada encontrado" /> : (
          <ul className="divide-y divide-line-soft">
            {list.slice((page - 1) * 100, page * 100).map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className="w-36 text-[12.5px] num">{new Date(b.starts_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
                <span className="min-w-0 flex-1 text-[13px]">{b.mentee_name} <span className="text-fg-3">· com {b.mentor_name}</span></span>
                <Badge tone={b.status === "confirmada" ? "gold" : b.status === "concluida" ? "ok" : b.status === "no_show" ? "bad" : "neutral"}>{STATUS_LABEL[b.status]}</Badge>
                <BookingActions id={b.id} status={b.status} startsAt={b.starts_at} mentorId={b.mentor_id} mentors={team} isAdmin />
              </li>
            ))}
          </ul>
        )}
        {pages > 1 && <div className="flex items-center justify-between border-t border-line px-5 py-3 text-[12.5px] text-fg-3"><span>Página {page} de {pages}</span><span className="flex gap-2">{page > 1 && <Link href={url({ page: String(page - 1) })} className={buttonClass("outline", "sm")}>Anterior</Link>}{page < pages && <Link href={url({ page: String(page + 1) })} className={buttonClass("outline", "sm")}>Próxima</Link>}</span></div>}
      </Card>
    </>
  );
}
