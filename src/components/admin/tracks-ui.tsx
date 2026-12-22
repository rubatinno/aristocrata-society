"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Eye, EyeOff, Loader2, Pencil, Plus } from "lucide-react";
import { Button, Field, Input, Textarea } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { createSkill, movePhase, savePhase, setPhaseActive } from "@/app/admin/actions";
import { cn } from "@/lib/utils";

export interface PhaseForm { id?: string; trackId: string; name: string; objective: string; description: string; criteria: string[]; deliverables: string[]; mandatory: string[]; complementary: string[] }

export function PhaseEditor({ initial, lessons, trigger }: { initial: PhaseForm; lessons: { id: string; title: string }[]; trigger: "new" | "edit" }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(initial);
  const [pending, start] = useTransition();
  const router = useRouter();
  const cycle = (id: string) => setF((p) => p.mandatory.includes(id) ? { ...p, mandatory: p.mandatory.filter((x) => x !== id), complementary: [...p.complementary, id] }
    : p.complementary.includes(id) ? { ...p, complementary: p.complementary.filter((x) => x !== id) } : { ...p, mandatory: [...p.mandatory, id] });
  return (
    <>
      {trigger === "new" ? <Button size="sm" onClick={() => { setF(initial); setOpen(true); }}><Plus size={14} /> Nova fase</Button>
        : <button onClick={() => { setF(initial); setOpen(true); }} className="rounded-lg p-1.5 text-fg-3 hover:bg-hover hover:text-fg" aria-label="Editar fase"><Pencil size={14} /></button>}
      <Dialog open={open} onClose={() => setOpen(false)} wide title={trigger === "new" ? "Nova fase" : `Editar fase`}
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button><Button variant="primary" disabled={pending} onClick={() => start(async () => {
          const r = await savePhase({ ...f, criteria: f.criteria.filter((x) => x.trim()), deliverables: f.deliverables.filter((x) => x.trim()) });
          if (r.ok) { toast.success("Fase salva."); setOpen(false); router.refresh(); } else toast.error(r.error);
        })}>{pending && <Loader2 size={14} className="animate-spin" />} Salvar</Button></>}>
        <div className="space-y-4">
          <Field label="Nome" htmlFor="ph-n"><Input id="ph-n" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Objetivo" htmlFor="ph-o"><Input id="ph-o" value={f.objective} onChange={(e) => setF({ ...f, objective: e.target.value })} /></Field>
          <Field label="Descrição" htmlFor="ph-d"><Textarea id="ph-d" rows={2} className="min-h-0" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Critérios de conclusão (um por linha)" htmlFor="ph-c"><Textarea id="ph-c" rows={4} className="min-h-0" value={f.criteria.join("\n")} onChange={(e) => setF({ ...f, criteria: e.target.value.split("\n") })} /></Field>
            <Field label="Entregáveis (um por linha)" htmlFor="ph-e"><Textarea id="ph-e" rows={4} className="min-h-0" value={f.deliverables.join("\n")} onChange={(e) => setF({ ...f, deliverables: e.target.value.split("\n") })} /></Field>
          </div>
          <div>
            <div className="mb-2 text-[12.5px] font-medium text-fg-2">Aulas da fase <span className="text-fg-3">— clique para alternar: obrigatória → complementar → fora</span></div>
            {lessons.length === 0 ? <p className="text-[12.5px] text-fg-3">O catálogo ainda está vazio.</p> : (
              <div className="flex max-h-56 flex-wrap gap-2 overflow-y-auto">
                {lessons.map((l) => {
                  const m = f.mandatory.includes(l.id), c = f.complementary.includes(l.id);
                  return <button key={l.id} type="button" onClick={() => cycle(l.id)} className={cn("h-8 rounded-full border px-3 text-[12.5px] transition-colors", m ? "border-gold bg-gold text-on-gold font-medium" : c ? "border-gold/40 bg-gold-ghost text-gold-light" : "border-line text-fg-2 hover:text-fg")}>{l.title}{m ? " · obrigatória" : c ? " · complementar" : ""}</button>;
                })}
              </div>
            )}
          </div>
        </div>
      </Dialog>
    </>
  );
}

export function PhaseControls({ id, active }: { id: string; active: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) => start(async () => { const r = await fn(); if (!r.ok) toast.error(r.error); else router.refresh(); });
  return (
    <div className="flex items-center">
      <button disabled={pending} onClick={() => run(() => movePhase(id, -1))} className="rounded-lg p-1.5 text-fg-3 hover:bg-hover hover:text-fg" aria-label="Subir"><ArrowUp size={14} /></button>
      <button disabled={pending} onClick={() => run(() => movePhase(id, 1))} className="rounded-lg p-1.5 text-fg-3 hover:bg-hover hover:text-fg" aria-label="Descer"><ArrowDown size={14} /></button>
      <button disabled={pending} onClick={() => run(() => setPhaseActive(id, !active))} className="rounded-lg p-1.5 text-fg-3 hover:bg-hover hover:text-fg" aria-label={active ? "Desativar" : "Ativar"} title={active ? "Desativar fase" : "Ativar fase"}>{active ? <Eye size={14} /> : <EyeOff size={14} />}</button>
    </div>
  );
}

export function NewSkillForm() {
  const [name, setName] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await createSkill(name); if (r.ok) { toast.success("Competência criada."); setName(""); router.refresh(); } else toast.error(r.error); }); }}>
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nova competência" className="w-64" />
      <Button type="submit" variant="primary" disabled={pending || name.trim().length < 2}><Plus size={15} /> Adicionar</Button>
    </form>
  );
}
