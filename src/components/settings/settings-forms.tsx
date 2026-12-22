"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Camera, Loader2, Trash2 } from "lucide-react";
import { Avatar, Button, Card, Field, Input, Select } from "@/components/ui/primitives";
import { changePassword, updateAvatar, updateProfile } from "@/app/app/actions";

const TIMEZONES = ["America/Sao_Paulo", "America/Manaus", "America/Belem", "America/Fortaleza", "America/Recife", "America/Cuiaba", "America/Rio_Branco", "America/Noronha", "Europe/Lisbon", "America/New_York", "Europe/London"];

export function ProfileForm({ fullName, email, timezone }: { fullName: string; email: string; timezone: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Card className="p-6">
      <div className="text-[16px] font-semibold">Dados da conta</div>
      <form className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        start(async () => {
          const r = await updateProfile({ fullName: String(f.get("fullName")), timezone: String(f.get("timezone")) });
          if (r.ok) { toast.success("Perfil atualizado."); router.refresh(); } else toast.error(r.error);
        });
      }}>
        <Field label="Nome completo" htmlFor="pf-name"><Input id="pf-name" name="fullName" defaultValue={fullName} required maxLength={120} /></Field>
        <Field label="E-mail" htmlFor="pf-email" hint="Para trocar o e-mail, fale com a equipe."><Input id="pf-email" value={email} disabled /></Field>
        <Field label="Fuso horário" htmlFor="pf-tz">
          <Select id="pf-tz" name="timezone" defaultValue={timezone}>{[...new Set([timezone, ...TIMEZONES])].map((t) => <option key={t} value={t}>{t.replace("_", " ")}</option>)}</Select>
        </Field>
        <div className="flex items-end justify-end sm:col-span-2"><Button type="submit" variant="primary" disabled={pending}>{pending && <Loader2 size={14} className="animate-spin" />} Salvar</Button></div>
      </form>
    </Card>
  );
}

export function PasswordForm() {
  const [pending, start] = useTransition();
  return (
    <Card className="p-6">
      <div className="text-[16px] font-semibold">Senha</div>
      <p className="mt-1 text-[12.5px] text-fg-3">Ao trocar a senha, as outras sessões abertas são encerradas.</p>
      <form className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        if (f.get("next") !== f.get("confirm")) return void toast.error("As senhas não coincidem.");
        start(async () => {
          const r = await changePassword({ current: String(f.get("current")), next: String(f.get("next")) });
          if (r.ok) { toast.success("Senha alterada."); form.reset(); } else toast.error(r.error);
        });
      }}>
        <Field label="Senha atual" htmlFor="pw-cur"><Input id="pw-cur" name="current" type="password" autoComplete="current-password" required /></Field>
        <div className="hidden sm:block" />
        <Field label="Nova senha" htmlFor="pw-new" hint="Mínimo de 10 caracteres, com letras e números."><Input id="pw-new" name="next" type="password" autoComplete="new-password" required /></Field>
        <Field label="Confirme a nova senha" htmlFor="pw-conf"><Input id="pw-conf" name="confirm" type="password" autoComplete="new-password" required /></Field>
        <div className="flex justify-end sm:col-span-2"><Button type="submit" disabled={pending}>{pending && <Loader2 size={14} className="animate-spin" />} Alterar senha</Button></div>
      </form>
    </Card>
  );
}

/** Corta o centro em quadrado e reduz para 256 px no navegador: o servidor só recebe a foto pronta. */
async function toSquareDataUrl(file: File, size = 256): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.86);
}

export function AvatarForm({ fullName, avatarUrl }: { fullName: string; avatarUrl: string | null }) {
  const [pending, start] = useTransition();
  const [preview, setPreview] = useState<string | null>(avatarUrl);
  const router = useRouter();
  const save = (v: string | null) => start(async () => {
    const r = await updateAvatar(v);
    if (r.ok) { setPreview(v); toast.success(v ? "Foto atualizada." : "Foto removida."); router.refresh(); } else toast.error(r.error);
  });
  return (
    <Card className="flex flex-wrap items-center gap-5 p-6">
      <Avatar name={fullName} src={preview} size={84} />
      <div className="min-w-0 flex-1">
        <div className="text-[16px] font-semibold">Foto do perfil</div>
        <p className="mt-1 text-[13px] text-fg-3">Aparece no menu e para o seu mentor. JPG, PNG ou WebP; cortamos no centro em quadrado.</p>
      </div>
      <div className="flex gap-2">
        <label className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-gold px-4 text-[13.5px] font-semibold text-on-gold hover:brightness-105 ${pending ? "pointer-events-none opacity-60" : ""}`}>
          {pending ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} />} {preview ? "Trocar foto" : "Adicionar foto"}
          <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" className="sr-only" onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (f.size > 15 * 1024 * 1024) { toast.error("Imagem acima de 15 MB."); return; }
            try { save(await toSquareDataUrl(f)); } catch { toast.error("Não consegui ler essa imagem. Tente um JPG ou PNG."); }
          }} />
        </label>
        {preview && <Button variant="ghost" disabled={pending} onClick={() => save(null)}><Trash2 size={15} /> Remover</Button>}
      </div>
    </Card>
  );
}
