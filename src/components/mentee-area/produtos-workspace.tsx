"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowDownWideNarrow, ArrowLeft, ArrowUpNarrowWide, BadgeCheck, CircleDashed, ExternalLink, Package, Pencil, Plus, Trash2, X } from "lucide-react";
import { Badge, Button, Card, EmptyState, Field, Input, Select, buttonClass } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import {
  createCreativeAction, createProductAction, deleteCreativeAction, deleteProductAction, listProductsAction,
  renameProductAction, updateCreativeAction, updateProductLinksAction,
} from "@/app/app/produtos/actions";
import type { Result } from "@/lib/mentee-area/action";
import type { Creative, Product } from "@/lib/mentee-area/types";
import { cn } from "@/lib/utils";

/** Data de hoje no fuso do navegador (em UTC já seria "amanhã" à noite no Brasil). */
function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const stats = (list: Creative[]) => ({ total: list.length, validated: list.filter((c) => c.validated).length, sales: list.reduce((s, c) => s + c.sales, 0) });
const digits = (v: string) => v.replace(/[^0-9]/g, "").slice(0, 9);

type Run = <T>(call: () => Promise<Result<T>>) => Promise<{ data: T } | null>;

function Stats({ list }: { list: Creative[] }) {
  const s = stats(list);
  return (
    <div className="flex flex-wrap gap-1.5">
      <Badge>{s.total} criativo{s.total === 1 ? "" : "s"}</Badge>
      <Badge tone="ok">{s.validated} validado{s.validated === 1 ? "" : "s"}</Badge>
      <Badge tone="gold">{s.sales} venda{s.sales === 1 ? "" : "s"}</Badge>
    </div>
  );
}
function ProductLinks({ product }: { product: Product }) {
  return (
    <>
      {product.sales_page_link && <a href={product.sales_page_link} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm")}>Página de vendas <ExternalLink size={13} /></a>}
      {product.creative_drive_link && <a href={product.creative_drive_link} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm")}>Drive de criativos <ExternalLink size={13} /></a>}
    </>
  );
}

export function ProdutosWorkspace({ initialProducts, initialCreatives }: { initialProducts: Product[]; initialCreatives: Creative[] }) {
  const [products, setProducts] = useState(initialProducts);
  const [creatives, setCreatives] = useState(initialCreatives);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"recent" | "name" | "sales" | "creatives">("recent");
  const busy = useRef(0);

  /** Busca de novo o que o mentor possa ter mudado. */
  async function refresh() {
    if (busy.current) return;
    const r = await listProductsAction().catch(() => null);
    if (r?.ok && !busy.current) {
      setProducts(r.data.products);
      setCreatives(r.data.creatives);
    }
  }
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) void refresh(); }, 10_000);
    return () => clearInterval(id);
  }, []);

  const run: Run = async (call) => {
    busy.current++;
    const r = await call().catch(() => null);
    busy.current--;
    if (r?.ok) return { data: r.data };
    toast.error(r?.error ?? "Não foi possível salvar.");
    void refresh();
    return null;
  };

  const selected = products.find((p) => p.id === selectedId) ?? null;
  const of = (id: string) => creatives.filter((c) => c.product_id === id);

  if (selected) {
    return (
      <ProductFolder key={selected.id} product={selected} creatives={of(selected.id)} run={run} setCreatives={setCreatives}
        onPatch={(patch) => setProducts((prev) => prev.map((p) => (p.id === selected.id ? { ...p, ...patch } : p)))}
        onBack={() => setSelectedId(null)} />
    );
  }

  const term = search.trim().toLowerCase();
  const visible = products.filter((p) => p.name.toLowerCase().includes(term)).sort((a, b) => {
    if (sort === "name") return a.name.localeCompare(b.name);
    if (sort === "sales") return stats(of(b.id)).sales - stats(of(a.id)).sales;
    if (sort === "creatives") return of(b.id).length - of(a.id).length;
    return b.created_at.localeCompare(a.created_at);
  });

  function rename(p: Product) {
    const name = window.prompt("Nome do produto", p.name)?.trim();
    if (!name || name === p.name) return;
    setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, name } : x)));
    void run(() => renameProductAction(p.id, name));
  }
  function remove(p: Product) {
    if (!window.confirm(`Remover o produto "${p.name}"? Isso apaga todos os criativos dentro dele. Essa ação não pode ser desfeita.`)) return;
    setProducts((prev) => prev.filter((x) => x.id !== p.id));
    setCreatives((prev) => prev.filter((c) => c.product_id !== p.id));
    void run(() => deleteProductAction(p.id));
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {products.length > 0 && (
          <>
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar produto..." className="max-w-xs" />
            <Select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="w-44" aria-label="Ordenar">
              <option value="recent">Mais recente</option>
              <option value="name">Nome</option>
              <option value="sales">Mais vendas</option>
              <option value="creatives">Mais criativos</option>
            </Select>
          </>
        )}
        <Button variant="primary" onClick={() => setCreating(true)} className="ml-auto"><Plus size={15} /> Novo produto</Button>
      </div>

      {creating && (
        <NewProductDialog onClose={() => setCreating(false)} onCreate={async (input) => {
          const r = await run(() => createProductAction(input));
          if (!r) return;
          setProducts((prev) => [r.data, ...prev.filter((p) => p.id !== r.data.id)]);
          setSelectedId(r.data.id);
          setCreating(false);
        }} />
      )}

      {products.length === 0 ? (
        <Card className="mt-6"><EmptyState icon={<Package size={20} />} title="Nenhum produto ainda" description="Crie o primeiro produto para começar a organizar seus criativos." /></Card>
      ) : visible.length === 0 ? (
        <p className="mt-6 text-center text-sm text-fg-3">Nenhum produto encontrado para &quot;{search}&quot;.</p>
      ) : (
        <div className="mt-6 grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(280px,1fr))]">
          {visible.map((p) => (
            <Card key={p.id} className="flex flex-col gap-4 p-5">
              <div className="flex items-start gap-2">
                <button type="button" onClick={() => setSelectedId(p.id)} className="min-w-0 flex-1 truncate text-left text-[16px] font-semibold hover:text-gold-light">{p.name}</button>
                <Button variant="ghost" size="icon" onClick={() => rename(p)} aria-label="Renomear"><Pencil size={14} /></Button>
                <Button variant="ghost" size="icon" onClick={() => remove(p)} aria-label="Remover"><Trash2 size={14} /></Button>
              </div>
              <button type="button" onClick={() => setSelectedId(p.id)} className="text-left"><Stats list={of(p.id)} /></button>
              <div className="flex flex-wrap gap-2 empty:hidden"><ProductLinks product={p} /></div>
              <Button variant="outline" size="sm" onClick={() => setSelectedId(p.id)} className="justify-center">Abrir produto</Button>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

function NewProductDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (i: { name: string; salesPageLink: string; creativeDriveLink: string }) => Promise<void> }) {
  const [name, setName] = useState("");
  const [salesPageLink, setSales] = useState("");
  const [creativeDriveLink, setDrive] = useState("");
  const [saving, setSaving] = useState(false);
  const ready = name.trim() && salesPageLink.trim() && creativeDriveLink.trim();
  return (
    <Dialog open onClose={onClose} title="Novo produto">
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        if (!ready || saving) return;
        setSaving(true);
        await onCreate({ name, salesPageLink, creativeDriveLink });
        setSaving(false);
      }}>
        <Field label="Nome do produto"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Curso de tráfego pago" /></Field>
        <Field label="Link da página de vendas *"><Input required value={salesPageLink} onChange={(e) => setSales(e.target.value)} placeholder="https://..." /></Field>
        <Field label="Drive de criativos *"><Input required value={creativeDriveLink} onChange={(e) => setDrive(e.target.value)} placeholder="Link da pasta no Google Drive" /></Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button type="submit" variant="primary" disabled={!ready || saving}>Criar produto</Button>
        </div>
      </form>
    </Dialog>
  );
}

type SortField = "recent" | "test_date" | "sales" | "validated" | "name";
function compare(a: Creative, b: Creative, f: SortField) {
  if (f === "sales") return a.sales - b.sales;
  if (f === "validated") return Number(a.validated) - Number(b.validated);
  if (f === "name") return a.title.localeCompare(b.title);
  if (f === "test_date") return (a.test_date ?? "").localeCompare(b.test_date ?? "");
  return a.created_at.localeCompare(b.created_at);
}

function ProductFolder({ product, creatives, run, setCreatives, onPatch, onBack }: {
  product: Product; creatives: Creative[]; run: Run; setCreatives: React.Dispatch<React.SetStateAction<Creative[]>>;
  onPatch: (p: Partial<Product>) => void; onBack: () => void;
}) {
  const [creating, setCreating] = useState(false);
  const [field, setField] = useState<SortField>("recent");
  const [dir, setDir] = useState<"asc" | "desc">("desc");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [links, setLinks] = useState<{ sales: string; drive: string } | null>(null);

  const filtered = from || to
    ? creatives.filter((c) => c.test_date && (!from || c.test_date >= from) && (!to || c.test_date <= to))
    : creatives;
  const sorted = [...filtered].sort((a, b) => compare(a, b, field));
  const visible = dir === "asc" ? sorted : sorted.reverse();

  async function saveLinks(e: React.FormEvent) {
    e.preventDefault();
    const l = links!;
    if (!(await run(() => updateProductLinksAction(product.id, l.sales, l.drive)))) return;
    onPatch({ sales_page_link: l.sales.trim() || null, creative_drive_link: l.drive.trim() || null });
    setLinks(null);
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="Voltar"><ArrowLeft size={16} /></Button>
        <div className="min-w-0 flex-1">
          <h2 className="mb-1 truncate text-lg font-semibold">{product.name}</h2>
          <Stats list={creatives} />
        </div>
        <Button variant="primary" onClick={() => setCreating(true)}><Plus size={15} /> Novo criativo</Button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <ProductLinks product={product} />
        <Button variant="ghost" size="sm" onClick={() => setLinks(links ? null : { sales: product.sales_page_link ?? "", drive: product.creative_drive_link ?? "" })}>
          <Pencil size={13} /> {product.sales_page_link || product.creative_drive_link ? "Editar links" : "Adicionar links"}
        </Button>
      </div>
      {links && (
        <form onSubmit={saveLinks} className="mt-2 space-y-3 rounded-xl border border-line bg-surface p-4">
          <Field label="Link da página de vendas"><Input value={links.sales} onChange={(e) => setLinks({ ...links, sales: e.target.value })} placeholder="https://..." /></Field>
          <Field label="Drive de criativos"><Input value={links.drive} onChange={(e) => setLinks({ ...links, drive: e.target.value })} placeholder="Link da pasta no Google Drive" /></Field>
          <div className="flex gap-2">
            <Button type="submit" variant="primary" size="sm">Salvar</Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setLinks(null)}>Cancelar</Button>
          </div>
        </form>
      )}

      {creating && (
        <NewCreativeDialog defaultTitle={`Criativo ${creatives.length + 1}`} onClose={() => setCreating(false)} onCreate={async (input) => {
          const r = await run(() => createCreativeAction(product.id, input));
          if (!r) return;
          setCreatives((prev) => [...prev.filter((c) => c.id !== r.data.id), r.data]);
          setCreating(false);
        }} />
      )}

      {creatives.length === 0 ? (
        <Card className="mt-6"><EmptyState title="Nenhum criativo ainda" description="Adicione os criativos que você está testando para esse produto." /></Card>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-fg-3">
            Ordenar por
            <Select value={field} onChange={(e) => setField(e.target.value as SortField)} className="w-44" aria-label="Ordenar por">
              <option value="recent">Data de criação</option>
              <option value="test_date">Data de teste</option>
              <option value="sales">Vendas</option>
              <option value="validated">Validado</option>
              <option value="name">Nome</option>
            </Select>
            <Button variant="outline" size="sm" onClick={() => setDir(dir === "asc" ? "desc" : "asc")}>
              {dir === "asc" ? <ArrowUpNarrowWide size={14} /> : <ArrowDownWideNarrow size={14} />} {dir === "asc" ? "Crescente" : "Decrescente"}
            </Button>
            Data de teste
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" aria-label="De" />
            até
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" aria-label="Até" />
            {(from || to) && <Button variant="ghost" size="sm" onClick={() => { setFrom(""); setTo(""); }}><X size={13} /> Limpar</Button>}
          </div>
          {visible.length === 0 ? (
            <p className="mt-6 text-center text-sm text-fg-3">Nenhum criativo com data de teste nesse período.</p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {visible.map((c) => <CreativeRow key={c.id} creative={c} run={run} setCreatives={setCreatives} />)}
            </div>
          )}
        </>
      )}
    </>
  );
}

function ValidatedSelect({ validated, onChange }: { validated: boolean; onChange: (v: boolean) => void }) {
  return (
    <Select value={validated ? "1" : "0"} onChange={(e) => onChange(e.target.value === "1")} className={cn("w-40", validated && "text-ok")} aria-label="Status">
      <option value="1">Validado</option>
      <option value="0">Não validado</option>
    </Select>
  );
}

type Patch = Parameters<typeof updateCreativeAction>[1];

function CreativeRow({ creative, run, setCreatives }: { creative: Creative; run: Run; setCreatives: React.Dispatch<React.SetStateAction<Creative[]>> }) {
  const [editing, setEditing] = useState(false);
  // Campos com salvamento automático; o que ainda não foi salvo se acumula aqui.
  const pending = useRef<Patch>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function flush() {
    if (timer.current) clearTimeout(timer.current);
    const patch = pending.current;
    pending.current = {};
    if (Object.keys(patch).length) void run(() => updateCreativeAction(creative.id, patch));
  }
  function change(patch: Patch, now = false) {
    setCreatives((prev) => prev.map((c) => (c.id === creative.id ? { ...c, ...patch } : c)));
    pending.current = { ...pending.current, ...patch };
    if (timer.current) clearTimeout(timer.current);
    if (now) flush();
    else timer.current = setTimeout(flush, 700);
  }
  function remove() {
    if (timer.current) clearTimeout(timer.current);
    pending.current = {};
    setCreatives((prev) => prev.filter((c) => c.id !== creative.id));
    void run(() => deleteCreativeAction(creative.id));
  }

  return (
    <Card className="space-y-2.5 p-3">
      <div className="flex items-center gap-2">
        {creative.validated ? <BadgeCheck className="size-4 shrink-0 text-ok" /> : <CircleDashed className="size-4 shrink-0 text-fg-3" />}
        {editing
          ? <Input value={creative.title} onChange={(e) => change({ title: e.target.value })} placeholder="Nome do criativo" className="flex-1" />
          : <span className="min-w-0 flex-1 truncate text-sm font-semibold">{creative.title || "Sem nome"}</span>}
        <Button variant="ghost" size="icon" onClick={() => { if (editing) flush(); setEditing(!editing); }} aria-label={editing ? "Concluir edição" : "Editar nome e link"}>
          {editing ? <X size={14} /> : <Pencil size={14} />}
        </Button>
        <Button variant="ghost" size="icon" onClick={remove} aria-label="Remover criativo"><Trash2 size={14} /></Button>
      </div>
      {editing && <Input value={creative.link} onChange={(e) => change({ link: e.target.value })} placeholder="Link do criativo" />}
      <div className="flex flex-wrap items-center gap-2">
        {!editing && (creative.link.trim()
          ? <a href={creative.link.trim()} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm")}>Abrir criativo <ExternalLink size={13} /></a>
          : <span className="text-xs text-fg-3">Sem link</span>)}
        <ValidatedSelect validated={creative.validated} onChange={(validated) => change({ validated }, true)} />
        <label className="flex items-center gap-1.5 text-xs text-fg-3">
          <Input inputMode="numeric" value={String(creative.sales)} onChange={(e) => change({ sales: Number(digits(e.target.value)) })} className="w-20 text-center" />
          venda{creative.sales === 1 ? "" : "s"}
        </label>
        <Input type="date" value={creative.test_date ?? ""} onChange={(e) => change({ test_date: e.target.value || null })} className="w-40" aria-label="Data de teste" />
        {editing && <Button size="sm" variant="primary" onClick={() => { flush(); setEditing(false); }} className="ml-auto">Salvar</Button>}
      </div>
    </Card>
  );
}

function NewCreativeDialog({ defaultTitle, onClose, onCreate }: {
  defaultTitle: string; onClose: () => void;
  onCreate: (i: { title: string; link: string; validated: boolean; sales: number; test_date: string | null }) => Promise<void>;
}) {
  const [title, setTitle] = useState(defaultTitle);
  const [link, setLink] = useState("");
  const [date, setDate] = useState(todayKey);
  const [validated, setValidated] = useState(false);
  const [sales, setSales] = useState("0");
  const [saving, setSaving] = useState(false);
  return (
    <Dialog open onClose={onClose} title="Novo criativo">
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        if (saving) return;
        setSaving(true);
        await onCreate({ title: title.trim() || defaultTitle, link: link.trim(), validated, sales: Number(sales), test_date: date || null });
        setSaving(false);
      }}>
        <Field label="Nome do criativo"><Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex: Reels, gancho novo" /></Field>
        <Field label="Link do criativo"><Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://..." /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Data de teste"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Vendas iniciais"><Input inputMode="numeric" value={sales} onChange={(e) => setSales(digits(e.target.value))} /></Field>
        </div>
        <Field label="Status"><ValidatedSelect validated={validated} onChange={setValidated} /></Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button type="submit" variant="primary" disabled={saving}>Criar criativo</Button>
        </div>
      </form>
    </Dialog>
  );
}
