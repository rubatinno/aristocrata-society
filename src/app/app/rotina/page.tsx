import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { requireStudent } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { blocksBetween, weekStart } from "@/lib/student/queries";
import { ensureMeetingBlocks } from "@/lib/scheduler/sync";
import { Card, PageHeader, buttonClass } from "@/components/ui/primitives";
import { WeekCalendar, ReorganizeButton } from "@/components/student/week-calendar";
import { KIND } from "@/components/student/kinds";
import { EtapasStrip } from "@/components/student/etapas-strip";
import { etapasDoAluno } from "@/lib/protocol/service";
import { addDays, cn, fmtDateShort, fmtMinutes, localDate, localMinuteOfDay } from "@/lib/utils";

export const metadata = { title: "Minha rotina" };
const FILTERABLE = ["lesson", "practice", "analysis", "review", "meeting", "personal"];

export default async function RoutinePage({ searchParams }: { searchParams: Promise<{ semana?: string; tipo?: string }> }) {
  const user = await requireStudent();
  const sp = await searchParams;
  const today = localDate(user.timezone);
  const ws = weekStart(/^\d{4}-\d{2}-\d{2}$/.test(sp.semana ?? "") ? sp.semana! : today);
  await ensureMeetingBlocks(user);
  const [blocks, etapas] = await asUser(user.id, async (tx) => [await blocksBetween(tx, user.id, ws, addDays(ws, 6)), await etapasDoAluno(tx, user.id)] as const);
  const filters = (sp.tipo ?? "").split(",").filter((t) => FILTERABLE.includes(t));
  const planned = blocks.reduce((a, b) => a + b.duration_minutes, 0);
  const done = blocks.filter((b) => b.status === "done").reduce((a, b) => a + b.duration_minutes, 0);
  const overdue = blocks.filter((b) => b.day < today && b.status === "planned").length;
  const link = (patch: { semana?: string; tipo?: string }) => {
    const u = new URLSearchParams();
    const s = patch.semana ?? ws;
    if (s !== weekStart(today)) u.set("semana", s);
    const t = patch.tipo ?? sp.tipo;
    if (t) u.set("tipo", t);
    return `/app/rotina${u.toString() ? `?${u}` : ""}`;
  };
  return (
    <>
      <PageHeader title="Minha rotina" description={`Semana de ${fmtDateShort(ws)} a ${fmtDateShort(addDays(ws, 6))} · ${fmtMinutes(done)} executados de ${fmtMinutes(planned)}${overdue ? ` · ${overdue} atrasado(s)` : ""}`}
        actions={<ReorganizeButton />} />
      {etapas && <EtapasStrip etapas={etapas} today={today} />}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Link href={link({ semana: addDays(ws, -7) })} className={buttonClass("outline", "icon")} aria-label="Semana anterior"><ChevronLeft size={15} /></Link>
          <Link href={link({ semana: weekStart(today) })} className={buttonClass("outline", "sm")}>Hoje</Link>
          <Link href={link({ semana: addDays(ws, 7) })} className={buttonClass("outline", "icon")} aria-label="Próxima semana"><ChevronRight size={15} /></Link>
        </div>
        <div className="flex flex-wrap gap-1 md:ml-auto">
          {FILTERABLE.map((k) => {
            const on = filters.includes(k);
            const next = on ? filters.filter((f) => f !== k) : [...filters, k];
            return (
              <Link key={k} href={link({ tipo: next.join(",") || "" })} className={cn("flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[12px] transition-colors", on ? "border-gold/40 bg-gold-ghost text-fg" : "border-line text-fg-3 hover:text-fg")}>
                <span className={cn("h-1.5 w-1.5 rounded-full", KIND[k]!.dot)} />{KIND[k]!.label}
              </Link>
            );
          })}
        </div>
      </div>
      <Card className="overflow-hidden">
        {blocks.length === 0 ? (
          <div className="px-6 py-16 text-center text-[13px] text-fg-3">Nenhum bloco nesta semana. O protocolo cobre os próximos 7 dias a partir da última geração — use “Reorganizar minha semana” para estender.</div>
        ) : (
          <WeekCalendar blocks={blocks} weekStart={ws} today={today} nowMinute={localMinuteOfDay(user.timezone)} filters={filters} />
        )}
      </Card>
      <p className="mt-3 text-[12px] text-fg-3">Clique num bloco para ver objetivo, critério de conclusão e por que ele está no seu protocolo. Arrastar e soltar e sincronização com Google Calendar entram nas próximas fases.</p>
    </>
  );
}
