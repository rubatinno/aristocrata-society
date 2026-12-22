/** Evento no Google e lembretes sobre a réplica local. Nada sai para a rede: fetch e e-mail são falsos. */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { runMigrations } from "../src/lib/db/migrate";
import { __useTxRunner } from "../src/lib/mentorias/service";
import { manualBooking, reschedule, setStatus } from "../src/lib/mentorias/equipe";
import { sendDueReminders } from "../src/lib/mentorias/reminders";

let db: PGlite;
const MENTOR = "11111111-1111-4111-8111-111111111111";
const calls: string[] = [];
let n = 0;

async function q<T = Record<string, unknown>>(sql: string, p: unknown[] = []) { return (await db.query<T>(sql, p)).rows; }

before(async () => {
  process.env.GOOGLE_CLIENT_ID = "teste";
  process.env.GOOGLE_CLIENT_SECRET = "teste";
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    if (u.includes("oauth2.googleapis.com/token")) return Response.json({ access_token: "a" });
    if (!u.includes("/calendar/v3/")) throw new Error(`rede não permitida: ${u}`);
    calls.push(init?.method === "DELETE" ? `DELETE ${u.split("/events/")[1]!.split("?")[0]}` : "POST");
    return Response.json(init?.method === "DELETE" ? {} : { id: `ev${++n}` });
  }) as typeof fetch;
  db = await PGlite.create({ extensions: { btree_gist, pgcrypto } });
  await runMigrations({ q: async (t, p = []) => (await db.query(t, p)).rows as never, exec: async (t) => void (await db.exec(t)) }, undefined, { withSupabaseReplica: true });
  __useTxRunner((fn) => db.transaction((t) => fn({ q: async (text, params = []) => (await t.query(text, params)).rows as never })));
  await db.exec(`set session_replication_role = replica`);
  await q(`insert into auth.users (id, email) values ($1, 'mentor@t.test')`, [MENTOR]);
  await q(`insert into public.profiles (id, full_name, slug, timezone, session_duration_minutes, google_calendar_connected) values ($1, 'Mentor', 'm', 'America/Sao_Paulo', 60, true)`, [MENTOR]);
  await q(`insert into public.mentor_google_tokens (mentor_id, refresh_token) values ($1, 'r')`, [MENTOR]);
  await q(`insert into public.approved_mentees (email, full_name, status, role) values ('ana@t.test', 'Ana', 'approved', 'mentee')`);
  await db.exec(`set session_replication_role = origin`);
});

const actor = { id: MENTOR, isAdmin: false };
const booking = async () => (await q<{ id: string; google_event_id: string }>(`select id, google_event_id from public.bookings`))[0]!;

test("Google: cria na reserva, recria no reagendamento, apaga no cancelamento", async () => {
  const soon = new Date(Date.now() + 86400_000).toISOString();
  assert.ok((await manualBooking(actor, { mentorId: MENTOR, menteeEmail: "ana@t.test", startsAtIso: soon, status: "confirmada", notes: "" })).ok);
  const b = await booking();
  assert.equal(b.google_event_id, "ev1");
  assert.ok((await reschedule(actor, b.id, new Date(Date.now() + 2 * 86400_000).toISOString())).ok);
  assert.equal((await booking()).google_event_id, "ev2");
  assert.ok((await setStatus(actor, b.id, "cancelada")).ok);
  assert.deepEqual(calls, ["POST", "DELETE ev1", "POST", "DELETE ev2"]);
});

test("lembrete: um e-mail para cada lado, uma vez só", async () => {
  const now = new Date();
  await q(`update public.bookings set status = 'confirmada', starts_at = $1, ends_at = $2`,
    [new Date(now.getTime() + 30 * 60_000).toISOString(), new Date(now.getTime() + 90 * 60_000).toISOString()]);
  const to: string[] = [];
  const mailer = async (t: string) => void to.push(t);
  assert.deepEqual(await sendDueReminders(now, mailer), { checked: 1, sent: 1 });
  assert.deepEqual(await sendDueReminders(now, mailer), { checked: 0, sent: 0 });
  assert.deepEqual(to.sort(), ["ana@t.test", "mentor@t.test"]);
});
