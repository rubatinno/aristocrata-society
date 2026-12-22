import { requireStudent } from "@/lib/auth/session";
import { PageHeader } from "@/components/ui/primitives";
import { NoMenteeProfile } from "@/components/mentee-area/no-profile";
import { NotesWorkspace } from "@/components/mentee-area/notes-workspace";
import { hasMenteeProfile, listNotes } from "@/lib/mentee-area/service";

export const metadata = { title: "Anotações da mentoria" };

export default async function MentoringNotesPage() {
  const user = await requireStudent();
  return (
    <>
      <PageHeader title="Anotações da mentoria" description="Compartilhadas com os seus mentores: o que um escreve, o outro vê." />
      {(await hasMenteeProfile(user.id)) ? <NotesWorkspace initialNotes={await listNotes(user.id)} /> : <NoMenteeProfile />}
    </>
  );
}
