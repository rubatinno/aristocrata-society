// Aplica no banco de teste (DATABASE_URL) a réplica do agendamento (db/supabase) + o Society (db/migrations).
import postgres from "postgres";
import { runMigrations, SOCIETY_SEARCH_PATH } from "../src/lib/db/migrate";
const sql = postgres(process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL!, { max: 1, prepare: false, onnotice: () => {}, connection: { search_path: SOCIETY_SEARCH_PATH } });
await runMigrations({ q: async (t, p = []) => (await sql.unsafe(t, p as never[])) as never, exec: async (t) => void (await sql.unsafe(t)) }, undefined, { withSupabaseReplica: true });
console.log((await sql`select count(*)::int n from society.schema_migrations`)[0]);
await sql.end();
