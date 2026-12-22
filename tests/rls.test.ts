/**
 * Testes de isolamento no banco (Row Level Security), rodando as migrations reais
 * num Postgres em memória (PGlite). Simula exatamente o que `asUser` faz.
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { runMigrations } from "../src/lib/db/migrate";

let db: PGlite;
const ids: Record<string, string> = {};

async function as<T>(user: string, fn: (q: (sql: string, p?: unknown[]) => Promise<T[]>) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('app.user_id', $1, true)", [ids[user]]);
    await tx.query("set local role app_user");
    return fn(async (sql, p = []) => (await tx.query(sql, p)).rows as T[]);
  });
}

before(async () => {
  db = await PGlite.create({ extensions: { btree_gist, pgcrypto } });
  await runMigrations({ q: async (t, p = []) => (await db.query(t, p)).rows as never, exec: async (t) => void (await db.exec(t)) }, undefined, { withSupabaseReplica: true });
  for (const [k, role] of [["admin", "superadmin"], ["mentor", "mentor"], ["s1", "student"], ["s2", "student"]] as const) {
    const r = await db.query<{ id: string }>(`insert into profiles (email, full_name, status, password_hash) values ($1, $1, 'active', 'secret-hash') returning id`, [`${k}@t.test`]);
    ids[k] = r.rows[0]!.id;
    await db.query(`insert into user_roles (user_id, role) values ($1, $2)`, [ids[k], role]);
  }
  await db.query(`insert into mentor_assignments (mentor_id, student_id) values ($1, $2)`, [ids.mentor, ids.s1]);
  for (const s of ["s1", "s2"]) {
    await db.query(`insert into schedule_blocks (student_id, day, start_minute, duration_minutes, kind, title) values ($1, current_date, 600, 30, 'practice', $2)`, [ids[s], `bloco-${s}`]);
    await db.query(`insert into tasks (student_id, title, origin, mandatory) values ($1, $2, 'mentor', true)`, [ids[s], `tarefa-${s}`]);
    await db.query(`insert into student_diagnostics (student_id, version, track, experience_level, daily_minutes, weekly_minutes) values ($1, 1, 'direct', 'zero', 60, 300)`, [ids[s]]);
  }
});

test("mentorado só enxerga os próprios blocos, tarefas e diagnóstico", async () => {
  const blocks = await as("s1", (q) => q(`select title from schedule_blocks`) as never) as unknown as { title: string }[];
  assert.deepEqual(blocks.map((b) => b.title), ["bloco-s1"]);
  const tasks = await as("s1", (q) => q(`select title from tasks`) as never) as unknown as { title: string }[];
  assert.deepEqual(tasks.map((t) => t.title), ["tarefa-s1"]);
  const diag = await as("s1", (q) => q(`select student_id from student_diagnostics`) as never) as unknown as { student_id: string }[];
  assert.deepEqual(diag.map((d) => d.student_id), [ids.s1]);
});

test("mentorado não altera dados de outro mentorado", async () => {
  const n = await as("s1", async (q) => (await q(`update schedule_blocks set status = 'done' where student_id = $1 returning id`, [ids.s2])).length as never);
  assert.equal(n, 0);
  await assert.rejects(as("s1", (q) => q(`insert into tasks (student_id, title, origin) values ($1, 'invasão', 'student')`, [ids.s2]) as never));
});

test("mentor vê apenas os mentorados atribuídos", async () => {
  const rows = await as("mentor", (q) => q(`select distinct student_id from schedule_blocks`) as never) as unknown as { student_id: string }[];
  assert.deepEqual(rows.map((r) => r.student_id), [ids.s1]);
  const profiles = await as("mentor", (q) => q(`select id from profiles where id = $1`, [ids.s2]) as never) as unknown as unknown[];
  assert.equal(profiles.length, 0);
});

test("admin vê todos", async () => {
  const rows = await as("admin", (q) => q(`select count(distinct student_id)::int as n from schedule_blocks`) as never) as unknown as { n: number }[];
  assert.equal(rows[0]!.n, 2);
});

test("hash de senha nunca é legível por app_user, nem pelo próprio dono", async () => {
  await assert.rejects(as("s1", (q) => q(`select password_hash from profiles where id = $1`, [ids.s1]) as never), /permission denied/);
  await assert.rejects(as("admin", (q) => q(`select * from profiles`) as never), /permission denied/);
});

test("sessões e tokens não são acessíveis a app_user", async () => {
  await assert.rejects(as("admin", (q) => q(`select * from sessions`) as never), /permission denied/);
  await assert.rejects(as("admin", (q) => q(`select * from auth_tokens`) as never), /permission denied/);
});

test("mentorado não cria tarefa obrigatória nem cancela/exclui a do mentor", async () => {
  await assert.rejects(as("s1", (q) => q(`insert into tasks (student_id, title, origin, mandatory) values ($1, 'x', 'student', true)`, [ids.s1]) as never));
  await assert.rejects(as("s1", (q) => q(`update tasks set status = 'cancelled' where student_id = $1`, [ids.s1]) as never));
  await assert.rejects(as("s1", (q) => q(`update tasks set deleted_at = now() where student_id = $1`, [ids.s1]) as never));
  const ok = await as("s1", async (q) => (await q(`update tasks set status = 'done' where student_id = $1 returning id`, [ids.s1])).length as never);
  assert.equal(ok, 1);
});

test("mentorado só registra autoavaliação; mentor registra a dele", async () => {
  const [skill] = (await db.query<{ id: string }>(`select id from skills limit 1`)).rows;
  await assert.rejects(as("s1", (q) => q(`insert into skill_assessments (student_id, skill_id, source, score) values ($1, $2, 'mentor', 9)`, [ids.s1, skill!.id]) as never));
  await as("s1", (q) => q(`insert into skill_assessments (student_id, skill_id, source, score) values ($1, $2, 'self', 4)`, [ids.s1, skill!.id]) as never);
  await as("mentor", (q) => q(`insert into skill_assessments (student_id, skill_id, source, score, assessed_by) values ($1, $2, 'mentor', 6, $3)`, [ids.s1, skill!.id, ids.mentor]) as never);
  await assert.rejects(as("mentor", (q) => q(`insert into skill_assessments (student_id, skill_id, source, score) values ($1, $2, 'mentor', 6)`, [ids.s2, skill!.id]) as never));
});

test("só admin escreve no catálogo; todos leem aulas publicadas", async () => {
  await assert.rejects(as("mentor", (q) => q(`insert into university_lessons (title, duration_minutes) values ('x', 10)`) as never));
  await as("admin", (q) => q(`insert into university_lessons (title, duration_minutes, status) values ('pub', 10, 'published'), ('rasc', 10, 'draft')`) as never);
  const seen = await as("s1", (q) => q(`select title from university_lessons order by title`) as never) as unknown as { title: string }[];
  assert.deepEqual(seen.map((s) => s.title), ["pub"]);
});

test("notificação: mentorado avisa só quem o acompanha", async () => {
  await as("s1", (q) => q(`insert into notifications (user_id, category, title) values ($1, 'system', 'oi')`, [ids.mentor]) as never);
  await assert.rejects(as("s2", (q) => q(`insert into notifications (user_id, category, title) values ($1, 'system', 'spam')`, [ids.mentor]) as never));
  const own = await as("s1", (q) => q(`select * from notifications`) as never) as unknown as unknown[];
  assert.equal(own.length, 0);
});

test("espaço do mentorado: documentos, ofertas e perguntas isolados; mentor atribuído lê e avalia", async () => {
  await as("s1", (q) => q(`insert into student_documents (student_id, title, description, status) values ($1, 'doc-s1', 'x', 'submitted')`, [ids.s1]) as never);
  await as("s2", (q) => q(`insert into student_documents (student_id, title, description) values ($1, 'doc-s2', 'x')`, [ids.s2]) as never);
  await as("s2", (q) => q(`insert into student_offers (student_id, name) values ($1, 'oferta-s2')`, [ids.s2]) as never);
  await as("s2", (q) => q(`insert into mentor_questions (student_id, question) values ($1, 'pergunta-s2')`, [ids.s2]) as never);

  const s1Docs = await as("s1", (q) => q(`select title from student_documents`) as never) as unknown as { title: string }[];
  assert.deepEqual(s1Docs.map((d) => d.title), ["doc-s1"]);
  const s1Other = await as("s1", async (q) => [
    ...(await q(`select id from student_offers`)), ...(await q(`select id from mentor_questions`)),
  ] as never) as unknown as unknown[];
  assert.equal(s1Other.length, 0);
  await assert.rejects(as("s1", (q) => q(`insert into student_notes (student_id, title) values ($1, 'invasão')`, [ids.s2]) as never));
  const del = await as("s1", async (q) => (await q(`delete from student_documents where student_id = $1 returning id`, [ids.s2])).length as never);
  assert.equal(del, 0);

  const mentorSees = await as("mentor", (q) => q(`select title from student_documents`) as never) as unknown as { title: string }[];
  assert.deepEqual(mentorSees.map((d) => d.title), ["doc-s1"]);
  const reviewed = await as("mentor", async (q) => (await q(`update student_documents set status = 'approved' where title = 'doc-s1' returning id`)).length as never);
  assert.equal(reviewed, 1);
  const notHis = await as("mentor", async (q) => (await q(`update student_documents set status = 'approved' where title = 'doc-s2' returning id`)).length as never);
  assert.equal(notHis, 0);
});

test("mentorado avisa o mentor atribuído (notificação idempotente)", async () => {
  const send = (who: string) => as(who, (q) => q(`select app.notify($1, 'feedback', 'ajuda', null, null, 'probe-1')`, [ids.mentor]) as never);
  await send("s1");
  await send("s1"); // repetido: não duplica nem falha
  const n = await as("mentor", (q) => q(`select count(*)::int as n from notifications where dedupe_key = 'probe-1'`) as never) as unknown as { n: number }[];
  assert.equal(n[0]!.n, 1);
  await assert.rejects(send("s2"), /sem permissão/); // s2 não é mentorado desse mentor
});
