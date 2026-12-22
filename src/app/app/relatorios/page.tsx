import { FileBarChart } from "lucide-react";
import { requireStudent } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { NewRecordButton, RecordCards, type RecordRow } from "@/components/workspace/record-board";
import { fmtDateShort, fmtMinutes } from "@/lib/utils";

export const metadata = { title: "Relatórios" };

interface Week { week_start: string; planned: number; done: number; lessons: number; focus: number; tasks: number; missed: number }

export default async function ReportsPage() {
  const user = await requireStudent();
  const { rows, weeks } = await asUser(user.id, async (tx) => {
    const rows = await tx.q<RecordRow>(
      `select r.id, r.week_start::text, r.score, r.wins, r.challenges, r.next_focus, r.mentor_comment, c.full_name as commenter
         from student_reports r left join profiles c on c.id = r.commented_by
        where r.student_id = $1 order by r.week_start desc`, [user.id]);
    const weeks = await tx.q<Week>(
      `with w as (select generate_series(date_trunc('week', current_date)::date - 49, date_trunc('week', current_date)::date, interval '7 day')::date as week_start)
       select w.week_start::text,
              coalesce((select sum(duration_minutes) from schedule_blocks b where b.student_id = $1 and b.day between w.week_start and w.week_start + 6), 0)::int as planned,
              coalesce((select sum(duration_minutes) from schedule_blocks b where b.student_id = $1 and b.status = 'done' and b.day between w.week_start and w.week_start + 6), 0)::int as done,
              (select count(*) from schedule_blocks b where b.student_id = $1 and b.kind = 'lesson' and b.status = 'done' and b.day between w.week_start and w.week_start + 6)::int as lessons,
              coalesce((select sum(minutes) from focus_sessions f where f.student_id = $1 and f.started_at::date between w.week_start and w.week_start + 6), 0)::int as focus,
              (select count(*) from tasks t where t.student_id = $1 and t.status = 'done' and t.completed_at::date between w.week_start and w.week_start + 6)::int as tasks,
              (select count(*) from tasks t where t.student_id = $1 and t.deleted_at is null and t.status not in ('done', 'cancelled')
                  and coalesce(t.due_on, t.created_at::date) < current_date
                  and coalesce(t.due_on, t.created_at::date) between w.week_start and w.week_start + 6)::int as missed
         from w order by w.week_start desc`, [user.id]);
    return { rows, weeks };
  });
  const byWeek = new Map(weeks.map((w) => [w.week_start, w]));
  return (
    <>
      <PageHeader title="Relatórios" description="Os números da semana saem sozinhos da sua rotina. O relatório é sua leitura deles, e seu mentor comenta." actions={<NewRecordButton moduleKey="reports" />} />
      <Card className="mb-6 overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-[13px]">
          <thead><tr className="border-b border-line text-[11.5px] uppercase tracking-[0.08em] text-fg-3"><th className="px-6 py-3 font-semibold">Semana</th><th className="px-3 py-3 font-semibold">Execução</th><th className="px-3 py-3 font-semibold">Aulas</th><th className="px-3 py-3 font-semibold">Modo foco</th><th className="px-3 py-3 font-semibold">Tarefas realizadas</th><th className="px-3 py-3 font-semibold">Tarefas não cumpridas</th></tr></thead>
          <tbody className="divide-y divide-line-soft">
            {weeks.map((w) => (
              <tr key={w.week_start}>
                <td className="px-6 py-3">{fmtDateShort(w.week_start)}</td>
                <td className="px-3 py-3 num">{w.planned ? `${Math.round((100 * w.done) / w.planned)}% · ${fmtMinutes(w.done)}` : "—"}</td>
                <td className="px-3 py-3 num">{w.lessons}</td>
                <td className="px-3 py-3 num">{w.focus ? fmtMinutes(w.focus) : "—"}</td>
                <td className="px-3 py-3 num">{w.tasks}</td>
                <td className={`px-3 py-3 num ${w.missed ? "font-semibold text-[#e59393]" : ""}`}>{w.missed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {rows.length ? (
        <RecordCards moduleKey="reports" records={rows}
          title={(r) => `Semana de ${fmtDateShort(String(r.week_start))}${r.score ? ` · nota ${r.score}` : ""}`}
          extra={(r) => {
            const w = byWeek.get(String(r.week_start));
            return (
              <>
                {w && <p className="mt-4 text-[12px] text-fg-3 num">{w.planned ? `${Math.round((100 * w.done) / w.planned)}% executado` : "Sem blocos"} · {w.lessons} aulas · {fmtMinutes(w.focus)} de modo foco · {w.tasks} tarefas realizadas · {w.missed} não cumpridas</p>}
                {r.mentor_comment ? <div className="mt-4 rounded-xl border border-gold/25 bg-gold-ghost p-3 text-[13px]"><div className="mb-1 text-[11.5px] font-semibold text-gold-light">{String(r.commenter ?? "Mentor")}</div><p className="whitespace-pre-wrap text-fg">{String(r.mentor_comment)}</p></div> : null}
              </>
            );
          }} />
      ) : (
        <Card><EmptyState icon={<FileBarChart size={20} />} title="Nenhum relatório ainda" description="Toda segunda, escreva em 3 linhas o que deu certo, o que travou e o foco da semana. Leva 5 minutos." action={<NewRecordButton moduleKey="reports" />} /></Card>
      )}
    </>
  );
}
