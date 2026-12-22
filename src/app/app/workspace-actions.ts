"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { asUser } from "@/lib/db/client";
import { requireStudent } from "@/lib/auth/session";
import { notify } from "@/lib/notifications";
import { MODULES, type FieldDef, type ModuleKey } from "@/lib/workspace/modules";
import { answerWithAi } from "@/lib/ai/mentor";

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const uuid = z.string().uuid();

const PATHS: Record<ModuleKey, string> = { offers: "/app/operacoes", notes: "/app/notas", achievements: "/app/conquistas", reports: "/app/relatorios" };

function fieldSchema(f: FieldDef): z.ZodType<unknown> {
  const opt = <T extends z.ZodType>(s: T) => (f.required ? s : s.nullable());
  switch (f.type) {
    case "text":
    case "textarea": {
      const s = z.string().trim().max(f.max ?? 4000);
      return f.required ? s.min(1, `Preencha "${f.label}".`) : s.transform((v) => v || null).nullable();
    }
    case "url":
      return z.string().trim().max(f.max ?? 600).refine((v) => !v || /^https?:\/\//.test(v), "O link precisa começar com https://").transform((v) => v || null).nullable();
    case "date":
      return opt(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, `Data inválida em "${f.label}".`));
    case "select":
      return opt(z.enum(f.options!.map((o) => o.value) as [string, ...string[]]));
    case "money":
      return z.number().min(0).max(10_000_000).nullable().transform((v) => (v == null ? null : Math.round(v * 100)));
    case "number":
      return z.number().int().min(f.min ?? 0).max(f.max ?? 1_000_000).nullable();
    case "checkbox":
      return z.boolean();
  }
}

export async function saveRecord(key: ModuleKey, id: string | null, values: Record<string, unknown>): Promise<R> {
  const user = await requireStudent();
  const mod = MODULES[key];
  if (!mod) return { ok: false, error: "Módulo inválido." };
  const shape = Object.fromEntries(mod.fields.map((f) => [f.name, fieldSchema(f)]));
  const parsed = z.object(shape).safeParse(values);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const cols = mod.fields.map((f) => f.name);
  const vals = cols.map((c) => (parsed.data as Record<string, unknown>)[c] ?? null);
  try {
    await asUser(user.id, async (tx) => {
      if (id) {
        const rid = uuid.parse(id);
        const set = cols.map((c, i) => `${c} = $${i + 3}`).join(", ");
        const r = await tx.q(`update ${mod.table} set ${set}, updated_at = now() where id = $1 and student_id = $2 returning id`, [rid, user.id, ...vals]);
        if (!r.length) throw new Error("NOT_FOUND");
      } else {
        const ph = cols.map((_, i) => `$${i + 2}`).join(", ");
        await tx.q(`insert into ${mod.table} (student_id, ${cols.join(", ")}) values ($1, ${ph})`, [user.id, ...vals]);
      }
    });
  } catch (err) {
    const msg = String((err as Error).message);
    if (msg.includes("NOT_FOUND")) return { ok: false, error: "Registro não encontrado." };
    if (msg.includes("duplicate key") && key === "reports") return { ok: false, error: "Já existe um relatório para essa semana. Edite o que está lá." };
    throw err;
  }
  revalidatePath(PATHS[key]);
  return { ok: true };
}

export async function deleteRecord(key: ModuleKey, id: string): Promise<R> {
  const user = await requireStudent();
  const mod = MODULES[key];
  if (!mod) return { ok: false, error: "Módulo inválido." };
  const r = await asUser(user.id, (tx) => tx.q(`delete from ${mod.table} where id = $1 and student_id = $2 returning id`, [uuid.parse(id), user.id]));
  if (!r.length) return { ok: false, error: "Registro não encontrado." };
  revalidatePath(PATHS[key]);
  return { ok: true };
}

/* ---------------------------------------------------------------- Deep Work */
export async function startFocus(intention: string, plannedMinutes: number): Promise<R> {
  const user = await requireStudent();
  const p = z.object({ intention: z.string().trim().min(1, "Diga no que você vai focar.").max(300), planned: z.number().int().min(5).max(480) })
    .safeParse({ intention, planned: plannedMinutes });
  if (!p.success) return { ok: false, error: p.error.issues[0]!.message };
  try {
    await asUser(user.id, (tx) => tx.q(`insert into focus_sessions (student_id, intention, planned_minutes) values ($1, $2, $3)`, [user.id, p.data.intention, p.data.planned]));
  } catch (err) {
    if (String((err as Error).message).includes("focus_sessions_one_open")) return { ok: false, error: "Já existe uma sessão em andamento." };
    throw err;
  }
  revalidatePath("/app/foco");
  return { ok: true };
}

export async function finishFocus(id: string, outcome: string, discard = false): Promise<R> {
  const user = await requireStudent();
  const sid = uuid.parse(id);
  await asUser(user.id, async (tx) => {
    if (discard) await tx.q(`delete from focus_sessions where id = $1 and student_id = $2 and ended_at is null`, [sid, user.id]);
    else await tx.q(
      `update focus_sessions set ended_at = now(), outcome = $3,
              minutes = least(720, greatest(0, round(extract(epoch from now() - started_at) / 60)))::int
        where id = $1 and student_id = $2 and ended_at is null`,
      [sid, user.id, outcome.trim().slice(0, 1000) || null],
    );
  });
  revalidatePath("/app/foco");
  return { ok: true };
}

export async function logFocus(intention: string, minutes: number, day: string, outcome: string): Promise<R> {
  const user = await requireStudent();
  const p = z.object({ intention: z.string().trim().min(1, "Diga no que você focou.").max(300), minutes: z.number().int().min(5).max(720), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })
    .safeParse({ intention, minutes, day });
  if (!p.success) return { ok: false, error: p.error.issues[0]!.message };
  await asUser(user.id, (tx) => tx.q(
    `insert into focus_sessions (student_id, intention, planned_minutes, started_at, ended_at, minutes, outcome)
     values ($1, $2, $3, ($4::date + time '12:00') at time zone $6, ($4::date + time '12:00') at time zone $6 + make_interval(mins => $3), $3, $5)`,
    [user.id, p.data.intention, p.data.minutes, p.data.day, outcome.trim().slice(0, 1000) || null, user.timezone],
  ));
  revalidatePath("/app/foco");
  return { ok: true };
}

/* ---------------------------------------------------------------- Documentos */
const MAX_FILE = 5 * 1024 * 1024;

export async function saveDocument(form: FormData): Promise<R> {
  const user = await requireStudent();
  const id = form.get("id") ? String(form.get("id")) : null;
  const p = z.object({
    title: z.string().trim().min(1, "Dê um título.").max(200),
    description: z.string().trim().max(3000),
    link: z.string().trim().max(600).refine((v) => !v || /^https?:\/\//.test(v), "O link precisa começar com https://"),
  }).safeParse({ title: form.get("title"), description: form.get("description") ?? "", link: form.get("link") ?? "" });
  if (!p.success) return { ok: false, error: p.error.issues[0]!.message };
  const file = form.get("file");
  const hasFile = file instanceof File && file.size > 0;
  if (hasFile && file.size > MAX_FILE) return { ok: false, error: "Arquivo acima de 5 MB. Envie um link do Drive no lugar." };
  if (!id && !hasFile && !p.data.link && !p.data.description) return { ok: false, error: "Anexe um arquivo, cole um link ou escreva o conteúdo." };
  const bytes = hasFile ? Buffer.from(await file.arrayBuffer()) : null;
  await asUser(user.id, async (tx) => {
    if (id) {
      await tx.q(
        `update student_documents set title = $3, description = $4, link_url = $5, updated_at = now(),
                file_name = coalesce($6, file_name), file_type = coalesce($7, file_type), file_size = coalesce($8, file_size), file_data = coalesce($9, file_data),
                status = case when status = 'approved' then 'approved' else 'draft' end
          where id = $1 and student_id = $2`,
        [uuid.parse(id), user.id, p.data.title, p.data.description || null, p.data.link || null,
         hasFile ? file.name.slice(0, 200) : null, hasFile ? (file.type || "application/octet-stream").slice(0, 120) : null, hasFile ? file.size : null, bytes],
      );
    } else {
      await tx.q(
        `insert into student_documents (student_id, title, description, link_url, file_name, file_type, file_size, file_data)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [user.id, p.data.title, p.data.description || null, p.data.link || null,
         hasFile ? file.name.slice(0, 200) : null, hasFile ? (file.type || "application/octet-stream").slice(0, 120) : null, hasFile ? file.size : null, bytes],
      );
    }
  });
  revalidatePath("/app/documentos");
  return { ok: true };
}

export async function submitDocument(id: string): Promise<R> {
  const user = await requireStudent();
  const did = uuid.parse(id);
  const ok = await asUser(user.id, async (tx) => {
    const [d] = await tx.q<{ title: string }>(
      `update student_documents set status = 'submitted', submitted_at = now(), updated_at = now()
        where id = $1 and student_id = $2 and status in ('draft', 'needs_fix') returning title`, [did, user.id]);
    if (!d) return false;
    const mentors = await tx.q<{ mentor_id: string }>(`select mentor_id from mentor_assignments where student_id = $1 and active`, [user.id]);
    for (const m of mentors) {
      await notify(tx, { userId: m.mentor_id, category: "documents", title: `${user.fullName.split(" ")[0]} enviou uma entrega`, body: d.title, link: "/admin/entregas", dedupeKey: `delivery:${did}:${Date.now()}` });
    }
    return true;
  });
  if (!ok) return { ok: false, error: "Esse documento não pode ser enviado agora." };
  revalidatePath("/app/documentos");
  return { ok: true };
}

export async function deleteDocument(id: string): Promise<R> {
  const user = await requireStudent();
  const r = await asUser(user.id, (tx) => tx.q(`delete from student_documents where id = $1 and student_id = $2 and status <> 'submitted' returning id`, [uuid.parse(id), user.id]));
  if (!r.length) return { ok: false, error: "Documento em avaliação não pode ser excluído." };
  revalidatePath("/app/documentos");
  return { ok: true };
}

/* ---------------------------------------------------------------- Mentor IA */
export async function askMentor(question: string): Promise<R<{ answered: boolean }>> {
  const user = await requireStudent();
  const q = z.string().trim().min(3, "Escreva sua pergunta.").max(4000).safeParse(question);
  if (!q.success) return { ok: false, error: q.error.issues[0]!.message };
  const answered = await asUser(user.id, async (tx) => {
    const [row] = await tx.q<{ id: string }>(`insert into mentor_questions (student_id, question) values ($1, $2) returning id`, [user.id, q.data]);
    const answer = await answerWithAi(tx, user.id, q.data);
    if (answer) {
      await tx.q(`update mentor_questions set answer = $2, source = 'ai', answered_at = now() where id = $1`, [row!.id, answer.slice(0, 12000)]);
      return true;
    }
    const mentors = await tx.q<{ mentor_id: string }>(`select mentor_id from mentor_assignments where student_id = $1 and active`, [user.id]);
    for (const m of mentors) {
      await notify(tx, { userId: m.mentor_id, category: "feedback", title: `Pergunta de ${user.fullName.split(" ")[0]}`, body: q.data.slice(0, 140), link: "/admin/alertas", dedupeKey: `question:${row!.id}` });
    }
    return false;
  });
  revalidatePath("/app/mentor-ia");
  return { ok: true, answered };
}

export async function deleteQuestion(id: string): Promise<R> {
  const user = await requireStudent();
  await asUser(user.id, (tx) => tx.q(`delete from mentor_questions where id = $1 and student_id = $2`, [uuid.parse(id), user.id]));
  revalidatePath("/app/mentor-ia");
  return { ok: true };
}
