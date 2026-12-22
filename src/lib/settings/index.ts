import "server-only";
import { cache } from "react";
import { sys, type Tx } from "@/lib/db/client";
import { audit } from "@/lib/audit";
import { DEFAULTS, SCHEMAS, type SettingKey, type SettingsMap } from "./schema";

export * from "./schema";

/**
 * Lê um bloco de configuração. Linha ausente ou inválida (ex.: gravada por uma
 * versão antiga) volta para o padrão do código: o sistema nunca fica sem regra.
 */
export const getSetting = cache(async <K extends SettingKey>(key: K): Promise<SettingsMap[K]> => {
  const [row] = await sys((tx) => tx.q<{ value: unknown }>(`select value from app_settings where key = $1`, [key]));
  if (!row) return DEFAULTS[key] as SettingsMap[K];
  const p = SCHEMAS[key].safeParse(row.value);
  return (p.success ? p.data : DEFAULTS[key]) as SettingsMap[K];
});

/** Lê dentro de uma transação já aberta (motor da rotina). */
export async function getSettingTx<K extends SettingKey>(tx: Tx, key: K): Promise<SettingsMap[K]> {
  const [row] = await tx.q<{ value: unknown }>(`select value from app_settings where key = $1`, [key]);
  const p = row ? SCHEMAS[key].safeParse(row.value) : null;
  return (p?.success ? p.data : DEFAULTS[key]) as SettingsMap[K];
}

export async function saveSetting<K extends SettingKey>(tx: Tx, actorId: string, key: K, value: SettingsMap[K]) {
  await tx.q(
    `insert into app_settings (key, value, updated_by, updated_at) values ($1, $2, $3, now())
     on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`,
    [key, JSON.stringify(value), actorId],
  );
  await audit(tx, actorId, `settings.${key}`, "app_settings", null, {});
}

export async function resetSetting(tx: Tx, actorId: string, key: SettingKey) {
  await tx.q(`delete from app_settings where key = $1`, [key]);
  await audit(tx, actorId, `settings.${key}.reset`, "app_settings", null, {});
}

export async function settingMeta(key: SettingKey) {
  const [row] = await sys((tx) => tx.q<{ updated_at: Date; full_name: string | null }>(
    `select s.updated_at, p.full_name from app_settings s left join profiles p on p.id = s.updated_by where s.key = $1`, [key]));
  return row ?? null;
}
