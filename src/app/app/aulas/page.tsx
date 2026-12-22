import { GraduationCap } from "lucide-react";
import { requireStudent } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { Badge, Card, CardHeader, EmptyState, PageHeader, Progress } from "@/components/ui/primitives";
import { LessonActions } from "@/components/student/lesson-actions";
import { fmtDateShort, fmtMinutes } from "@/lib/utils";

export const metadata = { title: "Minhas aulas" };

interface L { id: string; title: string; duration_minutes: number; url: string | null; difficulty: string; subject: string | null; module: string | null; status: string | null; percent: number | null; next_day: string | null; rationale: string | null; skills: string[] | null }

export default async function LessonsPage() {
  const user = await requireStudent();
  const lessons = await asUser(user.id, (tx) => tx.q<L>(
    `select l.id, l.title, l.duration_minutes, l.url, l.difficulty, s.name as subject, m.name as module, lp.status, lp.percent,
            (select min(b.day)::text from schedule_blocks b where b.student_id = $1 and b.lesson_id = l.id and b.status = 'planned') as next_day,
            (select b.rationale from schedule_blocks b where b.student_id = $1 and b.lesson_id = l.id order by b.day limit 1) as rationale,
            (select array_agg(sk.name) from lesson_skills ls join skills sk on sk.id = ls.skill_id where ls.lesson_id = l.id) as skills
       from university_lessons l
       left join university_modules m on m.id = l.module_id
       left join university_subjects s on s.id = m.subject_id
       left join lesson_progress lp on lp.lesson_id = l.id and lp.student_id = $1
      where l.status = 'published'
        and (exists (select 1 from schedule_blocks b where b.student_id = $1 and b.lesson_id = l.id) or lp.lesson_id is not null)
      order by (lp.status = 'completed') nulls first, 10, l.sort`,
    [user.id],
  ));
  const recommended = lessons.filter((l) => l.status !== "completed");
  const done = lessons.filter((l) => l.status === "completed");
  const totalMin = recommended.reduce((a, l) => a + l.duration_minutes * (1 - (l.percent ?? 0) / 100), 0);
  return (
    <>
      <PageHeader title="Minhas aulas" description="As aulas oficiais da Aristocrata University que o seu protocolo recomendou — e por quê. O vídeo abre na própria University." />
      {lessons.length === 0 ? (
        <Card><EmptyState icon={<GraduationCap size={20} />} title="Nenhuma aula recomendada ainda" description="Faça o seu diagnóstico de aulas (banner no topo do painel) e as aulas certas para o seu momento aparecem aqui, na ordem certa." /></Card>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl bg-gold p-5 text-on-gold"><div className="text-[30px] font-semibold leading-none num">{recommended.length}</div><div className="mt-2 text-[13px] font-semibold">Aulas recomendadas</div></div>
            <div className="rounded-2xl border border-line bg-surface p-5"><div className="text-[30px] font-semibold leading-none num">{done.length}</div><div className="mt-2 text-[13px] text-fg-2">Aulas concluídas</div></div>
            <div className="rounded-2xl border border-line bg-surface p-5"><div className="text-[30px] font-semibold leading-none num">{fmtMinutes(Math.round(totalMin))}</div><div className="mt-2 text-[13px] text-fg-2">De estudo pela frente</div></div>
          </div>
          {[["Próximas aulas", recommended], ["Concluídas", done]].map(([title, list]) => (list as L[]).length > 0 && (
            <Card key={title as string}>
              <CardHeader title={title as string} />
              <ul className="divide-y divide-line-soft border-t border-line-soft">
                {(list as L[]).map((l) => (
                  <li key={l.id} className="flex flex-col gap-3 px-6 py-4 md:flex-row md:items-center">
                    <div className="min-w-0 flex-1">
                      <div className="text-[14.5px] font-semibold">{l.title}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-fg-3">
                        {l.subject && <span>{l.subject}{l.module ? ` · ${l.module}` : ""}</span>}
                        <span>· {fmtMinutes(l.duration_minutes)}</span>
                        {l.next_day && l.status !== "completed" && <span>· agendada {fmtDateShort(l.next_day)}</span>}
                      </div>
                      {l.rationale && l.status !== "completed" && <p className="mt-2 text-[12.5px] text-fg-2">{l.rationale}</p>}
                      <div className="mt-2 flex flex-wrap gap-1.5">{(l.skills ?? []).map((s) => <Badge key={s}>{s}</Badge>)}<Badge>{l.difficulty}</Badge></div>
                      {l.percent != null && l.percent > 0 && l.percent < 100 && <div className="mt-3 flex items-center gap-2"><Progress value={l.percent} className="w-40" /><span className="text-[11.5px] text-fg-3 num">{l.percent}%</span></div>}
                    </div>
                    <LessonActions id={l.id} url={l.url} completed={l.status === "completed"} />
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
