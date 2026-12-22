"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Copy, Loader2, UserMinus, UserPlus } from "lucide-react";
import { Button, Field, Input, Select } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { createStudent, createStaff, resendInvite, removeStaffRoles } from "@/app/admin/actions";

function InviteResult({ link, emailed, onClose }: { link: string; emailed: boolean; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-[13.5px] text-fg"><Check size={16} className="text-ok" /> Acesso criado.</div>
      <p className="text-[13px] text-fg-2">
        {emailed ? "O convite foi enviado por e-mail. Você também pode copiar o link abaixo." : "O envio de e-mail não está configurado. Copie o link e envie para a pessoa por um canal seguro — ele vale por 7 dias e é de uso único."}
      </p>
      <div className="flex gap-2">
        <Input readOnly value={link} className="font-mono text-[12px]" onFocus={(e) => e.currentTarget.select()} />
        <Button onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true); toast.success("Link copiado."); }}>
          {copied ? <Check size={14} /> : <Copy size={14} />} Copiar
        </Button>
      </div>
      <div className="flex justify-end"><Button variant="primary" onClick={onClose}>Concluir</Button></div>
    </div>
  );
}

export function NewStudentButton({ mentors, defaultOpen }: { mentors: { id: string; full_name: string }[]; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  const [result, setResult] = useState<{ link: string; emailed: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const close = () => { setOpen(false); setResult(null); setError(null); router.replace("/admin/mentorados"); router.refresh(); };
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}><UserPlus size={15} /> Cadastrar mentorado</Button>
      <Dialog open={open} onClose={close} title={result ? "Convite gerado" : "Cadastrar mentorado"} description={result ? undefined : "A pessoa recebe um link individual para definir a senha e fazer o diagnóstico."}>
        {result ? <InviteResult {...result} onClose={close} /> : (
          <form className="space-y-4" onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            start(async () => {
              const r = await createStudent({ fullName: String(f.get("fullName")), email: String(f.get("email")), mentorId: String(f.get("mentorId") ?? "") });
              if (r.ok) setResult({ link: r.link, emailed: r.emailed });
              else setError(r.error);
            });
          }}>
            <Field label="Nome completo" htmlFor="fullName"><Input id="fullName" name="fullName" required autoFocus /></Field>
            <Field label="E-mail" htmlFor="email"><Input id="email" name="email" type="email" required /></Field>
            <Field label="Mentor responsável" htmlFor="mentorId">
              <Select id="mentorId" name="mentorId" defaultValue={mentors[0]?.id ?? ""}>
                <option value="">Definir depois</option>
                {mentors.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
              </Select>
            </Field>
            {error && <p className="text-[12.5px] text-bad">{error}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={close}>Cancelar</Button>
              <Button type="submit" variant="primary" disabled={pending}>{pending && <Loader2 size={14} className="animate-spin" />} Criar e gerar convite</Button>
            </div>
          </form>
        )}
      </Dialog>
    </>
  );
}

export function NewStaffButton() {
  const [open, setOpen] = useState(false);
  const [roles, setRoles] = useState<string[]>(["mentor"]);
  const [result, setResult] = useState<{ link: string; emailed: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const close = () => { setOpen(false); setResult(null); setError(null); router.refresh(); };
  const ROLES = [["mentor", "Mentor", "Acompanha os mentorados atribuídos."], ["specialist", "Especialista", "Atende áreas específicas (tráfego, copy, criativos…)."], ["superadmin", "Superadministrador", "Acesso total à plataforma."]] as const;
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}><UserPlus size={15} /> Adicionar à equipe</Button>
      <Dialog open={open} onClose={close} title={result ? "Convite gerado" : "Adicionar à equipe"}>
        {result ? <InviteResult {...result} onClose={close} /> : (
          <form className="space-y-4" onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            start(async () => {
              const r = await createStaff({ fullName: String(f.get("fullName")), email: String(f.get("email")), roles });
              if (r.ok) setResult({ link: r.link, emailed: r.emailed });
              else setError(r.error);
            });
          }}>
            <Field label="Nome completo" htmlFor="sfullName"><Input id="sfullName" name="fullName" required autoFocus /></Field>
            <Field label="E-mail" htmlFor="semail"><Input id="semail" name="email" type="email" required /></Field>
            <div>
              <div className="mb-2 text-[12.5px] font-medium text-fg-2">Papéis</div>
              <div className="space-y-1.5">
                {ROLES.map(([v, l, d]) => (
                  <label key={v} className="flex cursor-pointer items-start gap-2.5 rounded-md border border-line bg-bg-2 px-3 py-2.5">
                    <input type="checkbox" className="mt-0.5 accent-[#c8455c]" checked={roles.includes(v)} onChange={() => setRoles((r) => r.includes(v) ? r.filter((x) => x !== v) : [...r, v])} />
                    <span><span className="block text-[13px]">{l}</span><span className="text-[12px] text-fg-3">{d}</span></span>
                  </label>
                ))}
              </div>
            </div>
            {error && <p className="text-[12.5px] text-bad">{error}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={close}>Cancelar</Button>
              <Button type="submit" variant="primary" disabled={pending}>{pending && <Loader2 size={14} className="animate-spin" />} Criar e gerar convite</Button>
            </div>
          </form>
        )}
      </Dialog>
    </>
  );
}

export function ResendInviteButton({ userId }: { userId: string }) {
  const [result, setResult] = useState<{ link: string; emailed: boolean } | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => start(async () => {
        const r = await resendInvite(userId);
        if (r.ok) setResult({ link: r.link, emailed: r.emailed });
        else toast.error(r.error);
      })}>{pending && <Loader2 size={13} className="animate-spin" />} Gerar novo convite</Button>
      <Dialog open={!!result} onClose={() => setResult(null)} title="Novo convite">
        {result && <InviteResult {...result} onClose={() => setResult(null)} />}
      </Dialog>
    </>
  );
}

const PAPEL: Record<string, string> = { superadmin: "Superadmin", mentor: "Mentor", specialist: "Especialista" };

export function RemoveStaffButton({ userId, name, roles }: { userId: string; name: string; roles: string[] }) {
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<string[]>(roles);
  const [pending, start] = useTransition();
  const router = useRouter();
  const tudo = sel.length === roles.length;
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => { setSel(roles); setOpen(true); }} aria-label={`Remover ${name}`}><UserMinus size={14} /> Remover</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={`Remover ${name}`}>
        <div className="space-y-4">
          <p className="text-[13px] text-fg-2">Escolha o que tirar. Se tirar tudo, {name} sai da equipe e perde o acesso. O histórico de chamadas continua.</p>
          <div className="space-y-2">
            {roles.map((r) => (
              <label key={r} className="flex cursor-pointer items-center gap-3 rounded-xl border border-line px-4 py-3 text-[13.5px]">
                <input type="checkbox" checked={sel.includes(r)} onChange={(e) => setSel(e.target.checked ? [...sel, r] : sel.filter((x) => x !== r))} />
                {PAPEL[r] ?? r}
              </label>
            ))}
          </div>
          {sel.includes("mentor") && <p className="text-[12.5px] text-fg-3">Como mentor, deixa de aparecer para agendamento e os mentorados dele ficam sem mentor atribuído.</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button variant="primary" disabled={pending || !sel.length} onClick={() => start(async () => {
              const r = await removeStaffRoles(userId, sel);
              if (!r.ok) { toast.error(r.error); return; }
              toast.success(r.removida ? `${name} saiu da equipe.` : "Papéis removidos.");
              setOpen(false); router.refresh();
            })}>{pending && <Loader2 size={13} className="animate-spin" />} {tudo ? "Remover da equipe" : "Remover selecionados"}</Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
