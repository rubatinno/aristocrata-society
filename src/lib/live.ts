import "server-only";
import { sys } from "@/lib/db/client";

export interface LiveCall { id: string; title: string; url: string; startsAt: string; endsAt: string; endedAt: string | null; hostName: string | null }
type Row = { id: string; title: string; url: string; starts_at: string; ends_at: string; ended_at: string | null; host: string | null };
const map = (r: Row): LiveCall => ({ id: r.id, title: r.title, url: r.url, startsAt: new Date(r.starts_at).toISOString(), endsAt: new Date(r.ends_at).toISOString(), endedAt: r.ended_at ? new Date(r.ended_at).toISOString() : null, hostName: r.host });

const SEL = `select c.id, c.title, c.url, c.starts_at::text, c.ends_at::text, c.ended_at::text, p.full_name as host
               from society.live_calls c left join profiles p on p.id = c.host_id`;

/** A que vale mostrar agora: a que está ao vivo; senão a próxima que começa ainda hoje (horário de Brasília). */
export async function liveForBanner(): Promise<LiveCall | null> {
  try {
    const rows = await sys((tx) => tx.q<Row>(
      `${SEL} where c.ended_at is null and c.ends_at > now()
          and (c.starts_at at time zone 'America/Sao_Paulo')::date <= (now() at time zone 'America/Sao_Paulo')::date
        order by (c.starts_at <= now()) desc, c.starts_at limit 1`));
    return rows[0] ? map(rows[0]) : null;
  } catch { return null; }
}

export async function listLives(): Promise<LiveCall[]> {
  const rows = await sys((tx) => tx.q<Row>(`${SEL} where c.created_at > now() - interval '90 days' or c.ends_at > now() order by c.starts_at desc limit 60`));
  return rows.map(map);
}

const dia = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso)); // YYYY-MM-DD em Brasília

/** Salva a chamada ao vivo e a registra como chamada em grupo realizada do mentor (entra no controle de pagamento, no valor por chamada dele). */
export async function saveLive(hostId: string, i: { id?: string; title: string; url: string; startsAt: string; endsAt: string }) {
  await sys(async (tx) => {
    const notes = `Society ao vivo — ${i.title}`;
    let liveId = i.id, vinculo: string | null = null, host = hostId;
    if (liveId) {
      const [cur] = await tx.q<{ discord_call_id: string | null; host_id: string }>(`select discord_call_id, host_id from society.live_calls where id = $1`, [liveId]);
      vinculo = cur?.discord_call_id ?? null; host = cur?.host_id ?? hostId;
      await tx.q(`update society.live_calls set title = $2, url = $3, starts_at = $4, ends_at = $5, ended_at = null where id = $1`, [liveId, i.title, i.url, i.startsAt, i.endsAt]);
    } else {
      const [r] = await tx.q<{ id: string }>(`insert into society.live_calls (host_id, title, url, starts_at, ends_at) values ($1, $2, $3, $4, $5) returning id`, [hostId, i.title, i.url, i.startsAt, i.endsAt]);
      liveId = r!.id;
    }
    const [ehMentor] = await tx.q(`select 1 from public.profiles where id = $1`, [host]);
    if (!ehMentor) return;
    if (vinculo) {
      await tx.q(`update public.mentor_discord_calls set call_date = $2, notes = $3, completed = true where id = $1`, [vinculo, dia(i.startsAt), notes]);
    } else {
      const [c] = await tx.q<{ id: string }>(`insert into public.mentor_discord_calls (mentor_id, call_date, quantity, completed, notes, added_by) values ($1, $2, 1, true, $3, $1) returning id`, [host, dia(i.startsAt), notes]);
      await tx.q(`update society.live_calls set discord_call_id = $2 where id = $1`, [liveId, c!.id]);
    }
  });
}
export async function endLive(id: string) { await sys((tx) => tx.q(`update society.live_calls set ended_at = now() where id = $1 and ended_at is null`, [id])); }
export async function deleteLive(id: string) {
  await sys(async (tx) => {
    const [cur] = await tx.q<{ discord_call_id: string | null }>(`select discord_call_id from society.live_calls where id = $1`, [id]);
    await tx.q(`delete from society.live_calls where id = $1`, [id]);
    if (cur?.discord_call_id) await tx.q(`delete from public.mentor_discord_calls where id = $1`, [cur.discord_call_id]);
  });
}
