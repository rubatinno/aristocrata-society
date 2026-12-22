import { Gem } from "lucide-react";
import { requireAdmin } from "@/lib/auth/session";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { PlanDialogButton } from "@/components/admin/mentorias-ui";
import { listPlans } from "@/lib/mentorias/equipe";

export const metadata = { title: "Planos de mentoria" };
const lim = (v: number | null, unit = "") => (v == null ? "Sem limite" : `${v}${unit}`);

export default async function PlansPage() {
  await requireAdmin();
  const plans = await listPlans();
  return (
    <>
      <PageHeader title="Planos de mentoria" description="As regras que o agendamento aplica: chamadas por semana e por mês, total e validade. Sem limite semanal, vale 1 por semana." actions={<PlanDialogButton />} />
      <Card className="overflow-x-auto">
        {plans.length ? (
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead><tr className="border-b border-line text-[11.5px] uppercase tracking-[0.08em] text-fg-3"><th className="px-6 py-3 font-semibold">Plano</th><th className="px-3 py-3 font-semibold">Por semana</th><th className="px-3 py-3 font-semibold">Por mês</th><th className="px-3 py-3 font-semibold">Total</th><th className="px-3 py-3 font-semibold">Validade</th><th className="px-3 py-3 font-semibold">Mentorados</th><th /></tr></thead>
            <tbody className="divide-y divide-line-soft">
              {plans.map((p) => (
                <tr key={p.id}>
                  <td className="px-6 py-3 font-medium">{p.name}</td>
                  <td className="px-3 py-3 num">{p.calls_per_week ?? "1 (padrão)"}</td>
                  <td className="px-3 py-3 num">{lim(p.calls_per_month)}</td>
                  <td className="px-3 py-3 num">{lim(p.total_calls)}</td>
                  <td className="px-3 py-3 num">{lim(p.duration_days, " dias")}</td>
                  <td className="px-3 py-3 num">{p.mentees}</td>
                  <td className="px-3 py-3 text-right"><PlanDialogButton plan={p} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <EmptyState icon={<Gem size={20} />} title="Nenhum plano ainda" description="Crie o primeiro plano para definir os limites de chamadas." />}
      </Card>
    </>
  );
}
