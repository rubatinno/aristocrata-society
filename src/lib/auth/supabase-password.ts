import "server-only";

/** Confere e-mail e senha no Supabase Auth do agendamento (só verifica; não guarda o token). */
export async function supabasePasswordOk(email: string, pw: string): Promise<boolean> {
  const base = process.env.SUPABASE_AUTH_URL, key = process.env.SUPABASE_ANON_KEY;
  if (!base || !key) return false;
  try {
    const r = await fetch(`${base.replace(/\/$/, "")}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: key, "content-type": "application/json" },
      body: JSON.stringify({ email, password: pw }),
      cache: "no-store",
    });
    return r.ok;
  } catch {
    return false;
  }
}
