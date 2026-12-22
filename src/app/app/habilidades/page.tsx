import { requireStudent } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { Card, PageHeader } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

export const metadata = { title: "Minhas habilidades" };

const SOURCES = [
  { key: "self_initial", label: "Diagnóstico inicial", color: "#8f867a" },
  { key: "self", label: "Autoavaliação atual", color: "#b3a999" },
  { key: "mentor", label: "Avaliação do mentor", color: "#c8455c" },
  { key: "submissions", label: "Baseada em entregas", color: "#6c927c" },
] as const;

function Radar({ skills, series }: { skills: string[]; series: { color: string; values: (number | null)[] }[] }) {
  const R = 150, C = 190, n = skills.length;
  const pt = (i: number, v: number) => {
    const a = (Math.PI * 2 * i) / n - Math.PI / 2;
    return [C + Math.cos(a) * R * (v / 10), C + Math.sin(a) * R * (v / 10)] as const;
  };
  return (
    <svg viewBox="0 0 380 380" className="mx-auto w-full max-w-[460px]" role="img" aria-label="Radar de competências">
      {[2, 4, 6, 8, 10].map((r) => <polygon key={r} points={skills.map((_, i) => pt(i, r).join(",")).join(" ")} fill="none" stroke="#2a2522" strokeWidth="1" />)}
      {skills.map((s, i) => {
        const [x, y] = pt(i, 10); const [lx, ly] = pt(i, 11.6);
        return <g key={s}><line x1={C} y1={C} x2={x} y2={y} stroke="#1f1b19" /><text x={lx} y={ly} textAnchor="middle" dominantBaseline="middle" fontSize="10.5" fill="#b3a999">{s}</text></g>;
      })}
      {series.map((sr, k) => sr.values.some((v) => v != null) && (
        <polygon key={k} points={sr.values.map((v, i) => pt(i, v ?? 0).join(",")).join(" ")} fill={sr.color} fillOpacity="0.12" stroke={sr.color} strokeWidth="1.6" strokeLinejoin="round" />
      ))}
    </svg>
  );
}

export default async function SkillsPage() {
  const user = await requireStudent();
  const { skills, rows } = await asUser(user.id, async (tx) => ({
    skills: await tx.q<{ id: string; name: string }>(`select id, name from skills where active order by sort`),
    rows: await tx.q<{ skill_id: string; source: string; score: string; created_at: Date; by: string | null }>(
      `select distinct on (skill_id, source) a.skill_id, a.source, a.score::text, a.created_at, p.full_name as by
         from skill_assessments a left join profiles p on p.id = a.assessed_by where a.student_id = $1
        order by skill_id, source, a.created_at desc`, [user.id]),
  }));
  const get = (skill: string, source: string) => rows.find((r) => r.skill_id === skill && r.source === source);
  const series = SOURCES.map((s) => ({ color: s.color, values: skills.map((k) => { const r = get(k.id, s.key); return r ? Number(r.score) : null; }) }));
  return (
    <>
      <PageHeader title="Minhas habilidades" description="Cada nota mostra de onde veio e quando. Autoavaliação é percepção; a avaliação do mentor e a baseada em entregas são objetivas." />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="p-6">
          <Radar skills={skills.map((s) => s.name)} series={series} />
          <div className="mt-4 flex flex-wrap justify-center gap-4 text-[12px] text-fg-2">
            {SOURCES.map((s) => <span key={s.key} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />{s.label}</span>)}
          </div>
        </Card>
        <Card className="overflow-hidden">
          <table className="w-full text-[13px]">
            <thead><tr className="border-b border-line text-left text-[11.5px] uppercase tracking-[0.08em] text-fg-3"><th className="px-5 py-3 font-semibold">Competência</th>{SOURCES.map((s) => <th key={s.key} className="px-2 py-3 text-center font-semibold">{s.label.split(" ")[0]}</th>)}</tr></thead>
            <tbody className="divide-y divide-line-soft">
              {skills.map((k) => (
                <tr key={k.id}>
                  <td className="px-5 py-3">{k.name}</td>
                  {SOURCES.map((s) => {
                    const r = get(k.id, s.key);
                    return <td key={s.key} className={cn("px-2 py-3 text-center num", !r && "text-fg-3")} title={r ? `${s.label} · ${new Date(r.created_at).toLocaleDateString("pt-BR")}${r.by ? ` · ${r.by}` : ""}` : "Sem avaliação"}>{r ? Number(r.score) : "—"}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-line-soft px-5 py-3 text-[12px] text-fg-3">Passe o mouse numa nota para ver origem e data. Avaliações por entregas chegam com o sistema de entregas (fase 3).</p>
        </Card>
      </div>
    </>
  );
}
