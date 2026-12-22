import { NextResponse, type NextRequest } from "next/server";
import { isAuthorizedIntegrationRequest, unauthorizedIntegrationResponse } from "@/lib/integration/auth";
import { cancelBooking } from "@/lib/scheduler/client";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isAuthorizedIntegrationRequest(request)) return unauthorizedIntegrationResponse();
  const { id } = await params;
  try {
    const { ok } = await cancelBooking(id);
    if (!ok) return NextResponse.json({ error: "Agendamento não encontrado (ou já estava cancelado)." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Não foi possível cancelar o agendamento." }, { status: 500 });
  }
}
