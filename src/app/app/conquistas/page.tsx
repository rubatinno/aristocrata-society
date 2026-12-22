import { Award } from "lucide-react";
import { requireStudent } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/primitives";
import { NewRecordButton, RecordCards, type RecordRow } from "@/components/workspace/record-board";
import { brl } from "@/lib/workspace/modules";
import { fmtMinutes } from "@/lib/utils";

export const metadata = { title: "Conquistas" };

export default async function AchievementsPage() {
  const user = await requireStudent();
  const { rows, stats } = await asUser(user.id, async (tx) => {
    const rows = await tx.q<RecordRow>(
      `select a.id, a.title, a.category, a.achieved_on::text, a.value_cents, a.description, (a.created_by is not null and a.created_by <> a.student_id) as by_mentor
         from student_achievements a where a.student_id = $1 order by a.achieved_on desc, a.created_at desc`, [user.id]);
    const [stats] = await tx.q<{ lessons: number; blocks: number; focus: number; checkins: number; streak: number }>(
      `select (select count(*)::int from lesson_progress where student_id = $1 and status = 'completed') as lessons,
              (select count(*)::int from schedule_blocks where student_id = $1 and status = 'done') as blocks,
              (select coalesce(sum(minutes), 0)::int from focus_sessions where student_id = $1) as focus,
              (select count(*)::int from daily_checkins where student_id = $1) as checkins,
              (select count(*)::int from (
                 select day, day - (row_number() over (order by day))::int as grp from daily_checkins where student_id = $1
               ) d where grp = (select day - (row_number() over (order by day))::int from daily_checkins where student_id = $1 order by day desc limit 1)) as streak`,
      [user.id]);
    return { rows, stats: stats! };
  });
  const revenue = rows.filter((r) => r.category === "sale" || r.category === "revenue").reduce((a, r) => a + Number(r.value_cents ?? 0), 0);
  return (
    <>
      <PageHeader title="Conquistas" description="Cada passo registrado. As de execução contam sozinhas; vendas, faturamento e marcos você registra." actions={<NewRecordButton moduleKey="achievements" />} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          ["Aulas concluídas", stats.lessons],
          ["Blocos executados", stats.blocks],
          ["Deep Work", fmtMinutes(stats.focus)],
          ["Check-ins seguidos", stats.streak],
          ["Vendas registradas", revenue ? brl(revenue) : "—"],
        ].map(([l, v], i) => (
          <div key={l as string} className={i === 0 ? "rounded-2xl bg-gold p-5 text-on-gold" : "rounded-2xl border border-line bg-surface p-5"}>
            <div className="text-[26px] font-semibold leading-none num">{v}</div>
            <div className={i === 0 ? "mt-3 text-[13px] font-semibold" : "mt-3 text-[13px] text-fg-3"}>{l}</div>
          </div>
        ))}
      </div>
      {rows.length ? (
        <RecordCards moduleKey="achievements" records={rows} extra={(r) => r.by_mentor ? <p className="mt-3 text-[12px] text-gold-light">Registrada pelo seu mentor</p> : null} />
      ) : (
        <Card>
          <CardHeader title="Suas conquistas" />
          <EmptyState icon={<Award size={20} />} title="Nenhuma conquista registrada" description="Primeira venda, primeira oferta no ar, um dia de faturamento recorde: registre aqui. Seu mentor acompanha." action={<NewRecordButton moduleKey="achievements" />} />
        </Card>
      )}
    </>
  );
}
