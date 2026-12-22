import "server-only";
import { txRun } from "@/lib/mentorias/service";

/** Cria o login no Supabase Auth (senha aleatória). O trigger handle_new_user cria o mentee_profiles. */
async function createAuthUser(email: string, fullName: string, phone: string): Promise<string | null> {
  const base = process.env.SUPABASE_AUTH_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("SUPABASE_AUTH_URL e SUPABASE_SERVICE_ROLE_KEY não configuradas.");
  const res = await fetch(`${base.replace(/\/$/, "")}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ email, password: crypto.randomUUID(), email_confirm: true, user_metadata: { role: "mentee", full_name: fullName, phone } }),
  });
  if (!res.ok) return null;
  return ((await res.json()) as { id?: string }).id ?? null;
}

/** Perfil do Society com o mesmo id do login, para a pessoa conseguir entrar (o scheduler não precisava disso). */
async function ensureSocietyProfile(id: string, email: string, fullName: string, phone: string) {
  await txRun(async (tx) => {
    await tx.q(
      `insert into society.profiles (id, email, full_name, phone, status, approval, origem)
       values ($1, $2, $3, $4, 'active', 'approved', 'agendamento') on conflict do nothing`,
      [id, email, (fullName || email).slice(0, 120), phone.slice(0, 30) || null]);
    await tx.q(
      `insert into society.user_roles (user_id, role) select id, 'student' from society.profiles where id = $1 on conflict do nothing`, [id]);
  });
}

/** Igual ao ensureMenteeAccount do scheduler. */
export async function ensureMenteeAccount(input: { email: string; fullName: string; phone: string; planId?: string | null }): Promise<{ menteeId: string; created: boolean }> {
  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();
  const phone = input.phone.trim();

  const existing = await txRun(async (tx) => {
    const [a] = await tx.q<{ id: string; user_id: string | null }>(`select id, user_id from public.approved_mentees where email = $1`, [email]);
    if (a) {
      await tx.q(
        `update public.approved_mentees set status = 'approved', role = 'mentee', plan_id = coalesce($2::uuid, plan_id),
           full_name = coalesce(nullif($3, ''), full_name), phone = coalesce(nullif($4, ''), phone) where id = $1`,
        [a.id, input.planId ?? null, fullName, phone]);
    } else {
      await tx.q(
        `insert into public.approved_mentees (email, full_name, phone, status, role, plan_id, added_by) values ($1, nullif($2, ''), nullif($3, ''), 'approved', 'mentee', $4, null)`,
        [email, fullName, phone, input.planId ?? null]);
    }
    return a ?? null;
  });

  if (existing?.user_id) {
    await ensureSocietyProfile(existing.user_id, email, fullName, phone);
    return { menteeId: existing.user_id, created: false };
  }

  const createdId = await createAuthUser(email, fullName, phone);
  if (createdId) {
    await ensureSocietyProfile(createdId, email, fullName, phone);
    return { menteeId: createdId, created: true };
  }
  // A conta já existia (chamadas quase simultâneas): usa o perfil criado pelo trigger.
  const [mp] = await txRun((tx) => tx.q<{ id: string }>(`select id from public.mentee_profiles where email = $1`, [email]));
  if (!mp) throw new Error("Não foi possível criar a conta do mentorado.");
  await ensureSocietyProfile(mp.id, email, fullName, phone);
  return { menteeId: mp.id, created: false };
}
