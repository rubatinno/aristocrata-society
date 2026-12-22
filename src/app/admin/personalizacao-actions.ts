"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { audit } from "@/lib/audit";
import { regenerateProtocol } from "@/lib/protocol/service";
import { SCHEMAS, resetSetting, saveSetting, type SettingKey, type SettingsMap } from "@/lib/settings";

type R = { ok: true } | { ok: false; error: string };
const KEYS = Object.keys(SCHEMAS) as SettingKey[];

export async function saveSettingAction<K extends SettingKey>(key: K, value: SettingsMap[K]): Promise<R> {
  const admin = await requireAdmin();
  if (!KEYS.includes(key)) return { ok: false, error: "Configuração desconhecida." };
  const p = SCHEMAS[key].safeParse(value);
  if (!p.success) return { ok: false, error: p.error.issues[0]!.message };
  await asUser(admin.id, (tx) => saveSetting(tx, admin.id, key, p.data as SettingsMap[K]));
  revalidatePath("/admin", "layout");
  revalidatePath("/app", "layout");
  revalidatePath("/onboarding");
  return { ok: true };
}

export async function resetSettingAction(key: SettingKey): Promise<R> {
  const admin = await requireAdmin();
  if (!KEYS.includes(key)) return { ok: false, error: "Configuração desconhecida." };
  await asUser(admin.id, (tx) => resetSetting(tx, admin.id, key));
  revalidatePath("/admin", "layout");
  revalidatePath("/app", "layout");
  revalidatePath("/onboarding");
  return { ok: true };
}

/** Refaz a rotina de todos os mentorados com diagnóstico (o que foi feito, travado ou criado por pessoas fica). */
export async function aplicarEmTodosAction(): Promise<{ ok: true; regenerated: number; failed: string[] } | { ok: false; error: string }> {
  const admin = await requireAdmin();
  const { n: regenerated, failed } = await asUser(admin.id, async (tx) => {
    const students = await tx.q<{ id: string; timezone: string; full_name: string }>(
      `select p.id, p.timezone, p.full_name from profiles p
        where p.status = 'active' and p.deleted_at is null and p.onboarding_completed_at is not null
          and exists (select 1 from student_diagnostics d where d.student_id = p.id)`);
    let n = 0;
    const failed: string[] = [];
    // Um mentorado com problema não derruba os outros: cada um roda no próprio savepoint.
    for (const st of students) {
      await tx.q(`savepoint regen`);
      try {
        if (await regenerateProtocol(tx, st.id, admin.id, st.timezone, "Etapas da rotina atualizadas no painel")) n++;
        await tx.q(`release savepoint regen`);
      } catch (err) {
        await tx.q(`rollback to savepoint regen`);
        failed.push(st.full_name);
        console.error(`[personalizacao] rotina de ${st.id} não refeita:`, (err as Error).message);
      }
    }
    await audit(tx, admin.id, "settings.applied", "app_settings", null, { regenerated: n, failed: failed.length });
    return { n, failed };
  });
  revalidatePath("/app", "layout");
  revalidatePath("/admin", "layout");
  return { ok: true, regenerated, failed };
}
