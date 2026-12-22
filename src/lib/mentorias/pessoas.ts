import "server-only";
import type { Tx } from "@/lib/db/client";
import { hashPassword } from "@/lib/auth/crypto";
import { txRun as sys } from "./service";
import { isOwner, OWNER_MSG, OWNER_EMAIL } from "./dono";

/**
 * Membros e acessos, com as regras de mentoria-scheduler/src/app/dashboard/{aprovacoes,equipe}/actions.ts.
 * O cargo vive em três lugares e os três precisam bater: public.approved_mentees (fonte da verdade),
 * public.profiles / public.mentee_profiles (agendamento) e society.user_roles (Society).
 * "Remover acesso" = ban no auth.users + conta suspensa no Society + sessões encerradas.
 */

/** Erro de regra: a mensagem vai para a tela. */
export class Regra extends Error {}

export type Cargo = "mentee" | "mentor" | "admin";
export interface Quem { id: string; isAdmin: boolean }

export interface Pessoa {
  id: string | null; // approved_mentees.id
  email: string;
  full_name: string;
  phone: string | null;
  status: "pending" | "approved" | "rejected";
  role: Cargo | null;
  user_id: string | null; // auth.users.id
  society_id: string | null;
  society_status: string | null;
  plan_id: string | null;
  plan_name: string | null;
  starts_at: string | null;
  ends_at: string | null;
  total_calls: number | null;
  total_calls_override: number | null;
  duration_days_override: number | null;
  used: number; // realizadas + ausências
  group_link: string | null;
  created_at: string;
}

const norm = (e: string) => e.trim().toLowerCase();

const PESSOAS = `
  select a.id, a.email, coalesce(nullif(mp.full_name, ''), nullif(a.full_name, ''), nullif(s.full_name, ''), a.email) as full_name,
         coalesce(nullif(a.phone, ''), mp.phone, s.phone) as phone, a.status,
         case when p.id is not null and a.status = 'approved' then (case when p.is_admin then 'admin' else 'mentor' end) else a.role end as role,
         u.id as user_id, s.id as society_id, s.status as society_status, a.plan_id, pl.name as plan_name, a.starts_at::text,
         case when coalesce(a.duration_days_override, pl.duration_days) is not null
              then (a.starts_at + coalesce(a.duration_days_override, pl.duration_days))::text end as ends_at,
         coalesce(a.total_calls_override, pl.total_calls) as total_calls, a.total_calls_override, a.duration_days_override,
         (select count(*)::int from public.bookings b where b.mentee_email = a.email and b.status in ('concluida', 'no_show')) as used,
         a.group_link, a.created_at::text
    from public.approved_mentees a
    left join public.plans pl on pl.id = a.plan_id
    left join auth.users u on lower(u.email) = lower(a.email)
    left join public.profiles p on p.id = u.id
    left join public.mentee_profiles mp on mp.id = u.id
    left join society.profiles s on s.email = lower(a.email) and s.deleted_at is null`;

/** Todo mundo: linhas de approved_mentees + cadastros do Society que ainda não viraram linha lá. */
export function listarPessoas(): Promise<Pessoa[]> {
  return sys(async (tx) => {
    const rows = await tx.q<Pessoa>(`${PESSOAS} order by a.created_at desc`);
    const soltos = await tx.q<Pessoa>(
      `select null as id, s.email, s.full_name, s.phone, s.approval as status, null as role, u.id as user_id, s.id as society_id,
              s.status as society_status, null as plan_id, null as plan_name, null as starts_at, null as ends_at, null as total_calls,
              null as total_calls_override, null as duration_days_override, 0 as used, null as group_link, s.created_at::text
         from society.profiles s left join auth.users u on lower(u.email) = s.email
        where s.deleted_at is null and s.approval <> 'approved' and not coalesce(s.is_demo, false)
          and exists (select 1 from society.user_roles r where r.user_id = s.id and r.role = 'student')
          and not exists (select 1 from public.approved_mentees a where lower(a.email) = s.email)
        order by s.created_at desc`);
    return [...soltos, ...rows];
  });
}

async function pessoa(tx: Tx, email: string): Promise<Pessoa | null> {
  const [r] = await tx.q<Pessoa>(`${PESSOAS} where lower(a.email) = $1`, [norm(email)]);
  return r ?? null;
}
export const pessoaPorId = (approvedId: string) =>
  sys(async (tx) => (await tx.q<Pessoa>(`${PESSOAS} where a.id = $1`, [approvedId]))[0] ?? null);

/* ------------------------------------------------------------ identidade */

/**
 * Conta nascida no Society ganha o par em auth.users (mesmo id), que é o que o agendamento usa
 * como dono de anotações, metas, ofertas e perfil de mentor. Sem senha lá: quem confere é o Society.
 */
export async function garantirLogin(tx: Tx, email: string): Promise<string | null> {
  const [u] = await tx.q<{ id: string }>(`select id from auth.users where lower(email) = $1`, [norm(email)]);
  if (u) return u.id;
  const [s] = await tx.q<{ id: string; full_name: string; phone: string | null }>(
    `select id, full_name, phone from society.profiles where email = $1 and deleted_at is null and not coalesce(is_demo, false)`, [norm(email)]);
  if (!s) return null;
  const have = new Set((await tx.q<{ column_name: string }>(
    `select column_name from information_schema.columns where table_schema = 'auth' and table_name = 'users'`)).map((c) => c.column_name));
  const extra: [string, string][] = ([
    ["instance_id", "'00000000-0000-0000-0000-000000000000'"], ["aud", "'authenticated'"], ["role", "'authenticated'"],
    // o GoTrue não lê estas colunas quando vêm nulas
    ["confirmation_token", "''"], ["recovery_token", "''"], ["email_change", "''"], ["email_change_token_new", "''"],
    ["email_confirmed_at", "now()"], ["created_at", "now()"], ["updated_at", "now()"],
  ] as [string, string][]).filter(([c]) => have.has(c));
  await tx.q(
    `insert into auth.users (id, email, raw_user_meta_data${extra.map(([c]) => `, ${c}`).join("")})
     values ($1, $2, $3::jsonb${extra.map(([, v]) => `, ${v}`).join("")})`,
    [s.id, norm(email), { role: "mentee", full_name: s.full_name, phone: s.phone ?? "" }]);
  return s.id;
}

/**
 * Conta que existe no agendamento e ainda não no Society (ex.: criada entre a última carga e a virada):
 * cria o perfil no Society com o mesmo id e os papéis equivalentes. Idempotente.
 */
export function provisionarDoAgendamento(email: string): Promise<boolean> {
  return sys(async (tx) => {
    const e = norm(email);
    if ((await tx.q(`select 1 from society.profiles where email = $1 and deleted_at is null`, [e])).length) return false;
    const [u] = await tx.q<{ id: string; banned: boolean; name: string | null; phone: string | null }>(
      `select id, coalesce(banned_until > now(), false) as banned, raw_user_meta_data ->> 'full_name' as name,
              raw_user_meta_data ->> 'phone' as phone from auth.users where lower(email) = $1`, [e]);
    if (!u || (await tx.q(`select 1 from society.profiles where id = $1`, [u.id])).length) return false;
    const [m] = await tx.q<{ full_name: string; is_admin: boolean }>(`select full_name, is_admin from public.profiles where id = $1`, [u.id]);
    const [a] = await tx.q<{ status: string; role: string | null; full_name: string | null; phone: string | null }>(
      `select status, role, full_name, phone from public.approved_mentees where lower(email) = $1`, [e]);
    const roles = new Set<string>();
    if (m) roles.add("mentor");
    if (m?.is_admin || e === OWNER_EMAIL) roles.add("superadmin").add("mentor");
    if (a?.status === "approved" && a.role === "mentor") roles.add("mentor");
    if (!roles.size) roles.add("student");
    const name = m?.full_name || a?.full_name || u.name || e;
    await tx.q(
      `insert into society.profiles (id, email, full_name, phone, status, approval, origem) values ($1, $2, $3, $4, $5, $6, 'agendamento')`,
      [u.id, e, name.slice(0, 120), (a?.phone || u.phone || null)?.slice(0, 30) ?? null, u.banned ? "suspended" : "active",
        m ? "approved" : a?.status === "approved" ? "approved" : a?.status === "rejected" ? "rejected" : "pending"]);
    await setPapeis(tx, u.id, [...roles]);
    return true;
  });
}

async function setPapeis(tx: Tx, societyId: string, roles: string[]) {
  await tx.q(`delete from society.user_roles where user_id = $1 and not (role::text = any($2::text[]))`, [societyId, `{${roles.join(",")}}`]);
  for (const r of roles) await tx.q(`insert into society.user_roles (user_id, role) values ($1, $2::society.app_role) on conflict do nothing`, [societyId, r]);
}
const papeisDe = (c: Cargo) => (c === "admin" ? ["superadmin", "mentor"] : c === "mentor" ? ["mentor"] : ["student"]);
const encerrarSessoes = (tx: Tx, societyId: string) => tx.q(`update society.sessions set revoked_at = now() where user_id = $1 and revoked_at is null`, [societyId]);
const contarAdmins = async (tx: Tx) => (await tx.q<{ n: number }>(`select count(*)::int as n from public.profiles where is_admin`))[0]!.n;

async function bloquear(tx: Tx, authId: string | null, societyId: string | null, on: boolean) {
  if (authId) await tx.q(`update auth.users set banned_until = ${on ? "now() + interval '100 years'" : "null"} where id = $1`, [authId]);
  if (!societyId) return;
  await tx.q(on
    ? `update society.profiles set status = 'suspended', updated_at = now() where id = $1`
    : `update society.profiles set status = case when status = 'suspended' then 'active' else status end, updated_at = now() where id = $1`, [societyId]);
  if (on) await encerrarSessoes(tx, societyId);
}

/** Deixa o acesso da conta igual ao cargo escolhido (applyAccess do agendamento). */
async function aplicarAcesso(tx: Tx, p: Pessoa, authId: string | null, cargo: Cargo) {
  if (isOwner({ user_id: authId, email: p.email }) && cargo !== "admin") throw new Regra(OWNER_MSG);
  if (authId) {
    const [cur] = await tx.q<{ is_admin: boolean }>(`select is_admin from public.profiles where id = $1`, [authId]);
    if (cur?.is_admin && cargo !== "admin" && (await contarAdmins(tx)) <= 1) throw new Regra("Precisa haver pelo menos um admin.");
    if (cargo === "mentee") {
      if (cur && (await tx.q(`select 1 from public.bookings where mentor_id = $1 limit 1`, [authId])).length)
        throw new Regra("Essa pessoa tem calls no histórico como mentor. Tirar o acesso dela apagaria esse histórico, então não dá pra fazer por aqui.");
      await tx.q(`insert into public.mentee_profiles (id, email, full_name, phone) values ($1, $2, $3, $4) on conflict (id) do nothing`, [authId, norm(p.email), p.full_name, p.phone]);
      if (cur) await tx.q(`delete from public.profiles where id = $1`, [authId]);
    } else {
      await tx.q(
        `insert into public.profiles (id, full_name, slug, is_admin) values ($1, $2, $3, $4)
         on conflict (id) do update set is_admin = excluded.is_admin`,
        [authId, p.full_name, `mentor-${authId.slice(0, 8)}`, cargo === "admin"]);
    }
  }
  if (p.society_id) await setPapeis(tx, p.society_id, papeisDe(cargo));
}

/** Mentor comum nunca mexe em admin, em convite de admin nem no criador. */
function travaMentor(quem: Quem, p: Pessoa) {
  if (!quem.isAdmin && (isOwner(p) || p.role === "admin")) throw new Regra("Cadastro de admin só outro admin mexe.");
}

export const conferirMentor = (quem: Quem, email: string) => sys(async (tx) => { const p = await pessoa(tx, email); if (p) travaMentor(quem, p); });

async function linhaOuCria(tx: Tx, email: string): Promise<Pessoa> {
  const ja = await pessoa(tx, email);
  if (ja) return ja;
  const [s] = await tx.q<{ full_name: string; phone: string | null }>(`select full_name, phone from society.profiles where email = $1 and deleted_at is null`, [norm(email)]);
  if (!s) throw new Regra("Pessoa não encontrada.");
  await tx.q(`insert into public.approved_mentees (email, full_name, phone, status) values ($1, $2, $3, 'pending')`, [norm(email), s.full_name, s.phone]);
  return (await pessoa(tx, email))!;
}

/** Aprova (ou reaprova) com o cargo escolhido; tira o bloqueio de quem tinha sido reprovado. */
export function aprovarComo(quem: Quem, email: string, cargo: Cargo) {
  if (!quem.isAdmin && cargo === "admin") throw new Regra("Só admin aprova alguém como admin.");
  return sys(async (tx) => {
    const p = await linhaOuCria(tx, email);
    travaMentor(quem, p);
    if (!quem.isAdmin && p.status === "approved") throw new Regra("Essa pessoa já está aprovada. Mudanças ficam com um admin.");
    const authId = await garantirLogin(tx, p.email);
    await aplicarAcesso(tx, p, authId, cargo);
    await bloquear(tx, authId, p.society_id, false);
    if (p.society_id) await tx.q(`update society.profiles set approval = 'approved', approved_at = now(), approved_by = $2 where id = $1`, [p.society_id, quem.id]);
    await tx.q(`update public.approved_mentees set status = 'approved', role = $2, user_id = coalesce($3, user_id) where id = $1`, [p.id, cargo, authId]);
  });
}

/** Reprova / remove o acesso. Mentor com histórico mantém o perfil, sem admin e sem horários. */
export function reprovar(quem: Quem, email: string) {
  return sys(async (tx) => {
    const p = await linhaOuCria(tx, email);
    if (isOwner(p)) throw new Regra(OWNER_MSG);
    travaMentor(quem, p);
    if (!quem.isAdmin && p.status === "approved") throw new Regra("Essa pessoa já está aprovada. Para tirar o acesso, fale com um admin.");
    if (p.society_id === quem.id || p.user_id === quem.id) throw new Regra("Você não pode tirar o seu próprio acesso. Peça para outro admin fazer isso.");
    if (p.user_id) {
      const [cur] = await tx.q<{ is_admin: boolean }>(`select is_admin from public.profiles where id = $1`, [p.user_id]);
      if (cur) {
        if (cur.is_admin && (await contarAdmins(tx)) <= 1) throw new Regra("Precisa haver pelo menos um admin.");
        if ((await tx.q(`select 1 from public.bookings where mentor_id = $1 limit 1`, [p.user_id])).length) {
          await tx.q(`update public.profiles set is_admin = false where id = $1`, [p.user_id]);
          await tx.q(`update public.availability_rules set is_active = false where mentor_id = $1`, [p.user_id]);
          await tx.q(`update public.availability_dates set is_active = false where mentor_id = $1`, [p.user_id]);
        } else {
          await tx.q(`delete from public.profiles where id = $1`, [p.user_id]);
        }
        if (p.society_id) await tx.q(`delete from society.user_roles where user_id = $1 and role = 'superadmin'`, [p.society_id]);
      }
    }
    await bloquear(tx, p.user_id, p.society_id, true);
    if (p.society_id) await tx.q(`update society.profiles set approval = 'rejected' where id = $1`, [p.society_id]);
    await tx.q(`update public.approved_mentees set status = 'rejected' where id = $1`, [p.id]);
  });
}

/** Pendente/reprovado: só guarda o cargo. Aprovado: aplica na hora. */
export function trocarCargo(email: string, cargo: Cargo) {
  return sys(async (tx) => {
    const p = await linhaOuCria(tx, email);
    if (isOwner(p) && cargo !== "admin") throw new Regra(OWNER_MSG);
    if (p.role === cargo) return;
    if (p.status === "approved") await aplicarAcesso(tx, p, p.user_id, cargo);
    await tx.q(`update public.approved_mentees set role = $2 where id = $1`, [p.id, cargo]);
  });
}

/** Remove por completo; de mentorado, apaga também o login (libera o e-mail para um novo cadastro). */
export function removerPessoa(quem: Quem, email: string) {
  return sys(async (tx) => {
    const p = await linhaOuCria(tx, email);
    if (isOwner(p)) throw new Regra(OWNER_MSG);
    if (p.society_id === quem.id || p.user_id === quem.id) throw new Regra("Você não pode remover a si mesmo.");
    if (p.role === "mentee" || !p.role) {
      const equipe = p.user_id ? (await tx.q(`select 1 from public.profiles where id = $1`, [p.user_id])).length > 0 : false;
      if (!equipe) {
        if (p.user_id) await tx.q(`delete from auth.users where id = $1`, [p.user_id]);
        if (p.society_id) {
          await encerrarSessoes(tx, p.society_id);
          await tx.q(`update society.profiles set deleted_at = now(), status = 'suspended', password_hash = null, email = 'removido+' || id::text || '@removido.invalid' where id = $1`, [p.society_id]);
        }
      }
    }
    await tx.q(`delete from public.approved_mentees where id = $1`, [p.id]);
  });
}

/** Tira da equipe (aba Equipe do agendamento): apaga o perfil de mentor e, com ele, o histórico de chamadas. */
export function removerDaEquipe(quem: Quem, societyId: string) {
  return sys(async (tx) => {
    const [s] = await tx.q<{ email: string }>(`select email from society.profiles where id = $1`, [societyId]);
    if (!s) throw new Regra("Pessoa não encontrada.");
    if (isOwner({ id: societyId, email: s.email })) throw new Regra(OWNER_MSG);
    if (societyId === quem.id) throw new Regra("Você não pode remover a si mesmo. Peça para outro admin fazer isso.");
    const [m] = await tx.q<{ is_admin: boolean }>(`select is_admin from public.profiles where id = $1`, [societyId]);
    if (m?.is_admin && (await contarAdmins(tx)) <= 1) throw new Regra("Precisa haver pelo menos um admin.");
    await tx.q(`delete from public.profiles where id = $1`, [societyId]);
    await tx.q(`delete from society.user_roles where user_id = $1 and role in ('superadmin', 'mentor', 'specialist')`, [societyId]);
    // Sem nenhum papel a conta não tem para onde ir: fica suspensa.
    if (!(await tx.q(`select 1 from society.user_roles where user_id = $1`, [societyId])).length) await bloquear(tx, null, societyId, true);
  });
}

/** Senha definida pelo admin (mín. 6, como no agendamento). Vale no Society, que é onde se entra. */
export async function definirSenha(quem: Quem, email: string, senha: string) {
  if (senha.length < 6) throw new Regra("A senha precisa ter pelo menos 6 caracteres.");
  await provisionarDoAgendamento(email);
  const hash = await hashPassword(senha);
  await sys(async (tx) => {
    const [s] = await tx.q<{ id: string }>(`select id from society.profiles where email = $1 and deleted_at is null`, [norm(email)]);
    if (!s) throw new Regra("Essa pessoa ainda não criou a conta.");
    if (isOwner({ id: s.id, email }) && quem.id !== s.id) throw new Regra("Só o criador do sistema pode trocar a senha dessa conta.");
    await tx.q(`update society.profiles set password_hash = $2, status = case when status = 'invited' then 'active' else status end, updated_at = now() where id = $1`, [s.id, hash]);
    if (s.id !== quem.id) await encerrarSessoes(tx, s.id);
  });
}

/** Convite de mentor/admin (e pré-aprovação de mentorado): cria a linha aprovada e a conta convidada no Society. */
export function convidar(quem: Quem, email: string, nome: string, cargo: Cargo) {
  return sys(async (tx) => {
    const e = norm(email);
    if ((await tx.q(`select 1 from public.approved_mentees where lower(email) = $1`, [e])).length) throw new Regra("Esse e-mail já está na lista.");
    let [s] = await tx.q<{ id: string }>(`select id from society.profiles where email = $1 and deleted_at is null`, [e]);
    const nova = !s;
    if (!s) [s] = await tx.q<{ id: string }>(`insert into society.profiles (email, full_name, status, approval) values ($1, $2, 'invited', 'approved') returning id`, [e, nome.trim() || e.split("@")[0]!]);
    await tx.q(`insert into public.approved_mentees (email, full_name, status, role) values ($1, $2, 'approved', $3)`, [e, nome.trim() || null, cargo]);
    const authId = await garantirLogin(tx, e);
    const p = (await pessoa(tx, e))!;
    await aplicarAcesso(tx, p, authId, cargo);
    if (authId) await tx.q(`update public.approved_mentees set user_id = $2 where lower(email) = $1`, [e, authId]);
    return { societyId: s!.id, nova };
  });
}

/** Conta criada/aprovada pelas telas antigas do Society: espelha no agendamento (login, perfil e cargo). */
export function vincularAoAgendamento(email: string) {
  return sys(async (tx) => {
    const p = await pessoa(tx, email);
    const [s] = await tx.q<{ id: string; full_name: string; phone: string | null; roles: string[] }>(
      `select s.id, s.full_name, s.phone, array(select role::text from society.user_roles r where r.user_id = s.id) as roles
         from society.profiles s where s.email = $1 and s.deleted_at is null and not coalesce(s.is_demo, false)`, [norm(email)]);
    if (!s || !s.roles.some((r) => r === "superadmin" || r === "mentor" || r === "student")) return; // especialista não existe no agendamento
    const cargo: Cargo = s.roles.includes("superadmin") ? "admin" : s.roles.includes("mentor") ? "mentor" : "mentee";
    if (!p) await tx.q(`insert into public.approved_mentees (email, full_name, phone, status, role) values ($1, $2, $3, 'approved', $4)`, [norm(email), s.full_name, s.phone, cargo]);
    const authId = await garantirLogin(tx, email);
    if (!authId) return;
    // Aprovar de novo quem tinha sido reprovado também desfaz o bloqueio.
    if (p && p.status !== "approved") await tx.q(`update public.approved_mentees set status = 'approved' where id = $1`, [p.id]);
    await bloquear(tx, authId, s.id, false);
    if (cargo === "mentee") {
      await tx.q(`insert into public.mentee_profiles (id, email, full_name, phone) values ($1, $2, $3, $4) on conflict (id) do nothing`, [authId, norm(email), s.full_name, s.phone]);
    } else {
      await tx.q(`insert into public.profiles (id, full_name, slug, is_admin) values ($1, $2, $3, $4) on conflict (id) do nothing`, [authId, s.full_name, `mentor-${authId.slice(0, 8)}`, cargo === "admin"]);
    }
    await tx.q(`update public.approved_mentees set user_id = $2, role = coalesce(role, $3) where lower(email) = $1`, [norm(email), authId, cargo]);
  });
}

/** Liga/desliga admin na aba Equipe: agendamento, cargo em approved_mentees e papel no Society. */
export function definirAdmin(societyId: string, on: boolean) {
  return sys(async (tx) => {
    const [s] = await tx.q<{ email: string; full_name: string }>(`select email, full_name from society.profiles where id = $1`, [societyId]);
    if (!s) throw new Regra("Pessoa não encontrada.");
    if (!on && isOwner({ id: societyId, email: s.email })) throw new Regra(OWNER_MSG);
    if (!on) {
      const [n] = await tx.q<{ n: number }>(`select count(*)::int as n from society.user_roles where role = 'superadmin'`);
      if (n!.n <= 1) throw new Regra("Precisa haver pelo menos um admin.");
    }
    const authId = await garantirLogin(tx, s.email);
    if (authId) await tx.q(`insert into public.profiles (id, full_name, slug, is_admin) values ($1, $2, $3, $4) on conflict (id) do update set is_admin = excluded.is_admin`,
      [authId, s.full_name, `mentor-${authId.slice(0, 8)}`, on]);
    await tx.q(`update public.approved_mentees set role = $2 where lower(email) = $1`, [s.email, on ? "admin" : "mentor"]);
    if (on) await tx.q(`insert into society.user_roles (user_id, role) values ($1, 'superadmin') on conflict do nothing`, [societyId]);
    else {
      await tx.q(`delete from society.user_roles where user_id = $1 and role = 'superadmin'`, [societyId]);
      await tx.q(`insert into society.user_roles (user_id, role) values ($1, 'mentor') on conflict do nothing`, [societyId]);
    }
  });
}

/** Alvo do "Ver como": só quem já tem conta e está aprovado. */
export async function alvoVerComo(email: string) {
  await provisionarDoAgendamento(email);
  return sys(async (tx) => {
    const [s] = await tx.q<{ id: string; status: string; approval: string; student: boolean }>(
      `select id, status, approval, exists (select 1 from society.user_roles r where r.user_id = s.id and r.role = 'student') as student
         from society.profiles s where email = $1 and deleted_at is null`, [norm(email)]);
    if (!s || s.status !== "active") throw new Regra("Essa pessoa ainda não criou a conta.");
    if (s.approval !== "approved") throw new Regra("Só dá pra visualizar quem já foi aprovado.");
    return s;
  });
}
