import { Badge } from "@/components/ui/primitives";
import type { MenteeCallRow } from "@/lib/admin/mentoria-overview";

export const SITUACAO: Record<MenteeCallRow["situacao"], { label: string; tone?: "ok" | "gold" | "bad" }> = {
  ativo: { label: "Plano ativo", tone: "ok" },
  prazo: { label: "Plano vencido", tone: "bad" },
  chamadas: { label: "Chamadas esgotadas", tone: "bad" },
  sem_plano: { label: "Sem plano", tone: "gold" },
  pendente: { label: "Aguardando aprovação", tone: "gold" },
  recusado: { label: "Recusado", tone: "bad" },
};

export function SituacaoBadge({ s }: { s: MenteeCallRow["situacao"] }) {
  return <Badge tone={SITUACAO[s].tone}>{SITUACAO[s].label}</Badge>;
}

const d = (x: string | null) => (x ? new Date(x.length === 10 ? `${x}T12:00:00` : x).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" }) : null);
const dh = (x: string | null) => (x ? new Date(x).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : null);

export function fmtDate(x: string | null) { return d(x); }
export function fmtDateHour(x: string | null) { return dh(x); }

/** Barra feitas/agendadas/restantes do plano. */
export function CallsBar({ r }: { r: MenteeCallRow }) {
  const feitas = r.done + r.noShow;
  if (r.total == null) return <span className="num text-fg-2">{feitas} feitas</span>;
  const pct = (n: number) => `${Math.min(100, (n / Math.max(1, r.total!)) * 100)}%`;
  return (
    <div className="min-w-[120px]">
      <div className="flex items-baseline justify-between text-[12.5px]"><span className="num text-fg">{feitas}<span className="text-fg-3">/{r.total}</span></span>{r.booked > 0 && <span className="text-[11.5px] text-gold-light num">+{r.booked} agend.</span>}</div>
      <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-line">
        <div className="h-full bg-ok" style={{ width: pct(r.done) }} />
        <div className="h-full bg-bad" style={{ width: pct(r.noShow) }} />
        <div className="h-full bg-gold" style={{ width: pct(r.booked) }} />
      </div>
    </div>
  );
}
