"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Play, Plus, Square, X } from "lucide-react";
import { Button, Card, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { finishFocus, logFocus, startFocus } from "@/app/app/workspace-actions";

const PRESETS = [25, 50, 90, 120];

export function FocusTimer({ open }: { open: { id: string; intention: string; planned: number; startedAt: string } | null }) {
  const [pending, start] = useTransition();
  const [now, setNow] = useState(() => Date.now());
  const [outcome, setOutcome] = useState("");
  const router = useRouter();
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [open]);

  if (!open) {
    return (
      <Card className="p-6">
        <form className="grid gap-4 md:grid-cols-[minmax(0,1fr)_180px_auto] md:items-end" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          start(async () => {
            const r = await startFocus(String(f.get("intention")), Number(f.get("planned")));
            if (r.ok) router.refresh(); else toast.error(r.error);
          });
        }}>
          <Field label="No que você vai focar agora?" htmlFor="fx-int"><Input id="fx-int" name="intention" required maxLength={300} placeholder="Ex.: Subir 3 criativos da oferta X" /></Field>
          <Field label="Duração" htmlFor="fx-min"><Select id="fx-min" name="planned" defaultValue="50">{PRESETS.map((m) => <option key={m} value={m}>{m} min</option>)}</Select></Field>
          <Button type="submit" variant="primary" disabled={pending} className="h-10">{pending ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />} Começar</Button>
        </form>
      </Card>
    );
  }
  const elapsed = Math.max(0, Math.floor((now - new Date(open.startedAt).getTime()) / 1000));
  const left = open.planned * 60 - elapsed;
  const over = left < 0;
  const show = Math.abs(left);
  const pct = Math.min(100, (elapsed / (open.planned * 60)) * 100);
  return (
    <Card className="p-6 md:p-8">
      <div className="flex flex-col items-center text-center">
        <div className="text-[12px] uppercase tracking-[0.16em] text-fg-3">{over ? "Tempo extra" : "Em foco"}</div>
        <div className={`mt-3 font-mono text-[64px] font-semibold leading-none tracking-[-0.03em] num ${over ? "text-gold-light" : "text-fg"}`}>
          {over && "+"}{String(Math.floor(show / 60)).padStart(2, "0")}:{String(show % 60).padStart(2, "0")}
        </div>
        <p className="mt-4 max-w-md text-[15px] text-fg-2">{open.intention}</p>
        <div className="mt-6 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-elevated"><div className="h-full rounded-full bg-gold transition-[width] duration-1000" style={{ width: `${pct}%` }} /></div>
        <div className="mt-6 w-full max-w-md">
          <Textarea value={outcome} onChange={(e) => setOutcome(e.target.value)} rows={2} maxLength={1000} placeholder="O que saiu desta sessão? (opcional)" className="min-h-0" />
        </div>
        <div className="mt-4 flex gap-2">
          <Button variant="ghost" disabled={pending} onClick={() => start(async () => { await finishFocus(open.id, "", true); router.refresh(); })}><X size={15} /> Descartar</Button>
          <Button variant="primary" disabled={pending} onClick={() => start(async () => { await finishFocus(open.id, outcome); toast.success("Sessão registrada."); setOutcome(""); router.refresh(); })}>
            {pending ? <Loader2 size={15} className="animate-spin" /> : <Square size={14} />} Encerrar sessão
          </Button>
        </div>
      </div>
    </Card>
  );
}

export function LogFocusButton({ today }: { today: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <>
      <Button onClick={() => setOpen(true)}><Plus size={15} /> Registrar sessão</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Registrar sessão feita fora do cronômetro">
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          start(async () => {
            const r = await logFocus(String(f.get("intention")), Number(f.get("minutes")), String(f.get("day")), String(f.get("outcome") ?? ""));
            if (r.ok) { setOpen(false); setError(null); toast.success("Sessão registrada."); router.refresh(); } else setError(r.error);
          });
        }}>
          <Field label="Foco" htmlFor="lf-int"><Input id="lf-int" name="intention" required maxLength={300} autoFocus /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Minutos" htmlFor="lf-min"><Input id="lf-min" name="minutes" type="number" min={5} max={720} step={5} defaultValue={50} required /></Field>
            <Field label="Dia" htmlFor="lf-day"><Input id="lf-day" name="day" type="date" defaultValue={today} max={today} required /></Field>
          </div>
          <Field label="O que saiu" htmlFor="lf-out"><Textarea id="lf-out" name="outcome" rows={2} maxLength={1000} className="min-h-0" /></Field>
          {error && <p className="text-[12.5px] text-bad">{error}</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button><Button type="submit" variant="primary" disabled={pending}>Salvar</Button></div>
        </form>
      </Dialog>
    </>
  );
}
