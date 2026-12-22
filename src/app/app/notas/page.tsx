import { NotebookPen } from "lucide-react";
import { requireStudent } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { Card, EmptyState, PageHeader, inputClass } from "@/components/ui/primitives";
import { NewRecordButton, RecordCards, type RecordRow } from "@/components/workspace/record-board";

export const metadata = { title: "Anotações" };

export default async function NotesPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await requireStudent();
  const { q } = await searchParams;
  const term = (q ?? "").trim().slice(0, 100);
  const rows = await asUser(user.id, (tx) => tx.q<RecordRow>(
    `select id, title, tag, pinned, body from student_notes where student_id = $1
       and ($2 = '' or title ilike '%' || $2 || '%' or body ilike '%' || $2 || '%' or tag ilike '%' || $2 || '%')
     order by pinned desc, updated_at desc`, [user.id, term]));
  return (
    <>
      <PageHeader title="Anotações" description="O que você aprendeu nas aulas, ideias de oferta, pontos para a próxima mentoria." actions={<NewRecordButton moduleKey="notes" />} />
      <form className="mb-5 max-w-sm" action="/app/notas"><input name="q" defaultValue={term} placeholder="Buscar nas anotações" className={inputClass} /></form>
      {rows.length ? <RecordCards moduleKey="notes" records={rows} /> : (
        <Card><EmptyState icon={<NotebookPen size={20} />} title={term ? "Nada encontrado" : "Nenhuma anotação ainda"} description={term ? "Tente outra palavra." : "Anote o principal de cada aula assim que terminar: é o que você vai revisar depois."} action={!term && <NewRecordButton moduleKey="notes" />} /></Card>
      )}
    </>
  );
}
