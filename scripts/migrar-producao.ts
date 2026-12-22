// Aplica no banco de PRODUÇÃO (Supabase) só as migrations do Society (schema `society`). Não usa a réplica do agendamento e não toca em public.*/auth.*.
import postgres from "postgres";
import { runMigrations, SOCIETY_SEARCH_PATH } from "../src/lib/db/migrate";
const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) throw new Error("Defina DATABASE_URL.");
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {}, connection: { search_path: SOCIETY_SEARCH_PATH } });
await runMigrations({ q: async (t, p = []) => (await sql.unsafe(t, p as never[])) as never, exec: async (t) => void (await sql.unsafe(t)) });
console.log((await sql`select count(*)::int n from society.schema_migrations`)[0]);
console.log((await sql`select count(*)::int bookings from public.bookings`)[0]);
await sql.end();
