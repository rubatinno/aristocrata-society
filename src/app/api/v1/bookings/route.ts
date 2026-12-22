import { NextResponse, type NextRequest } from "next/server";
import { isAuthorizedIntegrationRequest, unauthorizedIntegrationResponse } from "@/lib/integration/auth";
import { apiBookings } from "@/lib/integration/queries";
import { createBooking, txRun } from "@/lib/mentorias/service";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isAuthorizedIntegrationRequest(request)) return unauthorizedIntegrationResponse();
  const menteeEmail = new URL(request.url).searchParams.get("menteeEmail")?.trim().toLowerCase();
  if (!menteeEmail) return NextResponse.json({ error: "Informe menteeEmail." }, { status: 400 });
  return NextResponse.json({ bookings: await apiBookings(menteeEmail) });
}

export async function POST(request: NextRequest) {
  if (!isAuthorizedIntegrationRequest(request)) return unauthorizedIntegrationResponse();
  const body = await request.json().catch(() => null);
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const mentorId = str(body?.mentorId);
  const menteeEmail = str(body?.menteeEmail).trim().toLowerCase();
  const startsAt = str(body?.startsAt);
  const endsAt = str(body?.endsAt);
  if (!mentorId || !menteeEmail || !startsAt || !endsAt) {
    return NextResponse.json({ error: "Informe mentorId, menteeEmail, startsAt e endsAt." }, { status: 400 });
  }
  const mentee = await txRun((tx) => tx.q(`select 1 from public.mentee_profiles where email = $1`, [menteeEmail]));
  if (!mentee.length) {
    return NextResponse.json({ error: "Mentorado não encontrado. Chame POST /api/v1/mentees primeiro pra provisionar essa conta." }, { status: 404 });
  }
  const result = await createBooking({ mentorId, menteeEmail, startsAt, endsAt, notes: str(body?.notes) });
  return NextResponse.json(result, { status: result.ok ? 201 : 409 });
}
