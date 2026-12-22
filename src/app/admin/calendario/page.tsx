import Link from "next/link";
import { requireStaff } from "@/lib/auth/session";
import { Badge, Card, CardHeader, PageHeader, buttonClass } from "@/components/ui/primitives";
import { BookingActions, ManualBookingButton } from "@/components/admin/mentorias-ui";
import { isMentor, listTeam, pendingResolution, staffBookings, type StaffBooking } from "@/lib/mentorias/equipe";
import { STATUS_LABEL } from "@/lib/scheduler/client";
import { grupos } from "@/lib/mentorias/conteudo";
import { AgendaNav } from "@/components/admin/agenda-nav";
import { AgendaGrid } from "@/components/admin/agenda-grid";
import { addDays, cn, fmtDateLong, localDate } from "@/lib/utils";

export const metadata = { title: "Agenda" };

const TONE: Record<string, "gold" | "ok" | "bad" | "neutral"> = { confirmada: "gold", concluida: "ok", no_show: "bad", cancelada: "neutral" };
const time = (iso: string, tz: string) => new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(iso));

function Row({ b, mentors, isAdmin, showMentor, group }: { group?: string; b: StaffBooking; mentors: { id: string; full_name: string }[]; isAdmin: boolean; showMentor: boolean }) {
  const notes = b.notes?.replace(/^\[Aristocrata (?:Protocol|Society)\]\s*/, "");
  return (
    <li className="flex flex-wrap items-center gap-4 px-6 py-3.5">
      <div className="w-[96px] shrink-0 text-[13px] font-medium num">{time(b.starts_at, b.timezone)}–{time(b.ends_at, b.timezone)}</div>
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px]">{b.mentee_name}{showMentor && <span className="text-fg-3"> · com {b.mentor_name}</span>}</div>
        <div className="truncate text-[12px] text-fg-3">{b.mentee_email}{b.mentee_phone ? ` · ${b.mentee_phone}` : ""}{notes ? ` · ${notes}` : ""}</div>
      </div>
      {group && <a href={group} target="_blank" rel="noreferrer" className="text-[12px] text-gold-light hover:text-fg">Grupo</a>}
      <Badge tone={TONE[b.status]}>{STATUS_LABEL[b.status] ?? b.status}</Badge>
      <BookingActions id={b.id} status={b.status} startsAt={b.starts_at} mentorId={b.mentor_id} mentors={mentors} isAdmin={isAdmin} />
    </li>
  );
}

export default async function AgendaPage({ searchParams }: { searchParams: Promise<{ dia?: string; semana?: string; modo?: string; ver?: string }> }) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const actor = { id: staff.id, isAdmin: staff.isAdmin };
  const mentor = await isMentor(staff.id);
  const scope = staff.isAdmin && (sp.ver === "todos" || !mentor) ? "all" : "mine";
  const today = localDate(staff.timezone);
  const okDate = (v?: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? "") ? v! : null);
  const modo = sp.modo === "semana" ? "semana" : "dia";
  const ref = okDate(sp.dia) ?? okDate(sp.semana) ?? today;
  // Semana começa no domingo, como o Google Agenda no Brasil.
  const dow = new Date(`${ref}T12:00:00Z`).getUTCDay();
  const start = modo === "semana" ? addDays(ref, -dow) : ref;
  const span = modo === "semana" ? 7 : 1;
  const days = Array.from({ length: span }, (_, i) => addDays(start, i));
  const [list, pending, team] = await Promise.all([
    staffBookings(actor, { scope, from: `${start}T00:00:00-03:00`, to: `${addDays(start, span)}T00:00:00-03:00` }),
    pendingResolution(actor, scope),
    listTeam(),
  ]);
  const links = await grupos([...list, ...pending].map((b) => b.mentee_email));
  const href = (p: { dia?: string; modo?: string; ver?: string }) => `/admin/calendario?${new URLSearchParams({ dia: p.dia ?? ref, modo: p.modo ?? modo, ...((p.ver ?? sp.ver) ? { ver: p.ver ?? sp.ver! } : {}) })}`;
  const ativas = list.filter((b) => b.status !== "cancelada").length;
  const title = modo === "semana" ? `${fmtDateLong(days[0]!)} a ${fmtDateLong(days[6]!)}` : (ref === today ? "Hoje · " : "") + fmtDateLong(ref);
  return (
    <>
      <PageHeader title="Agenda" description={`${title} — ${ativas} ${ativas === 1 ? "chamada" : "chamadas"}. Clique numa chamada para confirmar, reagendar ou cancelar.`}
        actions={<ManualBookingButton mentors={team} defaultMentor={mentor ? staff.id : null} isAdmin={staff.isAdmin} />} />
      <div className="mb-4 flex flex-wrap items-start gap-2">
        <AgendaNav refDay={ref} modo={modo} today={today} ver={sp.ver} />
        {staff.isAdmin && mentor && (
          <div className="ml-auto flex gap-1">
            {[["", "Minha agenda"], ["todos", "Todos os mentores"]].map(([v, l]) => (
              <Link key={v} href={href({ ver: v })} className={cn("flex h-8 items-center rounded-full border px-3 text-[12.5px]", (sp.ver ?? "") === v ? "border-gold bg-gold text-on-gold" : "border-line text-fg-2")}>{l}</Link>
            ))}
          </div>
        )}
      </div>
      {pending.length > 0 && (
        <Card className="mb-5 border-gold/40">
          <CardHeader title={`Aguardando resolução (${pending.length})`} description="Chamadas confirmadas cujo horário já passou: marque se foi realizada ou ausência." />
          <ul className="divide-y divide-line-soft border-t border-line-soft">{pending.map((b) => <Row key={b.id} b={b} group={links.get(b.mentee_email)} mentors={team} isAdmin={staff.isAdmin} showMentor={scope === "all"} />)}</ul>
        </Card>
      )}
      <AgendaGrid
        bookings={list.map((b) => ({ ...b, group: links.get(b.mentee_email) ?? null }))}
        days={days} today={today} tz={staff.timezone} mentors={team} isAdmin={staff.isAdmin} showMentor={scope === "all"}
      />
    </>
  );
}
