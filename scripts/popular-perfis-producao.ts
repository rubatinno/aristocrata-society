// Cria, na PRODUÇÃO (Supabase do agendamento), os perfis do Society de quem já existe no agendamento.
// Só INSERE: nunca apaga nem altera linha existente (on conflict do nothing). Não toca em public.* nem em auth.*.
// Padrão é SIMULAÇÃO (faz tudo numa transação e desfaz). Para valer: --aplicar
// Uso: DATABASE_URL=… npx tsx scripts/popular-perfis-producao.ts [--aplicar]
// Pré-requisito: o schema `society` já existe (o 1º boot do Society com DATABASE_URL roda as migrations).
import postgres from "postgres";

const APLICAR = process.argv.includes("--aplicar");
const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) throw new Error("Defina DATABASE_URL.");
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
const OWNER = "luizflaviorubatino10@gmail.com";

class Desfazer extends Error {}
type P = { id: string; email: string; name: string; phone: string | null; roles: Set<string>; approval: string; hasLogin: boolean; created: unknown };
try {
  await sql.begin(async (tx) => {
    if (process.env.TESTE_ESVAZIAR === "1") { // só para testar o caminho de inserção num banco de teste
      if (!/neon\.tech/.test(url)) throw new Error("TESTE_ESVAZIAR só vale em banco de teste (Neon).");
      await tx.unsafe(`truncate society.profiles cascade`);
    }
    const users = await tx.unsafe(`select id, email, raw_user_meta_data as meta, created_at from auth.users`);
    const mentors = await tx.unsafe(`select id, full_name, is_admin, created_at from public.profiles`);
    const approved = await tx.unsafe(`select id, user_id, email, full_name, phone, status, role, created_at from public.approved_mentees`);
    const mprof = new Map((await tx.unsafe(`select email, full_name, phone from public.mentee_profiles`)).map((m) => [String(m.email).toLowerCase(), m]));
    const emailOf = new Map(users.map((u) => [u.id as string, String(u.email ?? "").toLowerCase()]));
    const authByEmail = new Map(users.map((u) => [String(u.email ?? "").toLowerCase(), u.id as string]));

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
      const p = get(email, authByEmail.get(email) ?? (a.user_id as string) ?? null, String(a.full_name ?? mprof.get(email)?.full_name ?? email), a.created_at);
      p.phone = (a.phone as string) ?? (mprof.get(email)?.phone as string) ?? p.phone;
      p.approval = a.status === "approved" ? "approved" : a.status === "rejected" ? "rejected" : "pending";
      p.roles.add(a.role === "admin" ? "superadmin" : a.role === "mentor" ? "mentor" : "student");
    }
    for (const u of users) { // contas sem linha de aprovação (cadastro em espera)
      const email = String(u.email ?? "").toLowerCase(); if (!email || people.has(email)) continue;
      const meta = (u.meta ?? {}) as Record<string, string>;
      const p = get(email, u.id as string, meta.full_name || email, u.created_at);
      p.roles.add("student"); p.approval = "pending"; p.phone = meta.phone ?? null;
    }
    for (const u of users) { const p = people.get(String(u.email ?? "").toLowerCase()); if (p) { p.hasLogin = true; p.id = u.id as string; } }
    if (people.has(OWNER)) people.get(OWNER)!.roles.add("superadmin");

    const antes = Number((await tx.unsafe(`select count(*)::int n from society.profiles`))[0]!.n);
    let novos = 0, papeis = 0;
    for (const p of people.values()) {
      const r = await tx.unsafe(`insert into society.profiles (id, email, full_name, phone, status, approval, origem, created_at)
        values ($1,$2,$3,$4,$5,$6,'agendamento',coalesce($7::timestamptz, now())) on conflict do nothing returning id`,
        [p.id, p.email, p.name.slice(0, 120), p.phone?.slice(0, 30) ?? null, p.hasLogin ? "active" : "invited", p.approval, (p.created as string) ?? null]);
      if (!r.length) continue; // já existia: não mexe
      novos++;
      for (const role of p.roles) { await tx.unsafe(`insert into society.user_roles (user_id, role) values ($1, $2::society.app_role) on conflict do nothing`, [p.id, role]); papeis++; }
    }
    const top = await tx.unsafe(`select distinct on (student) student, mentor from (
        select sp.id as student, b.mentor_id as mentor, count(*) as n
          from public.bookings b join society.profiles sp on sp.email = lower(b.mentee_email)
          join society.profiles mp on mp.id = b.mentor_id
         where b.status <> 'cancelada' and sp.id <> b.mentor_id
         group by sp.id, b.mentor_id) x order by student, n desc`);
    let mp = 0;
    for (const r of top) mp += (await tx.unsafe(`insert into society.mentor_assignments (mentor_id, student_id, kind) values ($1,$2,'primary') on conflict do nothing returning 1`, [r.mentor, r.student])).length;
    const depois = Number((await tx.unsafe(`select count(*)::int n from society.profiles`))[0]!.n);
    const all = [...people.values()];
    console.log(JSON.stringify({
      modo: APLICAR ? "APLICADO" : "SIMULAÇÃO (nada gravado)", pessoas_no_agendamento: all.length, perfis_antes: antes, criados: novos, perfis_depois: depois, papeis_criados: papeis, mentor_principal_criado: mp,
      sem_login: all.filter((p) => !p.hasLogin).map((p) => p.email),
      pendentes_ou_recusados: all.filter((p) => p.approval !== "approved").map((p) => `${p.email} (${p.approval})`),
    }, null, 1));
    if (!APLICAR) throw new Desfazer();
  });
} catch (e) { if (!(e instanceof Desfazer)) throw e; }
await sql.end();
