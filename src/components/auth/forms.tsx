"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Button, Field, Input } from "@/components/ui/primitives";
import { loginAction, requestResetAction, setPasswordAction, setupAction, signupAction, type FormState } from "@/app/(auth)/actions";

function FormMessage({ state }: { state: FormState }) {
  if (!state) return null;
  if (state.error) return <p role="alert" className="rounded-md border border-bad/30 bg-bad-ghost px-3 py-2 text-[12.5px] text-[#e8a0a0]">{state.error}</p>;
  if (state.ok) return <p role="status" className="rounded-md border border-ok/30 bg-ok-ghost px-3 py-2 text-[12.5px] text-[#a9c9b5]">{state.ok}</p>;
  return null;
}

function PasswordInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={show ? "text" : "password"} className="pr-10" />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Ocultar senha" : "Mostrar senha"}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-fg-3 hover:text-fg transition-colors">
        {show ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
    </div>
  );
}

function Submit({ pending, children }: { pending: boolean; children: React.ReactNode }) {
  return (
    <Button type="submit" variant="primary" size="lg" className="w-full justify-center" disabled={pending}>
      {pending ? <Loader2 size={16} className="animate-spin" /> : null}
      {children}
    </Button>
  );
}

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(loginAction, undefined);
  const [perfil, setPerfil] = useState<"mentorado" | "mentor">("mentorado");
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <input type="hidden" name="perfil" value={perfil} />
      <div role="radiogroup" aria-label="Entrar como" className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-elevated p-1">
        {(["mentorado", "mentor"] as const).map((p) => (
          <button key={p} type="button" role="radio" aria-checked={perfil === p} onClick={() => setPerfil(p)}
            className={"h-9 rounded-lg text-[13px] font-semibold transition-colors " + (perfil === p ? "bg-gold text-on-gold" : "text-fg-3 hover:text-fg")}>
            {p === "mentorado" ? "Sou mentorado" : "Sou mentor"}
          </button>
        ))}
      </div>
      <Field label="E-mail" htmlFor="email"><Input id="email" name="email" type="email" autoComplete="email" required autoFocus /></Field>
      <div>
        <div className="flex items-baseline justify-between">
          <label htmlFor="password" className="block text-[12.5px] font-medium text-fg-2 mb-1.5">Senha</label>
          <Link href="/esqueci-senha" className="text-[12px] text-fg-3 hover:text-gold transition-colors">Esqueci minha senha</Link>
        </div>
        <PasswordInput id="password" name="password" autoComplete="current-password" required />
      </div>
      <FormMessage state={state} />
      <Submit pending={pending}>Entrar</Submit>
    </form>
  );
}

export function ResetRequestForm() {
  const [state, action, pending] = useActionState(requestResetAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <Field label="E-mail da sua conta" htmlFor="email"><Input id="email" name="email" type="email" autoComplete="email" required autoFocus /></Field>
      <FormMessage state={state} />
      <Submit pending={pending}>Enviar link de redefinição</Submit>
    </form>
  );
}

export function SetPasswordForm({ token, kind, cta }: { token: string; kind: "invite" | "password_reset"; cta: string }) {
  const [state, action, pending] = useActionState(setPasswordAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="kind" value={kind} />
      <Field label="Nova senha" htmlFor="password" hint="Mínimo de 10 caracteres, com letras e números.">
        <PasswordInput id="password" name="password" autoComplete="new-password" required autoFocus />
      </Field>
      <Field label="Confirme a senha" htmlFor="confirm"><PasswordInput id="confirm" name="confirm" autoComplete="new-password" required /></Field>
      <FormMessage state={state} />
      <Submit pending={pending}>{cta}</Submit>
    </form>
  );
}

export function SetupForm() {
  const [state, action, pending] = useActionState(setupAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <Field label="Nome completo" htmlFor="fullName"><Input id="fullName" name="fullName" required autoFocus /></Field>
      <Field label="E-mail" htmlFor="email"><Input id="email" name="email" type="email" required /></Field>
      <Field label="Senha" htmlFor="password" hint="Mínimo de 10 caracteres, com letras e números.">
        <PasswordInput id="password" name="password" autoComplete="new-password" required />
      </Field>
      <label className="flex items-center gap-2.5 text-[13px] text-fg-2 cursor-pointer select-none">
        <input type="checkbox" name="alsoMentor" defaultChecked className="accent-[#c8455c] h-3.5 w-3.5" />
        Também atuo como mentor
      </label>
      <FormMessage state={state} />
      <Submit pending={pending}>Criar superadministrador</Submit>
    </form>
  );
}

export function SignupForm() {
  const [state, action, pending] = useActionState(signupAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <Field label="Nome completo" htmlFor="fullName"><Input id="fullName" name="fullName" autoComplete="name" required autoFocus maxLength={120} /></Field>
      <Field label="E-mail" htmlFor="email"><Input id="email" name="email" type="email" autoComplete="email" required /></Field>
      <Field label="WhatsApp com DDD" htmlFor="phone"><Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(11) 99999-9999" required /></Field>
      <Field label="Senha" htmlFor="password" hint="Mínimo de 10 caracteres, com letras e números.">
        <PasswordInput id="password" name="password" autoComplete="new-password" required />
      </Field>
      <Field label="Confirme a senha" htmlFor="confirm"><PasswordInput id="confirm" name="confirm" autoComplete="new-password" required /></Field>
      <FormMessage state={state} />
      <Submit pending={pending}>Criar minha conta</Submit>
      <p className="text-center text-[12.5px] text-fg-3">Já tem conta? <Link href="/login" className="text-gold-light hover:underline">Entrar</Link></p>
    </form>
  );
}
