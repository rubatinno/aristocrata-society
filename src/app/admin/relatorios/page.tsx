import Link from "next/link";
import { FileBarChart } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { CommentBox } from "@/components/admin/workspace-review";
import { fmtDateShort, fmtMinutes } from "@/lib/utils";

export const metadata = { title: "Relatórios" };

interface Row { id: string; student_id: string; student: string; week_start: string; score: number | null; wins: string | null; challenges: string | null; next_focus: string | null; mentor_comment: string | null; planned: number; done: number; focus: number }

export default async function AdminReportsPage() {
  const staff = await requireStaff();
  const rows = await asUser(staff.id, (tx) => tx.q<Row>(
    `select r.id, r.student_id, p.full_name as student, r.week_start::text, r.score, r.wins, r.challenges, r.next_focus, r.mentor_comment,
            coalesce((select sum(duration_minutes) from schedule_blocks b where b.student_id = r.student_id and b.day between r.week_start and r.week_start + 6), 0)::int as planned,
            coalesce((select sum(duration_minutes) from schedule_blocks b where b.student_id = r.student_id and b.status = 'done' and b.day between r.week_start and r.week_start + 6), 0)::int as done,
            coalesce((select sum(minutes) from focus_sessions f where f.student_id = r.student_id and f.started_at::date between r.week_start and r.week_start + 6), 0)::int as focus
       from student_reports r join profiles p on p.id = r.student_id
      where r.student_id <> $1
      order by (r.mentor_comment is null) desc, r.week_start desc limit 100`, [staff.id]));
  return (
    <>
      <PageHeader title="Relatórios" description="Relatórios semanais dos mentorados, com os números da rotina ao lado. Os sem comentário aparecem primeiro." />
      {rows.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {rows.map((r) => (
            <Card key={r.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Link href={`/admin/mentorados/${r.student_id}`} className="text-[12.5px] text-gold-light hover:underline">{r.student}</Link>
                  <div className="mt-1 text-[15px] font-semibold">Semana de {fmtDateShort(r.week_start)}{r.score ? ` · nota ${r.score}` : ""}</div>
                  <div className="mt-1 text-[12px] text-fg-3 num">{r.planned ? `${Math.round((100 * r.done) / r.planned)}% executado` : "Sem blocos"} · {fmtMinutes(r.focus)} de Deep Work</div>
                </div>
              </div>
              {([["O que deu certo", r.wins], ["O que travou", r.challenges], ["Foco da próxima semana", r.next_focus]] as const).map(([l, t]) => t ? (
                <div key={l} className="mt-3"><div className="text-[11.5px] uppercase tracking-[0.1em] text-fg-3">{l}</div><p className="mt-0.5 whitespace-pre-wrap text-[13px] text-fg-2">{t}</p></div>
              ) : null)}
              <CommentBox id={r.id} initial={r.mentor_comment} />
            </Card>
          ))}
        </div>
      ) : <Card><EmptyState icon={<FileBarChart size={20} />} title="Nenhum relatório ainda" description="Os mentorados escrevem o relatório semanal na aba Relatórios da área deles." /></Card>}
    </>
  );
}
