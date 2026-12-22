import { notFound } from "next/navigation";
import { requireStudent } from "@/lib/auth/session";
import { AulasLockedNotice } from "@/components/mentee-area/aulas-locked-notice";
import { LessonPlayer } from "@/components/mentee-area/lesson-player";
import { daysUntil } from "@/lib/mentee-area/drip";
import { getAulasLock, listCourseContent } from "@/lib/mentee-area/service";

export const metadata = { title: "Aula da mentoria" };

export default async function MentoringLessonPage({ params }: { params: Promise<{ moduleId: string; lessonId: string }> }) {
  const user = await requireStudent();
  const lock = await getAulasLock();
  if (lock.locked) return <AulasLockedNotice message={lock.message} />;

  const { moduleId, lessonId } = await params;
  const courseModule = (await listCourseContent(user.id)).find((m) => m.id === moduleId);
  const lesson = courseModule?.lessons.find((l) => l.id === lessonId);
  if (!courseModule || !lesson) notFound();
  if (lesson.locked) {
    const days = daysUntil(new Date(lesson.unlocksAt!));
    return <AulasLockedNotice title="Aula ainda não liberada" message={`Esta aula libera em ${days} dia${days === 1 ? "" : "s"}.`} />;
  }
  return <LessonPlayer key={lesson.id} module={courseModule} lesson={lesson} />;
}
