import { redirect } from "next/navigation";
import { sys } from "@/lib/db/client";
import { SetupForm } from "@/components/auth/forms";

export const metadata = { title: "Configuração inicial" };
export const dynamic = "force-dynamic";

export default async function SetupPage() {
  const has = await sys((tx) => tx.q(`select 1 from user_roles where role = 'superadmin' limit 1`));
  if (has.length) redirect("/login");
  return (
    <>
      <div className="mb-3 text-[11.5px] uppercase tracking-[0.16em] text-gold">Configuração inicial</div>
      <h1 className="text-[22px] font-semibold tracking-[-0.015em]">Criar o superadministrador</h1>
      <p className="mt-1.5 mb-8 text-[13.5px] text-fg-2">Esta tela só aparece enquanto o sistema não tem nenhum administrador.</p>
      <SetupForm />
    </>
  );
}
