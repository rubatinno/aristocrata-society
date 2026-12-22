import "server-only";
import { txRun } from "@/lib/mentorias/service";

export async function googleConnection(mentorId: string) {
  const [r] = await txRun((tx) => tx.q<{ connected: boolean; email: string | null }>(
    `select p.google_calendar_connected as connected, t.connected_email as email
       from public.profiles p left join public.mentor_google_tokens t on t.mentor_id = p.id where p.id = $1`, [mentorId]));
  return r ?? { connected: false, email: null };
}
