"use client";

import { useMemo, useState, useTransition } from "react";
import { differenceInCalendarDays, parseISO } from "date-fns";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  ExternalLink,
  Filter,
  FolderOpen,
  Layers,
  Loader2,
  Search,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProdutosWorkspace } from "@/components/mentee-area/produtos-workspace";
import { listMenteeProducts, listProductCreatives } from "@/app/agendar/produtos/actions";
import type { MenteeProduct, MenteeProductCreative } from "@/lib/types";
import { cn } from "@/lib/utils";

export type ProductRow = {
  id: string;
  name: string;
  menteeId: string;
  menteeName: string;
  menteeEmail: string;
  salesPageLink: string | null;
  creativeDriveLink: string | null;
  creatives: number;
  validatedCreatives: number;
  createdAt: string;
  updatedAt: string;
};

type StatusFilter = "all" | "validated" | "not_validated";
type SortKey = "newest" | "oldest" | "name" | "mentee" | "updated";

const STATUS_LABELS: Record<StatusFilter, string> = {
  all: "Todos",
  validated: "Validado",
  not_validated: "Não validado",
};

const SORT_LABELS: Record<SortKey, string> = {
  newest: "Mais novos",
  oldest: "Mais antigos",
  updated: "Atualização recente",
  name: "Produto (A–Z)",
  mentee: "Mentorado (A–Z)",
};

const isValidated = (row: ProductRow) => row.validatedCreatives > 0;

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return ((parts[0][0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : "")).toUpperCase();
}

/** "Lucas Martins" → "Lucas M." como na referência; e-mail fica como está. */
function shortName(name: string) {
  if (name.includes("@")) return name;
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : name;
}

function relativeDay(iso: string, today: string) {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
  const diff = differenceInCalendarDays(parseISO(today), parseISO(day));
  if (diff <= 0) return "Hoje";
  if (diff === 1) return "Ontem";
  if (diff < 30) return `Há ${diff} dias`;
  const months = Math.floor(diff / 30);
  return months === 1 ? "Há 1 mês" : `Há ${months} meses`;
}

export function ProductsBoard({ rows, today }: { rows: ProductRow[]; today: string }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [sort, setSort] = useState<SortKey>("newest");
  const [open, setOpen] = useState<{
    row: ProductRow;
    products: MenteeProduct[];
    creatives: MenteeProductCreative[];
  } | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [, startLoading] = useTransition();

  const counts = useMemo(
    () => ({
      all: rows.length,
      validated: rows.filter(isValidated).length,
      not_validated: rows.filter((r) => !isValidated(r)).length,
    }),
    [rows],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter((row) => {
      if (status === "validated" && !isValidated(row)) return false;
      if (status === "not_validated" && isValidated(row)) return false;
      if (!q) return true;
      return [row.name, row.menteeName, row.menteeEmail].some((v) => v.toLowerCase().includes(q));
    });
    const compare: Record<SortKey, (a: ProductRow, b: ProductRow) => number> = {
      newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
      oldest: (a, b) => a.createdAt.localeCompare(b.createdAt),
      updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
      name: (a, b) => a.name.localeCompare(b.name, "pt-BR"),
      mentee: (a, b) => a.menteeName.localeCompare(b.menteeName, "pt-BR"),
    };
    return list.sort(compare[sort]);
  }, [rows, query, status, sort]);

  function toggleSort(key: SortKey) {
    // Clicar de novo na mesma coluna volta pra ordem padrão.
    setSort((current) => (current === key ? "newest" : key));
  }

  function openProduct(row: ProductRow) {
    setLoadingId(row.id);
    startLoading(async () => {
      try {
        const [products, creatives] = await Promise.all([
          listMenteeProducts(row.menteeId),
          listProductCreatives(row.menteeId),
        ]);
        setOpen({ row, products, creatives });
      } catch {
        toast.error("Não foi possível abrir o produto.");
      } finally {
        setLoadingId(null);
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar produto ou mentorado..."
            className="h-10 pl-9"
          />
        </div>

        <Select
          items={Object.fromEntries(
            (Object.keys(STATUS_LABELS) as StatusFilter[]).map((k) => [k, `Status: ${STATUS_LABELS[k]}`]),
          )}
          value={status}
          onValueChange={(v) => v && setStatus(v as StatusFilter)}
        >
          <SelectTrigger className="h-10 w-full gap-2 sm:w-52" aria-label="Filtrar por status">
            <Filter className="size-4 text-muted-foreground" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos · {counts.all}</SelectItem>
            <SelectItem value="validated">
              <CheckCircle2 className="size-4 text-success" /> Validado · {counts.validated}
            </SelectItem>
            <SelectItem value="not_validated">
              <AlertTriangle className="size-4 text-amber-500" /> Não validado · {counts.not_validated}
            </SelectItem>
          </SelectContent>
        </Select>

        <Select
          items={Object.fromEntries(
            (Object.keys(SORT_LABELS) as SortKey[]).map((k) => [k, `Ordenar por: ${SORT_LABELS[k]}`]),
          )}
          value={sort}
          onValueChange={(v) => v && setSort(v as SortKey)}
        >
          <SelectTrigger className="h-10 w-full gap-2 sm:w-64" aria-label="Ordenar">
            <Layers className="size-4 text-muted-foreground" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
              <SelectItem key={k} value={k}>
                {SORT_LABELS[k]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-border bg-card">
        <table className="w-full min-w-[880px] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
              <th className="py-3 pr-3 pl-6 font-medium">
                <SortHeader label="Produto" active={sort === "name"} onClick={() => toggleSort("name")} />
              </th>
              <th className="px-3 py-3 font-medium">
                <SortHeader label="Mentorado" active={sort === "mentee"} onClick={() => toggleSort("mentee")} />
              </th>
              <th className="px-3 py-3 font-medium">Status</th>
              <th className="px-3 py-3 font-medium">Página de vendas</th>
              <th className="px-3 py-3 font-medium">Drive de criativos</th>
              <th className="py-3 pr-6 pl-3 font-medium">
                <SortHeader
                  label="Atualização"
                  active={sort === "updated"}
                  onClick={() => toggleSort("updated")}
                />
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-14 text-center text-sm text-muted-foreground">
                  {rows.length === 0 ? "Nenhum mentorado cadastrou produto ainda." : "Nenhum produto nesse filtro."}
                </td>
              </tr>
            ) : (
              visible.map((row) => {
                const validated = isValidated(row);
                return (
                  <tr
                    key={row.id}
                    className="group border-b border-border/60 transition-colors last:border-0 hover:bg-muted/30"
                  >
                    <td className="relative py-3 pr-3 pl-6">
                      <span
                        aria-hidden
                        className={cn(
                          "absolute top-2 bottom-2 left-2 w-1 rounded-full",
                          validated ? "bg-success" : "bg-amber-500",
                        )}
                      />
                      <button
                        type="button"
                        onClick={() => openProduct(row)}
                        className="flex items-center gap-3 text-left"
                        title="Abrir criativos"
                      >
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 font-heading text-lg font-semibold text-primary">
                          {loadingId === row.id ? <Loader2 className="size-4 animate-spin" /> : initials(row.name)}
                        </span>
                        <span className="min-w-0">
                          <span className="block max-w-56 truncate font-medium group-hover:text-primary">
                            {row.name}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {row.creatives === 0
                              ? "Sem criativos"
                              : `Validados: ${row.validatedCreatives} de ${row.creatives} criativo${row.creatives === 1 ? "" : "s"}`}
                          </span>
                        </span>
                      </button>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2.5" title={row.menteeEmail}>
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-medium text-secondary-foreground">
                          {initials(row.menteeName)}
                        </span>
                        <span className="max-w-36 truncate">{shortName(row.menteeName)}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      {validated ? (
                        <span className="inline-flex items-center gap-1.5 rounded-md border border-success/30 bg-success/10 px-2.5 py-1 text-xs font-medium text-success">
                          <CheckCircle2 className="size-3.5" /> Validado
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-600 dark:text-amber-400">
                          <AlertTriangle className="size-3.5" /> Não validado
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <LinkButton href={row.salesPageLink} icon={ExternalLink} label="Página de vendas" />
                    </td>
                    <td className="px-3 py-3">
                      <LinkButton href={row.creativeDriveLink} icon={FolderOpen} label="Drive de criativos" />
                    </td>
                    <td className="py-3 pr-6 pl-3 whitespace-nowrap text-muted-foreground">
                      {relativeDay(row.updatedAt, today)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={open !== null} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent className="flex h-[75vh] max-w-3xl flex-col gap-0 p-0 sm:max-w-3xl" showCloseButton>
          <DialogHeader className="shrink-0 border-b border-border p-4 pr-16">
            <DialogTitle>Produtos · {open?.row.menteeName}</DialogTitle>
          </DialogHeader>
          {open && (
            <ProdutosWorkspace
              key={open.row.id}
              initialProducts={open.products}
              initialCreatives={open.creatives}
              initialSelectedId={open.row.id}
              menteeId={open.row.menteeId}
              revalidateTarget="/dashboard/produtos"
              className="flex-1"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SortHeader({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("inline-flex items-center gap-1.5 hover:text-foreground", active && "text-foreground")}
    >
      {label}
      <ArrowUpDown className="size-3.5 opacity-70" />
    </button>
  );
}

function LinkButton({
  href,
  icon: Icon,
  label,
}: {
  href: string | null;
  icon: typeof ExternalLink;
  label: string;
}) {
  const base =
    "inline-flex items-center gap-2 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors";
  if (!href) {
    return (
      <span className={cn(base, "cursor-not-allowed border-border text-muted-foreground/60")} title="Sem link">
        <Icon className="size-3.5" /> {label}
      </span>
    );
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={cn(base, "border-primary/40 text-foreground hover:border-primary hover:bg-primary/10")}
    >
      <Icon className="size-3.5 text-primary" /> {label}
    </a>
  );
}
