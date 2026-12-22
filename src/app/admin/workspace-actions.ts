"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { asUser } from "@/lib/db/client";
import { requireStaff } from "@/lib/auth/session";
import { notify } from "@/lib/notifications";
import { audit } from "@/lib/audit";

type R = { ok: true } | { ok: false; error: string };
const uuid = z.string().uuid();

export async function reviewDocument(id: string, decision: "approved" | "needs_fix", comment: string): Promise<R> {
  const staff = await requireStaff();
  const p = z.object({ id: uuid, decision: z.enum(["approved", "needs_fix"]), comment: z.string().trim().max(3000) }).safeParse({ id, decision, comment });
  if (!p.success) return { ok: false, error: "Dados inválidos." };
  if (p.data.decision === "needs_fix" && !p.data.comment) return { ok: false, error: "Diga o que precisa ser corrigido." };
  const done = await asUser(staff.id, async (tx) => {
    const [d] = await tx.q<{ student_id: string; title: string }>(
      `update student_documents set status = $2, review_comment = $3, reviewed_by = $4, reviewed_at = now(), updated_at = now()
        where id = $1 and status = 'submitted' returning student_id, title`,
      [p.data.id, p.data.decision, p.data.comment || null, staff.id]);
    if (!d) return false;
    await notify(tx, {
      userId: d.student_id, category: "documents",
      title: p.data.decision === "approved" ? "Entrega aprovada" : "Entrega pede correção",
      body: d.title, link: "/app/documentos", dedupeKey: `review:${p.data.id}:${Date.now()}`,
    });
    await audit(tx, staff.id, "delivery.reviewed", "student_documents", p.data.id, { decision: p.data.decision });
    return true;
  });
  if (!done) return { ok: false, error: "Essa entrega já foi avaliada ou não está mais em avaliação." };
  revalidatePath("/admin/entregas");
  revalidatePath("/admin/alertas");
  return { ok: true };
}

export async function answerQuestion(id: string, answer: string): Promise<R> {
  const staff = await requireStaff();
  const p = z.object({ id: uuid, answer: z.string().trim().min(2, "Escreva a resposta.").max(12000) }).safeParse({ id, answer });
  if (!p.success) return { ok: false, error: p.error.issues[0]!.message };
  await asUser(staff.id, async (tx) => {
    const [q] = await tx.q<{ student_id: string }>(
      `update mentor_questions set answer = $2, answered_by = $3, source = 'mentor', answered_at = now() where id = $1 returning student_id`,
      [p.data.id, p.data.answer, staff.id]);
    if (q) await notify(tx, { userId: q.student_id, category: "feedback", title: `${staff.fullName.split(" ")[0]} respondeu sua pergunta`, link: "/app/mentor-ia", dedupeKey: `answer:${p.data.id}` });
  });
  revalidatePath("/admin/alertas");
  return { ok: true };
}

export async function commentReport(id: string, comment: string): Promise<R> {
  const staff = await requireStaff();
  const p = z.object({ id: uuid, comment: z.string().trim().min(2, "Escreva o comentário.").max(3000) }).safeParse({ id, comment });
  if (!p.success) return { ok: false, error: p.error.issues[0]!.message };
  await asUser(staff.id, async (tx) => {
    const [r] = await tx.q<{ student_id: string }>(
      `update student_reports set mentor_comment = $2, commented_by = $3, commented_at = now() where id = $1 returning student_id`,
      [p.data.id, p.data.comment, staff.id]);
    if (r) await notify(tx, { userId: r.student_id, category: "reports", title: "Seu mentor comentou seu relatório", link: "/app/relatorios", dedupeKey: `report:${p.data.id}:${Date.now()}` });
  });
  revalidatePath("/admin/relatorios");
  return { ok: true };
}
