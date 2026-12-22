import { redirect } from "next/navigation";
import { SignupForm } from "@/components/auth/forms";
import { getCurrentUser, homeFor } from "@/lib/auth/session";

export const metadata = { title: "Criar conta" };

export default async function SignupPage() {
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user));
  return (
    <>
      <div className="mb-3 text-[11.5px] uppercase tracking-[0.16em] text-gold">Mentoria Aristocrata</div>
      <h1 className="text-[22px] font-semibold tracking-[-0.015em]">Criar sua conta</h1>
      <p className="mt-1.5 mb-8 text-[13.5px] text-fg-2">Depois do cadastro você responde o diagnóstico e sua trajetória é montada. Um mentor aprova seu acesso para liberar aulas e agendamentos.</p>
      <SignupForm />
    </>
  );
}
