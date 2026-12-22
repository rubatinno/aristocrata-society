import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser, homeFor } from "@/lib/auth/session";
import { sys, isDemo } from "@/lib/db/client";
import { LoginForm } from "@/components/auth/forms";
import { DEMO_ACCOUNTS } from "@/lib/demo/accounts";

export const metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user));
  const hasAdmin = await sys((tx) => tx.q(`select 1 from user_roles where role = 'superadmin' limit 1`));
  if (!hasAdmin.length) redirect("/setup");
  const { next } = await searchParams;
  return (
    <>
      <h1 className="text-[22px] font-semibold tracking-[-0.015em]">Entrar na Society</h1>
      <p className="mt-1.5 mb-8 text-[13.5px] text-fg-2">Seu centro de comando de estudo e execução.</p>
      <LoginForm next={next} />
      <p className="mt-5 text-center text-[12.5px] text-fg-3">Ainda não tem conta? <Link href="/cadastro" className="text-gold-light hover:underline">Criar conta de mentorado</Link></p>
      {isDemo && (
        <div className="mt-8 rounded-lg border border-line bg-surface p-4">
          <div className="text-[11.5px] uppercase tracking-[0.12em] text-fg-3 mb-2.5">Contas de demonstração</div>
          <ul className="space-y-1.5 text-[12.5px]">
            {DEMO_ACCOUNTS.map((a) => (
              <li key={a.email} className="flex justify-between gap-3">
                <span className="text-fg-2">{a.label}</span>
                <span className="font-mono text-fg-3">{a.email}</span>
              </li>
            ))}
          </ul>
          <div className="mt-2.5 text-[12px] text-fg-3">Senha de todas: <span className="font-mono text-fg-2">demo-protocol-2026</span></div>
        </div>
      )}
      <p className="mt-10 text-center text-[12px] text-fg-3">Acesso exclusivo para mentorados e equipe da Aristocrata University.</p>
    </>
  );
}
