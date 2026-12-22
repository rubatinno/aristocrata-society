import { Sparkles } from "lucide-react";
import { requireStudent } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { AskBox, QuestionList, type QuestionRow } from "@/components/workspace/mentor-ui";
import { mentorAiConfigured } from "@/lib/ai/mentor";

export const metadata = { title: "Mentor IA" };

export default async function MentorAiPage() {
  const user = await requireStudent();
  const ai = mentorAiConfigured();
  const items = await asUser(user.id, (tx) => tx.q<QuestionRow>(
    `select q.id, q.question, q.answer, q.source, a.full_name as answerer, q.created_at::text
       from mentor_questions q left join profiles a on a.id = q.answered_by
      where q.student_id = $1 order by q.created_at desc limit 50`, [user.id]));
  return (
    <>
      <PageHeader title="Mentor IA"
        description={ai ? "Conhece seu diagnóstico, seu cronograma e todas as aulas da University. Responde na hora e indica a aula certa." : "Escreva suas dúvidas a qualquer hora. Enquanto a IA não está ligada, seu mentor responde por aqui."} />
      <AskBox ai={ai} />
      <div className="mt-6">
        {items.length ? <QuestionList items={items} /> : (
          <Card><EmptyState icon={<Sparkles size={20} />} title="Nenhuma pergunta ainda" description="Comece por uma das sugestões acima ou pelo que está te travando hoje." /></Card>
        )}
      </div>
    </>
  );
}
