import Link from "next/link";
import { CalendarPlus, ExternalLink, Video } from "lucide-react";
import { requireStudent } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { Avatar, Badge, Card, CardHeader, EmptyState, PageHeader, buttonClass } from "@/components/ui/primitives";
import { listBookings, schedulerConfigured, SchedulerError, STATUS_LABEL, type SchedulerBooking } from "@/lib/scheduler/client";
import { menteeLinks, menteeStanding } from "@/lib/mentorias/service";
import { syncMeetingBlocks } from "@/lib/scheduler/sync";
import { fmtDateShort, fmtDateTime, fmtTime } from "@/lib/utils";

export const metadata = { title: "Minhas mentorias" };

const TONE: Record<string, "ok" | "gold" | "bad" | "neutral"> = { confirmada: "gold", concluida: "ok", cancelada: "neutral", no_show: "bad" };

export default async function MeetingsPage() {
  const user = await requireStudent();
  let bookings: SchedulerBooking[] = [];
  let standing: Awaited<ReturnType<typeof menteeStanding>> = null;
  let links: Awaited<ReturnType<typeof menteeLinks>> = { group: null, links: [] };
  let error: string | null = null;
  if (!schedulerConfigured()) error = "A integração com o sistema de mentorias ainda não foi configurada.";
  else {
    try {
      [bookings, standing, links] = await Promise.all([listBookings(user.email), menteeStanding(user.email), menteeLinks(user.email)]);
      await asUser(user.id, (tx) => syncMeetingBlocks(tx, user.id, user.timezone, bookings));
    } catch (e) {
      error = e instanceof SchedulerError && e.message === "NOT_PROVISIONED" ? "Seu acesso ao sistema de mentorias ainda não foi liberado. Avise a equipe — assim que liberar, suas chamadas aparecem aqui." : (e as Error).message;
    }
  }
  const now = Date.now();
  const upcoming = bookings.filter((b) => b.status === "confirmada" && new Date(b.endsAt).getTime() > now).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const history = bookings.filter((b) => !upcoming.includes(b));
  const done = bookings.filter((b) => b.status === "concluida").length;
  const notes = (n?: string | null) => n?.replace(/^\[Aristocrata (?:Protocol|Society)\]\s*/, "") ?? null;

  return (
    <>
      <PageHeader title="Minhas mentorias" description="Suas chamadas no sistema de mentorias da Aristocrata, sempre com o estado real de lá."
        actions={<Link href="/app/agendar" className={buttonClass("primary")}><CalendarPlus size={16} /> Agendar chamada</Link>} />
      {error ? <Card><EmptyState icon={<Video size={20} />} title="Não foi possível carregar" description={error} /></Card> : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl bg-gold p-5 text-on-gold"><div className="text-[30px] font-semibold leading-none num">{upcoming.length}</div><div className="mt-2 text-[13px] font-semibold">Próximas chamadas</div></div>
            <div className="rounded-2xl border border-line bg-surface p-5"><div className="text-[30px] font-semibold leading-none num">{done}</div><div className="mt-2 text-[13px] text-fg-2">Chamadas realizadas</div></div>
            <div className="rounded-2xl border border-line bg-surface p-5">
              <div className="text-[30px] font-semibold leading-none num">{standing?.totalCalls ? `${standing.used}/${standing.totalCalls}` : bookings.length}</div>
              <div className="mt-2 text-[13px] text-fg-2">{standing?.totalCalls ? "Chamadas do plano usadas" : "Total no histórico"}</div>
            </div>
          </div>
          {standing && (
            <Card className="flex flex-wrap items-center gap-x-8 gap-y-2 px-6 py-4 text-[13px]">
              <span><span className="text-fg-3">Plano </span><span className="font-medium">{standing.planName ?? "Sem plano definido"}</span></span>
              <span><span className="text-fg-3">Limite </span><span className="font-medium">{standing.callsPerWeek} por semana</span></span>
              <span><span className="text-fg-3">Início </span><span className="font-medium">{fmtDateShort(standing.startsAt)}</span></span>
              {standing.endsAt && <span><span className="text-fg-3">Válido até </span><span className="font-medium">{fmtDateShort(standing.endsAt)}</span></span>}
              {standing.status !== "approved" && <Badge tone="bad">{standing.status === "pending" ? "Aguardando aprovação" : "Acesso não aprovado"}</Badge>}
            </Card>
          )}
          {(links.group || links.links.length > 0) && (
            <Card className="px-6 py-4">
              <div className="mb-2 text-[13px] font-semibold">Links da mentoria</div>
              <div className="flex flex-wrap gap-2">
                {links.group && <a href={links.group} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm")}>Grupo da mentoria <ExternalLink size={13} /></a>}
                {links.links.map((l) => <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm")}>{l.title} <ExternalLink size={13} /></a>)}
              </div>
            </Card>
          )}

          {upcoming.length === 0 ? (
            <Card><EmptyState icon={<CalendarPlus size={20} />} title="Nenhuma chamada marcada" description="Agende sua próxima mentoria com a pauta pronta — ela entra direto na sua rotina." action={<Link href="/app/agendar" className={buttonClass("secondary", "sm")}>Agendar agora</Link>} /></Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {upcoming.map((b, i) => (
                <div key={b.id} className={i === 0 ? "rounded-2xl border border-gold/40 bg-surface p-6" : "rounded-2xl border border-line bg-surface p-6"}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3"><Avatar name={b.mentorName ?? "Mentor"} size={44} /><div><div className="text-[16px] font-semibold">{b.mentorName ?? "Mentor"}</div><div className="text-[13px] text-fg-2">{fmtDateTime(b.startsAt, user.timezone)} – {fmtTime(b.endsAt, user.timezone)}</div></div></div>
                    {i === 0 && <Badge tone="gold">Próxima</Badge>}
                  </div>
                  {notes(b.notes) && <p className="mt-4 line-clamp-3 text-[13px] text-fg-2">{notes(b.notes)}</p>}
                  <div className="mt-5 flex flex-wrap gap-2">
                    {b.meetingLink ? <a href={b.meetingLink} target="_blank" rel="noopener noreferrer" className={buttonClass("primary", "sm")}>Acessar chamada <ExternalLink size={13} /></a>
                      : <span className="text-[12px] text-fg-3">O convite com o link chega no seu e-mail. Precisa remarcar ou cancelar? Fale com o seu mentor.</span>}
                  </div>
                </div>
              ))}
            </div>
          )}

          {history.length > 0 && (
            <Card>
              <CardHeader title="Histórico" />
              <ul className="divide-y divide-line-soft border-t border-line-soft">
                {history.map((b) => (
                  <li key={b.id} className="flex items-center gap-4 px-6 py-4">
                    <Avatar name={b.mentorName ?? "Mentor"} size={34} />
                    <div className="min-w-0 flex-1"><div className="text-[14px] font-medium">{b.mentorName ?? "Mentor"}</div><div className="text-[12px] text-fg-3">{fmtDateTime(b.startsAt, user.timezone)}</div>
                      {notes(b.notes) && <div className="mt-1 truncate text-[12px] text-fg-3">{notes(b.notes)}</div>}</div>
                    <Badge tone={TONE[b.status] ?? "neutral"}>{STATUS_LABEL[b.status] ?? b.status}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <p className="text-[12px] text-fg-3">Gravação, transcrição e orientações pós-mentoria entram na fase 5.</p>
        </div>
      )}
    </>
  );
}
