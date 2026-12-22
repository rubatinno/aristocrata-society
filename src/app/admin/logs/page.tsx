import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { Card, EmptyState, PageHeader, buttonClass } from "@/components/ui/primitives";

export const metadata = { title: "Logs" };

export default async function LogsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const admin = await requireAdmin();
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const logs = await asUser(admin.id, (tx) => tx.q<{ id: number; action: string; entity: string; entity_id: string | null; data: object; created_at: Date; actor: string | null }>(
    `select a.id, a.action, a.entity, a.entity_id, a.data, a.created_at, p.full_name as actor from audit_logs a left join profiles p on p.id = a.actor_id
      order by a.created_at desc limit 51 offset $1`, [(page - 1) * 50]));
  return (
    <>
      <PageHeader title="Logs administrativos" description="Registro imutável das ações sensíveis: cadastros, convites, papéis, catálogo, cronogramas, agendamentos." />
      <Card className="overflow-hidden">
        {logs.length === 0 ? <EmptyState title="Nenhum registro" /> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-[12.5px]">
            <thead><tr className="border-b border-line text-[11px] uppercase tracking-[0.08em] text-fg-3"><th className="px-6 py-3 font-semibold">Quando</th><th className="px-3 py-3 font-semibold">Quem</th><th className="px-3 py-3 font-semibold">Ação</th><th className="px-3 py-3 font-semibold">Dados</th></tr></thead>
            <tbody className="divide-y divide-line-soft">{logs.slice(0, 50).map((l) => (
              <tr key={l.id}><td className="whitespace-nowrap px-6 py-2.5 text-fg-3 num">{new Date(l.created_at).toLocaleString("pt-BR")}</td><td className="px-3 py-2.5 text-fg-2">{l.actor ?? "sistema"}</td>
                <td className="px-3 py-2.5 font-mono text-gold-light">{l.action}</td><td className="max-w-[420px] truncate px-3 py-2.5 font-mono text-[11.5px] text-fg-3">{JSON.stringify(l.data) === "{}" ? l.entity : JSON.stringify(l.data)}</td></tr>
            ))}</tbody></table></div>
        )}
      </Card>
      <div className="mt-4 flex justify-end gap-2">
        {page > 1 && <Link href={`/admin/logs?page=${page - 1}`} className={buttonClass("outline", "sm")}>Mais recentes</Link>}
        {logs.length > 50 && <Link href={`/admin/logs?page=${page + 1}`} className={buttonClass("outline", "sm")}>Mais antigos</Link>}
      </div>
    </>
  );
}
