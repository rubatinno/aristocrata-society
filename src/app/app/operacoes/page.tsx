import { Briefcase } from "lucide-react";
import { requireStudent } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { NewRecordButton, RecordCards, type RecordRow } from "@/components/workspace/record-board";
import { brl } from "@/lib/workspace/modules";

export const metadata = { title: "Minhas ofertas" };

export default async function OffersPage() {
  const user = await requireStudent();
  const rows = await asUser(user.id, (tx) => tx.q<RecordRow>(
    `select id, name, status, price_cents, product_type, niche, page_url, creatives_url, notes from student_offers where student_id = $1
      order by case status when 'active' then 0 when 'validating' then 1 when 'idea' then 2 when 'paused' then 3 else 4 end, updated_at desc`, [user.id]));
  const active = rows.filter((r) => r.status === "active").length;
  const testing = rows.filter((r) => r.status === "validating").length;
  const avg = rows.filter((r) => r.price_cents != null);
  return (
    <>
      <PageHeader title="Minhas ofertas" description="Cada oferta que você está estudando, validando ou rodando. Seu mentor vê o mesmo quadro." actions={<NewRecordButton moduleKey="offers" />} />
      {rows.length > 0 && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          {[["Ativas", active], ["Em validação", testing], ["Ticket médio", avg.length ? brl(Math.round(avg.reduce((a, r) => a + Number(r.price_cents), 0) / avg.length)) : "—"]].map(([l, v]) => (
            <div key={l as string} className="rounded-2xl border border-line bg-surface p-5"><div className="text-[26px] font-semibold num">{v}</div><div className="mt-1 text-[13px] text-fg-3">{l}</div></div>
          ))}
        </div>
      )}
      {rows.length ? <RecordCards moduleKey="offers" records={rows} /> : (
        <Card><EmptyState icon={<Briefcase size={20} />} title="Nenhuma oferta ainda" description="Registre a primeira oferta que você minerou ou quer validar. Dá pra começar só com o nome e ir completando." action={<NewRecordButton moduleKey="offers" />} /></Card>
      )}
    </>
  );
}
