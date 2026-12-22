import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMentor } from "@/lib/auth/session";
import { pessoaPorId } from "@/lib/mentorias/pessoas";
import { listarLinks, resumo } from "@/lib/mentorias/conteudo";
import { listGoals, listNotes } from "@/lib/mentee-area/service";
import { ActionButton, ActionForm, RichSave } from "@/components/admin/action-form";
import { Button, Card, CardHeader, EmptyState, Input, PageHeader, Select, buttonClass } from "@/components/ui/primitives";
import { apagarLink, apagarMeta, apagarNota, marcarMeta, novaMeta, novaNota, novoLink, salvarGrupo } from "@/app/admin/paridade-actions";

export const metadata = { title: "Ficha do mentorado" };

export default async function MemberPage({ params }: { params: Promise<{ id: string }> }) {
  await requireMentor();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const p = await pessoaPorId(id);
  if (!p || p.role !== "mentee" || p.status !== "approved") notFound();
  const me = p.user_id;
  const [links, notes, goals, sum] = await Promise.all([
    listarLinks(id), me ? listNotes(me) : [], me ? listGoals(me) : [], me ? resumo(me) : "",
  ]);
  return (
    <>
      <PageHeader title={p.full_name} description={p.email} actions={<><Link href="/admin/membros" className={buttonClass("ghost", "sm")}>Voltar</Link>{me && <Link href={`/admin/produtos?mentorado=${me}`} className={buttonClass("secondary", "sm")}>Ofertas e criativos</Link>}</>} />
      <div className="grid gap-5">
        <Card className="p-5">
          <div className="mb-3 text-[14px] font-semibold">Grupo do mentorado</div>
          <ActionForm action={salvarGrupo} className="flex flex-wrap gap-2">
            <input type="hidden" name="id" value={id} />
            <Input name="url" type="url" defaultValue={p.group_link ?? ""} placeholder="https://chat.whatsapp.com/..." className="max-w-md" />
            <Button type="submit">Salvar</Button>
            {p.group_link && <a href={p.group_link} target="_blank" rel="noreferrer" className={buttonClass("outline")}>Abrir</a>}
          </ActionForm>
        </Card>
        <Card>
          <CardHeader title="Links importantes" description={links.length ? undefined : "Nenhum link salvo. Comece pelo doc da mentoria."} />
          <ul className="divide-y divide-line-soft">
            {links.map((l) => (
              <li key={l.id} className="flex items-center gap-3 px-6 py-2.5 text-[13px]">
                <a href={l.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-gold-light">{l.title}</a>
                <ActionButton action={apagarLink} fields={{ id: l.id }} variant="ghost" label="Remover" />
              </li>
            ))}
          </ul>
          <ActionForm action={novoLink} reset className="flex flex-wrap gap-2 px-6 py-4">
            <input type="hidden" name="id" value={id} />
            <Input name="title" placeholder="Nome (ex: Doc da mentoria)" required className="max-w-xs" />
            <Input name="url" type="url" placeholder="https://..." required className="max-w-sm" />
            <Button type="submit">Adicionar</Button>
          </ActionForm>
        </Card>
        {!me ? <Card><EmptyState title="Mentorado ainda não criou a conta" description="Resumo, anotações, metas e ofertas liberam depois do primeiro acesso." /></Card> : (
          <>
            <Card className="p-5">
              <div className="mb-1 text-[14px] font-semibold">Resumo</div>
              <p className="mb-3 text-[12.5px] text-fg-3">Só mentores e admin veem.</p>
              <RichSave menteeId={me} content={sum} />
            </Card>
            <Card>
              <CardHeader title={`Metas e tarefas (${goals.filter((g) => g.is_completed).length}/${goals.length})`} />
              <ul className="divide-y divide-line-soft">
                {goals.map((g) => (
                  <li key={g.id} className="flex items-center gap-3 px-6 py-2.5 text-[13px]">
                    <span className={g.is_completed ? "flex-1 text-fg-3 line-through" : "flex-1"}>{g.title} <span className="text-fg-3">· {g.kind}</span></span>
                    <ActionButton action={marcarMeta} fields={{ mentee: me, id: g.id, on: g.is_completed ? "0" : "1" }} variant="ghost" label={g.is_completed ? "Reabrir" : "Concluir"} />
                    <ActionButton action={apagarMeta} fields={{ mentee: me, id: g.id }} variant="ghost" label="Remover" confirm={`Remover "${g.title}"?`} />
                  </li>
                ))}
              </ul>
              <ActionForm action={novaMeta} reset className="flex flex-wrap gap-2 px-6 py-4">
                <input type="hidden" name="mentee" value={me} />
                <Input name="title" placeholder="Nova tarefa ou meta" required className="max-w-md" />
                <Select name="kind" className="w-32" aria-label="Tipo"><option value="tarefa">Tarefa</option><option value="meta">Meta</option></Select>
                <Button type="submit">Adicionar</Button>
              </ActionForm>
            </Card>
            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between"><div className="text-[14px] font-semibold">Anotações ({notes.length})</div><ActionButton action={novaNota} fields={{ mentee: me }} label="Nova anotação" /></div>
              <div className="divide-y divide-line-soft">
                {notes.map((n) => (
                  <details key={n.id} className="py-3">
                    <summary className="cursor-pointer text-[13.5px]">{n.title} <span className="text-fg-3">· {new Date(n.updated_at).toLocaleDateString("pt-BR")}</span></summary>
                    <div className="mt-3 space-y-2">
                      <RichSave menteeId={me} noteId={n.id} title={n.title} content={n.content} />
                      <ActionButton action={apagarNota} fields={{ mentee: me, id: n.id }} variant="ghost" label="Apagar anotação" confirm="Apagar esta anotação?" />
                    </div>
                  </details>
                ))}
              </div>
            </Card>
          </>
        )}
      </div>
    </>
  );
}
