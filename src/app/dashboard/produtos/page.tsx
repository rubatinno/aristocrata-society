import { ProductsBoard, type ProductRow } from "@/components/dashboard/products-board";
import { requireMentor } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import type { MenteeProduct, MenteeProductCreative, MenteeProfile } from "@/lib/types";

export default async function ProdutosPage() {
  await requireMentor();

  // Todos os produtos de todos os mentorados — service role pra não depender
  // de qual mentor está logado.
  const admin = createAdminClient();
  const [{ data: products }, { data: creatives }, { data: mentees }] = await Promise.all([
    admin.from("mentee_products").select("*").order("created_at", { ascending: false }),
    admin.from("mentee_product_creatives").select("product_id, validated, updated_at"),
    admin.from("mentee_profiles").select("id, email, full_name"),
  ]);

  const menteeById = new Map(
    ((mentees as Pick<MenteeProfile, "id" | "email" | "full_name">[]) ?? []).map((m) => [m.id, m]),
  );

  const statsByProduct = new Map<string, { creatives: number; validated: number; lastUpdate: string }>();
  for (const c of (creatives as Pick<MenteeProductCreative, "product_id" | "validated" | "updated_at">[]) ?? []) {
    const stats = statsByProduct.get(c.product_id) ?? { creatives: 0, validated: 0, lastUpdate: c.updated_at };
    stats.creatives += 1;
    if (c.validated) stats.validated += 1;
    if (c.updated_at > stats.lastUpdate) stats.lastUpdate = c.updated_at;
    statsByProduct.set(c.product_id, stats);
  }

  const rows: ProductRow[] = ((products as MenteeProduct[]) ?? []).map((product) => {
    const mentee = menteeById.get(product.mentee_id);
    const stats = statsByProduct.get(product.id);
    const lastUpdate =
      stats && stats.lastUpdate > product.updated_at ? stats.lastUpdate : product.updated_at;
    return {
      id: product.id,
      name: product.name,
      menteeId: product.mentee_id,
      menteeName: mentee?.full_name?.trim() || mentee?.email || "Mentorado",
      menteeEmail: mentee?.email ?? "",
      salesPageLink: product.sales_page_link,
      creativeDriveLink: product.creative_drive_link,
      creatives: stats?.creatives ?? 0,
      validatedCreatives: stats?.validated ?? 0,
      createdAt: product.created_at,
      updatedAt: lastUpdate,
    };
  });

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">Produtos</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Todos os produtos dos mentorados num lugar só. Um produto conta como validado quando tem pelo
          menos um criativo validado. Clique no nome pra abrir os criativos.
        </p>
      </div>
      <ProductsBoard rows={rows} today={today} />
    </div>
  );
}
