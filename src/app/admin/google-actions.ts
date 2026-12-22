"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth/session";
import { buildGoogleAuthUrl, googleConfigured } from "@/lib/google/calendar";
import { txRun } from "@/lib/mentorias/service";

export async function connectGoogleCalendar() {
  const user = await requireStaff();
  if (!googleConfigured()) redirect("/admin/disponibilidade?google=error");
  redirect(buildGoogleAuthUrl(user.id));
}

export async function disconnectGoogleCalendar() {
  const user = await requireStaff();
  await txRun(async (tx) => {
    await tx.q(`delete from public.mentor_google_tokens where mentor_id = $1`, [user.id]);
    await tx.q(`update public.profiles set google_calendar_connected = false where id = $1`, [user.id]);
  });
  revalidatePath("/admin/disponibilidade");
}
