import "server-only";
import { txRun as sys } from "./service";
import { Regra } from "./pessoas";

/**
 * O que a equipe registra sobre o mentorado (links, grupo, resumo, metas) e as aulas da mentoria.
 * Anotações, ofertas e criativos usam src/lib/mentee-area/service.ts com o id do mentorado.
 * Quem chama confere que é da equipe.
 */
const q = <T>(text: string, params: unknown[] = []) => sys((tx) => tx.q<T>(text, params));
const http = (u: string) => { if (!/^https?:\/\//i.test(u)) throw new Regra("Informe uma URL válida (começando com http:// ou https://)."); return u; };

export const listarLinks = (approvedId: string) => q<{ id: string; title: string; url: string }>(`select id, title, url from public.mentee_links where mentee_id = $1 order by created_at desc`, [approvedId]);
export async function novoLink(approvedId: string, title: string, url: string, by: string) {
  if (!title) throw new Regra("Dê um nome para o link.");
  await q(`insert into public.mentee_links (mentee_id, title, url, added_by) values ($1, $2, $3, (select id from public.profiles where id = $4))`, [approvedId, title, http(url), by]);
}
export const apagarLink = (id: string) => q(`delete from public.mentee_links where id = $1`, [id]);
export const salvarGrupo = (approvedId: string, url: string) => q(`update public.approved_mentees set group_link = $2 where id = $1`, [approvedId, url ? http(url) : null]);
export async function grupos(emails: string[]) {
  if (!emails.length) return new Map<string, string>();
  const rows = await q<{ email: string; group_link: string }>(`select email, group_link from public.approved_mentees where group_link is not null`);
  return new Map(rows.map((r) => [r.email, r.group_link]));
}

export const resumo = async (menteeId: string) => (await q<{ content: string }>(`select content from public.mentee_summaries where mentee_id = $1`, [menteeId]))[0]?.content ?? "";
export const salvarResumo = (menteeId: string, content: string) =>
  q(`insert into public.mentee_summaries (mentee_id, content, updated_at) values ($1, $2, now()) on conflict (mentee_id) do update set content = excluded.content, updated_at = now()`, [menteeId, content]);

export async function novaMeta(menteeId: string, title: string, kind: "tarefa" | "meta", by: string) {
  if (!title) throw new Regra("Escreva o item.");
  await q(`insert into public.mentee_goals (mentee_id, title, kind, position, added_by)
           values ($1, $2, $3, (select coalesce(max(position), -1) + 1 from public.mentee_goals where mentee_id = $1), (select id from public.profiles where id = $4))`, [menteeId, title, kind, by]);
}
export const apagarMeta = (menteeId: string, id: string) => q(`delete from public.mentee_goals where id = $2 and mentee_id = $1`, [menteeId, id]);

/* ------------------------------------------------------------------ produtos (quadro geral) */
export interface LinhaProduto { id: string; name: string; mentee_id: string; mentee: string; email: string; sales_page_link: string | null; creative_drive_link: string | null; creatives: number; validated: number; created_at: string; updated_at: string }
export const quadroProdutos = () => q<LinhaProduto>(
  `select p.id, p.name, p.mentee_id, coalesce(nullif(trim(m.full_name), ''), m.email, 'Mentorado') as mentee, coalesce(m.email, '') as email,
          p.sales_page_link, p.creative_drive_link, count(c.id)::int as creatives, count(c.id) filter (where c.validated)::int as validated,
          p.created_at::text, greatest(p.updated_at, coalesce(max(c.updated_at), p.updated_at))::text as updated_at
     from public.mentee_products p left join public.mentee_profiles m on m.id = p.mentee_id
     left join public.mentee_product_creatives c on c.product_id = p.id
    group by p.id, m.id order by p.created_at desc`);

/* ------------------------------------------------------------------ aulas da mentoria (só admin) */
export interface Modulo { id: string; title: string; description: string | null; cover_image_url: string | null; unlock_after_days: number | null; lessons: Aula[] }
export interface Aula { id: string; module_id: string; title: string; video_url: string | null; duration_label: string | null; unlock_after_days: number | null; materials: { id: string; title: string; file_url: string }[] }

export async function arvoreAulas(): Promise<Modulo[]> {
  const mods = await q<Modulo>(`select id, title, description, cover_image_url, unlock_after_days from public.course_modules order by position`);
  const aulas = await q<Aula>(`select id, module_id, title, video_url, duration_label, unlock_after_days from public.course_lessons order by position`);
  const mats = await q<{ id: string; lesson_id: string; title: string; file_url: string }>(`select id, lesson_id, title, file_url from public.course_lesson_materials order by position`);
  return mods.map((m) => ({ ...m, lessons: aulas.filter((a) => a.module_id === m.id).map((a) => ({ ...a, materials: mats.filter((x) => x.lesson_id === a.id) })) }));
}
export const trava = async () => (await q<{ aulas_locked: boolean }>(`select aulas_locked from public.app_settings where id = 1`))[0]?.aulas_locked ?? true;
export const travar = (locked: boolean) => q(`insert into public.app_settings (id, aulas_locked, updated_at) values (1, $1, now()) on conflict (id) do update set aulas_locked = excluded.aulas_locked, updated_at = now()`, [locked]);

export async function salvarModulo(id: string | null, m: { title: string; description: string; cover: string; days: number | null }) {
  if (!m.title) throw new Regra("Informe o nome do módulo.");
  const v = [m.title, m.description || null, m.cover || null, m.days];
  if (id) await q(`update public.course_modules set title = $2, description = $3, cover_image_url = $4, unlock_after_days = $5, updated_at = now() where id = $1`, [id, ...v]);
  else await q(`insert into public.course_modules (title, description, cover_image_url, unlock_after_days, position) values ($1, $2, $3, $4, (select coalesce(max(position), -1) + 1 from public.course_modules))`, v);
}
export async function salvarAula(id: string | null, moduleId: string, a: { title: string; video: string; duration: string; days: number | null }) {
  if (!a.title) throw new Regra("Informe o nome da aula.");
  const v = [a.title, a.video || null, a.duration || null, a.days];
  if (id) await q(`update public.course_lessons set title = $2, video_url = $3, duration_label = $4, unlock_after_days = $5, updated_at = now() where id = $1`, [id, ...v]);
  else await q(`insert into public.course_lessons (title, video_url, duration_label, unlock_after_days, module_id, position) values ($1, $2, $3, $4, $5, (select coalesce(max(position), -1) + 1 from public.course_lessons where module_id = $5))`, [...v, moduleId]);
}
/** Troca de posição com o vizinho. */
export function mover(tipo: "modulo" | "aula", id: string, dir: -1 | 1) {
  const t = tipo === "modulo" ? "public.course_modules" : "public.course_lessons";
  return sys(async (tx) => {
    const rows = await tx.q<{ id: string; position: number }>(
      tipo === "modulo" ? `select id, position from ${t} where $1::uuid is not null order by position`
        : `select id, position from ${t} where module_id = (select module_id from ${t} where id = $1) order by position`, [id]);
    const i = rows.findIndex((r) => r.id === id), a = rows[i], b = rows[i + dir];
    if (!a || !b) return;
    await tx.q(`update ${t} set position = $2 where id = $1`, [a.id, b.position]);
    await tx.q(`update ${t} set position = $2 where id = $1`, [b.id, a.position]);
  });
}
export const apagarModulo = (id: string) => q(`delete from public.course_modules where id = $1`, [id]);
export const apagarAula = (id: string) => q(`delete from public.course_lessons where id = $1`, [id]);

const storage = () => {
  const base = (process.env.SUPABASE_AUTH_URL ?? process.env.SUPABASE_URL)?.replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return base && key ? { base, headers: { Authorization: `Bearer ${key}`, apikey: key } } : null;
};
/** Material por arquivo (bucket lesson-materials, como no agendamento) ou por link. */
export async function novoMaterial(lessonId: string, title: string, url: string, file: File | null) {
  if (!title) throw new Regra("Informe um nome pro material.");
  let fileUrl = url;
  if (file && file.size) {
    const s = storage();
    if (!s) throw new Regra("O envio de arquivos ainda não foi configurado. Cole o link do material.");
    const path = `${lessonId}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9.\-_]/g, "_")}`;
    const res = await fetch(`${s.base}/storage/v1/object/lesson-materials/${path}`, { method: "POST", headers: { ...s.headers, "Content-Type": file.type || "application/octet-stream" }, body: await file.arrayBuffer() });
    if (!res.ok) throw new Regra("Não foi possível enviar o arquivo.");
    fileUrl = `${s.base}/storage/v1/object/public/lesson-materials/${path}`;
  }
  if (!fileUrl) throw new Regra("Selecione um arquivo ou cole um link.");
  await q(`insert into public.course_lesson_materials (lesson_id, title, file_url, position) values ($1, $2, $3, (select coalesce(max(position), -1) + 1 from public.course_lesson_materials where lesson_id = $1))`, [lessonId, title, http(fileUrl)]);
}
export async function apagarMaterial(id: string) {
  const [m] = await q<{ file_url: string }>(`delete from public.course_lesson_materials where id = $1 returning file_url`, [id]);
  const s = storage(), path = m?.file_url.split("/lesson-materials/")[1];
  if (s && path) await fetch(`${s.base}/storage/v1/object/lesson-materials/${path}`, { method: "DELETE", headers: s.headers }).catch(() => undefined);
}
