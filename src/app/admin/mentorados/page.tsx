import Link from "next/link";
import { Search, Users } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { asUser, sys } from "@/lib/db/client";
import { listStudents, pendingApprovals } from "@/lib/admin/queries";
import { ApprovalButtons } from "@/components/admin/student-actions";
import { DIFFICULTIES, EXPERIENCE, GOALS, TRACKS, labelOf } from "@/lib/diagnosis/schema";
import { fmtMinutes } from "@/lib/utils";
import { Avatar, Badge, Card, EmptyState, PageHeader, Progress, inputClass, buttonClass } from "@/components/ui/primitives";
import { NewStudentButton } from "@/components/admin/people-forms";
import { menteeCalls, type MenteeCallRow } from "@/lib/admin/mentoria-overview";
import { CallsBar, SituacaoBadge, fmtDate, fmtDateHour } from "@/components/admin/mentoria-calls";
import { cn, relativeTime } from "@/lib/utils";

export const metadata = { title: "Mentorados" };

const FILTERS = [["", "Todos"], ["plano_ativo", "Plano ativo"], ["encerrado", "Plano encerrado"], ["sem_plano", "Sem plano"], ["pending", "Aguardando aprovação"], ["invited", "Convite pendente"], ["suspended", "Suspensos"]] as const;
const SITUACAO_FILTER: Record<string, MenteeCallRow["situacao"][]> = { plano_ativo: ["ativo"], encerrado: ["prazo", "chamadas"], sem_plano: ["sem_plano"] };

function statusOf(r: { status: string; approval: string; onboarding_completed_at: Date | null }) {
  if (r.approval === "pending") return <Badge tone="gold">Aguardando aprovação</Badge>;
  if (r.approval === "rejected") return <Badge tone="bad">Recusado</Badge>;
  if (r.status === "invited") return <Badge>Convite pendente</Badge>;
  if (r.status === "suspended") return <Badge tone="bad">Suspenso</Badge>;
  if (!r.onboarding_completed_at) return <Badge tone="gold">Em diagnóstico</Badge>;
  return <Badge tone="ok">Ativo</Badge>;
}

export default async function StudentsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; sort?: string; page?: string; novo?: string }> }) {
  const user = await requireStaff();
  const sp = await searchParams;
  const page = Number(sp.page) || 1;
  const sitFilter = sp.status ? SITUACAO_FILTER[sp.status] : undefined;
  const sqlSort = sp.sort === "restantes" || sp.sort === "proxima" || sp.sort === "semchamada" ? undefined : sp.sort;
  const res = await asUser(user.id, (tx) => listStudents(tx, { q: sp.q?.slice(0, 100), status: sitFilter ? undefined : sp.status, sort: sqlSort, page: 1, pageSize: 1000 }));
  const calls = new Map((await menteeCalls(user)).map((c) => [c.email.toLowerCase(), c]));
  let all = res.rows.map((r) => ({ ...r, c: calls.get(r.email.toLowerCase()) ?? null }));
  if (sitFilter) all = all.filter((r) => r.c && sitFilter.includes(r.c.situacao));
  if (sp.sort === "restantes") all.sort((a, b) => (a.c?.remaining ?? 999) - (b.c?.remaining ?? 999));
  const diasSem = (c: { lastCall: string | null } | null | undefined) => (c?.lastCall ? Math.max(0, Math.floor((Date.now() - new Date(c.lastCall).getTime()) / 86400_000)) : null);
  if (sp.sort === "semchamada") all.sort((a, b) => (diasSem(b.c) ?? 99999) - (diasSem(a.c) ?? 99999));
  if (sp.sort === "proxima") all.sort((a, b) => (a.c?.nextCall ?? "9999").localeCompare(b.c?.nextCall ?? "9999"));
  const pageSize = 50, total = all.length;
  const rows = all.slice((page - 1) * pageSize, page * pageSize);
  const mentors = user.isAdmin
    ? await asUser(user.id, (tx) => tx.q<{ id: string; full_name: string }>(
        `select p.id, p.full_name from profiles p join user_roles r on r.user_id = p.id and r.role = 'mentor' where p.deleted_at is null order by p.full_name`))
    : [];
  const pending = await sys((tx) => pendingApprovals(tx));
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const qs = (patch: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    const merged = { q: sp.q, status: sp.status, sort: sp.sort, page: sp.page, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) u.set(k, v);
    const s = u.toString();
    return s ? `?${s}` : "";
  };

  return (
    <>
      <PageHeader title="Mentorados" description={user.isAdmin ? "Todos os mentorados da plataforma." : "Mentorados atribuídos a você."}
        actions={user.isAdmin && <NewStudentButton mentors={mentors} defaultOpen={sp.novo === "1"} />} />

      {pending.length > 0 && (
        <Card className="mb-6 overflow-hidden border-gold/30">
          <div className="flex items-baseline justify-between gap-3 border-b border-line-soft px-5 py-4">
            <div className="text-[15px] font-semibold">Aguardando aprovação <span className="ml-1 text-gold-light num">{pending.length}</span></div>
            <div className="text-[12px] text-fg-3">Cadastros pelo site. Ao aprovar, a área e o agendamento liberam{user.roles.includes("mentor") ? " e você vira o mentor principal" : ""}.</div>
          </div>
          <ul className="divide-y divide-line-soft">
            {pending.map((p) => (
              <li key={p.id} className="flex flex-col gap-3 px-5 py-4 md:flex-row md:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {user.isAdmin ? <Link href={`/admin/mentorados/${p.id}`} className="text-[14px] font-medium hover:underline">{p.full_name}</Link> : <span className="text-[14px] font-medium">{p.full_name}</span>}
                    {p.onboarding_completed_at ? <Badge tone="ok">Diagnóstico feito</Badge> : <Badge>Ainda no diagnóstico</Badge>}
                  </div>
                  <div className="mt-0.5 text-[12.5px] text-fg-3">{p.email}{p.phone ? ` · ${p.phone}` : ""} · cadastrou {relativeTime(p.created_at)}</div>
                  {p.track && (
                    <div className="mt-1.5 text-[12.5px] text-fg-2">
                      {labelOf(TRACKS, p.track)} · {labelOf(EXPERIENCE, p.experience_level).replace(/\.$/, "")} · trava nº 1: {labelOf(DIFFICULTIES, p.priority_difficulty)}
                      {p.daily_minutes ? ` · ${fmtMinutes(p.daily_minutes)}/dia` : ""}{p.main_goal ? ` · meta: ${labelOf(GOALS, p.main_goal).replace(/\.$/, "")}` : ""}
                    </div>
                  )}
                </div>
                <ApprovalButtons studentId={p.id} />
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center">
        <form className="relative md:w-72" action="/admin/mentorados">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-3" />
          <input name="q" defaultValue={sp.q} placeholder="Buscar por nome ou e-mail" className={cn(inputClass, "pl-8")} />
          {sp.status && <input type="hidden" name="status" value={sp.status} />}
        </form>
        <div className="flex flex-wrap gap-1">
          {FILTERS.map(([v, l]) => (
            <Link key={v} href={`/admin/mentorados${qs({ status: v || undefined, page: undefined })}`}
              className={cn("h-8 rounded-md px-3 text-[12.5px] leading-8 transition-colors", (sp.status ?? "") === v ? "bg-elevated text-fg" : "text-fg-3 hover:text-fg")}>{l}</Link>
          ))}
        </div>
        <div className="flex items-center gap-2 text-[12.5px] text-fg-3 md:ml-auto">
          Ordenar:
          {[["", "Nome"], ["restantes", "Menos chamadas restantes"], ["proxima", "Próxima chamada"], ["semchamada", "Mais tempo sem chamada"], ["last_seen", "Acesso mais antigo"], ["recent", "Mais recentes"]].map(([v, l]) => (
            <Link key={v} href={`/admin/mentorados${qs({ sort: v || undefined })}`} className={cn("hover:text-fg", (sp.sort ?? "") === v && "text-fg")}>{l}</Link>
          ))}
        </div>
      </div>

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon={<Users size={18} />} title={sp.q || sp.status ? "Nenhum resultado" : "Nenhum mentorado ainda"}
            description={sp.q || sp.status ? "Ajuste a busca ou os filtros." : user.isAdmin ? "Cadastre o primeiro mentorado para gerar o convite de acesso." : "Assim que um mentorado for atribuído a você, ele aparece aqui."} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-line text-[11.5px] uppercase tracking-[0.08em] text-fg-3">
                  <th className="px-5 py-3 font-medium">Mentorado</th>
                  <th className="px-3 py-3 font-medium">Mentor</th>
                  <th className="px-3 py-3 font-medium">Plano · validade</th>
                  <th className="px-3 py-3 font-medium">Chamadas feitas</th>
                  <th className="px-3 py-3 font-medium">Restantes</th>
                  <th className="px-3 py-3 font-medium">Última · próxima · sem chamada</th>
                  <th className="px-3 py-3 font-medium">Jornada</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {rows.map((r) => {
                  const c = r.c;
                  return (
                    <tr key={r.id} className="group hover:bg-elevated/40 transition-colors">
                      <td className="px-5 py-3">
                        <Link href={`/admin/mentorados/${r.id}`} className="flex items-center gap-3">
                          <Avatar name={r.full_name} src={r.avatar_url} size={30} />
                          <span className="min-w-0"><span className="block truncate text-fg group-hover:text-gold-light transition-colors">{r.full_name}</span><span className="block truncate text-[12px] text-fg-3">{r.email}</span></span>
                        </Link>
                      </td>
                      <td className="px-3 py-3 text-fg-2">{r.mentor ?? <span className="text-fg-3">—</span>}</td>
                      <td className="px-3 py-3">{c?.plan || c?.total != null ? <><span className="text-fg-2">{c.plan ?? "Personalizado"}</span><span className="block text-[12px] text-fg-3 num">{fmtDate(c.startsAt)} → {fmtDate(c.endsAt) ?? "—"}</span></> : <span className="text-fg-3">—</span>}</td>
                      <td className="px-3 py-3">{c ? <><CallsBar r={c} />{c.noShow > 0 && <span className="block text-[11.5px] text-bad num">{c.noShow} falta{c.noShow > 1 ? "s" : ""}</span>}</> : <span className="text-fg-3">—</span>}</td>
                      <td className="px-3 py-3 num">{c?.remaining == null ? <span className="text-fg-3">—</span> : <span className={cn("text-[15px] font-semibold", c.remaining <= 2 ? "text-bad" : "text-fg")}>{c.remaining}</span>}</td>
                      <td className="px-3 py-3 text-[12.5px]"><span className="block text-fg-2">{c?.lastCall ? fmtDate(c.lastCall) : "—"}</span><span className="block text-gold-light">{c?.nextCall ? fmtDateHour(c.nextCall) : ""}</span>
                        {(() => { const d = diasSem(c); const tempo = d == null ? "nunca fez chamada" : d === 0 ? "chamada hoje" : d === 1 ? "há 1 dia sem chamada" : d >= 60 ? `há ${Math.floor(d / 30)} meses sem chamada` : `há ${d} dias sem chamada`;
                          return <span className={cn("mt-0.5 block text-[11.5px]", c?.nextCall ? "text-fg-3" : d == null || d >= 30 ? "text-bad" : d >= 14 ? "text-gold-light" : "text-fg-3")}>{tempo}{c?.nextCall ? " · já tem a próxima" : ""}</span>; })()}</td>
                      <td className="px-3 py-3 text-[12.5px]">{r.onboarding_completed_at ? <span className="text-ok">Personalizada</span> : <span className="text-fg-3">Não respondeu</span>}</td>
                      <td className="px-5 py-3">{c ? <SituacaoBadge s={c.situacao} /> : statusOf(r)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <div className="flex items-center justify-between border-t border-line px-5 py-3 text-[12.5px] text-fg-3">
            <span>{total} mentorados · página {page} de {pages}</span>
            <div className="flex gap-1">
              {page > 1 && <Link href={`/admin/mentorados${qs({ page: String(page - 1) })}`} className={buttonClass("outline", "sm")}>Anterior</Link>}
              {page < pages && <Link href={`/admin/mentorados${qs({ page: String(page + 1) })}`} className={buttonClass("outline", "sm")}>Próxima</Link>}
            </div>
          </div>
        )}
      </Card>
    </>
  );
}
