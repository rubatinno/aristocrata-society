import Link from "next/link";
import { ListChecks } from "lucide-react";
import { requireStudent } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { NewTaskButton, TaskKanban, TaskList, type TaskRow } from "@/components/student/tasks-ui";
import { addDays, cn, localDate } from "@/lib/utils";

export const metadata = { title: "Minhas tarefas" };

const VIEWS = [["hoje", "Hoje"], ["proximos", "Próximos dias"], ["atrasadas", "Atrasadas"], ["todas", "Lista"], ["kanban", "Kanban"]] as const;

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ v?: string; nova?: string }> }) {
  const user = await requireStudent();
  const sp = await searchParams;
  const view = VIEWS.some(([v]) => v === sp.v) ? sp.v! : "todas";
  const today = localDate(user.timezone);
  const tasks = await asUser(user.id, (tx) => tx.q<TaskRow>(
    `select t.id, t.title, t.description, t.priority, t.status, t.kind, t.origin, t.mandatory, t.due_on::text, t.estimated_minutes, c.full_name as creator
       from tasks t left join profiles c on c.id = t.created_by
      where t.student_id = $1 and t.deleted_at is null
      order by (t.status in ('done','cancelled')), t.mandatory desc, t.due_on nulls last,
               case t.priority when 'urgent' then 0 when 'high' then 1 when 'medium' then 2 else 3 end, t.created_at desc`,
    [user.id],
  ));
  const open = (t: TaskRow) => !["done", "cancelled"].includes(t.status);
  const filtered =
    view === "hoje" ? tasks.filter((t) => open(t) && t.due_on === today)
    : view === "proximos" ? tasks.filter((t) => open(t) && t.due_on && t.due_on > today && t.due_on <= addDays(today, 7))
    : view === "atrasadas" ? tasks.filter((t) => open(t) && t.due_on && t.due_on < today)
    : tasks;
  const lateCount = tasks.filter((t) => open(t) && t.due_on && t.due_on < today).length;
  return (
    <>
      <PageHeader title="Minhas tarefas" description="Tarefas pessoais, da Society e do seu mentor. Obrigatórias do mentor não podem ser excluídas." actions={<NewTaskButton defaultOpen={sp.nova === "1"} />} />
      <div className="mb-5 flex flex-wrap gap-1.5">
        {VIEWS.map(([v, l]) => (
          <Link key={v} href={`/app/tarefas?v=${v}`} className={cn("flex h-9 items-center gap-2 rounded-full border px-4 text-[13px] font-medium transition-colors", view === v ? "border-gold bg-gold text-on-gold" : "border-line text-fg-2 hover:text-fg")}>
            {l}{v === "atrasadas" && lateCount > 0 && <span className={cn("rounded-full px-1.5 text-[11px] num", view === v ? "bg-[#160d0e]/15" : "bg-bad-ghost text-bad")}>{lateCount}</span>}
          </Link>
        ))}
      </div>
      {view === "kanban" ? <TaskKanban tasks={tasks.filter((t) => t.status !== "cancelled")} /> : (
        <Card className="overflow-hidden">
          {filtered.length ? <TaskList tasks={filtered} today={today} /> : (
            <EmptyState icon={<ListChecks size={20} />} title={view === "atrasadas" ? "Nada atrasado" : "Nenhuma tarefa aqui"} description="Crie tarefas pessoais para organizar o que não está no protocolo." />
          )}
        </Card>
      )}
    </>
  );
}
