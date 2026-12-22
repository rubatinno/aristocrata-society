import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { sys } from "@/lib/db/client";
import { newToken, sha256 } from "./crypto";

export const SESSION_COOKIE = "ap_session";
const SESSION_DAYS = 30;

export type Role = "superadmin" | "mentor" | "specialist" | "student";

export interface CurrentUser {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  timezone: string;
  status: string;
  roles: Role[];
  onboardingCompletedAt: Date | null;
  /** Veio do agendamento: entra na área sem o diagnóstico; o diagnóstico é o "Personalizar sua Jornada". */
  jornadaOpcional: boolean;
  approval: "pending" | "approved" | "rejected"; // cadastro aberto espera aprovação da equipe
  gamificationEnabled: boolean;
  isStaff: boolean;
  isAdmin: boolean;
  isStudent: boolean;
  /** "Ver como": nome do admin que está olhando. Só leitura. */
  viewingAs: string | null;
  /** Admin trabalhando só como mentor (sem as ferramentas de admin). */
  mentorMode: boolean;
}

export async function createSession(userId: string) {
  const token = newToken();
  const h = await headers();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await sys((tx) =>
    tx.q(
      `insert into sessions (id, user_id, expires_at, ip, user_agent) values ($1, $2, $3, $4, $5)`,
      [sha256(token), userId, expires, h.get("x-forwarded-for")?.split(",")[0] ?? null, h.get("user-agent")?.slice(0, 300) ?? null],
    ),
  );
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await sys((tx) => tx.q(`update sessions set revoked_at = now() where id = $1`, [sha256(token)]));
  }
  jar.delete(SESSION_COOKIE);
  jar.delete("ap_view_as");
  jar.delete("ap_mentor_mode");
}

/** Usuário da requisição atual (memoizado por request). */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const rows = await sys((tx) =>
    tx.q<{
      id: string; email: string; full_name: string; avatar_url: string | null; timezone: string;
      status: string; onboarding_completed_at: Date | null; gamification_enabled: boolean; approval: "pending" | "approved" | "rejected"; origem: string | null;
      roles: Role[] | null; last_used_at: Date;
    }>(
      `select p.id, p.email, p.full_name, p.avatar_url, p.timezone, p.status,
              p.onboarding_completed_at, p.gamification_enabled, p.approval, p.origem, s.last_used_at,
              array_remove(array_agg(r.role::text), null) as roles
         from sessions s
         join profiles p on p.id = s.user_id
         left join user_roles r on r.user_id = p.id
        where s.id = $1 and s.revoked_at is null and s.expires_at > now()
          and p.deleted_at is null and p.status = 'active'
        group by p.id, s.last_used_at`,
      [sha256(token)],
    ),
  );
  const u = rows[0];
  if (!u) return null;
  // Atualiza "último acesso" no máximo a cada 5 minutos.
  if (Date.now() - new Date(u.last_used_at).getTime() > 5 * 60_000) {
    await sys(async (tx) => {
      await tx.q(`update sessions set last_used_at = now() where id = $1`, [sha256(token)]);
      await tx.q(`update profiles set last_seen_at = now() where id = $1`, [u.id]);
    });
  }
  let roles = (u.roles ?? []) as Role[];

  // "Ver como": só vale se quem está logado de verdade é admin — nunca confia só no cookie.
  const viewAs = jar.get("ap_view_as")?.value;
  if (viewAs && roles.includes("superadmin") && viewAs !== u.id && /^[0-9a-f-]{36}$/i.test(viewAs)) {
    const target = await loadUser(viewAs);
    if (target) {
      // Somente leitura: nenhuma server action roda em nome de outra pessoa.
      if ((await headers()).has("next-action")) throw new Error("Modo visualização: nada pode ser alterado.");
      return { ...target, viewingAs: u.full_name };
    }
  }
  const mentorMode = jar.get("ap_mentor_mode")?.value === "1" && roles.includes("superadmin") && roles.includes("mentor");
  if (mentorMode) roles = roles.filter((r) => r !== "superadmin");
  const isAdmin = roles.includes("superadmin");
  const isStaff = isAdmin || roles.includes("mentor") || roles.includes("specialist");
  return {
    id: u.id,
    email: u.email,
    fullName: u.full_name,
    avatarUrl: u.avatar_url,
    timezone: u.timezone,
    status: u.status,
    roles,
    onboardingCompletedAt: u.onboarding_completed_at,
    approval: u.approval,
    jornadaOpcional: u.origem === "agendamento",
    gamificationEnabled: u.gamification_enabled,
    isAdmin,
    isStaff,
    isStudent: roles.includes("student"),
    viewingAs: null,
    mentorMode,
  };
});

/** Usuário alvo do "Ver como", com os mesmos campos da sessão (não mexe em "último acesso"). */
async function loadUser(id: string): Promise<CurrentUser | null> {
  const [u] = await sys((tx) => tx.q<{
    id: string; email: string; full_name: string; avatar_url: string | null; timezone: string; status: string;
    onboarding_completed_at: Date | null; gamification_enabled: boolean; approval: "pending" | "approved" | "rejected"; origem: string | null; roles: Role[] | null;
  }>(
    `select p.id, p.email, p.full_name, p.avatar_url, p.timezone, p.status, p.onboarding_completed_at, p.gamification_enabled, p.approval, p.origem,
            array_remove(array_agg(r.role::text), null) as roles
       from profiles p left join user_roles r on r.user_id = p.id
      where p.id = $1 and p.deleted_at is null and p.status = 'active' group by p.id`, [id]));
  if (!u) return null;
  const roles = (u.roles ?? []) as Role[];
  const isAdmin = roles.includes("superadmin");
  return {
    id: u.id, email: u.email, fullName: u.full_name, avatarUrl: u.avatar_url, timezone: u.timezone, status: u.status, roles,
    onboardingCompletedAt: u.onboarding_completed_at, approval: u.approval, jornadaOpcional: u.origem === "agendamento",
    gamificationEnabled: u.gamification_enabled, isAdmin, isStaff: isAdmin || roles.includes("mentor") || roles.includes("specialist"),
    isStudent: roles.includes("student"), viewingAs: null, mentorMode: false,
  };
}

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireStudent(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!user.isStudent) redirect("/admin");
  if (!user.onboardingCompletedAt && !user.jornadaOpcional) redirect("/onboarding");
  // Cadastro aberto: até a equipe aprovar, só a tela de espera (com a trajetória já criada).
  if (user.approval !== "approved" && !user.isStaff) redirect("/aguardando");
  return user;
}

export async function requireStaff(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!user.isStaff) redirect("/app");
  return user;
}

/** Equipe de mentoria (mentor ou admin), como no agendamento; especialista fica de fora. */
export async function requireMentor(): Promise<CurrentUser> {
  const user = await requireStaff();
  if (!user.isAdmin && !user.roles.includes("mentor")) redirect("/admin");
  return user;
}

export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!user.isAdmin) redirect(user.isStaff ? "/admin" : "/app");
  return user;
}

export function homeFor(user: CurrentUser): string {
  if (user.isStaff && !user.isStudent) return "/admin";
  if (user.isStudent && !user.onboardingCompletedAt && !user.jornadaOpcional) return "/onboarding";
  if (user.isStudent && user.approval !== "approved" && !user.isStaff) return "/aguardando";
  return user.isStudent ? "/app" : "/admin";
}

export async function currentSessionHash(): Promise<string | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? sha256(token) : null;
}
