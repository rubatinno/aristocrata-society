import "server-only";
import { NextResponse, type NextRequest } from "next/server";

/** API de integração (/api/v1/*): segredo fixo de servidor para servidor, igual ao scheduler. */
export function unauthorizedIntegrationResponse() {
  return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
}

export function isAuthorizedIntegrationRequest(request: NextRequest): boolean {
  const expected = process.env.INTEGRATION_API_KEY;
  if (!expected) return false;
  return request.headers.get("authorization") === `Bearer ${expected}`;
}
