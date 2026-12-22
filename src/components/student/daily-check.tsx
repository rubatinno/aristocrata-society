"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Loader2, Moon, Sun } from "lucide-react";
import { Button, Card, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { saveCheckin, saveCheckout } from "@/app/app/checkin-actions";
import { cn, fmtMinutes } from "@/lib/utils";

/** Tempo em passos de 30 min (sem decimal de hora): 0, 30 min, 1h, 1h30… */
const half = (m: number, max: number) => Math.min(max, Math.max(0, Math.round(m / 30) * 30));
const timeLabel = (m: number) => (m === 0 ? "Nada" : m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)}h30` : `${m / 60}h`);
const timeOptions = (max: number) => Array.from({ length: max / 30 + 1 }, (_, i) => i * 30).map((m) => <option key={m} value={m}>{timeLabel(m)}</option>);

export function DailyCheck({ checkin, checkout, plannedToday }: { checkin: { available_minutes: number | null; energy: number | null } | null; checkout: boolean; plannedToday: number }) {
  const [open, setOpen] = useState<null | "in" | "out">(null);
  const [pending, start] = useTransition();
  const [energy, setEnergy] = useState(3);
  const [help, setHelp] = useState(false);
  const router = useRouter();
  return (
    <Card className="p-5">
      <div className="text-[16px] font-semibold">Seu dia</div>
      <p className="mt-0.5 text-[12.5px] text-fg-3">Respostas rápidas que ajustam a rotina. Imprevistos não geram penalidade.</p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button onClick={() => setOpen("in")} className={cn("flex items-center gap-2 rounded-xl border px-3 py-3 text-left text-[13px] transition-colors", checkin ? "border-ok/40 bg-ok-ghost" : "border-line bg-bg-2 hover:border-gold/50")}>
          {checkin ? <Check size={15} className="text-ok" /> : <Sun size={15} className="text-gold" />}<span><span className="block font-semibold">Check-in</span><span className="text-[11.5px] text-fg-3">{checkin ? `${fmtMinutes(checkin.available_minutes ?? 0)} livres` : "Começar o dia"}</span></span>
        </button>
        <button onClick={() => setOpen("out")} className={cn("flex items-center gap-2 rounded-xl border px-3 py-3 text-left text-[13px] transition-colors", checkout ? "border-ok/40 bg-ok-ghost" : "border-line bg-bg-2 hover:border-gold/50")}>
          {checkout ? <Check size={15} className="text-ok" /> : <Moon size={15} className="text-gold" />}<span><span className="block font-semibold">Check-out</span><span className="text-[11.5px] text-fg-3">{checkout ? "Registrado" : "Fechar o dia"}</span></span>
        </button>
      </div>

      <Dialog open={open === "in"} onClose={() => setOpen(null)} title="Check-in do dia">
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          start(async () => {
            const r = await saveCheckin({ availableMinutes: Number(f.get("minutes") || 0), priority: String(f.get("priority") ?? ""), blocker: String(f.get("blocker") ?? ""), energy });
            if (!r.ok) return void toast.error(r.error);
            setOpen(null); router.refresh();
            if (r.gap > 15) toast.warning(`Hoje há ${fmtMinutes(r.planned)} planejados e você tem menos tempo. Use "Reorganizar minha semana" na Rotina para redistribuir.`, { duration: 8000 });
            else toast.success("Check-in feito. Bom trabalho hoje.");
          });
        }}>
          <Field label={`Quanto tempo você tem hoje? · planejado: ${fmtMinutes(plannedToday)}`} htmlFor="ci-h">
            <Select id="ci-h" name="minutes" defaultValue={half(checkin?.available_minutes ?? plannedToday, 720)}>{timeOptions(720)}</Select>
          </Field>
          <Field label="Qual é sua prioridade hoje?" htmlFor="ci-p"><Input id="ci-p" name="priority" maxLength={300} /></Field>
          <Field label="Existe algum impedimento?" htmlFor="ci-b"><Input id="ci-b" name="blocker" maxLength={600} /></Field>
          <div><div className="mb-2 text-[12.5px] font-medium text-fg-2">Disposição para executar</div>
            <div className="flex gap-2">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" onClick={() => setEnergy(n)} className={cn("h-10 flex-1 rounded-xl border text-[14px] font-semibold num", energy === n ? "border-gold bg-gold text-on-gold" : "border-line text-fg-2")}>{n}</button>)}</div></div>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setOpen(null)}>Cancelar</Button><Button type="submit" variant="primary" disabled={pending}>{pending && <Loader2 size={14} className="animate-spin" />} Salvar check-in</Button></div>
        </form>
      </Dialog>

      <Dialog open={open === "out"} onClose={() => setOpen(null)} title="Check-out do dia">
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          start(async () => {
            const r = await saveCheckout({ executed: String(f.get("executed") ?? ""), difficulties: String(f.get("difficulties") ?? ""), workedMinutes: Number(f.get("minutes") || 0), blockedTask: String(f.get("blocked") ?? ""), needsHelp: help });
            if (!r.ok) return void toast.error(r.error);
            toast.success(help ? "Check-out registrado. Seu mentor foi avisado." : "Check-out registrado.");
            setOpen(null); router.refresh();
          });
        }}>
          <Field label="O que você conseguiu executar?" htmlFor="co-e"><Textarea id="co-e" name="executed" rows={2} className="min-h-0" maxLength={1500} /></Field>
          <Field label="Quais dificuldades encontrou?" htmlFor="co-d"><Textarea id="co-d" name="difficulties" rows={2} className="min-h-0" maxLength={1500} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Quanto tempo trabalhou hoje?" htmlFor="co-h">
              <Select id="co-h" name="minutes" defaultValue={0}>{timeOptions(960)}</Select>
            </Field>
            <Field label="Alguma tarefa bloqueada?" htmlFor="co-b"><Input id="co-b" name="blocked" maxLength={600} /></Field>
          </div>
          <label className="flex items-center gap-2.5 text-[13px] text-fg-2"><input type="checkbox" className="accent-[#c8455c]" checked={help} onChange={(e) => setHelp(e.target.checked)} /> Preciso de ajuda do meu mentor</label>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setOpen(null)}>Cancelar</Button><Button type="submit" variant="primary" disabled={pending}>{pending && <Loader2 size={14} className="animate-spin" />} Salvar check-out</Button></div>
        </form>
      </Dialog>
    </Card>
  );
}
