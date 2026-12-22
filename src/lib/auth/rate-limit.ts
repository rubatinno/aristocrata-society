import "server-only";
import { sys } from "@/lib/db/client";

/**
 * Janela fixa persistida no banco (funciona com várias instâncias serverless).
 * Retorna true se a ação está liberada.
 */
export async function rateLimit(key: string, max: number, windowSeconds: number): Promise<boolean> {
  const rows = await sys((tx) =>
    tx.q<{ hits: number }>(
      `insert into rate_limits (key, window_start, hits) values ($1, now(), 1)
       on conflict (key) do update set
         hits = case when rate_limits.window_start < now() - make_interval(secs => $2::int)
                     then 1 else rate_limits.hits + 1 end,
         window_start = case when rate_limits.window_start < now() - make_interval(secs => $2::int)
                     then now() else rate_limits.window_start end
       returning hits`,
      [key, windowSeconds],
    ),
  );
  return (rows[0]?.hits ?? 0) <= max;
}
