import "server-only";
import { sys } from "@/lib/db/client";
import { newToken, sha256 } from "./crypto";

export type TokenKind = "invite" | "password_reset";

const TTL_HOURS: Record<TokenKind, number> = { invite: 24 * 7, password_reset: 2 };

export function appUrl(path = ""): string {
  const base = process.env.APP_URL?.replace(/\/$/, "") ?? "http://localhost:3330";
  return `${base}${path}`;
}

/** Gera um token de uso único, invalidando os anteriores do mesmo tipo. */
export async function issueToken(userId: string, kind: TokenKind, createdBy: string | null): Promise<string> {
  const token = newToken();
  await sys(async (tx) => {
    await tx.q(`update auth_tokens set used_at = now() where user_id = $1 and kind = $2 and used_at is null`, [userId, kind]);
    await tx.q(
      `insert into auth_tokens (user_id, kind, token_hash, expires_at, created_by)
       values ($1, $2, $3, now() + make_interval(hours => $4::int), $5)`,
      [userId, kind, sha256(token), TTL_HOURS[kind], createdBy],
    );
  });
  return token;
}

export async function peekToken(token: string, kind: TokenKind) {
  const rows = await sys((tx) =>
    tx.q<{ user_id: string; email: string; full_name: string }>(
      `select t.user_id, p.email, p.full_name
         from auth_tokens t join profiles p on p.id = t.user_id
        where t.token_hash = $1 and t.kind = $2 and t.used_at is null
          and t.expires_at > now() and p.deleted_at is null and p.status <> 'suspended'`,
      [sha256(token), kind],
    ),
  );
  return rows[0] ?? null;
}

export function tokenLink(kind: TokenKind, token: string) {
  return appUrl(kind === "invite" ? `/convite/${token}` : `/redefinir-senha/${token}`);
}
