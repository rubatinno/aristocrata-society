import { peekToken } from "@/lib/auth/tokens";
import { SetPasswordForm } from "@/components/auth/forms";

export const metadata = { title: "Primeiro acesso" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const info = await peekToken(token, "invite");
  if (!info) {
    return (
      <>
        <h1 className="text-[22px] font-semibold">Convite indisponível</h1>
        <p className="mt-2 text-[13.5px] text-fg-2">Este convite expirou ou já foi utilizado. Peça um novo link para a equipe da mentoria.</p>
      </>
    );
  }
  const first = info.full_name.split(" ")[0];
  return (
    <>
      <div className="mb-3 text-[11.5px] uppercase tracking-[0.16em] text-gold">Primeiro acesso</div>
      <h1 className="text-[22px] font-semibold tracking-[-0.015em]">Bem-vindo, {first}.</h1>
      <p className="mt-1.5 mb-8 text-[13.5px] text-fg-2">Defina sua senha para ativar a conta <span className="text-fg">{info.email}</span>.</p>
      <SetPasswordForm token={token} kind="invite" cta="Ativar meu acesso" />
    </>
  );
}
