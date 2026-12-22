/**
 * Regras de reserva portadas do mentoria-scheduler (booking-service + scheduling),
 * rodando nas tabelas reais dele (réplica local do Supabase com as 40 migrations).
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { runMigrations } from "../src/lib/db/migrate";
import { __useTxRunner, createBooking, getAvailability, listMentors, MSG } from "../src/lib/mentorias/service";

let db: PGlite;
const MENTOR = "11111111-1111-4111-8111-111111111111";
const NOW = new Date("2026-12-01T12:00:00Z"); // terça, 09:00 em São Paulo
// O relógio dos testes é o mesmo das datas fixas abaixo (as regras de "horário no futuro" usam Date.now).
const REAL0 = Date.now(); // relógio corre a partir de NOW (congelar travaria os timers do banco em memória)
Date.now = () => NOW.getTime() + (performance.now() - (globalThis as { __t0?: number }).__t0!) ;
(globalThis as { __t0?: number }).__t0 = performance.now();
void REAL0;

async function q(sql: string, p: unknown[] = []) { return (await db.query(sql, p)).rows; }

before(async () => {
  db = await PGlite.create({ extensions: { btree_gist, pgcrypto } });
  await runMigrations({ q: async (t, p = []) => (await db.query(t, p)).rows as never, exec: async (t) => void (await db.exec(t)) }, undefined, { withSupabaseReplica: true });
  __useTxRunner((fn) => db.transaction((t) => fn({ q: async (text, params = []) => (await t.query(text, params)).rows as never })));
  await db.exec(`set session_replication_role = replica`);
  await q(`insert into auth.users (id, email) values ($1, 'mentor@t.test')`, [MENTOR]);
  await q(`insert into public.profiles (id, full_name, slug, timezone, session_duration_minutes, buffer_minutes, recurring_enabled, booking_window_days, min_notice_hours)
           values ($1, 'Mentor Teste', 'mentor-teste', 'America/Sao_Paulo', 60, 10, true, 30, 2)`, [MENTOR]);
  for (const wd of [1, 2, 3, 4, 5]) await q(`insert into public.availability_rules (mentor_id, weekday, start_time, end_time, is_active) values ($1, $2, '09:00', '12:00', true)`, [MENTOR, wd]);
  // Sábado 05/12: janela só para quem está na 2ª chamada.
  await q(`insert into public.availability_dates (mentor_id, date, start_time, end_time, is_active, required_call_number) values ($1, '2026-12-05', '10:00', '12:00', true, 2)`, [MENTOR]);
  const [plan] = await q(`insert into public.plans (name, calls_per_week, total_calls, duration_days) values ('Plano', 1, 3, 180) returning id`) as { id: string }[];
  const [monthly] = await q(`insert into public.plans (name, calls_per_week, calls_per_month) values ('Mensal', 5, 1) returning id`) as { id: string }[];
  const approve = (email: string, planId: string | null, startsAt = "2026-11-01", status = "approved") =>
    q(`insert into public.approved_mentees (email, full_name, phone, plan_id, status, role, starts_at) values ($1, $1, '11999999999', $2, $3, 'mentee', $4)`, [email, planId, status, startsAt]);
  await approve("ana@t.test", plan!.id);
  await approve("bia@t.test", plan!.id);
  await approve("caio@t.test", plan!.id, "2026-01-01");
  await approve("pendente@t.test", plan!.id, "2026-11-01", "pending");
  await approve("reprovado@t.test", plan!.id, "2026-11-01", "rejected");
  await approve("mes@t.test", monthly!.id);
  await approve("dani@t.test", plan!.id);
  await db.exec(`set session_replication_role = origin`);
});

const book = (email: string, startsAt: string, minutes = 60) =>
  createBooking({ mentorId: MENTOR, menteeEmail: email, startsAt, endsAt: new Date(new Date(startsAt).getTime() + minutes * 60_000).toISOString(), notes: "pauta" }, NOW);

test("horários: antecedência mínima, passo = duração + buffer, fuso do mentor", async () => {
  const a = (await getAvailability(MENTOR, "ana@t.test", NOW))!;
  assert.equal(a.status, "ok");
  assert.equal(a.callNumber, 1);
  // Hoje 09:00 BRT + 2h de antecedência: nada cabe até 12:00. Amanhã: 09:00 e 10:10 (11:20 passaria das 12:00).
  assert.equal(a.days[0]!.date, "2026-12-02");
  assert.deepEqual(a.days[0]!.slots.map((s) => s.startsAt), ["2026-12-02T12:00:00.000Z", "2026-12-02T13:10:00.000Z"]);
  assert.ok(!a.days.some((d) => d.date === "2026-12-05"), "sábado restrito à 2ª chamada não aparece para a 1ª");
});

test("pendente e reprovado não recebem horários nem reservam", async () => {
  assert.equal((await getAvailability(MENTOR, "pendente@t.test", NOW))!.status, "pending");
  assert.equal((await getAvailability(MENTOR, "reprovado@t.test", NOW))!.days.length, 0);
  assert.deepEqual(await book("pendente@t.test", "2026-12-02T12:00:00.000Z"), { ok: false, needsApproval: true, message: MSG.pending });
  const r = await book("reprovado@t.test", "2026-12-02T12:00:00.000Z");
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.message, MSG.rejected);
});

test("reserva, horário ocupado e limite semanal (domingo a sábado)", async () => {
  const r = await book("ana@t.test", "2026-12-02T12:00:00.000Z");
  assert.equal(r.ok, true);
  const taken = await book("bia@t.test", "2026-12-02T12:00:00.000Z");
  assert.equal(!taken.ok && taken.message, MSG.taken);
  const again = await book("ana@t.test", "2026-12-03T12:00:00.000Z");
  assert.match(!again.ok ? again.message : "", /uma mentoria por semana/);
  assert.equal((await getAvailability(MENTOR, "ana@t.test", NOW))!.status, "week_limit");
  // Domingo seguinte já libera.
  const nextWeek = await book("ana@t.test", "2026-12-07T12:00:00.000Z");
  assert.equal(nextWeek.ok, true);
});

test("horário fora da janela ou restrito a outra chamada é recusado", async () => {
  const off = await book("bia@t.test", "2026-12-02T18:00:00.000Z"); // 15:00 BRT, fora de 09–12
  assert.equal(!off.ok && off.message, MSG.wrongCall);
  const sat = await book("bia@t.test", "2026-12-05T13:00:00.000Z"); // sábado só para a 2ª chamada
  assert.equal(!sat.ok && sat.message, MSG.wrongCall);
});

test("chamada realizada sobe o número da chamada e libera a janela restrita", async () => {
  await q(`insert into public.bookings (mentor_id, mentee_name, mentee_email, mentee_phone, starts_at, ends_at, status) values ($1, 'Dani', 'dani@t.test', '11999999999', '2026-11-20T12:00:00Z', '2026-11-20T13:00:00Z', 'concluida')`, [MENTOR]);
  const a = (await getAvailability(MENTOR, "dani@t.test", NOW))!;
  assert.equal(a.callNumber, 2);
  assert.ok(a.days.some((d) => d.date === "2026-12-05"));
  const sat = await book("dani@t.test", "2026-12-05T13:00:00.000Z");
  assert.equal(sat.ok, true);
});

test("plano vencido por prazo e por total de chamadas", async () => {
  const late = await book("caio@t.test", "2026-12-02T13:10:00.000Z"); // começou em 01/01 com 180 dias
  assert.equal(!late.ok && late.expired, true);
  assert.match(!late.ok ? late.message : "", /prazo da sua mentoria chegou ao fim/);
  // ana já tem 2 reservas; o plano tem 3 no total.
  assert.equal((await book("ana@t.test", "2026-12-14T12:00:00.000Z")).ok, true);
  const over = await book("ana@t.test", "2026-12-21T12:00:00.000Z");
  assert.match(!over.ok ? over.message : "", /3 de 3 chamadas/);
});

test("limite mensal do plano", async () => {
  assert.equal((await book("mes@t.test", "2026-12-03T13:10:00.000Z")).ok, true);
  const second = await book("mes@t.test", "2026-12-10T12:00:00.000Z");
  assert.equal(!second.ok && second.message, MSG.month);
});

test("lista de mentores respeita janelas elegíveis", async () => {
  assert.deepEqual((await listMentors("ana@t.test")).map((m) => m.full_name), ["Mentor Teste"]);
});

test("equipe: só o dono da chamada (ou admin) mexe; reagendar exige futuro e respeita conflito", async () => {
  const { setStatus, reschedule, saveDates } = await import("../src/lib/mentorias/equipe");
  const OTHER = "22222222-2222-4222-8222-222222222222";
  const [b] = await q(`select id from public.bookings where mentee_email = 'ana@t.test' and status = 'confirmada' order by starts_at limit 1`) as { id: string }[];
  assert.deepEqual(await setStatus({ id: OTHER, isAdmin: false }, b!.id, "cancelada"), { ok: false, error: "Chamada não encontrada." });
  assert.deepEqual(await reschedule({ id: MENTOR, isAdmin: false }, b!.id, "2020-01-01T12:00:00Z"), { ok: false, error: "Escolha um horário no futuro." });
  const [other] = await q(`select starts_at::text from public.bookings where mentee_email = 'mes@t.test' limit 1`) as { starts_at: string }[];
  const clash = await reschedule({ id: MENTOR, isAdmin: false }, b!.id, new Date(other!.starts_at).toISOString());
  assert.equal(!clash.ok && clash.error, "Esse horário conflita com outra chamada do mentor.");
  assert.equal((await setStatus({ id: MENTOR, isAdmin: false }, b!.id, "concluida")).ok, true);
  const past = await saveDates(MENTOR, [{ date: "2020-01-01", start_time: "09:00", end_time: "10:00", required_call_number: null }]);
  assert.equal(past.ok, false);
});

test("plano encerrado (validade ou todas as chamadas) não recebe horários", async () => {
  const { menteeStanding } = await import("../src/lib/mentorias/service");
  const caio = (await getAvailability(MENTOR, "caio@t.test", NOW))!;
  assert.equal(caio.status, "ended");
  assert.equal(caio.days.length, 0);
  assert.equal((await menteeStanding("caio@t.test", NOW))!.ended?.reason, "duration");
  // ana já tem as 3 chamadas do plano (uma realizada, duas marcadas): acabou.
  assert.equal((await getAvailability(MENTOR, "ana@t.test", NOW))!.status, "ended");
  assert.equal((await menteeStanding("ana@t.test", NOW))!.ended?.reason, "calls");
  assert.equal((await menteeStanding("bia@t.test", NOW))!.ended, null);
});
