import { NextResponse, type NextRequest } from "next/server";
import { isAuthorizedIntegrationRequest, unauthorizedIntegrationResponse } from "@/lib/integration/auth";
import { apiAvailability } from "@/lib/integration/queries";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isAuthorizedIntegrationRequest(request)) return unauthorizedIntegrationResponse();
  const { searchParams } = new URL(request.url);
  const mentorId = searchParams.get("mentorId");
  const menteeEmail = searchParams.get("menteeEmail")?.trim().toLowerCase();
  if (!mentorId) return NextResponse.json({ error: "Informe mentorId." }, { status: 400 });
  if (!menteeEmail) {
    return NextResponse.json({ error: "Informe menteeEmail — os horários elegíveis dependem de em qual chamada o mentorado está." }, { status: 400 });
  }
  const result = await apiAvailability(mentorId, menteeEmail, Number(searchParams.get("days") ?? "14"));
  if (!result) return NextResponse.json({ error: "Mentor não encontrado." }, { status: 404 });
  return NextResponse.json(result);
}
