// Lê a produção do agendamento (Supabase) SÓ PARA LEITURA e grava um snapshot em .data/producao/.
// Usa as chaves do ../mentoria-scheduler/.env.local. Não grava nada na produção. Senhas não vêm.
import fs from "node:fs";
const env = Object.fromEntries(fs.readFileSync(new URL("../../mentoria-scheduler/.env.local", import.meta.url), "utf8")
  .split("\n").filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim().replace(/^"|"$/g, "")]));
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL, KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };
const OUT = new URL("../.data/producao/", import.meta.url);
const TABLES = ["profiles","plans","approved_mentees","mentee_profiles","availability_rules","availability_dates","bookings","mentee_links","mentee_notes","mentor_payments","mentee_goals","mentor_discord_calls","mentee_products","mentee_product_creatives","mentee_summaries","course_modules","course_lessons","mentee_lesson_progress","course_lesson_materials","app_settings","mentor_google_tokens"];
const summary = {};
for (const t of TABLES) {
  const rows = [];
  for (let off = 0; ; off += 1000) {
    const r = await fetch(`${URL_}/rest/v1/${t}?select=*&offset=${off}&limit=1000`, { headers: H });
    if (!r.ok) { summary[t] = `ERRO ${r.status} ${(await r.text()).slice(0, 120)}`; break; }
    const page = await r.json(); rows.push(...page); if (page.length < 1000) { summary[t] = rows.length; break; }
  }
  fs.writeFileSync(new URL(`${t}.json`, OUT), JSON.stringify(rows));
}
const users = [];
for (let p = 1; ; p++) {
  const r = await fetch(`${URL_}/auth/v1/admin/users?page=${p}&per_page=1000`, { headers: H });
  const j = await r.json(); const list = j.users ?? [];
  users.push(...list.map((u) => ({ id: u.id, email: u.email, phone: u.phone, raw_user_meta_data: u.user_metadata, raw_app_meta_data: u.app_metadata, banned_until: u.banned_until, email_confirmed_at: u.email_confirmed_at, created_at: u.created_at, updated_at: u.updated_at, last_sign_in_at: u.last_sign_in_at })));
  if (list.length < 1000) break;
}
fs.writeFileSync(new URL("auth_users.json", OUT), JSON.stringify(users));
summary.auth_users = users.length;
fs.writeFileSync(new URL("_resumo.json", OUT), JSON.stringify({ baixado_em: new Date().toISOString(), ...summary }, null, 1));
console.log(summary);
