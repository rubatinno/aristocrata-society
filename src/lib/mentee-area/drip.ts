/** Liberação por dias desde o registro (mesma conta do agendamento: lib/drip.ts). */
export function computeUnlockDate(registeredAt: string, unlockAfterDays: number | null): Date | null {
  if (!unlockAfterDays || unlockAfterDays <= 0) return null;
  const date = new Date(registeredAt);
  date.setDate(date.getDate() + unlockAfterDays);
  return date;
}

export function daysUntil(date: Date): number {
  return Math.max(1, Math.ceil((date.getTime() - Date.now()) / 86_400_000));
}
