import Link from "next/link";
import { requireMentor } from "@/lib/auth/session";
import { quadroProdutos } from "@/lib/mentorias/conteudo";
import { listCreatives, listProducts } from "@/lib/mentee-area/service";
import { ActionButton, ActionForm } from "@/components/admin/action-form";
import { Badge, Button, Card, EmptyState, Input, PageHeader, Select, buttonClass } from "@/components/ui/primitives";
import { apagarCriativo, apagarProduto, salvarCriativo, salvarProduto } from "@/app/admin/paridade-actions";
import type { Creative } from "@/lib/mentee-area/types";

export const metadata = { title: "Produtos" };
const SORTS = { novos: "Mais novos", antigos: "Mais antigos", atualizados: "Atualização recente", produto: "Produto (A–Z)", mentorado: "Mentorado (A–Z)" } as const;

function CreativeForm({ mentee, product, c }: { mentee: string; product: string; c?: Creative }) {
  return (
    <ActionForm action={salvarCriativo} reset={!c} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="mentee" value={mentee} /><input type="hidden" name="product" value={product} />{c && <input type="hidden" name="id" value={c.id} />}
      <Input name="title" defaultValue={c?.title} placeholder="Criativo" className="h-8 w-48" />
      <Input name="link" defaultValue={c?.link} placeholder="Link" className="h-8 w-56" />
      <Input name="sales" type="number" min={0} defaultValue={c?.sales ?? 0} aria-label="Vendas" className="h-8 w-24" />
      <Input name="test_date" type="date" defaultValue={c?.test_date ?? ""} aria-label="Data do teste" className="h-8 w-40" />
      <label className="flex items-center gap-1.5 text-[12.5px]"><input type="checkbox" name="validated" defaultChecked={c?.validated} /> Validado</label>
      <Button type="submit" size="sm">{c ? "Salvar" : "Adicionar criativo"}</Button>
    </ActionForm>
  );
}

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; ordem?: string; mentorado?: string; produto?: string }> }) {
  await requireMentor();
  const sp = await searchParams;
  const mentee = /^[0-9a-f-]{36}$/i.test(sp.mentorado ?? "") ? sp.mentorado! : null;
  const rows = await quadroProdutos();

  if (mentee) {
    const [products, creatives] = await Promise.all([listProducts(mentee), listCreatives(mentee)]);
    const name = rows.find((r) => r.mentee_id === mentee)?.mentee ?? "Mentorado";
    return (
      <>
        <PageHeader title={`Ofertas · ${name}`} actions={<Link href="/admin/produtos" className={buttonClass("ghost", "sm")}>Todos os produtos</Link>} />
        <div className="space-y-4">
          {products.map((p) => (
            <Card key={p.id} className="space-y-4 p-5">
              <div className="flex flex-wrap items-end gap-2">
                <ActionForm action={salvarProduto} className="flex flex-1 flex-wrap items-center gap-2">
                  <input type="hidden" name="mentee" value={mentee} /><input type="hidden" name="id" value={p.id} />
                  <Input name="name" defaultValue={p.name} aria-label="Produto" className="w-52" />
                  <Input name="pagina" type="url" defaultValue={p.sales_page_link ?? ""} placeholder="Página de vendas" className="w-64" />
                  <Input name="drive" type="url" defaultValue={p.creative_drive_link ?? ""} placeholder="Drive de criativos" className="w-64" />
                  <Button type="submit" size="sm">Salvar</Button>
                </ActionForm>
                {p.sales_page_link && <a href={p.sales_page_link} target="_blank" rel="noreferrer" className={buttonClass("outline", "sm")}>Página</a>}
                {p.creative_drive_link && <a href={p.creative_drive_link} target="_blank" rel="noreferrer" className={buttonClass("outline", "sm")}>Drive</a>}
                <ActionButton action={apagarProduto} fields={{ mentee, id: p.id }} variant="ghost" label="Apagar" confirm={`Apagar "${p.name}" e os criativos?`} />
              </div>
              {creatives.filter((c) => c.product_id === p.id).map((c) => (
                <div key={c.id} className="flex flex-wrap items-center gap-2 border-t border-line-soft pt-3">
                  <CreativeForm mentee={mentee} product={p.id} c={c} />
                  <ActionButton action={apagarCriativo} fields={{ mentee, id: c.id }} variant="ghost" label="Apagar" confirm="Apagar este criativo?" />
                </div>
              ))}
              <div className="border-t border-line-soft pt-3"><CreativeForm mentee={mentee} product={p.id} /></div>
            </Card>
          ))}
          <Card className="p-5">
            <div className="mb-3 text-[14px] font-semibold">Novo produto</div>
            <ActionForm action={salvarProduto} reset className="flex flex-wrap gap-2">
              <input type="hidden" name="mentee" value={mentee} />
              <Input name="name" placeholder="Nome" className="w-52" />
              <Input name="pagina" type="url" placeholder="Página de vendas" required className="w-64" />
              <Input name="drive" type="url" placeholder="Drive de criativos" required className="w-64" />
              <Button type="submit">Criar</Button>
            </ActionForm>
          </Card>
        </div>
      </>
    );
  }

  const q = (sp.q ?? "").toLowerCase();
  const ordem = (sp.ordem && sp.ordem in SORTS ? sp.ordem : "novos") as keyof typeof SORTS;
  const list = rows
    .filter((r) => (!sp.status || (sp.status === "validado") === r.validated > 0) && (!q || `${r.name} ${r.mentee} ${r.email}`.toLowerCase().includes(q)))
    .sort((a, b) => ordem === "antigos" ? a.created_at.localeCompare(b.created_at) : ordem === "atualizados" ? b.updated_at.localeCompare(a.updated_at)
      : ordem === "produto" ? a.name.localeCompare(b.name, "pt-BR") : ordem === "mentorado" ? a.mentee.localeCompare(b.mentee, "pt-BR") : b.created_at.localeCompare(a.created_at));
  return (
    <>
      <PageHeader title="Produtos" description="Todos os produtos dos mentorados. Validado = pelo menos um criativo validado." />
      <form className="mb-4 flex flex-wrap gap-2">
        <Input name="q" defaultValue={sp.q} placeholder="Buscar produto ou mentorado" className="max-w-xs" />
        <Select name="status" defaultValue={sp.status ?? ""} className="w-44" aria-label="Status"><option value="">Todos · {rows.length}</option><option value="validado">Validado · {rows.filter((r) => r.validated).length}</option><option value="nao">Não validado · {rows.filter((r) => !r.validated).length}</option></Select>
        <Select name="ordem" defaultValue={ordem} className="w-52" aria-label="Ordenar">{Object.entries(SORTS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
        <Button type="submit">Filtrar</Button>
      </form>
      <Card>
        {!list.length ? <EmptyState title="Nenhum produto" /> : (
          <ul className="divide-y divide-line-soft">
            {list.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <Link href={`/admin/produtos?mentorado=${r.mentee_id}`} className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-medium">{r.name}</div>
                  <div className="truncate text-[12px] text-fg-3">{r.mentee} · {r.creatives ? `${r.validated} de ${r.creatives} criativos validados` : "Sem criativos"} · atualizado {new Date(r.updated_at).toLocaleDateString("pt-BR")}</div>
                </Link>
                <Badge tone={r.validated ? "ok" : "gold"}>{r.validated ? "Validado" : "Não validado"}</Badge>
                {r.sales_page_link && <a href={r.sales_page_link} target="_blank" rel="noreferrer" className={buttonClass("outline", "sm")}>Página</a>}
                {r.creative_drive_link && <a href={r.creative_drive_link} target="_blank" rel="noreferrer" className={buttonClass("outline", "sm")}>Drive</a>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
