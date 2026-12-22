import { Check, Lock } from "lucide-react";
import { requireStudent } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

export const metadata = { title: "Minha trajetória" };

export default async function TrajectoryPage() {
  const user = await requireStudent();
  const data = await asUser(user.id, async (tx) => {
    const tracks = await tx.q<{ track_id: string; name: string; current_sort: number | null }>(
      `select t.id as track_id, t.name, p.sort as current_sort from student_tracks st join learning_tracks t on t.id = st.track_id
         left join learning_phases p on p.id = st.current_phase_id where st.student_id = $1 order by t.sort`, [user.id]);
    const phases = await tx.q<{ id: string; track_id: string; sort: number; name: string; objective: string | null; completion_criteria: string[]; deliverables: string[]; mandatory: number; mandatory_done: number }>(
      `select p.id, p.track_id, p.sort, p.name, p.objective, p.completion_criteria, p.deliverables,
              (select count(*)::int from phase_lessons pl where pl.phase_id = p.id and pl.requirement = 'mandatory') as mandatory,
              (select count(*)::int from phase_lessons pl join lesson_progress lp on lp.lesson_id = pl.lesson_id and lp.student_id = $1 and lp.status = 'completed'
                where pl.phase_id = p.id and pl.requirement = 'mandatory') as mandatory_done
         from learning_phases p where p.active and p.track_id in (select track_id from student_tracks where student_id = $1) order by p.sort`, [user.id]);
    const adv = await tx.q<{ to_name: string; note: string | null; created_at: Date; by: string | null }>(
      `select p.name as to_name, a.note, a.created_at, pr.full_name as by from phase_advancements a
         left join learning_phases p on p.id = a.to_phase left join profiles pr on pr.id = a.approved_by
        where a.student_id = $1 order by a.created_at desc limit 5`, [user.id]);
    return { tracks, phases, adv };
  });
  if (!data.tracks.length) {
    return (<><PageHeader title="Minha trajetória" /><Card><EmptyState title="Trajetória a definir" description="Você indicou que ainda precisa de direcionamento. Seu mentor vai definir o caminho com você — enquanto isso, o protocolo mistura fundamentos das duas frentes." /></Card></>);
  }
  return (
    <>
      <PageHeader title="Minha trajetória" description="As fases são avançadas pela execução e pela aprovação de entregas — não só por assistir aulas. Seu mentor aprova cada avanço." />
      <div className="space-y-10">
        {data.tracks.map((t) => {
          const list = data.phases.filter((p) => p.track_id === t.track_id);
          return (
            <section key={t.track_id}>
              <h2 className="mb-5 text-[22px] font-semibold tracking-[-0.02em]">{t.name} <span className="ml-2 text-[14px] font-normal text-fg-3">Fase {t.current_sort} de {list.length}</span></h2>
              <ol className="relative space-y-3 before:absolute before:bottom-4 before:left-[19px] before:top-4 before:w-px before:bg-line">
                {list.map((p) => {
                  const state = t.current_sort == null ? "next" : p.sort < t.current_sort ? "done" : p.sort === t.current_sort ? "current" : "next";
                  return (
                    <li key={p.id} className="relative flex gap-4">
                      <span className={cn("relative z-[1] flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-[13px] font-semibold num",
                        state === "done" ? "border-ok bg-ok text-bg" : state === "current" ? "border-gold bg-gold text-on-gold" : "border-line bg-bg text-fg-3")}>
                        {state === "done" ? <Check size={16} strokeWidth={3} /> : state === "next" ? <Lock size={13} /> : p.sort}
                      </span>
                      <div className={cn("flex-1 rounded-2xl border p-5", state === "current" ? "border-gold/40 bg-surface" : "border-line bg-bg-2/60")}>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={cn("text-[15px] font-semibold", state === "next" && "text-fg-2")}>{p.name}</span>
                          {state === "current" && <Badge tone="gold">Fase atual</Badge>}
                          {state === "done" && <Badge tone="ok">Concluída</Badge>}
                        </div>
                        {p.objective && <p className="mt-1.5 text-[13px] text-fg-2">{p.objective}</p>}
                        {state === "current" && (
                          <div className="mt-4 grid gap-4 md:grid-cols-3">
                            <div><div className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-fg-3">Aulas obrigatórias</div><div className="mt-1 text-[14px] num">{p.mandatory ? `${p.mandatory_done} de ${p.mandatory}` : "Nenhuma definida"}</div></div>
                            <div><div className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-fg-3">Critérios de conclusão</div>
                              {p.completion_criteria.length ? <ul className="mt-1 space-y-0.5 text-[13px] text-fg-2">{p.completion_criteria.map((c) => <li key={c}>· {c}</li>)}</ul> : <div className="mt-1 text-[13px] text-fg-3">A definir pelo mentor</div>}</div>
                            <div><div className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-fg-3">Entregáveis</div>
                              {p.deliverables.length ? <ul className="mt-1 space-y-0.5 text-[13px] text-fg-2">{p.deliverables.map((c) => <li key={c}>· {c}</li>)}</ul> : <div className="mt-1 text-[13px] text-fg-3">A definir pelo mentor</div>}</div>
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}
        {data.adv.length > 0 && (
          <Card className="p-6">
            <div className="text-[16px] font-semibold">Avanços aprovados</div>
            <ul className="mt-3 space-y-2 text-[13px]">{data.adv.map((a, i) => <li key={i} className="text-fg-2"><span className="text-fg">{a.to_name}</span> · aprovado por {a.by ?? "—"} em {new Date(a.created_at).toLocaleDateString("pt-BR")}{a.note ? ` — ${a.note}` : ""}</li>)}</ul>
          </Card>
        )}
      </div>
    </>
  );
}
