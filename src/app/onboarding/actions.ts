"use server";

import { z } from "zod";
import { asUser, sys } from "@/lib/db/client";
import { requireUser } from "@/lib/auth/session";
import { diagnosisSchema, draftSchema, weeklyMinutes } from "@/lib/diagnosis/schema";
import { getSetting, semanaPadrao } from "@/lib/settings";
import { regenerateProtocol, describeDiagnosis } from "@/lib/protocol/service";
import { notify } from "@/lib/notifications";
import { rateLimit } from "@/lib/auth/rate-limit";

export async function saveOnboardingDraft(step: number, answers: Record<string, unknown>) {
  const user = await requireUser();
  if (!user.isStudent) return { ok: false as const };
  const s = z.number().int().min(0).max(30).safeParse(step);
  const a = draftSchema.safeParse(answers);
  if (!s.success || !a.success) return { ok: false as const };
  await asUser(user.id, (tx) =>
    tx.q(
      `insert into onboarding_responses (student_id, current_step, answers, updated_at)
       values ($1, $2, $3, now())
       on conflict (student_id) do update set current_step = excluded.current_step, answers = excluded.answers, updated_at = now()
       where onboarding_responses.completed_at is null`,
      [user.id, s.data, JSON.stringify(a.data)],
    ),
  );
  return { ok: true as const };
}

export type CompleteResult =
  | { ok: true; pending: boolean; steps: { key: string; label: string; detail: string }[]; warnings: string[]; diagnosis: ReturnType<typeof describeDiagnosis>; firstDays: { day: string; items: { start: number; duration: number; kind: string; title: string }[] }[] }
  | { ok: false; error: string; path?: string };

export async function completeOnboarding(answers: unknown): Promise<CompleteResult> {
  const user = await requireUser();
  if (!user.isStudent) return { ok: false, error: "Somente mentorados realizam o diagnóstico." };
  if (!(await rateLimit(`onboarding:${user.id}`, 10, 3600))) return { ok: false, error: "Muitas tentativas seguidas. Aguarde alguns minutos." };

  // Disponibilidade não é mais perguntada: usa o padrão pelo período produtivo.
  const raw = (answers && typeof answers === "object" ? answers : {}) as Record<string, unknown>;
  const rotina = await getSetting("rotina"); // Personalização › Rotina padrão
  // Tempo por dia vem da resposta (Personalização › Rotina padrão define as opções); dias e horários, do padrão.
  const daily = typeof raw.dailyMinutes === "number" && rotina.opcoesMinutos.includes(raw.dailyMinutes) ? raw.dailyMinutes : rotina.minutosPorDia;
  const parsed = diagnosisSchema.safeParse({ ...raw, dailyMinutes: daily, week: semanaPadrao(rotina, typeof raw.period === "string" ? raw.period : null, daily) });
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    return { ok: false, error: issue.message, path: String(issue.path[0] ?? "") };
  }
  const d = parsed.data;
  const weekly = weeklyMinutes(d.week, d.dailyMinutes);

  try {
    const res = await asUser(user.id, async (tx) => {
      // Serializa conclusões do mesmo aluno (clique duplo / duas abas) e não refaz se já concluiu.
      await tx.q(`select pg_advisory_xact_lock(hashtext($1))`, [`onboarding:${user.id}`]);
      const [done] = await tx.q<{ completed_at: Date | null }>(`select completed_at from onboarding_responses where student_id = $1`, [user.id]);
      if (done?.completed_at) throw new Error("ALREADY_COMPLETED");
      const [{ next }] = (await tx.q<{ next: number }>(
        `select coalesce(max(version), 0) + 1 as next from student_diagnostics where student_id = $1`, [user.id],
      )) as [{ next: number }];

      await tx.q(
        `insert into student_diagnostics (student_id, version, track, experience_level, difficulties, priority_difficulty,
           daily_minutes, weekly_minutes, productive_period, budget_available, budget_monthly, structure, tools, results,
           main_goal, goals, context, notes)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
        [user.id, next, d.track, d.experience, d.difficulties, d.priorityDifficulty, d.dailyMinutes, weekly, d.period,
         d.budgetAvailable, d.budgetMonthly, d.structure, d.tools, JSON.stringify(d.results),
         d.mainGoal,
         JSON.stringify({ ...d.goals, custom: d.customGoal || null }), JSON.stringify(d.context), d.notes || null],
      );

      await tx.q(`delete from student_availability where student_id = $1`, [user.id]);
      for (let i = 0; i < 7; i++) {
        const w = d.week[i]!;
        if (w.enabled) {
          await tx.q(`insert into student_availability (student_id, weekday, start_minute, end_minute) values ($1, $2, $3, $4)`, [user.id, i, w.start, w.end]);
        }
      }

      // Trajetória(s) e fase inicial.
      const slugs = d.track === "both" ? ["direct", "organic"] : d.track === "organic" ? ["organic"] : ["direct"];
      for (const slug of d.track === "undecided" ? [] : slugs) {
        await tx.q(
          `insert into student_tracks (student_id, track_id, current_phase_id)
           select $1, t.id, (select p.id from learning_phases p where p.track_id = t.id and p.active order by p.sort limit 1)
             from learning_tracks t where t.slug = $2
           on conflict (student_id, track_id) do nothing`,
          [user.id, slug],
        );
      }

      // Autoavaliação inicial — origem marcada, nunca confundida com avaliação objetiva.
      const skills = await tx.q<{ id: string; slug: string }>(`select id, slug from skills`);
      for (const s of skills) {
        const score = d.selfAssessment[s.slug];
        if (typeof score === "number") {
          await tx.q(`insert into skill_assessments (student_id, skill_id, source, score, assessed_by) values ($1, $2, 'self_initial', $3, $1)`, [user.id, s.id, score]);
        }
      }

      const report = await regenerateProtocol(tx, user.id, user.id, user.timezone, "Diagnóstico inicial");
      if (!report) throw new Error("Diagnóstico não encontrado após gravação.");

      await tx.q(`update onboarding_responses set completed_at = now(), current_step = 14 where student_id = $1`, [user.id]);
      await tx.q(`update profiles set onboarding_completed_at = coalesce(onboarding_completed_at, now()), updated_at = now() where id = $1`, [user.id]);
      await tx.q(`insert into audit_logs (actor_id, action, entity, entity_id, data) values ($1::uuid, 'diagnosis.completed', 'student_diagnostics', $1::text, $2)`, [user.id, JSON.stringify({ version: next, protocolVersion: report.version })]);

      const byDay = new Map<string, { start: number; duration: number; kind: string; title: string }[]>();
      for (const b of report.plan.blocks) {
        if (!byDay.has(b.day)) byDay.set(b.day, []);
        byDay.get(b.day)!.push({ start: b.start, duration: b.duration, kind: b.kind, title: b.title });
      }
      return {
        ok: true as const,
        pending: user.approval !== "approved" && !user.isStaff,
        steps: report.steps,
        warnings: report.plan.summary.warnings,
        diagnosis: describeDiagnosis({
          track: d.track, experience_level: d.experience, difficulties: d.difficulties,
          priority_difficulty: d.priorityDifficulty, main_goal: d.mainGoal, daily_minutes: d.dailyMinutes, weekly_minutes: weekly,
        }),
        firstDays: [...byDay.entries()].slice(0, 3).map(([day, items]) => ({ day, items })),
      };
    });
    // Cadastro aberto: avisa a equipe que tem trajetória pronta esperando aprovação.
    if (res.pending) {
      await sys((tx) => tx.q(
        `insert into notifications (user_id, category, title, body, link, dedupe_key)
         select distinct r.user_id, 'system', 'Novo mentorado aguardando aprovação', $2, $3, 'approval:' || $1 || ':' || r.user_id
           from user_roles r where r.role in ('superadmin', 'mentor')
         on conflict (dedupe_key) do nothing`,
        [user.id, `${user.fullName} terminou o diagnóstico e espera a aprovação para começar.`, `/admin/mentorados/${user.id}`])).catch(() => undefined);
    }
    return res;
  } catch (err) {
    if ((err as Error).message === "ALREADY_COMPLETED") return { ok: false, error: "Seu diagnóstico já foi concluído. Abra seu protocolo pela visão geral." };
    console.error("[onboarding] falha ao concluir", err);
    return { ok: false, error: "Não foi possível gerar seu protocolo agora. Suas respostas continuam salvas — tente novamente." };
  }
}

export async function requestAdjustment(message: string) {
  const user = await requireUser();
  const text = z.string().trim().min(5, "Descreva o ajuste.").max(1500).safeParse(message);
  if (!text.success) return { ok: false as const, error: text.error.issues[0]!.message };
  await asUser(user.id, async (tx) => {
    const mentors = await tx.q<{ mentor_id: string }>(`select mentor_id from mentor_assignments where student_id = $1 and active`, [user.id]);
    for (const m of mentors) {
      await notify(tx, {
        userId: m.mentor_id,
        category: "schedule",
        title: `${user.fullName} pediu ajuste no protocolo`,
        body: text.data,
        link: `/admin/mentorados/${user.id}`,
      });
    }
    await tx.q(
      `insert into tasks (student_id, title, description, kind, origin, priority, created_by)
       values ($1, 'Ajuste solicitado no protocolo', $2, 'operational', 'system', 'medium', $1)`,
      [user.id, text.data],
    );
    await tx.q(`insert into audit_logs (actor_id, action, entity, entity_id, data) values ($1::uuid, 'protocol.adjust_requested', 'profiles', $1::text, $2)`, [user.id, JSON.stringify({ message: text.data, mentorsNotified: mentors.length })]);
  });
  return { ok: true as const };
}
