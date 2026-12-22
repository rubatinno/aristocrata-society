import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { exchangeCodeForTokens, fetchGoogleEmail } from "@/lib/google/calendar";
import { txRun } from "@/lib/mentorias/service";

export const dynamic = "force-dynamic";

// Mesmo caminho do scheduler: o redirect URI cadastrado no Google continua valendo no mesmo domínio.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const redirectTo = (status: string) => NextResponse.redirect(`${origin}/admin/disponibilidade?google=${status}`);

  if (searchParams.get("error") || !code || !state) return redirectTo("error");
  const user = await getCurrentUser();
  // Só conecta se quem voltou do Google é quem iniciou o fluxo.
  if (!user || !user.isStaff || user.id !== state) return redirectTo("error");

  try {
    const tokens = await exchangeCodeForTokens(code);
    if (!tokens.refresh_token) return redirectTo("error");
    const connectedEmail = await fetchGoogleEmail(tokens.access_token);
    await txRun(async (tx) => {
      await tx.q(
        `insert into public.mentor_google_tokens (mentor_id, refresh_token, connected_email, updated_at) values ($1, $2, $3, now())
         on conflict (mentor_id) do update set refresh_token = excluded.refresh_token, connected_email = excluded.connected_email, updated_at = excluded.updated_at`,
        [user.id, tokens.refresh_token, connectedEmail]);
      await tx.q(`update public.profiles set google_calendar_connected = true where id = $1`, [user.id]);
    });
    return redirectTo("connected");
  } catch (err) {
    console.error("Erro no callback do Google Calendar:", err);
    return redirectTo("error");
  }
}
