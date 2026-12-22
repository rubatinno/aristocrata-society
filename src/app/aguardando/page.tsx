import { redirect } from "next/navigation";
import { Clock, XCircle } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { Crest } from "@/components/brand/logo";
import { etapasDoAluno, describeDiagnosis, latestDiagnosis } from "@/lib/protocol/service";
import { LogoutButton } from "./logout-button";

export const metadata = { title: "Aguardando aprovação" };

/** Tela de quem se cadastrou e já fez o diagnóstico, mas ainda não foi aprovado pela equipe. */
export default async function WaitingPage() {
  const user = await requireUser();
  if (!user.isStudent || user.isStaff) redirect("/admin");
  if (!user.onboardingCompletedAt) redirect("/onboarding");
  if (user.approval === "approved") redirect("/app");
  const data = await asUser(user.id, async (tx) => {
    const d = await latestDiagnosis(tx, user.id);
    return { d, etapas: await etapasDoAluno(tx, user.id) };
  });
  const desc = data.d ? describeDiagnosis(data.d) : null;
  const rejected = user.approval === "rejected";
  return (
    <div className="relative min-h-dvh px-5 py-8 md:px-10">
      <div aria-hidden className="pointer-events-none fixed inset-0" style={{ background: "radial-gradient(60% 45% at 50% 0%, rgb(200 69 92 / 0.11), transparent 70%)" }} />
      <div className="relative mx-auto max-w-[720px]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5"><Crest size={22} /><span className="font-serif text-[18px] font-semibold">Society</span></div>
          <LogoutButton />
        </div>

        <div className="mt-14">
          <p className="mb-3 text-[10.5px] font-bold uppercase tracking-[0.3em] text-gold">{rejected ? "Acesso não liberado" : "Trajetória criada"}</p>
          <h1 className="font-serif text-[34px] font-semibold leading-[1.08] md:text-[42px]">
            {rejected ? "Seu acesso não foi liberado." : `Tudo pronto, ${user.fullName.split(" ")[0]}.`}
          </h1>
          <div className={`mt-6 flex gap-3 rounded-xl border px-4 py-4 text-[13.5px] ${rejected ? "border-bad/30 bg-bad-ghost" : "border-gold/30 bg-gold-ghost"}`}>
            {rejected ? <XCircle size={17} className="mt-0.5 shrink-0 text-bad" /> : <Clock size={17} className="mt-0.5 shrink-0 text-gold-light" />}
            <div>
              <div className="font-semibold text-fg">{rejected ? "A equipe não aprovou este cadastro" : "Aguardando a aprovação de um mentor"}</div>
              <p className="mt-1 text-fg-2">{rejected
                ? "Se você acha que é um engano, fale com a equipe da Aristocrata pelo WhatsApp."
                : "Sua trajetória já foi montada com base no seu diagnóstico. Assim que um mentor aceitar você, as aulas, a rotina e o agendamento das chamadas são liberados aqui."}</p>
            </div>
          </div>
        </div>

        {!rejected && desc && (
          <div className="mt-8 grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2">
            {[["Ponto de partida", desc.profile], ["Foco", desc.focus], ["Tempo", desc.time], ["Meta", desc.goal ?? "—"]].map(([k, v]) => (
              <div key={k} className="bg-surface px-4 py-3.5">
                <div className="text-[11px] uppercase tracking-[0.12em] text-fg-3">{k}</div>
                <div className="mt-1 text-[13.5px] leading-snug text-fg">{v}</div>
              </div>
            ))}
          </div>
        )}

        {!rejected && data.etapas && (
          <div className="mt-8">
            <div className="mb-3 text-[13px] font-medium text-fg-2">Sua rota, na ordem em que vai acontecer</div>
            <ol className="space-y-2">
              {data.etapas.map((e, i) => (
                <li key={e.key} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line text-[12px] text-fg-3 num">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-medium">{e.nome}</div>
                    <div className="text-[12px] text-fg-3">{e.total} aulas · {e.fixa ? "começo" : e.mode === "prioridade" ? "prioridade" : e.mode === "reforco" ? "reforço" : "revisão rápida"}</div>
                  </div>
                  <span className="text-[11px] text-fg-3">liberada após aprovação</span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}
