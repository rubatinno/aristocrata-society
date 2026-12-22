import { requireAdmin } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { Badge, Card, PageHeader } from "@/components/ui/primitives";
import { PhaseControls, PhaseEditor } from "@/components/admin/tracks-ui";
import { cn } from "@/lib/utils";

export const metadata = { title: "Trajetórias" };

export default async function TracksPage() {
  const admin = await requireAdmin();
  const data = await asUser(admin.id, async (tx) => ({
    tracks: await tx.q<{ id: string; name: string; description: string | null }>(`select id, name, description from learning_tracks order by sort`),
    phases: await tx.q<{ id: string; track_id: string; sort: number; name: string; objective: string | null; description: string | null; completion_criteria: string[]; deliverables: string[]; active: boolean; mandatory: string[] | null; complementary: string[] | null; students: number }>(
      `select p.*, (select array_agg(lesson_id::text) from phase_lessons where phase_id = p.id and requirement = 'mandatory') as mandatory,
              (select array_agg(lesson_id::text) from phase_lessons where phase_id = p.id and requirement <> 'mandatory') as complementary,
              (select count(*)::int from student_tracks st where st.current_phase_id = p.id) as students
         from learning_phases p order by p.sort`),
    lessons: await tx.q<{ id: string; title: string }>(`select id, title from university_lessons where status = 'published' order by title`),
  }));
  return (
    <>
      <PageHeader title="Trajetórias" description="Estrutura inicial configurável — não é o currículo definitivo da University. Mentorados avançam por execução e entregas aprovadas, não só por aulas." />
      <div className="grid gap-5 xl:grid-cols-2">
        {data.tracks.map((t) => (
          <Card key={t.id} className="overflow-hidden">
            <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-4">
              <div><div className="text-[18px] font-semibold">{t.name}</div><div className="mt-0.5 text-[12.5px] text-fg-3">{t.description}</div></div>
              <PhaseEditor trigger="new" lessons={data.lessons} initial={{ trackId: t.id, name: "", objective: "", description: "", criteria: [], deliverables: [], mandatory: [], complementary: [] }} />
            </div>
            <ul className="divide-y divide-line-soft border-t border-line-soft">
              {data.phases.filter((p) => p.track_id === t.id).map((p, i) => (
                <li key={p.id} className={cn("flex items-center gap-4 px-6 py-3.5", !p.active && "opacity-50")}>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line text-[12px] font-semibold num">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-medium">{p.name}</div>
                    <div className="text-[12px] text-fg-3">{p.mandatory?.length ?? 0} obrigatória(s) · {p.complementary?.length ?? 0} complementar(es) · {p.completion_criteria.length} critério(s){p.students ? ` · ${p.students} mentorado(s) aqui` : ""}</div>
                  </div>
                  {!p.active && <Badge>Inativa</Badge>}
                  <PhaseControls id={p.id} active={p.active} />
                  <PhaseEditor trigger="edit" lessons={data.lessons} initial={{ id: p.id, trackId: t.id, name: p.name, objective: p.objective ?? "", description: p.description ?? "", criteria: p.completion_criteria, deliverables: p.deliverables, mandatory: p.mandatory ?? [], complementary: p.complementary ?? [] }} />
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </>
  );
}
