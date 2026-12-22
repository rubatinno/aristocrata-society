import { requireAdmin } from "@/lib/auth/session";
import { controle } from "@/lib/mentorias/gestao";
import { ActionButton, ActionForm } from "@/components/admin/action-form";
import { Badge, Button, Card, EmptyState, Input, PageHeader, buttonClass } from "@/components/ui/primitives";
import { apagarDiscord, apagarPagamento, definirValor, novaDiscordDe, novoPagamento, removerDaEquipe } from "@/app/admin/paridade-actions";

export const metadata = { title: "Controle" };
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (d: string) => d.slice(0, 10).split("-").reverse().join("/");

export default async function ControlPage() {
  const admin = await requireAdmin();
  const mentors = await controle();
  const today = new Date().toISOString().slice(0, 10);
  const report = (id: string, before: string, after?: string) => `/relatorio/controle/${id}?before=${before}${after ? `&after=${after}` : ""}`;
  return (
    <>
      <PageHeader title="Controle" description="Valor por chamada de cada mentor e pagamentos feitos. O sistema conta as chamadas concluídas (individuais e Discord) ainda não pagas." />
      {!mentors.length && <Card><EmptyState title="Nenhum mentor no controle" /></Card>}
      <div className="space-y-4">
        {mentors.map((m) => (
          <Card key={m.id} className="space-y-4 p-5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1"><div className="text-[14.5px] font-semibold">{m.name}</div><div className="text-[12px] text-fg-3">{m.last ? `Pago até ${br(m.last)}` : "Nenhum pagamento registrado ainda"}</div></div>
              <ActionForm action={definirValor} className="flex gap-2">
                <input type="hidden" name="id" value={m.id} />
                <Input name="rate" type="number" step="0.01" min={0} defaultValue={m.rate ?? ""} placeholder="R$ por call" aria-label="Valor por chamada" className="h-8 w-32" />
                <Button type="submit" size="sm">Salvar valor</Button>
              </ActionForm>
              {m.id !== admin.id && <ActionButton action={removerDaEquipe} fields={{ id: m.id }} variant="ghost" label="Remover mentor" confirm={`Remover ${m.name} da equipe? Isso também apaga o histórico de mentorias.`} />}
            </div>
            <div className="flex flex-wrap items-center gap-3 border-t border-line-soft pt-3 text-[13px]">
              <span><b className="num">{m.calls}</b> chamada(s) não paga(s) ({m.calls - m.discordCalls} individuais + {m.discordCalls} Discord)</span>
              {m.owed != null ? <Badge tone={m.owed > 0 ? "bad" : "ok"}>{m.owed > 0 ? `Deve ${brl(m.owed)}` : "Em dia"}</Badge> : m.calls > 0 && <span className="text-fg-3">Defina o valor por chamada para calcular</span>}
              <a href={report(m.id, today, m.last || undefined)} target="_blank" rel="noreferrer" className={buttonClass("outline", "sm")}>Exportar PDF</a>
            </div>
            <details className="text-[13px]">
              <summary className="cursor-pointer text-fg-3">Ver chamadas não pagas</summary>
              <ul className="mt-2 space-y-1">{m.unpaid.map((e) => <li key={e.id}><span className="num text-fg-3">{br(e.date)}</span> {e.who}{e.quantity > 1 ? ` · ${e.quantity} chamadas` : ""}{e.email && <span className="text-fg-3"> · {e.email}</span>}</li>)}</ul>
            </details>
            <ActionForm action={novoPagamento} reset className="flex flex-wrap items-end gap-2 text-[12px]">
              <input type="hidden" name="id" value={m.id} />
              <label>Valor pago<Input name="amount" inputMode="decimal" placeholder="0,00" required className="h-8 w-32" /></label>
              <label>Pago até<Input name="paid_through" type="date" defaultValue={today} required className="h-8 w-40" /></label>
              <label>Observação<Input name="notes" className="h-8 w-56" /></label>
              <Button type="submit" size="sm" variant="primary">Registrar pagamento</Button>
            </ActionForm>
            <ActionForm action={novaDiscordDe} reset className="flex flex-wrap items-end gap-2 text-[12px]">
              <input type="hidden" name="id" value={m.id} />
              <label>Data<Input name="date" type="date" defaultValue={today} required className="h-8 w-40" /></label>
              <label>Quantidade<Input name="quantity" type="number" min={1} defaultValue={1} className="h-8 w-24" /></label>
              <label>Observação<Input name="notes" className="h-8 w-56" /></label>
              <Button type="submit" size="sm">Registrar chamada Discord</Button>
            </ActionForm>
            <details className="text-[13px]">
              <summary className="cursor-pointer text-fg-3">Pagamentos ({m.payments.length})</summary>
              <ul className="mt-2 space-y-1.5">{m.payments.map((p, i) => (
                <li key={p.id} className="flex flex-wrap items-center gap-2"><span className="flex-1"><b>{brl(p.amount)}</b> · pago até {br(p.paid_through)}{p.notes ? ` · ${p.notes}` : ""}</span>
                  <a href={report(m.id, p.paid_through, m.payments[i + 1]?.paid_through)} target="_blank" rel="noreferrer" className={buttonClass("ghost", "sm")}>PDF</a>
                  <ActionButton action={apagarPagamento} fields={{ id: p.id }} variant="ghost" label="Remover" confirm="Remover este pagamento?" /></li>
              ))}</ul>
            </details>
            <details className="text-[13px]">
              <summary className="cursor-pointer text-fg-3">Chamadas Discord ({m.discord.length})</summary>
              <ul className="mt-2 space-y-1.5">{m.discord.map((c) => (
                <li key={c.id} className="flex items-center gap-2"><span className="flex-1">{br(c.call_date)}{c.quantity > 1 ? ` · ${c.quantity} chamadas` : ""}{!c.completed && <span className="text-bad"> · não realizada</span>}{c.notes ? ` · ${c.notes}` : ""}</span>
                  <ActionButton action={apagarDiscord} fields={{ id: c.id }} variant="ghost" label="Remover" confirm="Remover esta chamada?" /></li>
              ))}</ul>
            </details>
          </Card>
        ))}
      </div>
    </>
  );
}
