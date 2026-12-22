import "server-only";
import { isDemo } from "@/lib/db/client";
import { txRun } from "@/lib/mentorias/service";

/** Cópia de mentoria-scheduler/src/lib/google-calendar.ts: mesmo escopo, mesmas chamadas, mesma tabela de tokens. */

const GOOGLE_OAUTH_BASE = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const CALENDAR_EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const SCOPE = "https://www.googleapis.com/auth/calendar.events";

/** No demo (dados fictícios) nada fala com o Google. */
export const googleConfigured = () => !isDemo && Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

function getRedirectUri() {
  const appUrl = process.env.APP_URL?.replace(/\/$/, "") ?? "http://localhost:3330";
  return `${appUrl}/api/auth/google/callback`;
}

/** `state` carrega o id do mentor, conferido no callback. */
export function buildGoogleAuthUrl(state: string) {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: getRedirectUri(),
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `${GOOGLE_OAUTH_BASE}?${params.toString()}`;
}

interface TokenResponse { access_token: string; refresh_token?: string; expires_in: number }

async function tokenRequest(body: Record<string, string>, error: string): Promise<TokenResponse> {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID ?? "", client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "", ...body }),
  });
  if (!res.ok) throw new Error(`${error}: ${await res.text()}`);
  return res.json() as Promise<TokenResponse>;
}

export const exchangeCodeForTokens = (code: string) =>
  tokenRequest({ code, redirect_uri: getRedirectUri(), grant_type: "authorization_code" }, "Falha ao trocar código por token");

export async function fetchGoogleEmail(accessToken: string): Promise<string | null> {
  const res = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) return null;
  const data = (await res.json()) as { email?: string };
  return data.email ?? null;
}

export async function createCalendarEvent(input: {
  accessToken: string; summary: string; description?: string; startsAt: string; endsAt: string; timeZone: string; attendeeEmail: string;
}): Promise<string | null> {
  const res = await fetch(`${CALENDAR_EVENTS_URL}?sendUpdates=all`, {
    method: "POST",
    headers: { Authorization: `Bearer ${input.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      summary: input.summary,
      description: input.description,
      start: { dateTime: input.startsAt, timeZone: input.timeZone },
      end: { dateTime: input.endsAt, timeZone: input.timeZone },
      attendees: [{ email: input.attendeeEmail }],
      reminders: { useDefault: true },
    }),
  });
  if (!res.ok) {
    console.error("Falha ao criar evento no Google Calendar:", await res.text());
    return null;
  }
  const data = (await res.json()) as { id?: string };
  return data.id ?? null;
}

/** null = sem integração (nunca conectou, revogou ou Google não configurado). Quem chama segue sem evento. */
export async function getMentorAccessToken(mentorId: string): Promise<string | null> {
  if (!googleConfigured()) return null;
  const [row] = await txRun((tx) => tx.q<{ refresh_token: string }>(`select refresh_token from public.mentor_google_tokens where mentor_id = $1`, [mentorId]));
  if (!row?.refresh_token) return null;
  try {
    return (await tokenRequest({ refresh_token: row.refresh_token, grant_type: "refresh_token" }, "Falha ao renovar token do Google")).access_token;
  } catch (err) {
    console.error("Não foi possível renovar o token do Google:", err);
    return null;
  }
}

export async function deleteCalendarEvent(accessToken: string, eventId: string): Promise<void> {
  const res = await fetch(`${CALENDAR_EVENTS_URL}/${eventId}?sendUpdates=all`, { method: "DELETE", headers: { Authorization: `Bearer ${accessToken}` } });
  // 410/404 = já tinha sido removido.
  if (!res.ok && res.status !== 410 && res.status !== 404) {
    console.error("Falha ao remover evento do Google Calendar:", await res.text());
  }
}
