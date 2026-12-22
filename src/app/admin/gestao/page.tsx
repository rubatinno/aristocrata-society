import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { insights, type Insight } from "@/lib/mentorias/gestao";
import { Badge, Button, Card, EmptyState, Input, PageHeader, buttonClass } from "@/components/ui/primitives";
import { addDays, cn, localDate } from "@/lib/utils";

export const metadata = { title: "Gestão" };

// Mesmos cortes do agendamento: frequente até 10 dias, inativo depois de 21.
const frequente = (m: Insight) => m.days !== null && (m.upcoming || m.days <= 10);
const inativo = (m: Insight) => !m.upcoming && (m.days === null || m.days > 21);
const FILTERS: [string, string, (m: Insight) => boolean][] = [
  ["", "Total", () => true], ["ativos", "Ativos", (m) => !m.expired], ["vencidos", "Vencidos", (m) => m.expired],
  ["frequentes", "Frequentes", frequente], ["inativos", "Inativos", inativo], ["pendentes", "Pendentes de confirmação", (m) => m.pending > 0],
];
const dia = (iso: string) => localDate("America/Sao_Paulo", new Date(iso));

export default async function ManagementPage({ searchParams }: { searchParams: Promise<{ q?: string; f?: string; dias?: string; de?: string; ate?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const all = await insights();
  const q = (sp.q ?? "").toLowerCase(), min = Number(sp.dias) || 0;
  const match = FILTERS.find(([k]) => k === (sp.f ?? ""))?.[2] ?? (() => true);
  const list = all.filter((m) => match(m) && (!q || `${m.name} ${m.email}`.toLowerCase().includes(q)) && (!min || (m.days ?? 1e9) >= min)
    && (!(sp.de || sp.ate) || (m.last != null && (!sp.de || dia(m.last) >= sp.de) && (!sp.ate || dia(m.last) <= sp.ate))));
  const today = localDate("America/Sao_Paulo");
  const sunday = addDays(today, -new Date(`${today}T12:00:00Z`).getUTCDay());
  const label = (m: Insight) => !m.last ? "Nunca marcou" : m.upcoming ? `Agendada · ${dia(m.last).split("-").reverse().join("/")}`
    : `${m.days === 0 ? "Hoje" : `Há ${m.days} dia(s)`}${m.lastPending ? " · aguardando confirmação" : ""}`;
  return (
    <>
      <PageHeader title="Gestão" description="Engajamento dos mentorados: quem está ativo, quem venceu e quem parou de marcar chamadas." />
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {FILTERS.map(([k, l, fn]) => (
          <Link key={k} href={`/admin/gestao${k ? `?f=${k}` : ""}`}><Card className={cn("p-4", (sp.f ?? "") === k && "border-gold")}><div className="text-[24px] font-semibold num">{all.filter(fn).length}</div><div className="text-[12px] text-fg-3">{l}</div></Card></Link>
        ))}
      </div>
      <form className="mb-4 flex flex-wrap items-center gap-2">
        {sp.f && <input type="hidden" name="f" value={sp.f} />}
        <Input name="q" defaultValue={sp.q} placeholder="Buscar por nome ou e-mail" className="max-w-xs" />
        <Input name="dias" type="number" min={0} defaultValue={sp.dias} placeholder="Sem marcar há X+ dias" className="w-48" />
        <span className="text-[12.5px] text-fg-3">Última chamada</span>
        <Input name="de" type="date" defaultValue={sp.de} className="w-40" aria-label="De" />
        <Input name="ate" type="date" defaultValue={sp.ate} className="w-40" aria-label="Até" />
        <Button type="submit">Filtrar</Button>
        <Link href={`/admin/gestao?de=${sunday}&ate=${addDays(sunday, 6)}`} className={buttonClass("outline", "sm")}>Esta semana</Link>
        <Link href={`/admin/gestao?de=${addDays(sunday, -7)}&ate=${addDays(sunday, -1)}`} className={buttonClass("outline", "sm")}>Semana passada</Link>
      </form>
      <Card>
        {!list.length ? <EmptyState title="Nada encontrado" /> : (
          <ul className="divide-y divide-line-soft">
            {list.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-4 px-5 py-3.5">
                <Link href={`/admin/membros/${m.id}`} className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[13.5px] font-medium">{m.name}<Badge tone={m.expired ? "bad" : "ok"}>{m.expired ? "Vencido" : "Ativo"}</Badge>{frequente(m) && <Badge tone="gold">Frequente</Badge>}{inativo(m) && <Badge>Inativo</Badge>}{m.pending > 0 && <Badge tone="gold">Pendente ({m.pending})</Badge>}</div>
                  <div className="text-[12px] text-fg-3">{m.email}{m.plan ? ` · ${m.plan}` : ""}{m.mentor ? ` · com ${m.mentor}` : ""}</div>
                </Link>
                <span className="text-[12.5px] num">{m.done}{m.total ? ` / ${m.total}` : ""} chamadas</span>
                {m.attendance != null && <span className="text-[12.5px] num">{m.attendance}% presença</span>}
                <span className="w-52 text-right text-[12.5px] text-fg-2">{label(m)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
