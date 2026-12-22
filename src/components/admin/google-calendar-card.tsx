"use client";

import { useEffect, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { CalendarCheck2 } from "lucide-react";
import { Button, Card } from "@/components/ui/primitives";
import { connectGoogleCalendar, disconnectGoogleCalendar } from "@/app/admin/google-actions";

export function GoogleCalendarCard({ connected, connectedEmail }: { connected: boolean; connectedEmail: string | null }) {
  const router = useRouter();
  const status = useSearchParams().get("google");
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!status) return;
    if (status === "connected") toast.success("Google Calendar conectado!");
    else toast.error("Não foi possível conectar ao Google Calendar. Tente novamente.");
    router.replace("/admin/disponibilidade");
  }, [status, router]);

  return (
    <Card className="mb-5 flex flex-wrap items-center justify-between gap-4 p-5">
      <div className="flex items-center gap-3">
        <CalendarCheck2 size={20} className="shrink-0 text-gold" />
        <div>
          <p className="text-[14px] font-semibold">Google Calendar</p>
          <p className="text-[12.5px] text-fg-3">
            {connected
              ? `Conectado${connectedEmail ? ` · ${connectedEmail}` : ""} — seus agendamentos criam eventos automaticamente, com convite pro mentorado.`
              : "Conecte pra cada mentoria criar um evento automático na sua agenda, com convite enviado direto pro mentorado."}
          </p>
        </div>
      </div>
      {connected ? (
        <Button size="sm" disabled={pending} onClick={() => start(async () => {
          try { await disconnectGoogleCalendar(); toast.success("Google Calendar desconectado."); }
          catch { toast.error("Não foi possível desconectar."); }
        })}>Desconectar</Button>
      ) : (
        <Button size="sm" variant="primary" disabled={pending} onClick={() => start(() => connectGoogleCalendar())}>Conectar Google Calendar</Button>
      )}
    </Card>
  );
}
