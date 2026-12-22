import "server-only";
import { sys } from "@/lib/db/client";

/**
 * Histórico que o mentorado acumulou no agendamento (mesmo Supabase): resumo,
 * anotações das chamadas, metas/tarefas, ofertas com criativos e links.
 * Só leitura. `mentee_id` dessas tabelas é o id do login (= society.profiles.id).
 */
export interface HistoricoAgendamento {
  resumo: { texto: string; atualizado: string } | null;
  notas: { id: string; titulo: string; texto: string; criado: string; atualizado: string }[];
  metas: { id: string; titulo: string; tipo: string | null; feita: boolean; feitaEm: string | null; criado: string }[];
  ofertas: { id: string; nome: string; pagina: string | null; drive: string | null; criado: string; criativos: { titulo: string; link: string | null; validado: boolean; vendas: number; teste: string | null }[] }[];
  links: { titulo: string; url: string }[];
}

/** HTML do editor do agendamento → texto simples (sem executar nada do HTML). */
export function htmlParaTexto(html: string | null): string {
  if (!html) return "";
  return html
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<\/(p|li|h\d|div)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function historicoAgendamento(userId: string, email: string): Promise<HistoricoAgendamento> {
  return sys(async (tx) => {
    const [s] = await tx.q<{ content: string; updated_at: string }>(`select content, updated_at::text from public.mentee_summaries where mentee_id = $1`, [userId]);
    const notas = await tx.q<{ id: string; title: string | null; content: string | null; created_at: string; updated_at: string }>(
      `select id, title, content, created_at::text, updated_at::text from public.mentee_notes where mentee_id = $1 order by created_at desc`, [userId]);
    const metas = await tx.q<{ id: string; title: string; kind: string | null; is_completed: boolean; completed_at: string | null; created_at: string }>(
      `select id, title, kind, is_completed, completed_at::text, created_at::text from public.mentee_goals where mentee_id = $1 order by is_completed, position, created_at`, [userId]);
    const prods = await tx.q<{ id: string; name: string; sales_page_link: string | null; creative_drive_link: string | null; created_at: string }>(
      `select id, name, sales_page_link, creative_drive_link, created_at::text from public.mentee_products where mentee_id = $1 order by created_at desc`, [userId]);
    const cria = await tx.q<{ product_id: string; title: string; link: string | null; validated: boolean; sales: number; test_date: string | null }>(
      `select product_id, title, link, validated, coalesce(sales, 0)::int as sales, test_date::text from public.mentee_product_creatives where mentee_id = $1 order by created_at`, [userId]);
    const links = await tx.q<{ title: string; url: string }>(
      `select l.title, l.url from public.mentee_links l join public.approved_mentees a on a.id = l.mentee_id where a.email = $1 order by l.created_at`, [email.toLowerCase()]);
    return {
      resumo: s ? { texto: htmlParaTexto(s.content), atualizado: s.updated_at } : null,
      notas: notas.map((n) => ({ id: n.id, titulo: n.title ?? "Anotação", texto: htmlParaTexto(n.content), criado: n.created_at, atualizado: n.updated_at })),
      metas: metas.map((m) => ({ id: m.id, titulo: m.title, tipo: m.kind, feita: m.is_completed, feitaEm: m.completed_at, criado: m.created_at })),
      ofertas: prods.map((p) => ({ id: p.id, nome: p.name, pagina: p.sales_page_link, drive: p.creative_drive_link, criado: p.created_at,
        criativos: cria.filter((c) => c.product_id === p.id).map((c) => ({ titulo: c.title, link: c.link, validado: c.validated, vendas: c.sales, teste: c.test_date })) })),
      links: links.map((l) => ({ titulo: l.title, url: l.url })),
    };
  });
}
