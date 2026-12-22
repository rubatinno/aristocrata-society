"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { sys } from "@/lib/db/client";
import { hashPassword, verifyPassword, sha256 } from "@/lib/auth/crypto";
import { vincularAoAgendamento } from "@/lib/mentorias/pessoas";
import { createSession, destroySession, getCurrentUser, homeFor } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/rate-limit";
import { issueToken, peekToken, tokenLink } from "@/lib/auth/tokens";
import { sendEmail, layoutEmail } from "@/lib/email";
import { supabasePasswordOk } from "@/lib/auth/supabase-password";
import { provisionarDoAgendamento } from "@/lib/mentorias/pessoas";

export type FormState = { error?: string; ok?: string } | undefined;

const email = z.string().trim().toLowerCase().email("Informe um e-mail válido.");
const password = z
  .string()
  .min(10, "A senha precisa de pelo menos 10 caracteres.")
  .max(200)
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), "Use letras e números.");

async function clientIp() {
  return (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
}

export async function loginAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z.object({ email, password: z.string().min(1, "Informe sua senha.") }).safeParse({
    email: form.get("email"),
    password: form.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };

  const ip = await clientIp();
  const okIp = await rateLimit(`login:ip:${ip}`, 30, 15 * 60);
  const okEmail = await rateLimit(`login:email:${sha256(parsed.data.email)}`, 8, 15 * 60);
  if (!okIp || !okEmail) return { error: "Muitas tentativas. Aguarde alguns minutos e tente novamente." };

  const find = async () => (await sys((tx) =>
    tx.q<{ id: string; password_hash: string | null; status: string }>(
      `select id, password_hash, status from profiles where email = $1 and deleted_at is null`,
      [parsed.data.email],
    ),
  ))[0];
  let row = await find();
  // Conta que existe só no agendamento (criada depois da última carga): senha certa lá cria o perfil aqui.
  if (!row && (await supabasePasswordOk(parsed.data.email, parsed.data.password))) {
    await provisionarDoAgendamento(parsed.data.email);
    row = await find();
  }
  let valid = await verifyPassword(parsed.data.password, row?.password_hash ?? null);
  // Mesmo login do agendamento: conta sem senha própria no Society confere a senha no Supabase Auth.
  if (row && !valid && !row.password_hash) valid = await supabasePasswordOk(parsed.data.email, parsed.data.password);
  if (!row || !valid) return { error: "E-mail ou senha incorretos." };
  if (row.status === "suspended") return { error: "Seu acesso está suspenso. Fale com a equipe." };
  if (row.status !== "active") return { error: "Conclua seu primeiro acesso pelo link de convite." };

  // "Sou mentor" / "Sou mentorado": a conta precisa ter o papel escolhido.
  const perfil = form.get("perfil") === "mentor" ? "mentor" : "mentorado";
  const roles = (await sys((tx) => tx.q<{ role: string }>(`select role::text from user_roles where user_id = $1`, [row.id]))).map((r) => r.role);
  const isStaff = roles.some((r) => r === "superadmin" || r === "mentor" || r === "specialist");
  const isStudent = roles.includes("student");
  if (perfil === "mentor" && !isStaff) return { error: "Esta conta não tem acesso de mentor. Escolha “Sou mentorado”." };
  if (perfil === "mentorado" && !isStudent) return { error: "Esta conta é da equipe. Escolha “Sou mentor”." };

  await createSession(row.id);
  const user = await getCurrentUser();
  const next = String(form.get("next") ?? "");
  const area = perfil === "mentor" ? "/admin" : "/app";
  const nextOk = next.startsWith(area) && !next.startsWith("//");
  if (nextOk) redirect(next);
  redirect(perfil === "mentor" ? "/admin" : user ? homeFor(user) : "/app");
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}

export async function requestResetAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = email.safeParse(form.get("email"));
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const ip = await clientIp();
  if (!(await rateLimit(`reset:${ip}`, 5, 15 * 60))) return { error: "Muitas solicitações. Tente mais tarde." };

  await provisionarDoAgendamento(parsed.data).catch(() => false);
  const [row] = await sys((tx) =>
    tx.q<{ id: string; full_name: string }>(
      `select id, full_name from profiles where email = $1 and deleted_at is null and status = 'active'`,
      [parsed.data],
    ),
  );
  if (row) {
    const token = await issueToken(row.id, "password_reset", null);
    const link = tokenLink("password_reset", token);
    const res = await sendEmail(
      parsed.data,
      "Redefinição de senha — Aristocrata Society",
      layoutEmail("Redefinir sua senha", `Olá, ${row.full_name}. O link abaixo vale por 2 horas.`, { label: "Definir nova senha", href: link }),
    );
    if (!res.sent && process.env.NODE_ENV !== "production") {
      console.info(`[auth] e-mail não configurado — link de redefinição: ${link}`);
    }
  }
  // Resposta idêntica exista ou não a conta.
  return { ok: "Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha." };
}

async function consumeTokenAndSetPassword(token: string, kind: "invite" | "password_reset", pw: string) {
  return sys(async (tx) => {
    const rows = await tx.q<{ user_id: string }>(
      `update auth_tokens set used_at = now()
        where token_hash = $1 and kind = $2 and used_at is null and expires_at > now()
        returning user_id`,
      [sha256(token), kind],
    );
    const userId = rows[0]?.user_id;
    if (!userId) return null;
    await tx.q(
      `update profiles set password_hash = $2, status = case when status = 'invited' then 'active' else status end,
              updated_at = now() where id = $1`,
      [userId, await hashPassword(pw)],
    );
    // Troca de senha encerra as outras sessões.
    await tx.q(`update sessions set revoked_at = now() where user_id = $1 and revoked_at is null`, [userId]);
    return userId;
  });
}

export async function setPasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const kind = form.get("kind") === "invite" ? "invite" : "password_reset";
  const parsed = z
    .object({ token: z.string().min(20), password, confirm: z.string() })
    .refine((v) => v.password === v.confirm, { message: "As senhas não coincidem.", path: ["confirm"] })
    .safeParse({ token: form.get("token"), password: form.get("password"), confirm: form.get("confirm") });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };

  const info = await peekToken(parsed.data.token, kind);
  if (!info) return { error: "Este link expirou ou já foi utilizado. Solicite um novo." };
  const userId = await consumeTokenAndSetPassword(parsed.data.token, kind, parsed.data.password);
  if (!userId) return { error: "Este link expirou ou já foi utilizado. Solicite um novo." };

  await createSession(userId);
  const user = await getCurrentUser();
  redirect(user ? homeFor(user) : "/login");
}

/** Primeiro superadministrador. Só funciona enquanto não existir nenhum. */
export async function setupAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z
    .object({ fullName: z.string().trim().min(2, "Informe seu nome.").max(120), email, password, alsoMentor: z.boolean() })
    .safeParse({
      fullName: form.get("fullName"),
      email: form.get("email"),
      password: form.get("password"),
      alsoMentor: form.get("alsoMentor") === "on",
    });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };

  const created = await sys(async (tx) => {
    await tx.q(`select pg_advisory_xact_lock(727001)`);
    const exists = await tx.q(`select 1 from user_roles where role = 'superadmin' limit 1`);
    if (exists.length) return null;
    const [p] = await tx.q<{ id: string }>(
      `insert into profiles (email, full_name, password_hash, status) values ($1, $2, $3, 'active') returning id`,
      [parsed.data.email, parsed.data.fullName, await hashPassword(parsed.data.password)],
    );
    await tx.q(`insert into user_roles (user_id, role) values ($1, 'superadmin')`, [p!.id]);
    if (parsed.data.alsoMentor) await tx.q(`insert into user_roles (user_id, role) values ($1, 'mentor')`, [p!.id]);
    await tx.q(`insert into audit_logs (actor_id, action, entity, entity_id) values ($1::uuid, 'setup.superadmin', 'profiles', $1::text)`, [p!.id]);
    return p!.id;
  });
  if (!created) return { error: "A configuração inicial já foi concluída. Entre com sua conta." };
  await createSession(created);
  redirect("/admin");
}

/**
 * Cadastro aberto do mentorado. A conta nasce ativa (pode entrar e responder o
 * diagnóstico) mas pendente de aprovação: a área só libera quando um mentor/admin aprova.
 */
export async function signupAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z
    .object({
      fullName: z.string().trim().min(3, "Informe seu nome completo.").max(120),
      email,
      phone: z.string().trim().transform((v) => v.replace(/\D/g, "")).refine((v) => v.length >= 10 && v.length <= 13, "Informe um WhatsApp válido com DDD."),
      password,
      confirm: z.string(),
    })
    .refine((d) => d.password === d.confirm, { message: "As senhas não conferem.", path: ["confirm"] })
    .safeParse({ fullName: form.get("fullName"), email: form.get("email"), phone: form.get("phone"), password: form.get("password"), confirm: form.get("confirm") });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };

  const ip = await clientIp();
  if (!(await rateLimit(`signup:ip:${ip}`, 10, 60 * 60))) return { error: "Muitos cadastros seguidos. Aguarde alguns minutos." };

  // E-mail que já tem login no agendamento não pode virar uma segunda conta.
  await provisionarDoAgendamento(parsed.data.email).catch(() => false);
  const created = await sys(async (tx) => {
    const [exists] = await tx.q(`select 1 from profiles where email = $1 and deleted_at is null`, [parsed.data.email]);
    if (exists) return null;
    const [p] = await tx.q<{ id: string }>(
      `insert into profiles (email, full_name, password_hash, status, approval, phone) values ($1, $2, $3, 'active', 'pending', $4) returning id`,
      [parsed.data.email, parsed.data.fullName, await hashPassword(parsed.data.password), parsed.data.phone],
    );
    await tx.q(`insert into user_roles (user_id, role) values ($1, 'student')`, [p!.id]);
    await tx.q(`insert into audit_logs (actor_id, action, entity, entity_id) values ($1::uuid, 'signup.student', 'profiles', $1::text)`, [p!.id]);
    // Pré-aprovado no agendamento (lista approved_mentees) entra aprovado, como no sistema antigo.
    const [pre] = await tx.q(`select 1 from public.approved_mentees where lower(email) = $1 and status = 'approved' and coalesce(role, 'mentee') not in ('admin', 'mentor')`, [parsed.data.email]);
    if (pre) await tx.q(`update profiles set approval = 'approved' where id = $1`, [p!.id]);
    return { id: p!.id, preAprovado: !!pre };
  });
  if (!created) return { error: "Já existe uma conta com esse e-mail. Entre com sua senha ou use “Esqueci minha senha”." };
  if (created.preAprovado) await vincularAoAgendamento(parsed.data.email).catch((e) => console.error("[cadastro] agendamento:", (e as Error).message));
  await createSession(created.id);
  redirect(created.preAprovado ? "/app" : "/onboarding");
}
