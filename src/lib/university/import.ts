import "server-only";
import { z } from "zod";
import type { Tx } from "@/lib/db/client";
import { audit } from "@/lib/audit";

/**
 * Formato canônico de importação do catálogo (JSON ou CSV).
 * Documentado em UNIVERSITY_INTEGRATION.md. Upsert por `external_id`.
 */
export const importRow = z.object({
  external_id: z.string().trim().min(1, "external_id obrigatório").max(120),
  title: z.string().trim().min(2).max(240),
  description: z.string().max(4000).optional().nullable(),
  duration_minutes: z.coerce.number().int().min(1).max(600),
  url: z.string().trim().url().refine((u) => u.startsWith("https://"), "url precisa ser https").optional().nullable().or(z.literal("")),
  difficulty: z.enum(["iniciante", "intermediario", "avancado"]).optional().default("iniciante"),
  tracks: z.array(z.enum(["direct", "organic"])).optional().default([]),
  skills: z.array(z.string().max(60)).optional().default([]),
  tags: z.array(z.string().max(60)).optional().default([]),
  prerequisites: z.array(z.string().max(120)).optional().default([]),
  objectives: z.array(z.string().max(300)).optional().default([]),
  priority: z.coerce.number().int().min(1).max(5).optional().default(3),
  status: z.enum(["draft", "published", "archived"]).optional().default("published"),
  graduation: z.string().max(160).optional().nullable(),
  campus: z.string().max(160).optional().nullable(),
  subject: z.string().max(160).optional().nullable(),
  module: z.string().max(160).optional().nullable(),
  order: z.coerce.number().int().min(0).max(100000).optional().default(0),
  transcript: z.string().max(500_000).optional().nullable(),
  updated_at: z.string().optional().nullable(),
});
export type ImportRow = z.infer<typeof importRow>;

const LIST_FIELDS = ["tracks", "skills", "tags", "prerequisites", "objectives"] as const;

/** CSV simples com aspas (RFC 4180). Campos de lista separados por "|". */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === "," || c === ";") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((f) => f.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== "")) rows.push(row);
  const [header, ...data] = rows;
  if (!header) return [];
  const keys = header.map((h) => h.trim().toLowerCase());
  return data.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

export function parseCatalogImport(format: "json" | "csv", text: string): { rows: ImportRow[]; errors: string[] } {
  const errors: string[] = [];
  let raw: unknown[];
  try {
    if (format === "json") {
      const j = JSON.parse(text);
      raw = Array.isArray(j) ? j : Array.isArray(j?.lessons) ? j.lessons : [];
      if (!raw.length) errors.push("JSON sem aulas: envie um array ou { \"lessons\": [...] }.");
    } else {
      raw = parseCsv(text).map((r) => {
        const o: Record<string, unknown> = { ...r };
        for (const f of LIST_FIELDS) o[f] = r[f] ? r[f]!.split("|").map((s) => s.trim()).filter(Boolean) : [];
        for (const k of Object.keys(o)) if (o[k] === "") delete o[k];
        return o;
      });
    }
  } catch (e) {
    return { rows: [], errors: [`Não foi possível ler o arquivo: ${(e as Error).message}`] };
  }
  const rows: ImportRow[] = [];
  const seen = new Set<string>();
  raw.forEach((r, i) => {
    const p = importRow.safeParse(r);
    if (!p.success) {
      errors.push(`Linha ${i + 1}: ${p.error.issues.map((x) => `${x.path.join(".")} ${x.message}`).join("; ")}`);
      return;
    }
    if (seen.has(p.data.external_id)) {
      errors.push(`Linha ${i + 1}: external_id duplicado (${p.data.external_id}).`);
      return;
    }
    seen.add(p.data.external_id);
    rows.push(p.data);
  });
  return { rows, errors };
}

async function node(tx: Tx, table: string, parentCol: string | null, parentId: string | null, name: string): Promise<string> {
  const where = parentCol ? `and ${parentCol} is not distinct from $2` : "";
  const params = parentCol ? [name, parentId] : [name];
  const [found] = await tx.q<{ id: string }>(`select id from ${table} where name = $1 ${where} limit 1`, params);
  if (found) return found.id;
  const cols = parentCol ? `(name, ${parentCol})` : "(name)";
  const vals = parentCol ? "($1, $2)" : "($1)";
  const [created] = await tx.q<{ id: string }>(`insert into ${table} ${cols} values ${vals} returning id`, params);
  return created!.id;
}

/** Grava as aulas (upsert) e registra o log de sincronização. Roda na transação do admin (RLS). */
export async function importCatalog(tx: Tx, rows: ImportRow[], method: string, actorId: string, parseErrors: string[]) {
  const [log] = await tx.q<{ id: string }>(
    `insert into integration_sync_logs (provider, method, status, triggered_by) values ('university', $1, 'running', $2) returning id`,
    [method, actorId],
  );
  let created = 0;
  let updated = 0;
  const errors = [...parseErrors];
  const skillMap = new Map((await tx.q<{ id: string; slug: string }>(`select id, slug from skills`)).map((s) => [s.slug, s.id]));
  const idByExternal = new Map<string, string>();

  for (const r of rows) {
    let moduleId: string | null = null;
    if (r.module || r.subject || r.campus || r.graduation) {
      const g = r.graduation ? await node(tx, "university_graduations", null, null, r.graduation) : null;
      const c = r.campus ? await node(tx, "university_campuses", "graduation_id", g, r.campus) : null;
      const s = r.subject ? await node(tx, "university_subjects", "campus_id", c, r.subject) : null;
      moduleId = await node(tx, "university_modules", "subject_id", s, r.module ?? "Geral");
    }
    const [res] = await tx.q<{ id: string; inserted: boolean }>(
      `insert into university_lessons (external_id, title, description, duration_minutes, url, difficulty, tracks, tags,
          learning_objectives, priority, status, module_id, sort, transcript, source, external_updated_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       on conflict (external_id) do update set title = excluded.title, description = excluded.description,
          duration_minutes = excluded.duration_minutes, url = excluded.url, difficulty = excluded.difficulty,
          tracks = excluded.tracks, tags = excluded.tags, learning_objectives = excluded.learning_objectives,
          priority = excluded.priority, status = excluded.status, module_id = coalesce(excluded.module_id, university_lessons.module_id),
          sort = excluded.sort, transcript = coalesce(excluded.transcript, university_lessons.transcript),
          external_updated_at = excluded.external_updated_at, updated_at = now()
       returning id, (xmax = 0) as inserted`,
      [r.external_id, r.title, r.description ?? null, r.duration_minutes, r.url || null, r.difficulty, r.tracks, r.tags,
       r.objectives, r.priority, r.status, moduleId, r.order, r.transcript ?? null, method === "csv" ? "csv" : method === "json" ? "json" : "api",
       r.updated_at ? new Date(r.updated_at) : null],
    );
    idByExternal.set(r.external_id, res!.id);
    if (res!.inserted) created++;
    else updated++;
    await tx.q(`delete from lesson_skills where lesson_id = $1`, [res!.id]);
    for (const slug of r.skills) {
      const sid = skillMap.get(slug);
      if (sid) await tx.q(`insert into lesson_skills (lesson_id, skill_id) values ($1, $2) on conflict do nothing`, [res!.id, sid]);
      else errors.push(`${r.external_id}: competência desconhecida "${slug}" ignorada.`);
    }
  }

  // Pré-requisitos depois de todas as aulas existirem (podem referenciar aulas do mesmo lote).
  for (const r of rows) {
    const lid = idByExternal.get(r.external_id)!;
    await tx.q(`delete from lesson_prerequisites where lesson_id = $1`, [lid]);
    for (const ext of r.prerequisites) {
      let pid = idByExternal.get(ext);
      if (!pid) pid = (await tx.q<{ id: string }>(`select id from university_lessons where external_id = $1`, [ext]))[0]?.id;
      if (!pid) errors.push(`${r.external_id}: pré-requisito "${ext}" não existe no catálogo.`);
      else if (pid !== lid) await tx.q(`insert into lesson_prerequisites (lesson_id, prerequisite_id) values ($1, $2) on conflict do nothing`, [lid, pid]);
    }
  }

  // Ciclos de pré-requisito quebram a ordem topológica: remove as arestas do lote que fecham ciclo.
  for (const r of rows) {
    const lid = idByExternal.get(r.external_id)!;
    const [cyc] = await tx.q<{ n: number }>(
      `with recursive chain(id) as (select prerequisite_id from lesson_prerequisites where lesson_id = $1
         union select lp.prerequisite_id from lesson_prerequisites lp join chain c on lp.lesson_id = c.id)
       select count(*)::int as n from chain where id = $1`, [lid]);
    if (cyc && cyc.n > 0) {
      await tx.q(`delete from lesson_prerequisites where lesson_id = $1`, [lid]);
      errors.push(`${r.external_id}: pré-requisitos formavam um ciclo e foram descartados.`);
    }
  }

  await tx.q(
    `update integration_sync_logs set status = $2, finished_at = now(), stats = $3, errors = $4 where id = $1`,
    [log!.id, errors.length ? "partial" : "success", JSON.stringify({ created, updated, received: rows.length }), JSON.stringify(errors.slice(0, 200))],
  );
  await tx.q(`update integration_connections set last_sync_at = now(), status = 'configured', method = coalesce(method, $1) where provider = 'university'`, [method]);
  await audit(tx, actorId, "catalog.imported", "university_lessons", null, { method, created, updated, errors: errors.length });
  return { created, updated, errors };
}
