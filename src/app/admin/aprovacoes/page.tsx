import Link from "next/link";
import { requireMentor } from "@/lib/auth/session";
import { listarPessoas, type Pessoa } from "@/lib/mentorias/pessoas";
import { listPlans } from "@/lib/mentorias/equipe";
import { isOwner } from "@/lib/mentorias/dono";
import { ActionButton, ActionForm } from "@/components/admin/action-form";
import { Badge, Button, Card, EmptyState, Input, PageHeader, Select, buttonClass } from "@/components/ui/primitives";
import { aprovar, convidar, definirPlano, definirTermos, remover, reprovar, trocarCargo, verComo } from "@/app/admin/paridade-actions";

export const metadata = { title: "Aprovações" };

const ROLE = { mentee: "Mentorado", mentor: "Mentor", admin: "Admin" } as const;
const STATUS = { pending: "Pendente", approved: "Aprovado", rejected: "Reprovado" } as const;
const br = (d: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");

export default async function ApprovalsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; erro?: string }> }) {
  const staff = await requireMentor();
  const sp = await searchParams;
  const admin = staff.isAdmin;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const all = (await listarPessoas()).filter((p) => admin || (p.status !== "approved" && p.role !== "admin" && !isOwner(p)));
  const plans = admin ? await listPlans() : [];
  const status = sp.status ?? "pending";
  const vencido = (p: Pessoa) => p.status === "approved" && ((p.ends_at != null && p.ends_at < today) || (p.total_calls != null && p.used >= p.total_calls));
  const match: Record<string, (p: Pessoa) => boolean> = {
    all: () => true, pending: (p) => p.status === "pending", approved: (p) => p.status === "approved", rejected: (p) => p.status === "rejected",
    sem_conta: (p) => !p.user_id && !p.society_id, vencidos: vencido,
  };
  const tabs = admin ? [["pending", "Pendentes"], ["approved", "Aprovados"], ["rejected", "Reprovados"], ["sem_conta", "Convidados sem conta"], ["vencidos", "Vencidos"], ["all", "Todos"]] : [["pending", "Pendentes"], ["rejected", "Reprovados"]];
  const q = (sp.q ?? "").toLowerCase();
  const list = all.filter((p) => (match[status] ?? match.pending!)(p) && (!q || `${p.full_name} ${p.email} ${p.phone ?? ""}`.toLowerCase().includes(q)));

  return (
    <>
      <PageHeader title="Aprovações" description={admin ? "Escolha o cargo e aprove ou reprove. Cargo, situação, plano e prazos podem ser mudados depois." : "Aprove cadastros como mentorado ou mentor, ou reprove para bloquear. Plano, cargo de admin e quem já está aprovado ficam com os admins."} />
      {sp.erro && <Card className="mb-4 px-5 py-3 text-[13px] text-bad">{sp.erro.slice(0, 200)}</Card>}
      {admin && (
        <Card className="mb-5 p-5">
          <div className="mb-3 text-[14px] font-semibold">Convidar ou pré-aprovar</div>
          <ActionForm action={convidar} reset className="grid gap-3 md:grid-cols-[1fr_1fr_180px_auto]">
            <Input name="email" type="email" placeholder="pessoa@exemplo.com" required aria-label="E-mail" />
            <Input name="nome" placeholder="Nome (opcional)" aria-label="Nome" />
            <Select name="cargo" defaultValue="mentor" aria-label="Cargo"><option value="mentee">Mentorado</option><option value="mentor">Mentor</option><option value="admin">Admin</option></Select>
            <Button type="submit" variant="primary">Convidar</Button>
          </ActionForm>
        </Card>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {tabs.map(([v, l]) => <Link key={v} href={`/admin/aprovacoes?status=${v}${q ? `&q=${encodeURIComponent(q)}` : ""}`} className={buttonClass(status === v ? "primary" : "outline", "sm")}>{l} {all.filter(match[v!]!).length}</Link>)}
        <form className="md:ml-auto md:w-72"><input type="hidden" name="status" value={status} /><Input name="q" defaultValue={sp.q} placeholder="Nome, e-mail ou telefone" aria-label="Buscar" /></form>
      </div>
      <Card>
        {!list.length ? <EmptyState title="Ninguém aqui" /> : (
          <ul className="divide-y divide-line-soft">
            {list.map((p) => (
              <li key={p.email} className="space-y-3 px-5 py-4">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[14px] font-medium">{p.full_name}
                      <Badge tone={p.status === "approved" ? "ok" : p.status === "rejected" ? "bad" : "gold"}>{STATUS[p.status]}</Badge>
                      {isOwner(p) && <Badge tone="gold">Criador</Badge>}{!p.user_id && !p.society_id && <Badge>Ainda não criou a conta</Badge>}{vencido(p) && <Badge tone="bad">Vencido</Badge>}
                    </div>
                    <div className="text-[12.5px] text-fg-3">{p.email}{p.phone ? ` · ${p.phone}` : ""}{p.status === "approved" && p.role === "mentee" ? ` · ${p.plan_name ?? "Sem plano (1/semana)"} · ${p.used}${p.total_calls ? ` de ${p.total_calls}` : ""} calls · desde ${br(p.starts_at)}${p.ends_at ? ` até ${br(p.ends_at)}` : ""}` : p.role ? ` · ${ROLE[p.role]}` : ""}</div>
                  </div>
                  {p.status !== "approved" && (
                    <ActionForm action={aprovar} className="flex gap-2">
                      <input type="hidden" name="email" value={p.email} />
                      <Select name="cargo" defaultValue={p.role ?? "mentee"} className="h-8 w-36" aria-label="Cargo"><option value="mentee">Mentorado</option><option value="mentor">Mentor</option>{admin && <option value="admin">Admin</option>}</Select>
                      <Button type="submit" size="sm" variant="primary">Aprovar</Button>
                    </ActionForm>
                  )}
                  {p.status !== "rejected" && !isOwner(p) && <ActionButton action={reprovar} fields={{ email: p.email }} variant="ghost" label="Reprovar" confirm={p.status === "approved" ? `Reprovar ${p.full_name}? A pessoa perde o acesso agora.` : undefined} />}
                  {admin && p.status === "approved" && <form action={verComo}><input type="hidden" name="email" value={p.email} /><Button size="sm" variant="outline" disabled={!p.user_id && !p.society_id}>Ver como</Button></form>}
                  {admin && p.id && p.role === "mentee" && <Link href={`/admin/membros/${p.id}`} className={buttonClass("ghost", "sm")}>Ficha</Link>}
                </div>
                {admin && p.id && (
                  <details className="text-[12.5px]">
                    <summary className="cursor-pointer text-fg-3">Cargo, plano, prazos e remoção</summary>
                    <div className="mt-3 flex flex-wrap items-end gap-4">
                      {!isOwner(p) && (
                        <ActionForm action={trocarCargo} confirm={`Trocar o cargo de ${p.full_name}?`} className="flex items-end gap-2">
                          <input type="hidden" name="email" value={p.email} />
                          <label>Cargo<Select name="cargo" defaultValue={p.role ?? "mentee"} className="h-8 w-36"><option value="mentee">Mentorado</option><option value="mentor">Mentor</option><option value="admin">Admin</option></Select></label>
                          <Button type="submit" size="sm">Trocar</Button>
                        </ActionForm>
                      )}
                      <ActionForm action={definirPlano} className="flex items-end gap-2">
                        <input type="hidden" name="id" value={p.id} />
                        <label>Plano<Select name="plano" defaultValue={p.plan_id ?? ""} className="h-8 w-52"><option value="">Sem plano (1/semana)</option>{plans.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></label>
                        <Button type="submit" size="sm">Salvar plano</Button>
                      </ActionForm>
                      <ActionForm action={definirTermos} className="flex flex-wrap items-end gap-2">
                        <input type="hidden" name="id" value={p.id} />
                        <label>Início<Input name="inicio" type="date" defaultValue={p.starts_at ?? today} required className="h-8 w-40" /></label>
                        <label>Encerramento<Input name="fim" type="date" defaultValue={p.ends_at ?? ""} className="h-8 w-40" /></label>
                        <label>Total de calls<Input name="total" type="number" min={1} defaultValue={p.total_calls_override ?? ""} placeholder={p.total_calls ? `Plano: ${p.total_calls}` : "Sem limite"} className="h-8 w-32" /></label>
                        <Button type="submit" size="sm">Salvar prazos</Button>
                      </ActionForm>
                      {!isOwner(p) && <ActionButton action={remover} fields={{ email: p.email }} variant="danger" label="Remover da lista" confirm={`Remover ${p.full_name} da lista? Se for mentorado, a conta de login também é apagada.`} />}
                    </div>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
