import { Library } from "lucide-react";
import { requireAdmin } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { Badge, Card, CardHeader, EmptyState, PageHeader, inputClass } from "@/components/ui/primitives";
import { ImportButton, LessonEditor, SyncUniversityButton, type LessonForm } from "@/components/admin/catalog-ui";
import { liveConfigured } from "@/lib/university/aristocrata";
import { cn, fmtMinutes, relativeTime } from "@/lib/utils";

export const metadata = { title: "Catálogo University" };

interface Row { id: string; title: string; description: string | null; external_id: string | null; url: string | null; duration_minutes: number; difficulty: LessonForm["difficulty"]; tracks: ("direct" | "organic")[]; priority: number; status: LessonForm["status"]; recommendable: boolean; module_id: string | null; learning_objectives: string[]; is_demo: boolean; module: string | null; subject: string | null; skills: string[] | null; prereqs: string[] | null }

export default async function CatalogPage({ searchParams }: { searchParams: Promise<{ q?: string; importar?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const data = await asUser(admin.id, async (tx) => ({
    lessons: await tx.q<Row>(
      `select l.id, l.title, l.description, l.external_id, l.url, l.duration_minutes, l.difficulty, l.tracks, l.priority, l.status, l.recommendable, l.module_id, l.learning_objectives, l.is_demo,
              m.name as module, s.name as subject,
              (select array_agg(sk.slug) from lesson_skills ls join skills sk on sk.id = ls.skill_id where ls.lesson_id = l.id) as skills,
              (select array_agg(p.prerequisite_id::text) from lesson_prerequisites p where p.lesson_id = l.id) as prereqs
         from university_lessons l left join university_modules m on m.id = l.module_id left join university_subjects s on s.id = m.subject_id
        where ($1::text is null or lower(l.title) like '%' || lower($1) || '%' or l.external_id = $1)
        order by s.sort nulls last, s.name, m.sort, l.sort, l.title`, [sp.q?.slice(0, 100) || null]),
    skills: await tx.q<{ slug: string; name: string }>(`select slug, name from skills where active order by sort`),
    modules: await tx.q<{ id: string; label: string }>(`select m.id, coalesce(s.name || ' · ', '') || m.name as label from university_modules m left join university_subjects s on s.id = m.subject_id order by 2`),
    logs: await tx.q<{ method: string; status: string; stats: { created?: number; updated?: number }; errors: string[]; started_at: Date; by: string | null }>(
      `select g.method, g.status, g.stats, g.errors, g.started_at, p.full_name as by from integration_sync_logs g left join profiles p on p.id = g.triggered_by where g.provider = 'university' order by g.started_at desc limit 8`),
  }));
  const byId = new Map(data.lessons.map((l) => [l.id, l]));
  // Profundidade no grafo de pré-requisitos (para o mapa de dependências).
  const depth = new Map<string, number>();
  const dep = (id: string, seen = new Set<string>()): number => {
    if (depth.has(id)) return depth.get(id)!;
    if (seen.has(id)) return 0;
    seen.add(id);
    const v = Math.max(0, ...(byId.get(id)?.prereqs ?? []).map((p) => dep(p, seen) + 1));
    depth.set(id, v);
    return v;
  };
  data.lessons.forEach((l) => dep(l.id));
  const maxDepth = Math.max(0, ...depth.values());
  const all = data.lessons.map((l) => ({ id: l.id, title: l.title }));
  const toForm = (l: Row): LessonForm => ({ id: l.id, title: l.title, description: l.description ?? "", externalId: l.external_id ?? "", url: l.url ?? "", durationMinutes: l.duration_minutes, difficulty: l.difficulty, tracks: l.tracks, skills: l.skills ?? [], priority: l.priority, status: l.status, recommendable: l.recommendable, moduleId: l.module_id ?? "", prerequisites: l.prereqs ?? [], objectives: l.learning_objectives });

  return (
    <>
      <PageHeader title="Catálogo University" description="A fonte oficial das aulas. O motor de cronogramas só recomenda o que está publicado aqui — nada é inventado."
        actions={<><SyncUniversityButton live={liveConfigured()} /><ImportButton defaultOpen={sp.importar === "1"} /><LessonEditor trigger="new" skills={data.skills} modules={data.modules} lessons={all} /></>} />
      <form className="mb-4 max-w-sm" action="/admin/catalogo"><input name="q" defaultValue={sp.q} placeholder="Buscar por título ou ID externo" className={inputClass} /></form>
      {data.lessons.length === 0 ? (
        <Card><EmptyState icon={<Library size={20} />} title={sp.q ? "Nenhuma aula encontrada" : "Catálogo vazio"} description={sp.q ? "Ajuste a busca." : "Importe um JSON/CSV exportado da University ou cadastre manualmente. Enquanto estiver vazio, os protocolos usam só execução prática."} /></Card>
      ) : (
        <div className="space-y-5">
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-[13px]">
                <thead><tr className="border-b border-line text-[11.5px] uppercase tracking-[0.08em] text-fg-3"><th className="px-6 py-3 font-semibold">Aula</th><th className="px-3 py-3 font-semibold">Disciplina · módulo</th><th className="px-3 py-3 font-semibold">Duração</th><th className="px-3 py-3 font-semibold">Trajetórias</th><th className="px-3 py-3 font-semibold">Pré-req.</th><th className="px-3 py-3 font-semibold">Status</th><th /></tr></thead>
                <tbody className="divide-y divide-line-soft">
                  {data.lessons.map((l) => (
                    <tr key={l.id} className="hover:bg-elevated/40">
                      <td className="px-6 py-3"><div className="font-medium">{l.title}</div><div className="text-[11.5px] text-fg-3">{l.external_id ?? "sem ID externo"}{!l.url && " · sem link oficial"}{l.is_demo && " · demo"}</div></td>
                      <td className="px-3 py-3 text-fg-2">{l.subject ?? "—"}{l.module ? ` · ${l.module}` : ""}</td>
                      <td className="px-3 py-3 text-fg-2 num">{fmtMinutes(l.duration_minutes)}</td>
                      <td className="px-3 py-3"><div className="flex gap-1">{l.tracks.map((t) => <Badge key={t}>{t === "direct" ? "Direto" : "Orgânico"}</Badge>)}</div></td>
                      <td className="px-3 py-3 text-fg-2 num">{l.prereqs?.length ?? 0}</td>
                      <td className="px-3 py-3"><Badge tone={l.status === "published" ? (l.recommendable ? "ok" : "neutral") : l.status === "draft" ? "gold" : "neutral"}>{l.status === "published" ? (l.recommendable ? "Publicada" : "Sem recomendação") : l.status === "draft" ? "Rascunho" : "Arquivada"}</Badge></td>
                      <td className="px-4 py-3 text-right"><LessonEditor trigger="edit" initial={toForm(l)} skills={data.skills} modules={data.modules} lessons={all} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <CardHeader title="Mapa de dependências" description="Cada coluna é um nível de pré-requisito: uma aula só é recomendada depois das que estão à esquerda dela." />
            <div className="flex gap-4 overflow-x-auto border-t border-line-soft p-6">
              {Array.from({ length: maxDepth + 1 }, (_, lvl) => (
                <div key={lvl} className="w-56 shrink-0">
                  <div className="mb-3 text-[11.5px] font-semibold uppercase tracking-[0.1em] text-fg-3">Nível {lvl + 1}</div>
                  <div className="space-y-2">
                    {data.lessons.filter((l) => depth.get(l.id) === lvl).map((l) => (
                      <div key={l.id} className={cn("rounded-xl border px-3 py-2.5", lvl === 0 ? "border-gold/30 bg-gold-ghost" : "border-line bg-bg-2")}>
                        <div className="text-[12.5px] font-medium leading-snug">{l.title}</div>
                        {(l.prereqs?.length ?? 0) > 0 && <div className="mt-1 text-[11px] text-fg-3">após: {(l.prereqs ?? []).map((p) => byId.get(p)?.title).filter(Boolean).join(", ")}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
      <Card className="mt-5">
        <CardHeader title="Sincronizações e importações" />
        {data.logs.length === 0 ? <p className="border-t border-line-soft px-6 py-5 text-[13px] text-fg-3">Nenhuma importação ainda.</p> : (
          <ul className="divide-y divide-line-soft border-t border-line-soft">{data.logs.map((g, i) => (
            <li key={i} className="flex flex-wrap items-center gap-3 px-6 py-3 text-[13px]">
              <Badge tone={g.status === "success" ? "ok" : g.status === "partial" ? "gold" : g.status === "error" ? "bad" : "neutral"}>{g.status === "success" ? "Sucesso" : g.status === "partial" ? "Parcial" : g.status === "error" ? "Erro" : "Em andamento"}</Badge>
              <span className="uppercase text-fg-2">{g.method}</span><span className="text-fg-3">{relativeTime(g.started_at)} · {g.by ?? "sistema"}</span>
              <span className="ml-auto text-fg-2 num">{g.stats?.created ?? 0} criadas · {g.stats?.updated ?? 0} atualizadas{g.errors?.length ? ` · ${g.errors.length} aviso(s)` : ""}</span>
            </li>))}</ul>
        )}
      </Card>
    </>
  );
}
