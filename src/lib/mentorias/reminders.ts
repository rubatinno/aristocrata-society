import "server-only";
import { isDemo } from "@/lib/db/client";
import { txRun } from "./service";
import { buildReminderEmail, type ReminderKind } from "./reminder-emails";

/** Lembretes 30/5/1 min — mesma lógica de mentoria-scheduler/src/app/api/cron/reminders/route.ts. */

const WINDOWS = [
  { kind: "30", column: "reminder_30_sent_at", fromMin: 29, toMin: 31 },
  { kind: "5", column: "reminder_5_sent_at", fromMin: 4, toMin: 6 },
  { kind: "1", column: "reminder_1_sent_at", fromMin: 0, toMin: 2 },
] as const satisfies readonly { kind: ReminderKind; column: string; fromMin: number; toMin: number }[];

export type Mailer = (to: string, subject: string, html: string) => Promise<void>;

const resend: Mailer = async (to, subject, html) => {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY ?? ""}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM || "Aristocrata Society <avisos@societyagendamentos.app>", to, subject, html }),
  });
  if (!res.ok) throw new Error(`Falha ao enviar e-mail via Resend: ${await res.text()}`);
};

interface Due { id: string; mentor_id: string; mentee_name: string; mentee_email: string; starts_at: string; ends_at: string }

export async function sendDueReminders(now = new Date(), mailer?: Mailer) {
  // Sem chave (ou no demo) não marca nada como enviado: o lembrete não se perde.
  if (!mailer && (isDemo || !process.env.RESEND_API_KEY)) return { checked: 0, sent: 0, disabled: true };
  const send = mailer ?? resend;
  let sent = 0;
  let checked = 0;

  for (const w of WINDOWS) {
    const due = await txRun((tx) => tx.q<Due>(
      `select id, mentor_id, mentee_name, mentee_email, to_json(starts_at)#>>'{}' as starts_at, to_json(ends_at)#>>'{}' as ends_at
         from public.bookings where status = 'confirmada' and ${w.column} is null and starts_at >= $1 and starts_at < $2`,
      [new Date(now.getTime() + w.fromMin * 60_000).toISOString(), new Date(now.getTime() + w.toMin * 60_000).toISOString()]));
    checked += due.length;

    for (const b of due) {
      try {
        // Reivindica antes de enviar (transação própria): duas execuções, ou o sistema antigo, não duplicam.
        const claimed = await txRun((tx) => tx.q(
          `update public.bookings set ${w.column} = $2 where id = $1 and ${w.column} is null returning id`, [b.id, now.toISOString()]));
        if (!claimed.length) continue;

        const [m] = await txRun((tx) => tx.q<{ full_name: string | null; timezone: string | null; email: string | null }>(
          `select p.full_name, p.timezone, u.email from public.profiles p left join auth.users u on u.id = p.id where p.id = $1`, [b.mentor_id]));
        const mentorName = m?.full_name ?? "seu mentor";
        const common = {
          mentorName, menteeName: b.mentee_name, kind: w.kind, startsAt: b.starts_at, endsAt: b.ends_at,
          timeZone: m?.timezone ?? "America/Sao_Paulo",
        };
        const mail = (to: string, recipientName: string, otherPartyName: string, panelUrl: string) => {
          const e = buildReminderEmail({ ...common, recipientName, otherPartyName, panelUrl });
          return send(to, e.subject, e.html);
        };
        await Promise.allSettled([
          mail(b.mentee_email, b.mentee_name, mentorName, "/app/agendar"),
          m?.email ? mail(m.email, mentorName, b.mentee_name, "/admin/calendario") : Promise.resolve(),
        ]);
        sent += 1;
      } catch (err) {
        console.error(`Falha ao processar lembrete (${w.kind}) do agendamento ${b.id}:`, err);
      }
    }
  }
  return { checked, sent };
}
