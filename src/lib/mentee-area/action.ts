import "server-only";
import { z } from "zod";
import { requireStudent } from "@/lib/auth/session";

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export const uuid = z.string().uuid();

/** Toda action da área: o dono é sempre o usuário da sessão; erros voltam como texto (em produção o Next esconde a mensagem de exceções). */
export async function asMentee<T>(fn: (me: string) => Promise<T>): Promise<Result<T>> {
  const user = await requireStudent();
  try {
    return { ok: true, data: await fn(user.id) };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: "Dados inválidos." };
    console.error("[area do mentorado]", e);
    return { ok: false, error: e instanceof Error && /^[A-ZÀ-Ú]/.test(e.message) ? e.message : "Não foi possível salvar agora." };
  }
}
