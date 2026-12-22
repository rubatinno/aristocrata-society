import "server-only";
import { settingMeta, type SettingKey } from "@/lib/settings";
import { fmtDateShort } from "@/lib/utils";

/** "Personalizado por Fulano em 30/11" ou null (usando o padrão). */
export async function metaLine(key: SettingKey) {
  const m = await settingMeta(key);
  return { stamp: m ? new Date(m.updated_at).toISOString() : "padrao", customized: Boolean(m), meta: m ? `Personalizado${m.full_name ? ` por ${m.full_name}` : ""} em ${fmtDateShort(new Date(m.updated_at).toISOString().slice(0, 10))}` : null };
}
