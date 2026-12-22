import { NextResponse, type NextRequest } from "next/server";
import { isDemo, sys } from "@/lib/db/client";
import { createSession, destroySession } from "@/lib/auth/session";
import { DEMO_ACCOUNTS } from "@/lib/demo/accounts";

/**
 * Entrada rápida do ambiente de demonstração: /demo/entrar?conta=novo@demo.protocol
 * Só existe com APP_ENV=demo, só em localhost e só para as contas fictícias (is_demo).
 * Em produção responde 404.
 */
export async function GET(req: NextRequest) {
  const host = req.nextUrl.hostname;
  const local = host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  if (!isDemo || !local) return new NextResponse("Not found", { status: 404 });
  const email = (req.nextUrl.searchParams.get("conta") ?? "").toLowerCase();
  if (!DEMO_ACCOUNTS.some((a) => a.email === email)) return new NextResponse("Conta de demonstração desconhecida.", { status: 400 });
  const [p] = await sys((tx) => tx.q<{ id: string; onboarding_completed_at: Date | null; staff: boolean }>(
    `select p.id, p.onboarding_completed_at,
            exists (select 1 from user_roles r where r.user_id = p.id and r.role <> 'student') as staff
       from profiles p where p.email = $1 and p.is_demo and p.deleted_at is null and p.status = 'active'`, [email]));
  if (!p) return new NextResponse("Conta de demonstração não encontrada.", { status: 404 });
  await destroySession();
  await createSession(p.id);
  const dest = p.staff ? "/admin" : p.onboarding_completed_at ? "/app" : "/onboarding";
  return NextResponse.redirect(new URL(dest, req.url));
}
