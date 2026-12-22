import { requireStudent } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/primitives";
import { NoMenteeProfile } from "@/components/mentee-area/no-profile";
import { GoalsWorkspace } from "@/components/mentee-area/goals-workspace";
import { hasMenteeProfile, listGoals } from "@/lib/mentee-area/service";

export const metadata = { title: "Meu progresso" };

export default async function ProgressPage() {
  const user = await requireStudent();
  return (
    <div className="max-w-3xl">
      <PageHeader title="Progresso" description="As etapas da sua mentoria, definidas pelo seu mentor." />
      {(await hasMenteeProfile(user.id)) ? <GoalsWorkspace initialGoals={await listGoals(user.id)} /> : <NoMenteeProfile />}
    </div>
  );
}
