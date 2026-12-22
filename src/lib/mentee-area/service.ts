import "server-only";
import { sys, type Tx } from "@/lib/db/client";
import { computeUnlockDate } from "./drip";
import type { CourseModule, Creative, Goal, Lesson, Material, Note, Product } from "./types";

/**
 * Área do mentorado do agendamento, direto nas tabelas public.* (mentee_id = id do usuário).
 * Roda como sistema, sem RLS: TODA consulta daqui precisa filtrar por `me`, o id da sessão,
 * nunca por um id vindo do navegador.
 */

const iso = (v: unknown) => new Date(v as string).toISOString();
const q = <T>(text: string, params: unknown[] = []) => sys((tx) => tx.q<T>(text, params));

async function one<T>(text: string, params: unknown[], error: string): Promise<T> {
  const [row] = await q<T>(text, params);
  if (!row) throw new Error(error);
  return row;
}

/** Sem linha em mentee_profiles não há o que ligar a esta conta. */
export async function hasMenteeProfile(me: string) {
  return (await q(`select 1 from public.mentee_profiles where id = $1`, [me])).length > 0;
}

/* ------------------------------------------------------------- Anotações */
const NOTE = "id, title, content, updated_at";
const note = (n: Note): Note => ({ ...n, updated_at: iso(n.updated_at) });

export async function listNotes(me: string) {
  return (await q<Note>(`select ${NOTE} from public.mentee_notes where mentee_id = $1 order by updated_at desc`, [me])).map(note);
}
export async function createNote(me: string) {
  return note(await one<Note>(`insert into public.mentee_notes (mentee_id, title, content) values ($1, 'Sem título', '') returning ${NOTE}`, [me], "Não foi possível criar a anotação."));
}
export async function updateNote(me: string, id: string, title: string, content: string) {
  return note(await one<Note>(
    `update public.mentee_notes set title = $3, content = $4, updated_at = now() where id = $2 and mentee_id = $1 returning ${NOTE}`,
    [me, id, title.trim() || "Sem título", content], "Não foi possível salvar a anotação."));
}
export async function deleteNote(me: string, id: string) {
  await one(`delete from public.mentee_notes where id = $2 and mentee_id = $1 returning id`, [me, id], "Não foi possível remover a anotação.");
}

/* ------------------------------------------------------------- Progresso */
export async function listGoals(me: string) {
  return q<Goal>(`select id, title, kind, is_completed, position from public.mentee_goals where mentee_id = $1 order by position`, [me]);
}
export async function toggleGoal(me: string, id: string, completed: boolean) {
  await one(
    `update public.mentee_goals set is_completed = $3, completed_at = case when $3 then now() end where id = $2 and mentee_id = $1 returning id`,
    [me, id, completed], "Não foi possível atualizar o item.");
}

/* ------------------------------------------------------------- Produtos e criativos */
const PRODUCT = "id, name, sales_page_link, creative_drive_link, created_at";
const CREATIVE = "id, product_id, title, link, validated, sales, test_date::text as test_date, created_at";
const dated = <T extends { created_at: string }>(r: T): T => ({ ...r, created_at: iso(r.created_at) });

export async function listProducts(me: string) {
  return (await q<Product>(`select ${PRODUCT} from public.mentee_products where mentee_id = $1 order by created_at desc`, [me])).map(dated);
}
export async function listCreatives(me: string) {
  return (await q<Creative>(`select ${CREATIVE} from public.mentee_product_creatives where mentee_id = $1 order by created_at`, [me])).map(dated);
}
export async function createProduct(me: string, name: string, salesPage: string, drive: string) {
  return dated(await one<Product>(
    `insert into public.mentee_products (mentee_id, name, sales_page_link, creative_drive_link) values ($1, $2, $3, $4) returning ${PRODUCT}`,
    [me, name.trim() || "Novo produto", salesPage, drive], "Não foi possível criar o produto."));
}
export async function renameProduct(me: string, id: string, name: string) {
  await one(`update public.mentee_products set name = $3, updated_at = now() where id = $2 and mentee_id = $1 returning id`,
    [me, id, name.trim() || "Novo produto"], "Não foi possível renomear o produto.");
}
export async function updateProductLinks(me: string, id: string, salesPage: string | null, drive: string | null) {
  await one(`update public.mentee_products set sales_page_link = $3, creative_drive_link = $4, updated_at = now() where id = $2 and mentee_id = $1 returning id`,
    [me, id, salesPage, drive], "Não foi possível salvar os links do produto.");
}
export async function deleteProduct(me: string, id: string) {
  await one(`delete from public.mentee_products where id = $2 and mentee_id = $1 returning id`, [me, id], "Não foi possível remover o produto.");
}
export async function createCreative(me: string, productId: string, c: { title: string; link: string; validated: boolean; sales: number; test_date: string | null }) {
  // O select garante que o produto é do próprio mentorado.
  return dated(await one<Creative>(
    `insert into public.mentee_product_creatives (product_id, mentee_id, title, link, validated, sales, test_date)
     select p.id, p.mentee_id, $3, $4, $5, $6, $7::date from public.mentee_products p where p.id = $2 and p.mentee_id = $1
     returning ${CREATIVE}`,
    [me, productId, c.title.trim() || "Novo criativo", c.link.trim(), c.validated, c.sales, c.test_date], "Não foi possível criar o criativo."));
}
export async function updateCreative(me: string, id: string, patch: Partial<Pick<Creative, "title" | "link" | "validated" | "sales" | "test_date">>) {
  const cols = (["title", "link", "validated", "sales", "test_date"] as const).filter((k) => patch[k] !== undefined);
  const set = cols.map((k, i) => `${k} = $${i + 3}${k === "test_date" ? "::date" : ""}`);
  await one(`update public.mentee_product_creatives set ${[...set, "updated_at = now()"].join(", ")} where id = $2 and mentee_id = $1 returning id`,
    [me, id, ...cols.map((k) => patch[k])], "Não foi possível salvar o criativo.");
}
export async function deleteCreative(me: string, id: string) {
  await one(`delete from public.mentee_product_creatives where id = $2 and mentee_id = $1 returning id`, [me, id], "Não foi possível remover o criativo.");
}

/* ------------------------------------------------------------- Aulas da mentoria */
const DEFAULT_LOCK_MESSAGE = "As Aulas estão sendo Gravadas. Em breve serão disponibilizadas.";

/** Trava global. Tabela ou linha ausente (ou erro de leitura) = travado, como no agendamento. */
export async function getAulasLock(): Promise<{ locked: boolean; message: string }> {
  const rows = await q<{ aulas_locked: boolean; aulas_locked_message: string }>(
    `select aulas_locked, aulas_locked_message from public.app_settings where id = 1`).catch(() => []);
  return { locked: rows[0]?.aulas_locked ?? true, message: rows[0]?.aulas_locked_message ?? DEFAULT_LOCK_MESSAGE };
}

/** Módulos e aulas com progresso. Aula travada sai sem vídeo e sem materiais. */
export async function listCourseContent(me: string): Promise<CourseModule[]> {
  return sys(async (tx: Tx) => {
    const [profile] = await tx.q<{ created_at: string }>(`select created_at from public.mentee_profiles where id = $1`, [me]);
    if (!profile) return [];
    type M = Omit<CourseModule, "lessons" | "locked" | "unlocksAt"> & { unlock_after_days: number | null };
    type L = Pick<Lesson, "id" | "title" | "video_url" | "duration_label"> & { module_id: string; unlock_after_days: number | null };
    const modules = await tx.q<M>(`select id, title, description, cover_image_url, unlock_after_days from public.course_modules order by position`);
    const lessons = await tx.q<L>(`select id, module_id, title, video_url, duration_label, unlock_after_days from public.course_lessons order by position`);
    const progress = await tx.q<{ lesson_id: string; completed: boolean; bookmarked: boolean }>(
      `select lesson_id, completed, bookmarked from public.mentee_lesson_progress where mentee_id = $1`, [me]);
    const materials = await tx.q<Material & { lesson_id: string }>(`select id, lesson_id, title, file_url from public.course_lesson_materials order by position`);

    const registeredAt = iso(profile.created_at);
    const now = Date.now();
    return modules.map(({ unlock_after_days, ...m }) => {
      const moduleDate = computeUnlockDate(registeredAt, unlock_after_days);
      const moduleLocked = !!moduleDate && moduleDate.getTime() > now;
      return {
        ...m,
        locked: moduleLocked,
        unlocksAt: moduleDate?.toISOString() ?? null,
        lessons: lessons.filter((l) => l.module_id === m.id).map((l) => {
          const own = computeUnlockDate(registeredAt, l.unlock_after_days);
          const locked = moduleLocked || (!!own && own.getTime() > now);
          const date = moduleLocked && (!own || moduleDate! > own) ? moduleDate : own;
          const p = progress.find((r) => r.lesson_id === l.id);
          return {
            id: l.id, title: l.title, duration_label: l.duration_label,
            video_url: locked ? null : l.video_url,
            materials: locked ? [] : materials.filter((x) => x.lesson_id === l.id).map(({ id, title, file_url }) => ({ id, title, file_url })),
            completed: p?.completed ?? false,
            bookmarked: p?.bookmarked ?? false,
            locked,
            unlocksAt: date?.toISOString() ?? null,
          };
        }),
      };
    });
  });
}

export async function setLessonProgress(me: string, lessonId: string, field: "completed" | "bookmarked", value: boolean) {
  if ((await getAulasLock()).locked) throw new Error("As aulas ainda não estão liberadas.");
  const lesson = (await listCourseContent(me)).flatMap((m) => m.lessons).find((l) => l.id === lessonId);
  if (!lesson || lesson.locked) throw new Error("Aula indisponível.");
  const extra = field === "completed" ? { col: ", completed_at", val: ", case when $3 then now() end", set: ", completed_at = excluded.completed_at" } : { col: "", val: "", set: "" };
  await q(
    `insert into public.mentee_lesson_progress (mentee_id, lesson_id, ${field}, updated_at${extra.col}) values ($1, $2, $3, now()${extra.val})
     on conflict (mentee_id, lesson_id) do update set ${field} = excluded.${field}, updated_at = now()${extra.set}`,
    [me, lessonId, value]);
}
