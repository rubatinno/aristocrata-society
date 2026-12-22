/**
 * Camada de acesso ao Postgres.
 *
 * Dois drivers, mesma SQL:
 *   - DATABASE_URL definido → postgres.js (Supabase, Neon ou qualquer Postgres 15+).
 *   - sem DATABASE_URL     → PGlite (Postgres em WASM) gravando em .data/, para
 *                            desenvolvimento local e para o ambiente de demonstração.
 *
 * Toda consulta feita em nome de um usuário passa por `asUser`, que abre uma
 * transação, troca para o papel `app_user` e define `app.user_id`. Assim o
 * Row Level Security do banco é a barreira final — não só o código.
 */
import "server-only";
import path from "node:path";
import fs from "node:fs";
import { SOCIETY_SEARCH_PATH, runMigrations } from "./migrate";

export type Row = Record<string, unknown>;

export interface Tx {
  q<T = Row>(text: string, params?: unknown[]): Promise<T[]>;
}

interface Driver {
  tx<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  q<T = Row>(text: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
}

export const isDemo = process.env.APP_ENV === "demo";
/** Banco local (PGlite) com réplica do Supabase do agendamento; produção usa o Supabase real via DATABASE_URL. */
export const isLocal = isDemo || !process.env.DATABASE_URL;

async function createDriver(): Promise<Driver> {
  const url = process.env.DATABASE_URL;
  if (url && !isDemo) {
    const { default: postgres } = await import("postgres");
    const sql = postgres(url, { max: Number(process.env.DB_POOL_MAX ?? 3), prepare: false, idle_timeout: 5, connect_timeout: 15, connection: { search_path: SOCIETY_SEARCH_PATH } });
    return {
      async tx(fn) {
        return (await sql.begin(async (t) =>
          fn({ q: async (text, params = []) => (await t.unsafe(text, params as never[])) as never }),
        )) as never;
      },
      async q(text, params = []) {
        return (await sql.unsafe(text, params as never[])) as never;
      },
      async exec(text) {
        await sql.unsafe(text);
      },
    };
  }

  const { PGlite } = await import("@electric-sql/pglite");
  const { btree_gist } = await import("@electric-sql/pglite/contrib/btree_gist");
  const { pgcrypto } = await import("@electric-sql/pglite/contrib/pgcrypto");
  const dir = path.join(/*turbopackIgnore: true*/ process.cwd(), ".data", isDemo ? "pglite-demo" : "pglite");
  fs.mkdirSync(dir, { recursive: true });
  const db = await PGlite.create({ dataDir: dir, extensions: { btree_gist, pgcrypto } });
  await db.exec(`create schema if not exists society; set search_path to ${SOCIETY_SEARCH_PATH};`);

  // PGlite é single-connection: serializa transações para não intercalar.
  let chain: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = chain.then(fn, fn);
    chain = run.catch(() => undefined);
    return run;
  };

  return {
    tx: (fn) =>
      serial(() =>
        db.transaction(async (t) =>
          fn({ q: async (text, params = []) => (await t.query(text, params)).rows as never }),
        ),
      ),
    q: (text, params = []) => serial(async () => (await db.query(text, params)).rows as never),
    exec: (text) => serial(async () => void (await db.exec(text))),
  };
}

const g = globalThis as unknown as { __protocolDb?: Promise<Driver> };

async function boot(): Promise<Driver> {
  const driver = await createDriver();
  // Sem DATABASE_URL (ou no demo) o agendamento roda numa réplica local do Supabase.
  await runMigrations(driver, undefined, { withSupabaseReplica: isLocal });
  if (isDemo) {
    const { seedDemoIfEmpty } = await import("../demo/seed");
    await seedDemoIfEmpty(driver);
  }
  return driver;
}

export function db(): Promise<Driver> {
  if (!g.__protocolDb) {
    g.__protocolDb = boot().catch((err) => {
      g.__protocolDb = undefined;
      throw err;
    });
  }
  return g.__protocolDb;
}

/** Consulta como sistema (dono do schema, ignora RLS). Use só em auth e jobs. */
export async function sys<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return (await db()).tx(fn);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Consulta em nome de um usuário: RLS ativo. */
export async function asUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!UUID_RE.test(userId)) throw new Error("userId inválido");
  return (await db()).tx(async (tx) => {
    await tx.q("select set_config('app.user_id', $1, true)", [userId]);
    await tx.q("set local role app_user");
    return fn(tx);
  });
}

export type { Driver };
