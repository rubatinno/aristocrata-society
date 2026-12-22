// Carrega o snapshot de .data/producao/ (baixado por baixar-producao.mjs) no banco de TESTE (DATABASE_URL).
// Na primeira carga o banco está vazio; numa recarga, os dados do agendamento e os perfis do Society
// desse banco de teste são substituídos. Só roda contra Neon: nunca toca o Supabase de produção.
import fs from "node:fs";
import crypto from "node:crypto";
import postgres from "postgres";

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL!;
if (!/neon\.tech/.test(url)) throw new Error("Só roda no banco de teste (Neon).");
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
const dir = new URL("../.data/producao/", import.meta.url);
const load = (t: string) => (fs.existsSync(new URL(`${t}.json`, dir)) ? JSON.parse(fs.readFileSync(new URL(`${t}.json`, dir), "utf8")) : []) as Record<string, unknown>[];
const OWNER = "luizflaviorubatino10@gmail.com";
const ORDER = ["profiles", "plans", "approved_mentees", "mentee_profiles", "availability_rules", "availability_dates", "bookings", "mentee_links", "mentee_notes", "mentor_payments", "mentee_goals", "mentor_discord_calls", "mentee_products", "mentee_product_creatives", "mentee_summaries", "course_modules", "course_lessons", "mentee_lesson_progress", "course_lesson_materials"];

await sql.begin(async (tx) => {
  // sem os triggers do agendamento durante a carga (o Neon não deixa desligar as FKs: a ordem de ORDER respeita as referências)
  const tabs = ["auth.users", ...ORDER.map((t) => `public.${t}`)];
  for (const t of tabs) await tx.unsafe(`alter table ${t} disable trigger user`);
  const limpar = [...ORDER.map((t) => `public.${t}`), "auth.users", "society.profiles"];
  await tx.unsafe(`truncate ${limpar.join(", ")} cascade`);

  const cols = async (schema: string, t: string) => new Set((await tx.unsafe(`select column_name from information_schema.columns where table_schema=$1 and table_name=$2`, [schema, t])).map((r) => r.column_name as string));
  const insert = async (schema: string, t: string, rows: Record<string, unknown>[]) => {
    if (!rows.length) return { t, n: 0, fora: [] as string[] };
    const have = await cols(schema, t);
    const keys = Object.keys(rows[0]!).filter((k) => have.has(k));
    const fora = Object.keys(rows[0]!).filter((k) => !have.has(k));
    for (const r of rows) {
      const vals = keys.map((k) => (r[k] !== null && typeof r[k] === "object" && !Array.isArray(r[k]) ? JSON.stringify(r[k]) : r[k]));
      await tx.unsafe(`insert into ${schema}.${t} (${keys.map((k) => `"${k}"`).join(",")}) values (${keys.map((_, i) => `$${i + 1}`).join(",")})`, vals as never[]);
    }
    return { t, n: rows.length, fora };
  };

  const rel = [];
  const users = load("auth_users");
  rel.push(await insert("auth", "users", users));
  for (const t of ORDER) rel.push(await insert("public", t, load(t)));

  // ---- Society: um perfil por pessoa, com o mesmo id do login do agendamento ----
  const emailOf = new Map(users.map((u) => [u.id as string, String(u.email ?? "").toLowerCase()]));
  const mentors = load("profiles");
  const approved = load("approved_mentees");
  const mprof = new Map(load("mentee_profiles").map((m) => [String(m.email).toLowerCase(), m]));
  type P = { id: string; email: string; name: string; phone: string | null; roles: Set<string>; approval: string; hasLogin: boolean; created: unknown };
  const people = new Map<string, P>();
  const get = (email: string, id: string | null, name: string, created: unknown) => {
    let p = people.get(email);
    if (!p) { p = { id: id ?? crypto.randomUUID(), email, name, phone: null, roles: new Set(), approval: "approved", hasLogin: false, created }; people.set(email, p); }
    return p;
  };
  for (const m of mentors) {
    const email = emailOf.get(m.id as string); if (!email) continue;
    const p = get(email, m.id as string, String(m.full_name ?? email), m.created_at);
    p.roles.add("mentor"); if (m.is_admin) p.roles.add("superadmin");
  }
  for (const a of approved) {
    const email = String(a.email).toLowerCase();
    const authId = users.find((u) => String(u.email).toLowerCase() === email)?.id as string | undefined;
    const p = get(email, authId ?? (a.user_id as string) ?? null, String(a.full_name ?? mprof.get(email)?.full_name ?? email), a.created_at);
    p.phone = (a.phone as string) ?? (mprof.get(email)?.phone as string) ?? p.phone;
    p.approval = a.status === "approved" ? "approved" : a.status === "rejected" ? "rejected" : "pending";
    if (a.role === "admin") p.roles.add("superadmin");
    else if (a.role === "mentor") p.roles.add("mentor");
    else p.roles.add("student");
  }
  for (const u of users) { // contas sem linha de aprovação (cadastro em espera)
    const email = String(u.email ?? "").toLowerCase(); if (!email || people.has(email)) continue;
    const meta = (u.raw_user_meta_data ?? {}) as Record<string, string>;
    const p = get(email, u.id as string, meta.full_name || email, u.created_at);
    p.roles.add("student"); p.approval = "pending"; p.phone = meta.phone ?? null;
  }
  for (const u of users) { const p = people.get(String(u.email ?? "").toLowerCase()); if (p) { p.hasLogin = true; p.id = u.id as string; } }
  if (people.has(OWNER)) people.get(OWNER)!.roles.add("superadmin");

  for (const p of people.values()) {
    await tx.unsafe(`insert into society.profiles (id, email, full_name, phone, status, approval, origem, created_at)
      values ($1,$2,$3,$4,$5,$6,'agendamento',coalesce($7::timestamptz, now()))`,
      [p.id, p.email, p.name.slice(0, 120), p.phone?.slice(0, 30) ?? null, p.hasLogin ? "active" : "invited", p.approval, (p.created as string) ?? null]);
    for (const r of p.roles) await tx.unsafe(`insert into society.user_roles (user_id, role) values ($1, $2::society.app_role)`, [p.id, r]);
  }
  // mentor principal = quem mais atendeu o mentorado
  const top = await tx.unsafe(`select distinct on (student) student, mentor from (
      select sp.id as student, b.mentor_id as mentor, count(*) as n
        from public.bookings b join society.profiles sp on sp.email = lower(b.mentee_email)
        join society.profiles mp on mp.id = b.mentor_id
       where b.status <> 'cancelada' and sp.id <> b.mentor_id
       group by sp.id, b.mentor_id) x order by student, n desc`);
  for (const r of top) await tx.unsafe(`insert into society.mentor_assignments (mentor_id, student_id, kind) values ($1,$2,'primary') on conflict do nothing`, [r.mentor, r.student]);

  for (const t of tabs) await tx.unsafe(`alter table ${t} enable trigger user`);
  const all = [...people.values()];
  console.log(JSON.stringify({
    tabelas: rel.map((r) => `${r.t}: ${r.n}${r.fora.length ? ` (colunas fora da réplica: ${r.fora.join(", ")})` : ""}`),
    pessoas: all.length, com_login: all.filter((p) => p.hasLogin).length, sem_login: all.filter((p) => !p.hasLogin).map((p) => p.email),
    papeis: all.reduce((acc, p) => { for (const r of p.roles) acc[r] = (acc[r] ?? 0) + 1; return acc; }, {} as Record<string, number>),
    mentor_principal: top.length,
  }, null, 1));
});
await sql.end();
