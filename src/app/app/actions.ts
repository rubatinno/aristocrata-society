"use server";

import { supabasePasswordOk } from "@/lib/auth/supabase-password";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { asUser } from "@/lib/db/client";
import { requireStudent, requireUser, currentSessionHash } from "@/lib/auth/session";
import { buildPlannerInput, regenerateProtocol } from "@/lib/protocol/service";
import { generatePlan } from "@/lib/engine/planner";
import { hashPassword, verifyPassword } from "@/lib/auth/crypto";
import { sys } from "@/lib/db/client";
import { localDate, localMinuteOfDay } from "@/lib/utils";
import { SKIP_REASONS } from "@/lib/student/constants";

const uuid = z.string().uuid();



export async function setBlockStatus(blockId: string, status: "done" | "in_progress" | "planned" | "skipped", reason?: keyof typeof SKIP_REASONS, note?: string) {
  const user = await requireStudent();
  const id = uuid.parse(blockId);
  const st = z.enum(["done", "in_progress", "planned", "skipped"]).parse(status);
  if (st === "skipped" && (!reason || !(reason in SKIP_REASONS))) return { ok: false as const, error: "Informe o motivo." };

  const result = await asUser(user.id, async (tx) => {
    const [b] = await tx.q<{ id: string; lesson_id: string | null; status: string; kind: string; duration_minutes: number }>(
      `update schedule_blocks set status = $2, updated_at = now(),
              completed_at = case when $2 = 'done' then now() else null end,
              skip_reason = case when $2 = 'skipped' then $3 else null end
        where id = $1 and student_id = $4
        returning id, lesson_id, status, kind, duration_minutes`,
      [id, st, st === "skipped" ? `${SKIP_REASONS[reason!]}${note ? ` — ${note.slice(0, 300)}` : ""}` : null, user.id],
    );
    if (!b) return null;

    // Progresso da aula: soma dos blocos concluídos dessa aula vs. duração oficial.
    if (b.lesson_id) {
      const [agg] = await tx.q<{ done_min: number; duration: number }>(
        `select coalesce(sum(sb.duration_minutes) filter (where sb.status = 'done'), 0)::int as done_min, l.duration_minutes as duration
           from university_lessons l left join schedule_blocks sb on sb.lesson_id = l.id and sb.student_id = $2
          where l.id = $1 group by l.duration_minutes`,
        [b.lesson_id, user.id],
      );
      if (agg) {
        const pct = Math.min(100, Math.round((agg.done_min / agg.duration) * 100));
        if (pct > 0) {
          await tx.q(
            `insert into lesson_progress (student_id, lesson_id, status, percent, completed_at, seconds_studied, source, updated_at)
             values ($1, $2, $3, $4, case when $3 = 'completed' then now() end, $5, 'protocol', now())
             on conflict (student_id, lesson_id) do update set
               status = case when lesson_progress.status = 'completed' and lesson_progress.source = 'university' then lesson_progress.status else excluded.status end,
               percent = greatest(case when lesson_progress.source = 'university' then lesson_progress.percent else 0 end, excluded.percent),
               completed_at = coalesce(lesson_progress.completed_at, excluded.completed_at),
               seconds_studied = excluded.seconds_studied, updated_at = now()`,
            [user.id, b.lesson_id, pct >= 100 ? "completed" : "started", pct, agg.done_min * 60],
          );
        } else {
          await tx.q(`delete from lesson_progress where student_id = $1 and lesson_id = $2 and source = 'protocol'`, [user.id, b.lesson_id]);
        }
      }
    }
    return b;
  });
  if (!result) return { ok: false as const, error: "Bloco não encontrado." };
  revalidatePath("/app", "layout");
  return { ok: true as const };
}

export async function rescheduleBlock(blockId: string, day: string, startMinute: number, duration: number) {
  const user = await requireStudent();
  const p = z.object({
    id: uuid,
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    start: z.number().int().min(0).max(1435),
    duration: z.number().int().min(5).max(720),
  }).refine((v) => v.start + v.duration <= 1440, "O bloco precisa terminar no mesmo dia.").safeParse({ id: blockId, day, start: startMinute, duration });
  if (!p.success) return { ok: false as const, error: p.error.issues[0]!.message };

  return asUser(user.id, async (tx) => {
    const conflicts = await tx.q<{ title: string }>(
      `select title from schedule_blocks
        where student_id = $1 and day = $2::date and id <> $3 and status <> 'skipped'
          and start_minute < $4 + $5 and start_minute + duration_minutes > $4`,
      [user.id, p.data.day, p.data.id, p.data.start, p.data.duration],
    );
    if (conflicts.length) return { ok: false as const, error: `Conflita com “${conflicts[0]!.title}”.` };
    const rows = await tx.q(
      `update schedule_blocks set day = $2::date, start_minute = $3, duration_minutes = $4, origin = 'student',
              status = case when status = 'skipped' then 'planned' else status end, updated_at = now()
        where id = $1 and student_id = $5 and not locked returning id`,
      [p.data.id, p.data.day, p.data.start, p.data.duration, user.id],
    );
    if (!rows.length) return { ok: false as const, error: "Este bloco está travado pelo mentor." };
    revalidatePath("/app", "layout");
    return { ok: true as const };
  });
}

/** Prévia: calcula o novo plano sem gravar nada. */
export async function previewReorganize() {
  const user = await requireStudent();
  return asUser(user.id, async (tx) => {
    const built = await buildPlannerInput(tx, user.id, user.timezone);
    if (!built) return { ok: false as const, error: "Diagnóstico não encontrado." };
    const plan = generatePlan(built.input);
    const current = await tx.q<{ n: number; minutes: number }>(
      `select count(*)::int as n, coalesce(sum(duration_minutes), 0)::int as minutes from schedule_blocks
        where student_id = $1 and day >= $2::date and status in ('planned','rescheduled') and not locked and origin in ('system','ai')`,
      [user.id, built.input.startDay],
    );
    const overdue = await tx.q<{ n: number }>(
      `select count(*)::int as n from schedule_blocks where student_id = $1 and day < $2::date and status = 'planned'`,
      [user.id, built.input.startDay],
    );
    return {
      ok: true as const,
      replaced: current[0] ?? { n: 0, minutes: 0 },
      overdue: overdue[0]?.n ?? 0,
      next: { n: plan.blocks.length, minutes: plan.summary.plannedMinutes, lessons: plan.summary.lessonsScheduled },
      preserved: built.input.locked.length,
      warnings: plan.summary.warnings,
      sample: plan.blocks.slice(0, 6).map((b) => ({ day: b.day, start: b.start, duration: b.duration, title: b.title, kind: b.kind })),
    };
  });
}

export async function applyReorganize() {
  const user = await requireStudent();
  const today = localDate(user.timezone);
  await asUser(user.id, async (tx) => {
    // Blocos passados não feitos ficam registrados como "reagendados" — histórico preservado, sem acumular.
    await tx.q(
      `update schedule_blocks set status = 'rescheduled', skip_reason = coalesce(skip_reason, 'Reorganização da semana'), updated_at = now()
        where student_id = $1 and day < $2::date and status = 'planned'`,
      [user.id, today],
    );
    await regenerateProtocol(tx, user.id, user.id, user.timezone, "Reorganização solicitada pelo mentorado");
  });
  revalidatePath("/app", "layout");
  return { ok: true as const };
}

/* ------------------------------------------------------------- tarefas */
const taskInput = z.object({
  title: z.string().trim().min(1, "Dê um título à tarefa.").max(200),
  description: z.string().max(4000).optional().default(""),
  priority: z.enum(["low", "medium", "high", "urgent"]),
  dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).optional(),
  estimated: z.number().int().min(5).max(720).nullable().optional(),
  kind: z.enum(["personal", "operational"]),
});

export async function createTask(input: z.input<typeof taskInput>) {
  const user = await requireStudent();
  const p = taskInput.safeParse(input);
  if (!p.success) return { ok: false as const, error: p.error.issues[0]!.message };
  await asUser(user.id, (tx) =>
    tx.q(
      `insert into tasks (student_id, title, description, priority, due_on, estimated_minutes, kind, origin, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, 'student', $1)`,
      [user.id, p.data.title, p.data.description || null, p.data.priority, p.data.dueOn || null, p.data.estimated ?? null, p.data.kind],
    ),
  );
  revalidatePath("/app", "layout");
  return { ok: true as const };
}

export async function updateTaskStatus(taskId: string, status: "pending" | "in_progress" | "awaiting_review" | "done" | "cancelled") {
  const user = await requireStudent();
  const id = uuid.parse(taskId);
  const st = z.enum(["pending", "in_progress", "awaiting_review", "done", "cancelled"]).parse(status);
  try {
    const rows = await asUser(user.id, async (tx) => {
      const [before] = await tx.q<{ status: string }>(`select status from tasks where id = $1`, [id]);
      const r = await tx.q(
        `update tasks set status = $2, completed_at = case when $2 = 'done' then now() else null end, updated_at = now()
          where id = $1 and student_id = $3 and deleted_at is null returning id`,
        [id, st, user.id],
      );
      if (r.length) await tx.q(`insert into task_history (task_id, actor_id, change) values ($1, $2, $3)`, [id, user.id, JSON.stringify({ status: [before?.status, st] })]);
      return r;
    });
    if (!rows.length) return { ok: false as const, error: "Tarefa não encontrada." };
  } catch {
    return { ok: false as const, error: "Tarefas obrigatórias do mentor não podem ser canceladas." };
  }
  revalidatePath("/app", "layout");
  return { ok: true as const };
}

export async function deleteTask(taskId: string) {
  const user = await requireStudent();
  const id = uuid.parse(taskId);
  try {
    const rows = await asUser(user.id, (tx) =>
      tx.q(`update tasks set deleted_at = now(), updated_at = now() where id = $1 and student_id = $2 and deleted_at is null returning id`, [id, user.id]),
    );
    if (!rows.length) return { ok: false as const, error: "Tarefa não encontrada." };
  } catch {
    return { ok: false as const, error: "Tarefas obrigatórias do mentor não podem ser excluídas." };
  }
  revalidatePath("/app", "layout");
  return { ok: true as const };
}

/* ------------------------------------------------------------- aulas */
export async function markLesson(lessonId: string, completed: boolean) {
  const user = await requireStudent();
  const id = uuid.parse(lessonId);
  await asUser(user.id, (tx) =>
    completed
      ? tx.q(
          `insert into lesson_progress (student_id, lesson_id, status, percent, completed_at, source)
           values ($1, $2, 'completed', 100, now(), 'protocol')
           on conflict (student_id, lesson_id) do update set status = 'completed', percent = 100, completed_at = coalesce(lesson_progress.completed_at, now()), updated_at = now()`,
          [user.id, id],
        )
      : tx.q(`delete from lesson_progress where student_id = $1 and lesson_id = $2 and source = 'protocol'`, [user.id, id]),
  );
  revalidatePath("/app", "layout");
  return { ok: true as const };
}

/* ------------------------------------------------------------- perfil */
export async function updateProfile(input: { fullName: string; timezone: string }) {
  const user = await requireUser();
  const p = z.object({
    fullName: z.string().trim().min(2).max(120),
    timezone: z.string().refine((tz) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, "Fuso horário inválido."),
  }).safeParse(input);
  if (!p.success) return { ok: false as const, error: p.error.issues[0]!.message };
  await asUser(user.id, (tx) => tx.q(`update profiles set full_name = $2, timezone = $3, updated_at = now() where id = $1`, [user.id, p.data.fullName, p.data.timezone]));
  revalidatePath("/", "layout");
  return { ok: true as const };
}

/** Foto do perfil: chega já cortada e reduzida pelo navegador (JPEG/PNG/WebP 256 px, até ~200 KB). `null` remove. */
export async function updateAvatar(dataUrl: string | null) {
  const user = await requireUser();
  if (dataUrl !== null) {
    const ok = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl) && dataUrl.length <= 280_000;
    if (!ok) return { ok: false as const, error: "Imagem inválida ou grande demais." };
  }
  await asUser(user.id, (tx) => tx.q(`update profiles set avatar_url = $2, updated_at = now() where id = $1`, [user.id, dataUrl]));
  revalidatePath("/", "layout");
  return { ok: true as const };
}

export async function changePassword(input: { current: string; next: string }) {
  const user = await requireUser();
  const p = z.object({
    current: z.string().min(1),
    next: z.string().min(10, "A nova senha precisa de pelo menos 10 caracteres.").max(200).refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), "Use letras e números."),
  }).safeParse(input);
  if (!p.success) return { ok: false as const, error: p.error.issues[0]!.message };
  const [row] = await sys((tx) => tx.q<{ password_hash: string | null }>(`select password_hash from profiles where id = $1`, [user.id]));
  // Quem veio do agendamento ainda não tem senha própria: confere a atual no Supabase Auth.
  const ok = row?.password_hash ? await verifyPassword(p.data.current, row.password_hash) : await supabasePasswordOk(user.email, p.data.current);
  if (!ok) return { ok: false as const, error: "Senha atual incorreta." };
  const hash = await hashPassword(p.data.next);
  const currentSessionId = await currentSessionHash();
  await sys(async (tx) => {
    await tx.q(`update profiles set password_hash = $2, updated_at = now() where id = $1`, [user.id, hash]);
    // Encerra as outras sessões (mantém a atual).
    await tx.q(`update sessions set revoked_at = now() where user_id = $1 and revoked_at is null and id <> $2`, [user.id, currentSessionId ?? ""]);
    await tx.q(`insert into audit_logs (actor_id, action, entity, entity_id) values ($1::uuid, 'auth.password_changed', 'profiles', $1::text)`, [user.id]);
  });
  return { ok: true as const };
}


export async function currentClock() {
  const user = await requireUser();
  return { today: localDate(user.timezone), minute: localMinuteOfDay(user.timezone) };
}
