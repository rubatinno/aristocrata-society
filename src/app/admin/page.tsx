import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, ArrowRight, UserPlus } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { overview } from "@/lib/admin/queries";
import { menteeCalls } from "@/lib/admin/mentoria-overview";
import { CallsBar, SituacaoBadge, fmtDate, fmtDateHour } from "@/components/admin/mentoria-calls";
import { chamadasDoDiaDetalhadas } from "@/lib/mentorias/gestao";
import { localDate } from "@/lib/utils";
import { Avatar, Card, CardHeader, EmptyState, PageHeader, buttonClass, Badge } from "@/components/ui/primitives";

export const metadata = { title: "Administração" };

export default async function AdminHome() {
  const user = await requireStaff();
  if (!user.isAdmin) redirect("/admin/calendario"); // mentor abre direto na Agenda
  const o = await asUser(user.id, (tx) => overview(tx));
  const totalTrack = o.tracks.reduce((a, t) => a + t.n, 0);
  const calls = await menteeCalls(user);
  const ativos = calls.filter((c) => c.situacao === "ativo");
  const sum = (xs: typeof calls, f: (c: (typeof calls)[number]) => number) => xs.reduce((a, c) => a + f(c), 0);
  const today = new Date().toISOString().slice(0, 10);
  const tz = user.timezone || "America/Sao_Paulo";
  const dia = localDate(tz);
  const doDia = (await chamadasDoDiaDetalhadas(dia, tz)).filter((b) => b.status !== "cancelada");
  const agora = new Date();
  const hora = (iso: string) => new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(iso));
  const porMentor = [...doDia.reduce((m, b) => m.set(b.mentor_id, [...(m.get(b.mentor_id) ?? []), b]), new Map<string, typeof doDia>()).values()];
  const rotulo = (b: (typeof doDia)[number]) => b.status === "concluida" ? ["Realizada", "ok"] as const : b.status === "no_show" ? ["Não compareceu", "bad"] as const
    : new Date(b.starts_at) < agora ? ["Aguardando resolução", "bad"] as const : ["Marcada", "gold"] as const;
  const em15 = new Date(Date.now() + 15 * 86400_000).toISOString().slice(0, 10);
  const acabando = ativos.filter((c) => (c.remaining != null && c.remaining <= 2) || (c.endsAt && c.endsAt <= em15 && c.endsAt > today))
    .sort((a, b) => (a.endsAt ?? "9").localeCompare(b.endsAt ?? "9"));
  return (
    <>
      <PageHeader
        eyebrow={user.isAdmin ? "Visão global" : "Seus mentorados"}
        title="Visão geral"
        description="Quem está avançando, quem precisa de atenção e onde cada mentorado está na trajetória."
        actions={user.isAdmin && <Link href="/admin/mentorados?novo=1" className={buttonClass("primary")}><UserPlus size={15} /> Cadastrar mentorado</Link>}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {[
          ["Mentorados ativos", ativos.length, `de ${calls.length} mentorados · plano em vigor`],
          ["Chamadas feitas", sum(calls, (c) => c.done), `${sum(calls, (c) => c.noShow)} faltas · ${sum(calls, (c) => c.cancelled)} canceladas`],
          ["Chamadas restantes", sum(ativos, (c) => c.remaining ?? 0), "somando os planos ativos"],
          ["Agendadas", sum(calls, (c) => c.booked), "próximas chamadas confirmadas"],
          ["Planos encerrados", calls.filter((c) => c.situacao === "prazo" || c.situacao === "chamadas").length, `${calls.filter((c) => c.situacao === "sem_plano").length} sem plano · ${calls.filter((c) => c.situacao === "pendente").length} aguardando`],
          ["Jornada personalizada", calls.filter((c) => c.jornada).length, `de ${calls.length} · ${o.counts.new30} novos em 30 dias`],
        ].map(([l, v, h], i) => (
          <div key={l as string} className={i === 0 ? "rounded-2xl bg-gold p-5 text-on-gold" : "rounded-2xl border border-line bg-surface p-5"}>
            <div className="text-[32px] font-semibold leading-none tracking-[-0.03em] num">{v}</div>
            <div className={i === 0 ? "mt-3 text-[13.5px] font-semibold" : "mt-3 text-[13.5px] font-medium text-fg-2"}>{l}</div>
            <div className={i === 0 ? "mt-0.5 text-[12px] text-on-gold/70" : "mt-0.5 text-[12px] text-fg-3"}>{h}</div>
          </div>
        ))}
      </div>

      <Card className="mt-6 overflow-hidden">
        <CardHeader title={`Chamadas de hoje (${doDia.length})`} description="Todas as chamadas do dia, separadas por mentor."
          action={<Link href="/admin/chamadas" className={buttonClass("outline", "sm")}>Ver chamadas gerais <ArrowRight size={13} /></Link>} />
        {!doDia.length ? <div className="border-t border-line-soft"><EmptyState title="Nenhuma chamada hoje" description="Quando houver chamadas marcadas para hoje, elas aparecem aqui." /></div> : (
          <div className="grid gap-px border-t border-line-soft bg-line-soft md:grid-cols-2 xl:grid-cols-3">
            {porMentor.map((lista) => {
              const m = lista[0]!;
              return (
                <div key={m.mentor_id} className="bg-surface">
                  <div className="flex items-center gap-3 px-5 py-3.5">
                    <Avatar name={m.mentor_name ?? "Mentor"} src={m.mentor_avatar} size={32} />
                    <div className="min-w-0 flex-1"><div className="truncate text-[13.5px] font-semibold">{m.mentor_name ?? "Mentor removido"}</div>
                      <div className="text-[12px] text-fg-3">{lista.length} chamada{lista.length === 1 ? "" : "s"} · {lista.filter((b) => b.status === "concluida").length} realizada{lista.filter((b) => b.status === "concluida").length === 1 ? "" : "s"}</div></div>
                  </div>
                  <ul className="divide-y divide-line-soft border-t border-line-soft">
                    {lista.map((b) => { const [t, tone] = rotulo(b); return (
                      <li key={b.id} className="flex items-center gap-3 px-5 py-2.5">
                        <span className="w-12 text-[13px] font-semibold num">{hora(b.starts_at)}</span>
                        <div className="min-w-0 flex-1"><div className="truncate text-[13px]">{b.mentee_name}</div>
                          <div className="text-[11.5px] text-fg-3 num">{b.plan_total ? `Chamada ${b.numero} de ${b.plan_total}` : `Chamada ${b.numero}`}</div></div>
                        <Badge tone={tone}>{t}</Badge>
                      </li>); })}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {acabando.length > 0 && (
        <Card className="mt-6">
          <CardHeader title={`Plano acabando (${acabando.length})`} icon={<AlertTriangle size={14} />} description="Planos ativos que vencem em até 15 dias ou com 2 chamadas ou menos." />
          <ul className="divide-y divide-line-soft border-t border-line-soft">
            {acabando.map((c) => (
              <li key={c.email}>
                <Link href={c.id ? `/admin/mentorados/${c.id}` : "#"} className="flex items-center gap-4 px-6 py-3 hover:bg-elevated/50 transition-colors">
                  <span className="min-w-0 flex-1 text-[13.5px] text-fg">{c.name}</span>
                  <span className="text-[12.5px] text-fg-3">vence {fmtDate(c.endsAt) ?? "—"}</span>
                  <span className="w-28 text-right text-[12.5px] num"><span className={c.remaining != null && c.remaining <= 2 ? "text-bad" : "text-fg-2"}>{c.remaining ?? "—"} restantes</span></span>
                  <ArrowRight size={14} className="text-fg-3" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="mt-6 overflow-hidden">
        <CardHeader title={`Todos os mentorados (${calls.length})`} description="Plano, chamadas feitas, faltas, agendadas e restantes de cada um, direto do agendamento." />
        <div className="overflow-x-auto border-t border-line-soft">
          <table className="w-full min-w-[1100px] text-left text-[13px]">
            <thead>
              <tr className="border-b border-line text-[11.5px] uppercase tracking-[0.08em] text-fg-3">
                <th className="px-5 py-3 font-medium">Mentorado</th>
                <th className="px-3 py-3 font-medium">Mentor</th>
                <th className="px-3 py-3 font-medium">Plano · validade</th>
                <th className="px-3 py-3 font-medium">Feitas</th>
                <th className="px-3 py-3 font-medium">Faltas</th>
                <th className="px-3 py-3 font-medium">Restantes</th>
                <th className="px-3 py-3 font-medium">Última · próxima</th>
                <th className="px-3 py-3 font-medium">Registros</th>
                <th className="px-5 py-3 font-medium">Situação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {calls.map((c) => (
                <tr key={c.email} className="group hover:bg-elevated/40 transition-colors">
                  <td className="px-5 py-2.5">{c.id ? <Link href={`/admin/mentorados/${c.id}`} className="text-fg group-hover:text-gold-light">{c.name}</Link> : <span className="text-fg">{c.name}</span>}<span className="block text-[12px] text-fg-3">{c.email}</span></td>
                  <td className="px-3 py-2.5 text-fg-2">{c.mentor ?? <span className="text-fg-3">—</span>}</td>
                  <td className="px-3 py-2.5">{c.plan || c.total != null ? <><span className="text-fg-2">{c.plan ?? "Personalizado"}</span><span className="block text-[12px] text-fg-3 num">{fmtDate(c.startsAt)} → {fmtDate(c.endsAt) ?? "—"}</span></> : <span className="text-fg-3">—</span>}</td>
                  <td className="px-3 py-2.5"><CallsBar r={c} /></td>
                  <td className="px-3 py-2.5 num">{c.noShow ? <span className="text-bad">{c.noShow}</span> : <span className="text-fg-3">0</span>}</td>
                  <td className="px-3 py-2.5 num">{c.remaining == null ? <span className="text-fg-3">—</span> : <span className={c.remaining <= 2 ? "font-semibold text-bad" : "font-semibold text-fg"}>{c.remaining}</span>}</td>
                  <td className="px-3 py-2.5 text-[12.5px]"><span className="block text-fg-2">{fmtDate(c.lastCall) ?? "—"}</span><span className="block text-gold-light">{fmtDateHour(c.nextCall) ?? ""}</span></td>
                  <td className="px-3 py-2.5 text-[12px] text-fg-3">{c.notes} notas · {c.goalsDone}/{c.goalsTotal} metas · {c.offers} ofertas</td>
                  <td className="px-5 py-2.5"><SituacaoBadge s={c.situacao} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader title="Precisam de atenção" icon={<AlertTriangle size={14} />} description="Sinais objetivos de acompanhamento — não julgamento de interesse ou capacidade." />
          <div className="border-t border-line-soft">
            {o.attention.length === 0 ? (
              <EmptyState title="Nenhum sinal de atenção agora" description="Os critérios: tarefa obrigatória vencida, execução abaixo de 40% na semana, dificuldade recorrente ou 5+ dias sem acesso." />
            ) : (
              <ul className="divide-y divide-line-soft">
                {o.attention.map((a, i) => (
                  <li key={`${a.id}-${i}`}>
                    <Link href={`/admin/mentorados/${a.id}`} className="flex items-center gap-4 px-6 py-3.5 hover:bg-elevated/50 transition-colors">
                      <div className="min-w-0 flex-1">
                        <div className="text-[13.5px] text-fg">{a.full_name}</div>
                        <div className="text-[12px] text-fg-3">{a.detail}</div>
                      </div>
                      <Badge tone={a.reason.includes("obrigatória") ? "bad" : "gold"}>{a.reason}</Badge>
                      <ArrowRight size={14} className="text-fg-3" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
        <div className="space-y-4">
          <Card className="p-5">
            <div className="text-[11.5px] uppercase tracking-[0.12em] text-fg-3">Distribuição por trajetória</div>
            <div className="mt-4 space-y-3">
              {o.tracks.map((t) => (
                <div key={t.name}>
                  <div className="flex justify-between text-[13px]"><span>{t.name}</span><span className="text-fg-2 num">{t.n}</span></div>
                  <div className="mt-1.5 h-1 rounded-full bg-line"><div className="h-1 rounded-full bg-gold" style={{ width: `${totalTrack ? (t.n / totalTrack) * 100 : 0}%` }} /></div>
                </div>
              ))}
            </div>
          </Card>
          <Card className="p-5">
            <div className="text-[11.5px] uppercase tracking-[0.12em] text-fg-3">Distribuição por fase</div>
            {o.phases.length === 0 ? <p className="mt-3 text-[13px] text-fg-3">Ninguém iniciou uma fase ainda.</p> : (
              <ul className="mt-3 space-y-2">
                {o.phases.map((p) => (
                  <li key={`${p.track}-${p.sort}`} className="flex items-center gap-3 text-[12.5px]">
                    <span className="w-6 text-fg-3 num">F{p.sort}</span>
                    <span className="min-w-0 flex-1 truncate text-fg-2">{p.phase} <span className="text-fg-3">· {p.track}</span></span>
                    <span className="num">{p.n}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
