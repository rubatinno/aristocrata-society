import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { OnboardingFlow } from "@/components/onboarding/onboarding-flow";
import { exclusivosMap, getSetting } from "@/lib/settings";

export const metadata = { title: "Diagnóstico" };

export default async function OnboardingPage() {
  const user = await requireUser();
  if (!user.isStudent) redirect("/admin");
  if (user.onboardingCompletedAt) redirect("/app");
  const [draft] = await asUser(user.id, (tx) =>
    tx.q<{ current_step: number; answers: Record<string, unknown> }>(
      `select current_step, answers from onboarding_responses where student_id = $1`,
      [user.id],
    ),
  );
  const [cfg, rotina] = await Promise.all([getSetting("diagnostico"), getSetting("rotina")]);
  return (
    <OnboardingFlow
      options={{
        dificuldades: cfg.dificuldades.filter((d) => d.ativa).map(({ value, label }) => ({ value, label })),
        estrutura: cfg.estrutura,
        exclusivos: exclusivosMap(cfg.exclusivos),
        minutos: rotina.opcoesMinutos,
      }}
      firstName={user.fullName.split(" ")[0]!}
      initialStep={draft?.current_step ?? 0}
      initialAnswers={(draft?.answers ?? {}) as never}
    />
  );
}
