import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { runMigrations } from "../src/lib/db/migrate";
const db = await PGlite.create({ extensions: { btree_gist } });
const d = { q: async (t: string, p: unknown[] = []) => (await db.query(t, p)).rows as never, exec: async (t: string) => void (await db.exec(t)) };
await runMigrations(d);
console.log(await db.query("select count(*)::int n from learning_phases"));
