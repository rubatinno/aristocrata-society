import Link from "next/link";
import { Download, ExternalLink, Inbox } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { ReviewBox } from "@/components/admin/workspace-review";
import { DOC_STATUS } from "@/lib/workspace/modules";
import { cn, relativeTime } from "@/lib/utils";

export const metadata = { title: "Entregas" };

interface Row { id: string; student_id: string; student: string; title: string; description: string | null; link_url: string | null; file_name: string | null; status: keyof typeof DOC_STATUS; review_comment: string | null; submitted_at: string | null; reviewer: string | null }

export default async function DeliveriesPage({ searchParams }: { searchParams: Promise<{ v?: string }> }) {
  const staff = await requireStaff();
  const { v } = await searchParams;
  const view = v === "todas" ? "todas" : "pendentes";
  const rows = await asUser(staff.id, (tx) => tx.q<Row>(
    `select d.id, d.student_id, p.full_name as student, d.title, d.description, d.link_url, d.file_name, d.status, d.review_comment, d.submitted_at::text, r.full_name as reviewer
       from student_documents d join profiles p on p.id = d.student_id left join profiles r on r.id = d.reviewed_by
      where d.student_id <> $1 and ($2 = 'todas' and d.status <> 'draft' or d.status = 'submitted')
      order by d.submitted_at asc nulls last limit 200`, [staff.id, view]));
  return (
    <>
      <PageHeader title="Entregas" description="O que os mentorados enviaram para avaliação. Aprovar ou pedir correção avisa o mentorado na hora." />
      <div className="mb-5 flex gap-1.5">
        {[["pendentes", "Aguardando avaliação"], ["todas", "Todas"]].map(([k, l]) => (
          <Link key={k} href={`/admin/entregas?v=${k}`} className={cn("flex h-9 items-center rounded-full border px-4 text-[13px] font-medium", view === k ? "border-gold bg-gold text-on-gold" : "border-line text-fg-2 hover:text-fg")}>{l}</Link>
        ))}
      </div>
      {rows.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {rows.map((d) => (
            <Card key={d.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link href={`/admin/mentorados/${d.student_id}`} className="text-[12.5px] text-gold-light hover:underline">{d.student}</Link>
                  <div className="mt-1 text-[15px] font-semibold">{d.title}</div>
                  <div className="mt-1 text-[12px] text-fg-3">{d.submitted_at ? `Enviada ${relativeTime(d.submitted_at)}` : ""}</div>
                </div>
                <Badge tone={DOC_STATUS[d.status].tone}>{DOC_STATUS[d.status].label}</Badge>
              </div>
              {d.description && <p className="mt-3 whitespace-pre-wrap text-[13px] leading-relaxed text-fg-2">{d.description}</p>}
              <div className="mt-3 flex flex-wrap gap-3 text-[12.5px]">
                {d.file_name && <a href={`/app/documentos/${d.id}/arquivo`} className="inline-flex items-center gap-1 text-gold-light hover:underline"><Download size={12} /> {d.file_name}</a>}
                {d.link_url && <a href={d.link_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-gold-light hover:underline"><ExternalLink size={12} /> Abrir link</a>}
              </div>
              {d.status === "submitted" ? <ReviewBox id={d.id} /> : d.review_comment && <p className="mt-4 rounded-xl border border-line bg-bg-2 p-3 text-[13px] text-fg-2"><span className="font-semibold text-fg">{d.reviewer ?? "Equipe"}:</span> {d.review_comment}</p>}
            </Card>
          ))}
        </div>
      ) : (
        <Card><EmptyState icon={<Inbox size={20} />} title={view === "pendentes" ? "Nada aguardando avaliação" : "Nenhuma entrega ainda"} description="Quando um mentorado enviar um documento para avaliação, ele aparece aqui." /></Card>
      )}
    </>
  );
}
