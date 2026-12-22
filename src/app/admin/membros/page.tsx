import Link from "next/link";
import { requireMentor } from "@/lib/auth/session";
import { listarPessoas } from "@/lib/mentorias/pessoas";
import { isOwner } from "@/lib/mentorias/dono";
import { ActionButton, ActionForm } from "@/components/admin/action-form";
import { Badge, Button, Card, EmptyState, Input, PageHeader, Progress, buttonClass } from "@/components/ui/primitives";
import { definirAdmin, definirSenha, removerDaEquipe, reprovar, verComo } from "@/app/admin/paridade-actions";

export const metadata = { title: "Membros" };

export default async function MembersPage({ searchParams }: { searchParams: Promise<{ q?: string; cargo?: string }> }) {
  const staff = await requireMentor();
  const sp = await searchParams;
  const admin = staff.isAdmin;
  const q = (sp.q ?? "").toLowerCase();
  const list = (await listarPessoas())
    .filter((p) => p.status === "approved" && (admin || p.role === "mentee"))
    .filter((p) => (!sp.cargo || p.role === sp.cargo) && (!q || `${p.full_name} ${p.email}`.toLowerCase().includes(q)))
    .sort((a, b) => a.full_name.localeCompare(b.full_name, "pt-BR"));
  return (
    <>
      <PageHeader title={admin ? "Membros" : "Mentorados"} description={admin ? "Todo mundo com acesso aprovado. Daqui dá para trocar a senha, ver como a pessoa vê ou tirar o acesso." : "Mentorados aprovados. Abra a ficha para links, anotações, metas, resumo e ofertas."} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {admin && [["", "Todos"], ["mentee", "Mentorados"], ["mentor", "Mentores"], ["admin", "Admins"]].map(([v, l]) => <Link key={v} href={`/admin/membros?cargo=${v}`} className={buttonClass((sp.cargo ?? "") === v ? "primary" : "outline", "sm")}>{l}</Link>)}
        <form className="md:ml-auto md:w-72">{sp.cargo && <input type="hidden" name="cargo" value={sp.cargo} />}<Input name="q" defaultValue={sp.q} placeholder="Buscar por nome ou e-mail" aria-label="Buscar" /></form>
      </div>
      <Card>
        {!list.length ? <EmptyState title="Ninguém encontrado" /> : (
          <ul className="divide-y divide-line-soft">
            {list.map((p) => (
              <li key={p.email} className="flex flex-wrap items-center gap-3 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[14px] font-medium">
                    {p.role === "mentee" && p.id ? <Link href={`/admin/membros/${p.id}`} className="hover:text-gold-light">{p.full_name}</Link> : p.full_name}
                    <Badge tone={p.role === "admin" ? "gold" : "neutral"}>{p.role === "admin" ? "Admin" : p.role === "mentor" ? "Mentor" : "Mentorado"}</Badge>
                    {isOwner(p) && <Badge tone="gold">Criador</Badge>}{!p.user_id && !p.society_id && <Badge>Sem conta</Badge>}
                  </div>
                  <div className="text-[12.5px] text-fg-3">{p.email}{p.phone ? ` · ${p.phone}` : ""}</div>
                  {p.role === "mentee" && (
                    <div className="mt-1.5 flex max-w-[320px] items-center gap-2.5">
                      {p.total_calls ? <Progress value={(100 * Number(p.used)) / Number(p.total_calls)} tone={Number(p.used) >= Number(p.total_calls) ? "ok" : "gold"} className="flex-1" /> : null}
                      <span className="shrink-0 text-[12px] text-fg-2 num">{p.used}{p.total_calls ? ` de ${p.total_calls}` : ""} calls</span>
                    </div>
                  )}
                </div>
                {p.group_link && <a href={p.group_link} target="_blank" rel="noreferrer" className="text-[12.5px] text-gold-light">Grupo</a>}
                {p.role === "mentee" && p.id && <Link href={`/admin/membros/${p.id}`} className={buttonClass("secondary", "sm")}>Ficha</Link>}
                {admin && (
                  <>
                    <form action={verComo}><input type="hidden" name="email" value={p.email} /><Button size="sm" variant="outline" disabled={!p.user_id && !p.society_id}>Ver como</Button></form>
                    {(p.user_id || p.society_id) && (
                      <details className="relative">
                        <summary className={buttonClass("ghost", "sm", "cursor-pointer")}>Redefinir senha</summary>
                        <ActionForm action={definirSenha} reset className="mt-2 flex gap-2">
                          <input type="hidden" name="email" value={p.email} />
                          <Input name="senha" type="text" minLength={6} required placeholder="Nova senha (mín. 6)" autoComplete="off" className="h-8 w-52" />
                          <Button type="submit" size="sm">Salvar</Button>
                        </ActionForm>
                      </details>
                    )}
                    {p.role !== "mentee" && p.society_id && !isOwner(p) && (
                      <>
                        <ActionButton action={definirAdmin} fields={{ id: p.society_id, on: p.role === "admin" ? "0" : "1" }} variant="ghost" label={p.role === "admin" ? "Tirar admin" : "Tornar admin"} />
                        {p.society_id !== staff.id && <ActionButton action={removerDaEquipe} fields={{ id: p.society_id }} variant="ghost" label="Remover da equipe" confirm={`Remover ${p.full_name} da equipe? Isso também apaga o histórico de mentorias. Não dá para desfazer.`} />}
                      </>
                    )}
                    {!isOwner(p) && p.society_id !== staff.id && <ActionButton action={reprovar} fields={{ email: p.email }} variant="danger" label="Remover acesso" confirm={`Remover o acesso de ${p.full_name}? O login fica bloqueado.`} />}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
