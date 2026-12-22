import { requireStudent } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/primitives";
import { NoMenteeProfile } from "@/components/mentee-area/no-profile";
import { AulasLockedNotice } from "@/components/mentee-area/aulas-locked-notice";
import { AulasWorkspace } from "@/components/mentee-area/aulas-workspace";
import { getAulasLock, hasMenteeProfile, listCourseContent } from "@/lib/mentee-area/service";

export const metadata = { title: "Aulas da mentoria" };

export default async function MentoringLessonsPage() {
  const user = await requireStudent();
  const lock = await getAulasLock();
  return (
    <>
      <PageHeader title="Aulas da mentoria" description="Todo o conteúdo do mentorado organizado por módulos e tópicos." />
      {lock.locked ? <AulasLockedNotice message={lock.message} />
        : !(await hasMenteeProfile(user.id)) ? <NoMenteeProfile />
        : <AulasWorkspace modules={await listCourseContent(user.id)} />}
    </>
  );
}
