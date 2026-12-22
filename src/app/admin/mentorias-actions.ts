"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireStaff } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { audit } from "@/lib/audit";
import * as eq from "@/lib/mentorias/equipe";

type R = { ok: true } | { ok: false; error: string };
const uuid = z.string().uuid();
const hhmm = z.string().regex(/^\d{2}:\d{2}$/);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

async function actor() {
  const s = await requireStaff();
  return { staff: s, actor: { id: s.id, isAdmin: s.isAdmin } };
}
const log = (actorId: string, action: string, id: string | null, data: object = {}) =>
  asUser(actorId, (tx) => audit(tx, actorId, action, "scheduler_booking", id, data)).catch(() => undefined);

export async function setBookingStatus(id: string, status: eq.BookingStatus): Promise<R> {
  const { actor: a } = await actor();
  const p = z.object({ id: uuid, status: z.enum(["confirmada", "concluida", "cancelada", "no_show"]) }).safeParse({ id, status });
  if (!p.success) return { ok: false, error: "Dados inválidos." };
  const r = await eq.setStatus(a, p.data.id, p.data.status);
  if (r.ok) { await log(a.id, `meeting.${p.data.status}`, p.data.id); revalidatePath("/admin", "layout"); }
  return r;
}

export async function rescheduleBooking(id: string, startsAtIso: string, mentorId?: string): Promise<R> {
  const { actor: a } = await actor();
  const p = z.object({ id: uuid, startsAt: z.string().datetime({ offset: true }), mentorId: uuid.optional() }).safeParse({ id, startsAt: startsAtIso, mentorId: mentorId || undefined });
  if (!p.success) return { ok: false, error: "Data inválida." };
  const r = await eq.reschedule(a, p.data.id, p.data.startsAt, p.data.mentorId);
  if (r.ok) { await log(a.id, "meeting.rescheduled", p.data.id, { startsAt: p.data.startsAt, mentorId: p.data.mentorId }); revalidatePath("/admin", "layout"); }
  return r;
}

export async function createManualBooking(input: { mentorId: string; menteeEmail: string; startsAt: string; status: "confirmada" | "concluida"; notes: string; durationMinutes?: number }): Promise<R> {
  const { actor: a } = await actor();
  const p = z.object({ mentorId: uuid, menteeEmail: z.string().email(), startsAt: z.string().datetime({ offset: true }), status: z.enum(["confirmada", "concluida"]), notes: z.string().max(1500), durationMinutes: z.number().int().min(5).max(600).optional() }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]!.message };
  const r = await eq.manualBooking(a, { ...p.data, startsAtIso: p.data.startsAt });
  if (r.ok) { await log(a.id, "meeting.manual", null, { mentorId: p.data.mentorId, email: p.data.menteeEmail }); revalidatePath("/admin", "layout"); }
  return r;
}

/** Mentor edita a própria agenda; admin edita a de qualquer mentor. */
async function mentorTarget(mentorId: string) {
  const { staff } = await actor();
  if (mentorId !== staff.id && !staff.isAdmin) throw new Error("FORBIDDEN");
  return staff;
}

const settingsSchema = z.object({
  session_duration_minutes: z.number().int().min(15).max(240),
  buffer_minutes: z.number().int().min(0).max(120),
  booking_window_days: z.number().int().min(1).max(365),
  min_notice_hours: z.number().min(0).max(168),
  meeting_location: z.string().trim().max(120).nullable(),
  headline: z.string().trim().max(160).nullable(),
});

export async function saveMentorSettings(mentorId: string, input: z.infer<typeof settingsSchema>): Promise<R> {
  const staff = await mentorTarget(mentorId);
  const p = settingsSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]!.message };
  await eq.saveSettings(mentorId, p.data);
  await log(staff.id, "availability.settings", mentorId);
  revalidatePath("/admin/disponibilidade");
  return { ok: true };
}

const windowOk = (w: { start_time: string; end_time: string }) => w.end_time > w.start_time;

export async function saveWeeklyAvailability(mentorId: string, recurring: boolean, rules: eq.WeeklyRule[]): Promise<R> {
  const staff = await mentorTarget(mentorId);
  const p = z.array(z.object({ weekday: z.number().int().min(0).max(6), start_time: hhmm, end_time: hhmm })).max(100).safeParse(rules);
  if (!p.success) return { ok: false, error: "Horário inválido." };
  if (!p.data.every(windowOk)) return { ok: false, error: "Em cada janela, o fim precisa ser depois do início." };
  await eq.saveWeekly(mentorId, recurring, p.data);
  await log(staff.id, "availability.weekly", mentorId, { recurring, windows: p.data.length });
  revalidatePath("/admin/disponibilidade");
  return { ok: true };
}

export async function saveDateAvailability(mentorId: string, dates: eq.DateRule[]): Promise<R> {
  const staff = await mentorTarget(mentorId);
  const p = z.array(z.object({ date: day, start_time: hhmm, end_time: hhmm, required_call_number: z.number().int().min(1).max(100).nullable() })).max(300).safeParse(dates);
  if (!p.success) return { ok: false, error: "Data ou horário inválido." };
  if (!p.data.every(windowOk)) return { ok: false, error: "Em cada janela, o fim precisa ser depois do início." };
  const r = await eq.saveDates(mentorId, p.data);
  if (r.ok) { await log(staff.id, "availability.dates", mentorId, { windows: p.data.length }); revalidatePath("/admin/disponibilidade"); }
  return r;
}

const nullablePositive = z.number().int().min(1).max(10_000).nullable();

export async function savePlanAction(input: { id?: string; name: string; calls_per_week: number | null; calls_per_month: number | null; total_calls: number | null; duration_days: number | null }): Promise<R> {
  const admin = await requireAdmin();
  const p = z.object({ id: uuid.optional(), name: z.string().trim().min(2).max(120), calls_per_week: nullablePositive, calls_per_month: nullablePositive, total_calls: nullablePositive, duration_days: nullablePositive }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]!.message };
  await eq.savePlan(p.data);
  await asUser(admin.id, (tx) => audit(tx, admin.id, p.data.id ? "plan.updated" : "plan.created", "scheduler_plan", p.data.id ?? null, { name: p.data.name }));
  revalidatePath("/admin/planos");
  return { ok: true };
}

export async function deletePlanAction(id: string): Promise<R> {
  const admin = await requireAdmin();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Plano inválido." };
  const r = await eq.deletePlan(id);
  if (r.ok) { await asUser(admin.id, (tx) => audit(tx, admin.id, "plan.deleted", "scheduler_plan", id)); revalidatePath("/admin/planos"); }
  return r;
}

export async function setMenteePlanAction(email: string, input: { planId: string | null; startsAt: string; totalOverride: number | null; durationOverride: number | null }): Promise<R> {
  const admin = await requireAdmin();
  const p = z.object({ email: z.string().email(), planId: uuid.nullable(), startsAt: day, totalOverride: nullablePositive, durationOverride: nullablePositive }).safeParse({ email, ...input });
  if (!p.success) return { ok: false, error: p.error.issues[0]!.message };
  await eq.setMenteePlan(p.data.email, p.data);
  await asUser(admin.id, (tx) => audit(tx, admin.id, "mentee.plan", "approved_mentees", null, { email: p.data.email, planId: p.data.planId }));
  revalidatePath("/admin/mentorados", "layout");
  return { ok: true };
}

export async function setMenteeCallsAction(email: string, feitas: number, restantes: number): Promise<R> {
  const admin = await requireAdmin();
  const p = z.object({ email: z.string().email(), feitas: z.number().int().min(0).max(500), restantes: z.number().int().min(0).max(500) }).safeParse({ email, feitas, restantes });
  if (!p.success) return { ok: false, error: "Informe números inteiros de 0 a 500." };
  const r = await eq.setMenteeCalls(p.data.email, p.data.feitas, p.data.restantes);
  if (!r.ok) return r;
  await asUser(admin.id, (tx) => audit(tx, admin.id, "mentee.calls", "approved_mentees", null, p.data));
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function setAccessBlockAction(email: string, block: "duration" | "calls" | null, note: string): Promise<R> {
  const admin = await requireAdmin();
  const p = z.object({ email: z.string().email(), block: z.enum(["duration", "calls"]).nullable(), note: z.string().trim().max(400) }).safeParse({ email, block, note });
  if (!p.success) return { ok: false, error: "Dados inválidos." };
  await eq.setAccessBlock(p.data.email, p.data.block, p.data.note || null);
  await asUser(admin.id, (tx) => audit(tx, admin.id, p.data.block ? "mentee.blocked" : "mentee.unblocked", "approved_mentees", null, { email: p.data.email, block: p.data.block }));
  revalidatePath("/admin", "layout");
  revalidatePath("/app", "layout");
  return { ok: true };
}
