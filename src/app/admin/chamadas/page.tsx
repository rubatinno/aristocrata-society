import Link from "next/link";
import { CalendarCheck, CalendarClock, CheckCircle2, ChevronLeft, ChevronRight, UserX, Users } from "lucide-react";
import { requireAdmin } from "@/lib/auth/session";
import { chamadasDoDiaDetalhadas, mentores, type ChamadaDetalhada } from "@/lib/mentorias/gestao";
import { BookingActions } from "@/components/admin/mentorias-ui";
import { Avatar, Badge, Button, Card, EmptyState, Input, PageHeader, Progress, Select, buttonClass } from "@/components/ui/primitives";
import { addDays, cn, localDate } from "@/lib/utils";

export const metadata = { title: "Chamadas gerais" };

const PREFIXO = /^\[Aristocrata (Society|Protocol)\]\s*/;
/** "[Aristocrata Society] Tema — observações" vira { tema, obs }. */
function lerNotas(notes: string | null) {
  const t = (notes ?? "").replace(PREFIXO, "").trim();
  if (!t) return { tema: null as string | null, obs: null as string | null };
  const i = t.indexOf(" — ");
  return i < 0 ? { tema: t, obs: null } : { tema: t.slice(0, i), obs: t.slice(i + 3) };
}

const TOM: Record<string, { rotulo: string; barra: string; badge: "gold" | "ok" | "bad" | "neutral" }> = {
  confirmada: { rotulo: "Marcada", barra: "bg-gold", badge: "gold" },
  aguardando: { rotulo: "Aguardando resolução", barra: "bg-bad", badge: "bad" },
  concluida: { rotulo: "Realizada", barra: "bg-ok", badge: "ok" },
  no_show: { rotulo: "Não compareceu", barra: "bg-bad", badge: "bad" },
  cancelada: { rotulo: "Cancelada", barra: "bg-line", badge: "neutral" },
};

function Stat({ icone, rotulo, valor, destaque }: { icone: React.ReactNode; rotulo: string; valor: number; destaque?: "ok" | "bad" | "gold" }) {
  return (
    <Card className="flex items-center gap-4 px-5 py-4">
      <div className={cn("grid size-11 shrink-0 place-items-center rounded-xl", destaque === "ok" ? "bg-ok-ghost text-ok" : destaque === "bad" ? "bg-bad-ghost text-bad" : destaque === "gold" ? "bg-gold-ghost text-gold-light" : "bg-bg-2 text-fg-2")}>{icone}</div>
      <div><div className="text-[12px] text-fg-3">{rotulo}</div><div className="text-[26px] font-semibold leading-tight num">{valor}</div></div>
    </Card>
  );
}

export default async function AllCallsPage({ searchParams }: { searchParams: Promise<{ data?: string; mentor?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const tz = admin.timezone || "America/Sao_Paulo";
  const today = localDate(tz);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.data ?? "") ? sp.data! : today;
  const [all, team] = await Promise.all([chamadasDoDiaDetalhadas(day, tz), mentores()]);
  const list = all.filter((b) => !sp.mentor || b.mentor_id === sp.mentor);
  const agora = new Date();
  const situacao = (b: ChamadaDetalhada) => (b.status === "confirmada" && new Date(b.starts_at) < agora ? "aguardando" : b.status);
  const ativas = list.filter((b) => b.status !== "cancelada");
  const canceladas = list.filter((b) => b.status === "cancelada");
  const count = (id: string) => all.filter((b) => b.mentor_id === id && b.status !== "cancelada").length;
  const hora = (iso: string) => new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(iso));
  const link = (d: string, m = sp.mentor) => `/admin/chamadas?data=${d}${m ? `&mentor=${m}` : ""}`;
  const dataExtenso = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`)).replace(/ de /g, " de ");
  const ehHoje = day === today;
  const aRealizar = ativas.filter((b) => b.status === "confirmada" && new Date(b.starts_at) >= agora).length;
  const aguardando = ativas.filter((b) => situacao(b) === "aguardando").length;
  return (
    <>
      <PageHeader title="Chamadas gerais" description={`Todas as chamadas do dia, de todos os mentores. Horários no fuso ${tz}.`} />

      <Card className="mb-5 flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-2">
          <Link href={link(addDays(day, -1))} aria-label="Dia anterior" className={cn(buttonClass("outline", "sm"), "px-2.5")}><ChevronLeft size={16} /></Link>
          <Link href={link(today)} className={cn(buttonClass(ehHoje ? "primary" : "outline", "sm"))}>Hoje</Link>
          <Link href={link(addDays(day, 1))} aria-label="Próximo dia" className={cn(buttonClass("outline", "sm"), "px-2.5")}><ChevronRight size={16} /></Link>
          <div className="ml-2 text-[15px] font-semibold first-letter:uppercase">{dataExtenso}</div>
        </div>
        <form className="flex flex-wrap gap-2">
          <Input name="data" type="date" defaultValue={day} className="w-44" />
          <Select name="mentor" defaultValue={sp.mentor ?? ""} className="w-60" aria-label="Mentor">
            <option value="">Todos os mentores · {all.filter((b) => b.status !== "cancelada").length}</option>
            {team.map((m) => <option key={m.id} value={m.id}>{m.full_name} · {count(m.id)}</option>)}
          </Select>
          <Button type="submit">Ver</Button>
        </form>
      </Card>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icone={<Users size={20} />} rotulo="Marcadas no dia" valor={ativas.length} />
        <Stat icone={<CalendarClock size={20} />} rotulo={aguardando ? `A realizar · ${aguardando} aguardando resolução` : "A realizar"} valor={aRealizar} destaque="gold" />
        <Stat icone={<CheckCircle2 size={20} />} rotulo="Realizadas" valor={ativas.filter((b) => b.status === "concluida").length} destaque="ok" />
        <Stat icone={<UserX size={20} />} rotulo="Não compareceram" valor={ativas.filter((b) => b.status === "no_show").length} destaque="bad" />
      </div>

      {team.some((m) => count(m.id) > 0) && (
        <div className="mb-5 flex flex-wrap gap-2">
          <Link href={link(day, "")} className={cn("rounded-full border px-3.5 py-1.5 text-[12.5px]", !sp.mentor ? "border-gold bg-gold-ghost text-gold-light" : "border-line text-fg-2 hover:text-fg")}>Todos · {all.filter((b) => b.status !== "cancelada").length}</Link>
          {team.filter((m) => count(m.id) > 0 || sp.mentor === m.id).map((m) => (
            <Link key={m.id} href={link(day, m.id)} className={cn("flex items-center gap-2 rounded-full border py-1 pl-1.5 pr-3.5 text-[12.5px]", sp.mentor === m.id ? "border-gold bg-gold-ghost text-gold-light" : "border-line text-fg-2 hover:text-fg")}>
              <Avatar name={m.full_name} src={all.find((b) => b.mentor_id === m.id)?.mentor_avatar} size={22} />{m.full_name} · {count(m.id)}
            </Link>
          ))}
        </div>
      )}

      {!list.length ? <Card><EmptyState title="Nenhuma chamada nesse dia" description="Escolha outra data ou outro mentor." /></Card> : (
        <div className="space-y-3">
          {[...ativas, ...canceladas].map((b) => {
            const sit = situacao(b), tom = TOM[sit] ?? TOM.confirmada!;
            const { tema, obs } = lerNotas(b.notes);
            const cancelada = b.status === "cancelada";
            const pctPlano = b.plan_total ? Math.min(100, Math.round((100 * Math.min(b.numero, b.plan_total)) / b.plan_total)) : 0;
            return (
              <Card key={b.id} className={cn("overflow-hidden", cancelada && "opacity-60")}>
                <div className="flex">
                  <div className={cn("w-1.5 shrink-0", tom.barra)} />
                  <div className="grid min-w-0 flex-1 gap-x-6 gap-y-4 px-5 py-4 lg:grid-cols-[96px_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1.1fr)_auto] lg:items-center">
                    <div>
                      <div className="text-[20px] font-semibold leading-none num">{hora(b.starts_at)}</div>
                      <div className="mt-1 text-[12px] text-fg-3 num">até {hora(b.ends_at)}</div>
                    </div>

                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={b.mentee_name} size={40} />
                      <div className="min-w-0">
                        <div className="truncate text-[14.5px] font-semibold">{b.mentee_name}</div>
                        <div className="truncate text-[12.5px] text-fg-3">{b.mentee_email}{b.mentee_phone ? ` · ${b.mentee_phone}` : ""}</div>
                        {(tema || obs) && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            {tema && <Badge tone="neutral">{tema}</Badge>}
                            {obs && <span className="max-w-[320px] truncate text-[12px] text-fg-3" title={obs}>{obs}</span>}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar name={b.mentor_name ?? "Mentor"} src={b.mentor_avatar} size={32} />
                      <div className="min-w-0">
                        <div className="text-[11px] uppercase tracking-wide text-fg-3">{b.status === "concluida" ? "Realizada por" : "Mentor"}</div>
                        <div className="truncate text-[13.5px] font-medium">{b.mentor_name ?? "Mentor removido"}</div>
                      </div>
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
                        <span className="font-semibold num">{cancelada ? "—" : `Chamada ${b.numero}${b.plan_total ? ` de ${b.plan_total}` : ""}`}</span>
                        <span className="truncate text-fg-3">{b.plan_name ?? "Sem plano"}</span>
                      </div>
                      {b.plan_total ? <Progress value={cancelada ? 0 : pctPlano} className="mt-1.5" tone={sit === "concluida" ? "ok" : "gold"} /> : null}
                      <div className="mt-1.5 text-[12px] text-fg-3 num">
                        {cancelada ? "Cancelada" : `${b.no_mes}ª do mês${b.per_month ? ` · ${b.per_month} por mês` : ""} · ${b.feitas} realizada${b.feitas === 1 ? "" : "s"} no total`}
                      </div>
                    </div>

                    <div className="lg:justify-self-end"><Badge tone={tom.badge}>{tom.rotulo}</Badge></div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line-soft bg-bg-2/40 px-5 py-2.5 pl-7">
                  <BookingActions id={b.id} status={b.status} startsAt={b.starts_at} mentorId={b.mentor_id} mentors={team} isAdmin />
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
