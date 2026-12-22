import { NextResponse, type NextRequest } from "next/server";
import { sendDueReminders } from "@/lib/mentorias/reminders";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  return NextResponse.json({ ok: true, ...(await sendDueReminders()) });
}
