import { requireAdmin } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { Card, PageHeader } from "@/components/ui/primitives";
import { NewSkillForm } from "@/components/admin/tracks-ui";

export const metadata = { title: "Competências" };

export default async function SkillsAdmin() {
  const admin = await requireAdmin();
  const skills = await asUser(admin.id, (tx) => tx.q<{ id: string; name: string; slug: string; lessons: number; assessments: number }>(
    `select s.id, s.name, s.slug, (select count(*)::int from lesson_skills ls where ls.skill_id = s.id) as lessons,
            (select count(*)::int from skill_assessments a where a.skill_id = s.id) as assessments from skills s order by s.sort`));
  return (
    <>
      <PageHeader title="Competências" description="Base do mapa de habilidades e da priorização do motor. Vincule aulas a competências no catálogo." actions={<NewSkillForm />} />
      <Card className="overflow-hidden">
        <ul className="divide-y divide-line-soft">
          {skills.map((s) => (
            <li key={s.id} className="flex items-center gap-4 px-6 py-3.5">
              <div className="min-w-0 flex-1"><div className="text-[14px] font-medium">{s.name}</div><div className="font-mono text-[11.5px] text-fg-3">{s.slug}</div></div>
              <span className="text-[12.5px] text-fg-2 num">{s.lessons} aula(s)</span>
              <span className="w-32 text-right text-[12.5px] text-fg-3 num">{s.assessments} avaliação(ões)</span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
