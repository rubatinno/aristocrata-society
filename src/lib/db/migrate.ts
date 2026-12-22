import path from "node:path";
import fs from "node:fs";

interface MigDriver {
  q<T>(text: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
}

/**
 * O Society mora no schema `society`; o agendamento (Supabase) mora em `public`.
 * Localmente (sem Supabase), `withSupabaseReplica` sobe antes a simulação do
 * Supabase + as migrations do agendamento (db/supabase), registradas como "supabase/...".
 */
export const SOCIETY_SEARCH_PATH = "society, public";

/** Aplica, em ordem, os arquivos de db/migrations ainda não registrados. */
export async function runMigrations(
  driver: MigDriver,
  dir = path.join(/*turbopackIgnore: true*/ process.cwd(), "db", "migrations"),
  opts: { withSupabaseReplica?: boolean; supabaseDir?: string } = {},
) {
  await driver.exec(`create schema if not exists society; set search_path to ${SOCIETY_SEARCH_PATH};`);
  await driver.exec(`create table if not exists society.schema_migrations (
    name text primary key, applied_at timestamptz not null default now())`);
  if (opts.withSupabaseReplica) {
    const sdir = opts.supabaseDir ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "db", "supabase");
    await applyDir(driver, sdir, "supabase/", "public");
  }
  await applyDir(driver, dir, "", "society");
}

async function applyDir(driver: MigDriver, dir: string, prefix: string, schema: "society" | "public") {
  const searchPath = schema === "public" ? "public, extensions" : SOCIETY_SEARCH_PATH;
  const done = new Set(
    (await driver.q<{ name: string }>("select name from society.schema_migrations")).map((r) => r.name),
  );
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    if (done.has(prefix + file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), "utf8");
    const name = prefix + file.replace(/'/g, "");
    try {
      // Lock transacional: se duas instâncias subirem juntas, a segunda espera e desiste ao ver a migration aplicada.
      await driver.exec(`begin;
select pg_advisory_xact_lock(727274);
set local search_path to ${searchPath};
do $guard$ begin
  if exists (select 1 from society.schema_migrations where name = '${name}') then raise exception 'MIGRATION_ALREADY_APPLIED'; end if;
end $guard$;
${sql}
insert into society.schema_migrations (name) values ('${name}');
commit;`);
    } catch (err) {
      await driver.exec("rollback").catch(() => undefined);
      if (String((err as Error).message).includes("MIGRATION_ALREADY_APPLIED")) continue;
      throw new Error(`Migration ${file} falhou: ${(err as Error).message}`);
    }
  }
}
