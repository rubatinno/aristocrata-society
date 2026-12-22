import type { CurrentUser } from "@/lib/auth/session";
import { sairModoMentor } from "@/app/admin/paridade-actions";

/** Faixa do "Ver como" (somente leitura) e do Modo Mentor. */
export function ViewBanner({ user }: { user: CurrentUser }) {
  const cls = "mb-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-2xl bg-gold px-4 py-2 text-center text-[12.5px] font-medium text-on-gold print:hidden";
  if (user.viewingAs) return (
    <div className={cls}>
      Vendo como {user.fullName} — só visualização, nada pode ser alterado
      {/* <a> e não <Link>: sair é um GET simples, sem prefetch. */}
      <a href="/ver-como/sair" className="underline underline-offset-2">Voltar ao meu painel</a>
    </div>
  );
  if (user.mentorMode) return (
    <form action={sairModoMentor} className={cls}>
      Modo Mentor — só o seu painel de mentor, sem as ferramentas de admin
      <button type="submit" className="underline underline-offset-2">Voltar ao modo Admin</button>
    </form>
  );
  return null;
}
