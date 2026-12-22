import { NextResponse, type NextRequest } from "next/server";
import { isAuthorizedIntegrationRequest, unauthorizedIntegrationResponse } from "@/lib/integration/auth";
import { apiMentors } from "@/lib/integration/queries";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isAuthorizedIntegrationRequest(request)) return unauthorizedIntegrationResponse();
  return NextResponse.json({ mentors: await apiMentors() });
}
