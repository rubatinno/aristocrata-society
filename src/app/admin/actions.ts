"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { asUser, isLocal, sys } from "@/lib/db/client";
import { requireAdmin, requireStaff } from "@/lib/auth/session";
import { issueToken, tokenLink } from "@/lib/auth/tokens";
import { sendEmail, layoutEmail } from "@/lib/email";
import { audit } from "@/lib/audit";
import { regenerateProtocol } from "@/lib/protocol/service";
import { notify } from "@/lib/notifications";
import { parseCatalogImport, importCatalog } from "@/lib/university/import";
import { campusToRows, fetchCampusLive, liveConfigured, snapshotPayload } from "@/lib/university/aristocrata";
import { provisionMentee, SchedulerError } from "@/lib/scheduler/client";
import { Regra, reprovar as reprovarNoAgendamento, vincularAoAgendamento } from "@/lib/mentorias/pessoas";
import { isOwner, OWNER_MSG } from "@/lib/mentorias/dono";

const uuid = z.string().uuid();
type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function sendInvite(userId: string, email: string, name: string, actorId: string) {
  const token = await issueToken(userId, "invite", actorId);
  const link = tokenLink("invite", token);
  const res = await sendEmail(
    email,
    "Seu acesso à Aristocrata Society",
    layoutEmail(`Bem-vindo, ${name.split(" ")[0]}.`, "Seu centro de comando de estudo e execução está pronto. Defina sua senha para ativar o acesso — o link vale por 7 dias.", { label: "Ativar meu acesso", href: link }),
  );
  return { link, emailed: res.sent };
}

/* ---------------------------------------------------------------- pessoas */
const personInput = z.object({
  fullName: z.string().trim().min(2, "Informe o nome.").max(120),
  email: z.string().trim().toLowerCase().email("E-mail inválido."),
});

export async function createStudent(input: { fullName: string; email: string; mentorId?: string }): Promise<R<{ link: string; emailed: boolean }>> {
  const admin = await requireAdmin();
  const p = personInput.extend({ mentorId: uuid.optional().or(z.literal("")) }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]!.message };
  try {
    const id = await asUser(admin.id, async (tx) => {
      const [row] = await tx.q<{ id: string }>(
        `insert into profiles (email, full_name, status) values ($1, $2, 'invited') returning id`,
        [p.data.email, p.data.fullName],
      );
      await tx.q(`insert into user_roles (user_id, role, granted_by) values ($1, 'student', $2)`, [row!.id, admin.id]);
      if (p.data.mentorId) await tx.q(`insert into mentor_assignments (mentor_id, student_id) values ($1, $2)`, [p.data.mentorId, row!.id]);
      await audit(tx, admin.id, "student.created", "profiles", row!.id, { email: p.data.email, mentorId: p.data.mentorId || null });
      return row!.id;
    });
    await vincularAoAgendamento(p.data.email).catch((e) => console.error("[cadastro] agendamento:", (e as Error).message));
    const inv = await sendInvite(id, p.data.email, p.data.fullName, admin.id);
    revalidatePath("/admin", "layout");
    return { ok: true, ...inv };
  } catch (err) {
    if (String(err).includes("profiles_email_key")) return { ok: false, error: "Já existe uma pessoa com este e-mail." };
    throw err;
  }
}

export async function createStaff(input: { fullName: string; email: string; roles: string[] }): Promise<R<{ link: string; emailed: boolean }>> {
  const admin = await requireAdmin();
  const p = personInput.extend({ roles: z.array(z.enum(["superadmin", "mentor", "specialist"])).min(1, "Escolha ao menos um papel.") }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]!.message };
  try {
    const id = await asUser(admin.id, async (tx) => {
      const [row] = await tx.q<{ id: string }>(`insert into profiles (email, full_name, status) values ($1, $2, 'invited') returning id`, [p.data.email, p.data.fullName]);
      for (const r of p.data.roles) await tx.q(`insert into user_roles (user_id, role, granted_by) values ($1, $2, $3)`, [row!.id, r, admin.id]);
      await audit(tx, admin.id, "staff.created", "profiles", row!.id, { email: p.data.email, roles: p.data.roles });
      return row!.id;
    });
    await vincularAoAgendamento(p.data.email).catch((e) => console.error("[cadastro] agendamento:", (e as Error).message));
    const inv = await sendInvite(id, p.data.email, p.data.fullName, admin.id);
    revalidatePath("/admin", "layout");
    return { ok: true, ...inv };
  } catch (err) {
    if (String(err).includes("profiles_email_key")) return { ok: false, error: "Já existe uma pessoa com este e-mail." };
    throw err;
  }
}

export async function resendInvite(userId: string): Promise<R<{ link: string; emailed: boolean }>> {
  const admin = await requireAdmin();
  const id = uuid.parse(userId);
  const [p] = await asUser(admin.id, (tx) => tx.q<{ email: string; full_name: string; status: string }>(`select email, full_name, status from profiles where id = $1`, [id]));
  if (!p) return { ok: false, error: "Pessoa não encontrada." };
  if (p.status !== "invited") return { ok: false, error: "Esta conta já foi ativada. Use a recuperação de senha." };
  const inv = await sendInvite(id, p.email, p.full_name, admin.id);
  await asUser(admin.id, (tx) => audit(tx, admin.id, "invite.resent", "profiles", id));
  return { ok: true, ...inv };
}

export async function setSuspended(userId: string, suspended: boolean): Promise<R> {
  const admin = await requireAdmin();
  const id = uuid.parse(userId);
  if (id === admin.id) return { ok: false, error: "Você não pode suspender a própria conta." };
  if (suspended && isOwner({ id })) return { ok: false, error: OWNER_MSG };
  await asUser(admin.id, async (tx) => {
    await tx.q(`update profiles set status = $2, updated_at = now() where id = $1 and status <> 'invited'`, [id, suspended ? "suspended" : "active"]);
    await audit(tx, admin.id, suspended ? "user.suspended" : "user.reactivated", "profiles", id);
  });
  if (suspended) await sys((tx) => tx.q(`update sessions set revoked_at = now() where user_id = $1 and revoked_at is null`, [id]));
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function assignMentor(studentId: string, mentorId: string): Promise<R> {
  const admin = await requireAdmin();
  const s = uuid.parse(studentId);
  const m = uuid.parse(mentorId);
  await asUser(admin.id, async (tx) => {
    await tx.q(`update mentor_assignments set active = false where student_id = $1 and kind = 'primary' and mentor_id <> $2`, [s, m]);
    await tx.q(
      `insert into mentor_assignments (mentor_id, student_id, kind) values ($1, $2, 'primary')
       on conflict (mentor_id, student_id) do update set active = true`,
      [m, s],
    );
    await audit(tx, admin.id, "mentor.assigned", "profiles", s, { mentorId: m });
  });
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/* ---------------------------------------------------------------- acompanhamento */
export async function staffRegenerate(studentId: string): Promise<R> {
  const staff = await requireStaff();
  const s = uuid.parse(studentId);
  const res = await asUser(staff.id, async (tx) => {
    const [p] = await tx.q<{ timezone: string }>(`select timezone from profiles where id = $1`, [s]);
    if (!p) return null;
    const r = await regenerateProtocol(tx, s, staff.id, p.timezone, `Regerado por ${staff.fullName}`);
    if (r) {
      await notify(tx, { userId: s, category: "schedule", title: "Seu cronograma foi atualizado", body: `${staff.fullName} reorganizou sua semana.`, link: "/app/rotina" });
      await audit(tx, staff.id, "protocol.regenerated", "profiles", s, { version: r.version });
    }
    return r;
  });
  if (!res) return { ok: false, error: "Sem acesso ou sem diagnóstico." };
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/**
 * Aprovação de cadastro aberto (mentor ou admin). Aprovar: libera a área, entra no
 * agendamento (approved_mentees), vira mentor principal se for um mentor aprovando
 * e ainda não houver um, e a rotina é refeita a partir de hoje. Recusar: fica bloqueado.
 */
export async function decideApproval(studentId: string, approve: boolean): Promise<R> {
  const staff = await requireStaff();
  const s = uuid.parse(studentId);
  if (!approve) {
    const [alvo] = await sys((tx) => tx.q<{ email: string }>(`select email from profiles where id = $1 and deleted_at is null`, [s]));
    if (!alvo) return { ok: false, error: "Mentorado não encontrado." };
    // Regras do agendamento: mentor recusa cadastro novo; tirar o acesso de quem já entrou é com admin (e bloqueia o login).
    try {
      await reprovarNoAgendamento(staff, alvo.email);
    } catch (e) {
      if (e instanceof Regra) return { ok: false, error: e.message };
      throw e;
    }
    await asUser(staff.id, (tx) => audit(tx, staff.id, "student.rejected", "profiles", s, {})).catch(() => undefined);
    revalidatePath("/admin", "layout");
    return { ok: true };
  }
  const res = await sys(async (tx) => {
    const [p] = await tx.q<{ email: string; full_name: string; phone: string | null; timezone: string; approval: string; onboarding_completed_at: Date | null }>(
      `select email, full_name, phone, timezone, approval, onboarding_completed_at from profiles where id = $1 and deleted_at is null`, [s]);
    if (!p) return "Mentorado não encontrado.";
    if (p.approval === (approve ? "approved" : "rejected")) return null;
    await tx.q(`update profiles set approval = $2, approved_at = now(), approved_by = $3, updated_at = now() where id = $1`, [s, approve ? "approved" : "rejected", staff.id]);
    if (approve) {
      const isMentor = staff.roles.includes("mentor");
      const [hasMentor] = await tx.q(`select 1 from mentor_assignments where student_id = $1 and active and kind = 'primary'`, [s]);
      if (isMentor && !hasMentor) {
        await tx.q(`insert into mentor_assignments (mentor_id, student_id, kind) values ($1, $2, 'primary') on conflict (mentor_id, student_id) do update set active = true`, [staff.id, s]);
      }
      if (p.onboarding_completed_at) await regenerateProtocol(tx, s, staff.id, p.timezone, `Acesso aprovado por ${staff.fullName}`);
      await tx.q(`insert into notifications (user_id, category, title, body, link) values ($1, 'system', $2, $3, '/app')`,
        [s, "Seu acesso foi liberado", `${staff.fullName} aprovou você na mentoria. Sua trajetória, suas aulas e o agendamento já estão disponíveis.`]);
    }
    await audit(tx, staff.id, approve ? "student.approved" : "student.rejected", "profiles", s, {});
    return { email: p.email, fullName: p.full_name, phone: p.phone };
  });
  if (typeof res === "string") return { ok: false, error: res };
  // Libera também no agendamento (mesmo e-mail), para ele já ver os horários dos mentores.
  if (approve && res) await provisionMentee({ email: res.email, fullName: res.fullName, phone: res.phone ?? undefined }).catch((e) => console.error("[aprovação] agendamento:", (e as Error).message));
  if (approve && res) await vincularAoAgendamento(res.email).catch((e) => console.error("[aprovação] agendamento:", (e as Error).message));
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/**
 * Pede o diagnóstico de novo: o mentorado volta para o questionário no próximo acesso.
 * O diagnóstico anterior e o histórico ficam; a resposta nova vira a versão seguinte e refaz a rotina.
 */
export async function resetDiagnosis(studentId: string): Promise<R> {
  const admin = await requireAdmin();
  const s = uuid.parse(studentId);
  const ok = await asUser(admin.id, async (tx) => {
    const [p] = await tx.q<{ id: string }>(`update profiles set onboarding_completed_at = null where id = $1 and deleted_at is null returning id`, [s]);
    if (!p) return false;
    await tx.q(`delete from onboarding_responses where student_id = $1`, [s]);
    await audit(tx, admin.id, "diagnosis.reset", "profiles", s, {});
    return true;
  });
  if (!ok) return { ok: false, error: "Mentorado não encontrado." };
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function toggleBlockLock(blockId: string): Promise<R> {
  const staff = await requireStaff();
  const id = uuid.parse(blockId);
  const rows = await asUser(staff.id, async (tx) => {
    const r = await tx.q<{ student_id: string; locked: boolean }>(
      `update schedule_blocks set locked = not locked, origin = case when not locked then 'mentor' else origin end, updated_at = now()
        where id = $1 returning student_id, locked`,
      [id],
    );
    if (r[0]) await audit(tx, staff.id, r[0].locked ? "block.locked" : "block.unlocked", "schedule_blocks", id);
    return r;
  });
  if (!rows.length) return { ok: false, error: "Bloco não encontrado ou sem acesso." };
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function createMentorTask(input: { studentId: string; title: string; description?: string; dueOn?: string; priority: string; mandatory: boolean }): Promise<R> {
  const staff = await requireStaff();
  const p = z.object({
    studentId: uuid,
    title: z.string().trim().min(1, "Dê um título.").max(200),
    description: z.string().max(4000).optional(),
    dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).optional(),
    priority: z.enum(["low", "medium", "high", "urgent"]),
    mandatory: z.boolean(),
  }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]!.message };
  try {
    await asUser(staff.id, async (tx) => {
      const [t] = await tx.q<{ id: string }>(
        `insert into tasks (student_id, title, description, priority, due_on, origin, mandatory, created_by)
         values ($1, $2, $3, $4, $5, 'mentor', $6, $7) returning id`,
        [p.data.studentId, p.data.title, p.data.description || null, p.data.priority, p.data.dueOn || null, p.data.mandatory, staff.id],
      );
      await notify(tx, { userId: p.data.studentId, category: "tasks", title: `Nova tarefa de ${staff.fullName.split(" ")[0]}`, body: p.data.title, link: "/app/tarefas", dedupeKey: `task:${t!.id}` });
      await audit(tx, staff.id, "task.assigned", "tasks", t!.id, { studentId: p.data.studentId, mandatory: p.data.mandatory });
    });
  } catch {
    return { ok: false, error: "Sem acesso a este mentorado." };
  }
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function advancePhase(studentId: string, trackId: string, note: string): Promise<R> {
  const staff = await requireStaff();
  const s = uuid.parse(studentId);
  const t = uuid.parse(trackId);
  const ok = await asUser(staff.id, async (tx) => {
    const [cur] = await tx.q<{ current_phase_id: string | null; sort: number | null }>(
      `select st.current_phase_id, p.sort from student_tracks st left join learning_phases p on p.id = st.current_phase_id
        where st.student_id = $1 and st.track_id = $2`,
      [s, t],
    );
    if (!cur) return false;
    const [next] = await tx.q<{ id: string; name: string }>(
      `select id, name from learning_phases where track_id = $1 and active and sort > $2 order by sort limit 1`,
      [t, cur.sort ?? 0],
    );
    if (!next) return false;
    await tx.q(`update student_tracks set current_phase_id = $3 where student_id = $1 and track_id = $2`, [s, t, next.id]);
    await tx.q(`insert into phase_advancements (student_id, from_phase, to_phase, approved_by, note) values ($1, $2, $3, $4, $5)`, [s, cur.current_phase_id, next.id, staff.id, note.slice(0, 1000) || null]);
    await notify(tx, { userId: s, category: "achievements", title: `Nova fase: ${next.name}`, body: "Seu mentor aprovou o avanço de fase.", link: "/app/trajetoria" });
    await audit(tx, staff.id, "phase.advanced", "profiles", s, { to: next.id });
    return true;
  });
  if (!ok) return { ok: false, error: "Não há próxima fase ou você não tem acesso." };
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/* ---------------------------------------------------------------- catálogo */
const lessonInput = z.object({
  id: uuid.optional(),
  title: z.string().trim().min(2).max(240),
  description: z.string().max(4000).optional().default(""),
  externalId: z.string().trim().max(120).optional().default(""),
  url: z.string().trim().url("Link oficial inválido.").refine((u) => /^https:\/\//.test(u), "Use um link https.").or(z.literal("")),
  durationMinutes: z.number().int().min(1).max(600),
  difficulty: z.enum(["iniciante", "intermediario", "avancado"]),
  tracks: z.array(z.enum(["direct", "organic"])),
  skills: z.array(z.string().max(60)),
  priority: z.number().int().min(1).max(5),
  status: z.enum(["draft", "published", "archived"]),
  recommendable: z.boolean(),
  moduleId: uuid.or(z.literal("")).optional(),
  prerequisites: z.array(uuid),
  objectives: z.array(z.string().max(300)).max(20),
});

export async function saveLesson(input: z.input<typeof lessonInput>): Promise<R<{ id: string }>> {
  const admin = await requireAdmin();
  const p = lessonInput.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]!.message };
  const d = p.data;
  try {
    const id = await asUser(admin.id, async (tx) => {
      const params = [d.title, d.description || null, d.externalId || null, d.url || null, d.durationMinutes, d.difficulty, d.tracks, d.priority, d.status, d.recommendable, d.moduleId || null, d.objectives.filter(Boolean)];
      let lid = d.id;
      if (lid) {
        await tx.q(
          `update university_lessons set title=$2, description=$3, external_id=$4, url=$5, duration_minutes=$6, difficulty=$7, tracks=$8,
                  priority=$9, status=$10, recommendable=$11, module_id=$12, learning_objectives=$13, updated_at=now() where id=$1`,
          [lid, ...params],
        );
      } else {
        const [r] = await tx.q<{ id: string }>(
          `insert into university_lessons (title, description, external_id, url, duration_minutes, difficulty, tracks, priority, status, recommendable, module_id, learning_objectives, source)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'manual') returning id`,
          params,
        );
        lid = r!.id;
      }
      await tx.q(`delete from lesson_skills where lesson_id = $1`, [lid]);
      if (d.skills.length) await tx.q(`insert into lesson_skills (lesson_id, skill_id) select $1, id from skills where slug = any($2::text[])`, [lid, d.skills]);
      await tx.q(`delete from lesson_prerequisites where lesson_id = $1`, [lid]);
      for (const pre of d.prerequisites.filter((x) => x !== lid)) await tx.q(`insert into lesson_prerequisites (lesson_id, prerequisite_id) values ($1, $2)`, [lid, pre]);
      // Ciclo de pré-requisitos invalida a ordem topológica: recusa.
      const [cyc] = await tx.q<{ n: number }>(
        `with recursive chain(id) as (select prerequisite_id from lesson_prerequisites where lesson_id = $1
           union select lp.prerequisite_id from lesson_prerequisites lp join chain c on lp.lesson_id = c.id)
         select count(*)::int as n from chain where id = $1`,
        [lid],
      );
      if (cyc && cyc.n > 0) throw new Error("CYCLE");
      await audit(tx, admin.id, d.id ? "lesson.updated" : "lesson.created", "university_lessons", lid!, { title: d.title });
      return lid!;
    });
    revalidatePath("/admin/catalogo");
    return { ok: true, id };
  } catch (err) {
    const msg = String(err);
    if (msg.includes("CYCLE")) return { ok: false, error: "Esses pré-requisitos criam um ciclo (A depende de B que depende de A)." };
    if (msg.includes("external_id")) return { ok: false, error: "Já existe uma aula com este ID externo." };
    throw err;
  }
}

export async function importLessons(format: "json" | "csv", text: string): Promise<R<{ created: number; updated: number; errors: string[] }>> {
  const admin = await requireAdmin();
  if (text.length > 2_000_000) return { ok: false, error: "Arquivo muito grande (limite de 2 MB)." };
  const parsed = parseCatalogImport(format, text);
  if (!parsed.rows.length) return { ok: false, error: parsed.errors[0] ?? "Nenhuma aula válida encontrada." };
  const result = await asUser(admin.id, (tx) => importCatalog(tx, parsed.rows, format, admin.id, parsed.errors));
  revalidatePath("/admin/catalogo");
  return { ok: true, ...result };
}

/**
 * Puxa a grade da Aristocrata University 2027 e atualiza o catálogo.
 * Ao vivo com UNIVERSITY_EMAIL/UNIVERSITY_PASSWORD; sem isso, usa a leitura salva em data/.
 * `regenerate` refaz o cronograma de todos os mentorados com diagnóstico (preserva o que foi feito ou travado).
 */
export async function syncUniversity(regenerate: boolean): Promise<R<{ created: number; updated: number; errors: string[]; source: "live" | "snapshot"; regenerated: number }>> {
  const admin = await requireAdmin();
  let payload;
  let source: "live" | "snapshot" = "snapshot";
  try {
    if (liveConfigured()) { payload = await fetchCampusLive(); source = "live"; }
    else payload = snapshotPayload();
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
  const { rows, skipped } = campusToRows(payload);
  if (!rows.length) return { ok: false, error: "A University não devolveu nenhuma aula." };
  const result = await asUser(admin.id, async (tx) => {
    const r = await importCatalog(tx, rows, "api", admin.id, skipped);
    // Aulas que saíram da grade (ou do catálogo de demonstração) deixam de ser recomendadas.
    const ids = rows.map((x) => x.external_id);
    await tx.q(`update university_lessons set status = 'archived', updated_at = now()
                 where status <> 'archived' and (is_demo or (source = 'api' and external_id like 'c:%' and not (external_id = any($1::text[]))))`, [ids]);
    await tx.q(`insert into phase_lessons (phase_id, lesson_id, requirement)
                select p.id, l.id, 'mandatory' from learning_phases p cross join university_lessons l
                 where p.sort = 1 and l.status = 'published' and 'campus:iniciacao' = any(l.tags) on conflict do nothing`);
    await tx.q(`delete from phase_lessons pl using university_lessons l where l.id = pl.lesson_id and l.status = 'archived'`);
    let regenerated = 0;
    if (regenerate) {
      const students = await tx.q<{ id: string; timezone: string }>(
        `select p.id, p.timezone from profiles p
          where p.status = 'active' and p.deleted_at is null and p.onboarding_completed_at is not null
            and exists (select 1 from student_diagnostics d where d.student_id = p.id)`);
      for (const st of students) {
        await tx.q(`delete from schedule_blocks b using university_lessons l
                     where b.lesson_id = l.id and l.status = 'archived' and b.student_id = $1 and b.status = 'planned' and not b.locked`, [st.id]);
        if (await regenerateProtocol(tx, st.id, admin.id, st.timezone, "Catálogo sincronizado com a Aristocrata University")) regenerated++;
      }
    }
    await audit(tx, admin.id, "university.synced", "university_lessons", null, { source, created: r.created, updated: r.updated, regenerated });
    return { ...r, regenerated };
  });
  revalidatePath("/admin", "layout");
  revalidatePath("/app", "layout");
  return { ok: true, ...result, source };
}

/* ---------------------------------------------------------------- trajetórias */
const phaseInput = z.object({
  id: uuid.optional(),
  trackId: uuid,
  name: z.string().trim().min(2).max(120),
  objective: z.string().max(600).optional().default(""),
  description: z.string().max(2000).optional().default(""),
  criteria: z.array(z.string().max(300)).max(20),
  deliverables: z.array(z.string().max(300)).max(20),
  mandatory: z.array(uuid),
  complementary: z.array(uuid),
});

export async function savePhase(input: z.input<typeof phaseInput>): Promise<R> {
  const admin = await requireAdmin();
  const p = phaseInput.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]!.message };
  const d = p.data;
  await asUser(admin.id, async (tx) => {
    let id = d.id;
    if (id) {
      await tx.q(`update learning_phases set name=$2, objective=$3, description=$4, completion_criteria=$5, deliverables=$6, updated_at=now() where id=$1`,
        [id, d.name, d.objective || null, d.description || null, d.criteria.filter(Boolean), d.deliverables.filter(Boolean)]);
    } else {
      const [r] = await tx.q<{ id: string }>(
        `insert into learning_phases (track_id, sort, name, objective, description, completion_criteria, deliverables)
         values ($1, (select coalesce(max(sort), 0) + 1 from learning_phases where track_id = $1), $2, $3, $4, $5, $6) returning id`,
        [d.trackId, d.name, d.objective || null, d.description || null, d.criteria.filter(Boolean), d.deliverables.filter(Boolean)],
      );
      id = r!.id;
    }
    await tx.q(`delete from phase_lessons where phase_id = $1`, [id]);
    for (const l of d.mandatory) await tx.q(`insert into phase_lessons (phase_id, lesson_id, requirement) values ($1, $2, 'mandatory') on conflict do nothing`, [id, l]);
    for (const l of d.complementary) await tx.q(`insert into phase_lessons (phase_id, lesson_id, requirement) values ($1, $2, 'complementary') on conflict do nothing`, [id, l]);
    await audit(tx, admin.id, d.id ? "phase.updated" : "phase.created", "learning_phases", id!, { name: d.name });
  });
  revalidatePath("/admin/trajetorias");
  return { ok: true };
}

export async function movePhase(phaseId: string, dir: -1 | 1): Promise<R> {
  const admin = await requireAdmin();
  const id = uuid.parse(phaseId);
  await asUser(admin.id, async (tx) => {
    const [cur] = await tx.q<{ track_id: string; sort: number }>(`select track_id, sort from learning_phases where id = $1`, [id]);
    if (!cur) return;
    const [other] = await tx.q<{ id: string; sort: number }>(
      `select id, sort from learning_phases where track_id = $1 and sort ${dir < 0 ? "<" : ">"} $2 order by sort ${dir < 0 ? "desc" : "asc"} limit 1`,
      [cur.track_id, cur.sort],
    );
    if (!other) return;
    await tx.q(`update learning_phases set sort = $2 where id = $1`, [id, other.sort]);
    await tx.q(`update learning_phases set sort = $2 where id = $1`, [other.id, cur.sort]);
    await audit(tx, admin.id, "phase.reordered", "learning_phases", id, { dir });
  });
  revalidatePath("/admin/trajetorias");
  return { ok: true };
}

export async function setPhaseActive(phaseId: string, active: boolean): Promise<R> {
  const admin = await requireAdmin();
  const id = uuid.parse(phaseId);
  const r = await asUser(admin.id, async (tx) => {
    const [inUse] = await tx.q<{ n: number }>(`select count(*)::int as n from student_tracks where current_phase_id = $1`, [id]);
    if (!active && inUse && inUse.n > 0) return `${inUse.n} mentorado(s) estão nesta fase. Avance-os antes de desativá-la.`;
    await tx.q(`update learning_phases set active = $2, updated_at = now() where id = $1`, [id, active]);
    await audit(tx, admin.id, active ? "phase.activated" : "phase.deactivated", "learning_phases", id);
    return null;
  });
  if (r) return { ok: false, error: r };
  revalidatePath("/admin/trajetorias");
  return { ok: true };
}

/* ---------------------------------------------------------------- competências e integrações */
export async function createSkill(name: string): Promise<R> {
  const admin = await requireAdmin();
  const n = z.string().trim().min(2).max(80).safeParse(name);
  if (!n.success) return { ok: false, error: "Nome inválido." };
  const slug = n.data.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  try {
    await asUser(admin.id, async (tx) => {
      await tx.q(`insert into skills (slug, name, sort) values ($1, $2, (select coalesce(max(sort),0)+1 from skills))`, [slug, n.data]);
      await audit(tx, admin.id, "skill.created", "skills", slug);
    });
  } catch {
    return { ok: false, error: "Já existe uma competência com esse nome." };
  }
  revalidatePath("/admin/competencias");
  return { ok: true };
}

export async function saveUniversityConfig(input: { method: string; baseUrl: string; notes: string }): Promise<R> {
  const admin = await requireAdmin();
  const p = z.object({
    method: z.enum(["api", "webhook", "database", "json", "csv", "manual"]),
    baseUrl: z.string().trim().url().refine((u) => u.startsWith("https://"), "Use https.").or(z.literal("")),
    notes: z.string().max(2000),
  }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]!.message };
  await asUser(admin.id, async (tx) => {
    await tx.q(
      `update integration_connections set method = $1, config = $2, updated_by = $3, updated_at = now(),
              status = case when $1 in ('json','csv','manual') then 'configured' else status end
        where provider = 'university'`,
      [p.data.method, JSON.stringify({ baseUrl: p.data.baseUrl || null, notes: p.data.notes || null }), admin.id],
    );
    await audit(tx, admin.id, "integration.university.configured", "integration_connections", "university", { method: p.data.method });
  });
  revalidatePath("/admin/integracoes");
  return { ok: true };
}

/* ---------------------------------------------------------------- scheduler */
export async function provisionInScheduler(studentId: string): Promise<R<{ created: boolean }>> {
  const admin = await requireAdmin();
  const id = uuid.parse(studentId);
  const [p] = await asUser(admin.id, (tx) => tx.q<{ email: string; full_name: string; is_demo: boolean }>(`select email, full_name, is_demo from profiles where id = $1`, [id]));
  if (!p) return { ok: false, error: "Mentorado não encontrado." };
  if (p.is_demo && !isLocal) return { ok: false, error: "Contas de demonstração nunca vão para o agendamento real." };
  try {
    const r = await provisionMentee({ email: p.email, fullName: p.full_name });
    await asUser(admin.id, (tx) => audit(tx, admin.id, "scheduler.provisioned", "profiles", id, { created: r.created }));
    return { ok: true, created: r.created };
  } catch (err) {
    return { ok: false, error: err instanceof SchedulerError ? err.message : "Falha ao falar com o agendamento." };
  }
}

/** Tira papéis da equipe. Sem nenhum papel restante, a pessoa sai da equipe e perde o acesso (o histórico de chamadas fica). */
export async function removeStaffRoles(userId: string, roles: string[]): Promise<R<{ removida: boolean }>> {
  const admin = await requireAdmin();
  const id = uuid.parse(userId);
  const alvo = z.array(z.enum(["superadmin", "mentor", "specialist"])).min(1, "Escolha o que remover.").safeParse(roles);
  if (!alvo.success) return { ok: false, error: alvo.error.issues[0]!.message };
  if (id === admin.id) return { ok: false, error: "Você não pode remover a própria conta." };
  if (isOwner({ id })) return { ok: false, error: OWNER_MSG };
  const tirar = alvo.data;
  if (tirar.includes("mentor")) {
    const [f] = await sys((tx) => tx.q<{ n: number }>(`select count(*)::int n from public.bookings where mentor_id = $1 and status = 'confirmada' and starts_at > now()`, [id]));
    if (f && f.n > 0) return { ok: false, error: `Esta pessoa tem ${f.n} chamada(s) marcada(s) para o futuro. Reagende ou cancele antes de remover como mentor.` };
  }
  if (tirar.includes("superadmin")) {
    const [s] = await sys((tx) => tx.q<{ n: number }>(`select count(*)::int n from user_roles r join profiles p on p.id = r.user_id where r.role = 'superadmin' and p.deleted_at is null and r.user_id <> $1`, [id]));
    if (!s || s.n < 1) return { ok: false, error: "É o último superadministrador. Adicione outro antes de remover." };
  }
  const saiu = await sys(async (tx) => {
    await tx.q(`delete from user_roles where user_id = $1 and role = any($2::app_role[])`, [id, tirar]);
    if (tirar.includes("mentor")) await tx.q(`update mentor_assignments set active = false where mentor_id = $1 and active`, [id]);
    const [rest] = await tx.q<{ n: number }>(`select count(*)::int n from user_roles where user_id = $1`, [id]);
    const fora = !rest || rest.n === 0;
    if (fora) {
      await tx.q(`update profiles set deleted_at = now(), status = 'suspended', updated_at = now() where id = $1`, [id]);
      await tx.q(`update sessions set revoked_at = now() where user_id = $1 and revoked_at is null`, [id]);
    }
    await audit(tx, admin.id, fora ? "staff.removed" : "staff.roles_removed", "profiles", id, { roles: tirar });
    return fora;
  });
  revalidatePath("/admin", "layout");
  return { ok: true, removida: saiu };
}
