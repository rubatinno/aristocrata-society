import Link from "next/link";
import { AlertTriangle, ArrowRight, HelpCircle, Inbox, LifeBuoy } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { overview } from "@/lib/admin/queries";
import { Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/primitives";
import { AnswerBox } from "@/components/admin/workspace-review";
import { fmtDateShort, relativeTime } from "@/lib/utils";

export const metadata = { title: "Alertas" };

export default async function AlertsPage() {
  const staff = await requireStaff();
  const data = await asUser(staff.id, async (tx) => {
    const o = await overview(tx);
    const questions = await tx.q<{ id: string; student_id: string; student: string; question: string; created_at: string }>(
      `select q.id, q.student_id, p.full_name as student, q.question, q.created_at::text
         from mentor_questions q join profiles p on p.id = q.student_id
        where q.answered_at is null and q.student_id <> $1 order by q.created_at limit 50`, [staff.id]);
    const help = await tx.q<{ student_id: string; student: string; day: string; difficulties: string | null; blocked_task: string | null }>(
      `select c.student_id, p.full_name as student, c.day::text, c.difficulties, c.blocked_task
         from daily_checkouts c join profiles p on p.id = c.student_id
        where c.needs_help and c.day >= current_date - 14 and c.student_id <> $1 order by c.day desc limit 30`, [staff.id]);
    const [pending] = await tx.q<{ n: number }>(`select count(*)::int as n from student_documents where status = 'submitted' and student_id <> $1`, [staff.id]);
    return { attention: o.attention, questions, help, pendingDeliveries: pending?.n ?? 0 };
  });
  const total = data.attention.length + data.questions.length + data.help.length + (data.pendingDeliveries ? 1 : 0);
  return (
    <>
      <PageHeader title="Alertas" description="Tudo que pede uma ação da equipe agora: perguntas sem resposta, pedidos de ajuda, entregas paradas e sinais de risco." eyebrow={total ? `${total} ${total === 1 ? "item" : "itens"}` : "Tudo em dia"} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Perguntas sem resposta" icon={<HelpCircle size={14} />} description="Do Mentor IA, quando a IA não respondeu." />
          {data.questions.length ? (
            <ul className="divide-y divide-line-soft border-t border-line-soft">
              {data.questions.map((q) => (
                <li key={q.id} className="px-6 py-4">
                  <div className="flex items-center justify-between gap-3 text-[12.5px]"><Link href={`/admin/mentorados/${q.student_id}`} className="text-gold-light hover:underline">{q.student}</Link><span className="text-fg-3">{relativeTime(q.created_at)}</span></div>
                  <p className="mt-1.5 whitespace-pre-wrap text-[13.5px] text-fg">{q.question}</p>
                  <AnswerBox id={q.id} />
                </li>
              ))}
            </ul>
          ) : <EmptyState title="Nenhuma pergunta pendente" />}
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Pedidos de ajuda" icon={<LifeBuoy size={14} />} description="Marcados no check-out do dia, últimos 14 dias." />
            {data.help.length ? (
              <ul className="divide-y divide-line-soft border-t border-line-soft">
                {data.help.map((h, i) => (
                  <li key={i}><Link href={`/admin/mentorados/${h.student_id}`} className="flex items-start gap-4 px-6 py-3.5 hover:bg-elevated/50">
                    <div className="min-w-0 flex-1"><div className="text-[13.5px]">{h.student}</div><div className="mt-0.5 text-[12.5px] text-fg-2">{h.blocked_task || h.difficulties || "Pediu ajuda sem detalhar."}</div></div>
                    <span className="text-[12px] text-fg-3">{fmtDateShort(h.day)}</span>
                  </Link></li>
                ))}
              </ul>
            ) : <EmptyState title="Nenhum pedido de ajuda" />}
          </Card>
          <Card>
            <CardHeader title="Entregas aguardando avaliação" icon={<Inbox size={14} />} action={<Link href="/admin/entregas" className="inline-flex items-center gap-1 text-[12.5px] text-gold-light hover:underline">Abrir <ArrowRight size={12} /></Link>} />
            <div className="border-t border-line-soft px-6 py-5 text-[28px] font-semibold num">{data.pendingDeliveries}</div>
          </Card>
          <Card>
            <CardHeader title="Sinais de atenção" icon={<AlertTriangle size={14} />} description="Obrigatória vencida, execução abaixo de 40%, dificuldade recorrente ou 5+ dias sem acesso." />
            {data.attention.length ? (
              <ul className="divide-y divide-line-soft border-t border-line-soft">
                {data.attention.map((a, i) => (
                  <li key={`${a.id}-${i}`}><Link href={`/admin/mentorados/${a.id}`} className="flex items-center gap-4 px-6 py-3.5 hover:bg-elevated/50">
                    <div className="min-w-0 flex-1"><div className="text-[13.5px]">{a.full_name}</div><div className="text-[12px] text-fg-3">{a.detail}</div></div>
                    <Badge tone={a.reason.includes("obrigatória") ? "bad" : "gold"}>{a.reason}</Badge>
                  </Link></li>
                ))}
              </ul>
            ) : <EmptyState title="Nenhum sinal agora" />}
          </Card>
        </div>
      </div>
    </>
  );
}
