import { FolderOpen } from "lucide-react";
import { requireStudent } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { DocumentCards, NewDocumentButton, type DocRow } from "@/components/workspace/documents-ui";

export const metadata = { title: "Documentos" };

export default async function DocumentsPage() {
  const user = await requireStudent();
  const docs = await asUser(user.id, (tx) => tx.q<DocRow>(
    `select d.id, d.title, d.description, d.link_url, d.file_name, d.file_size, d.status, d.review_comment, r.full_name as reviewer, d.updated_at::text
       from student_documents d left join profiles r on r.id = d.reviewed_by
      where d.student_id = $1
      order by case d.status when 'needs_fix' then 0 when 'draft' then 1 when 'submitted' then 2 else 3 end, d.updated_at desc`, [user.id]));
  return (
    <>
      <PageHeader title="Documentos" description="Páginas, copies, criativos, planilhas. Guarde aqui e envie para o mentor avaliar quando estiver pronto." actions={<NewDocumentButton />} />
      {docs.length ? <DocumentCards docs={docs} /> : (
        <Card><EmptyState icon={<FolderOpen size={20} />} title="Nenhum documento ainda" description="Suba um arquivo, cole um link do Drive ou escreva direto. Quando quiser feedback, toque em Enviar para avaliação." action={<NewDocumentButton />} /></Card>
      )}
    </>
  );
}
