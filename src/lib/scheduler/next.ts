import "server-only";
import { listBookings, schedulerConfigured, SchedulerError, type SchedulerBooking } from "./client";

/** Próxima chamada confirmada do mentorado no scheduler (falha não derruba a página). */
export async function nextMeeting(email: string): Promise<{ next: SchedulerBooking | null; error: string | null }> {
  if (!schedulerConfigured()) return { next: null, error: "Agendamento ainda não conectado." };
  try {
    const list = await listBookings(email);
    const next = list.filter((b) => b.status === "confirmada" && new Date(b.endsAt).getTime() > Date.now())
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0] ?? null;
    return { next, error: null };
  } catch (err) {
    if (err instanceof SchedulerError && err.message === "NOT_PROVISIONED") return { next: null, error: "Seu acesso ao agendamento ainda não foi liberado." };
    return { next: null, error: "Não foi possível consultar suas chamadas agora." };
  }
}
