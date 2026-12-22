import Link from "next/link";
import { peekToken } from "@/lib/auth/tokens";
import { SetPasswordForm } from "@/components/auth/forms";
import { buttonClass } from "@/components/ui/primitives";

export const metadata = { title: "Nova senha" };

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const info = await peekToken(token, "password_reset");
  if (!info) {
    return (
      <>
        <h1 className="text-[22px] font-semibold">Link inválido</h1>
        <p className="mt-2 mb-8 text-[13.5px] text-fg-2">Este link expirou ou já foi utilizado.</p>
        <Link href="/esqueci-senha" className={buttonClass("primary", "lg")}>Solicitar novo link</Link>
      </>
    );
  }
  return (
    <>
      <h1 className="text-[22px] font-semibold tracking-[-0.015em]">Definir nova senha</h1>
      <p className="mt-1.5 mb-8 text-[13.5px] text-fg-2">{info.email}</p>
      <SetPasswordForm token={token} kind="password_reset" cta="Salvar e entrar" />
    </>
  );
}
