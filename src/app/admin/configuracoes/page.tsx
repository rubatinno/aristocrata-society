import Link from "next/link";
import { requireMentor } from "@/lib/auth/session";
import { perfilMentor } from "@/lib/mentorias/gestao";
import { ActionForm } from "@/components/admin/action-form";
import { PasswordForm } from "@/components/settings/settings-forms";
import { Button, Card, EmptyState, Field, Input, PageHeader, Textarea, buttonClass } from "@/components/ui/primitives";
import { modoMentor, salvarPerfil } from "@/app/admin/paridade-actions";

export const metadata = { title: "Configurações" };

export default async function SettingsPage() {
  const staff = await requireMentor();
  const p = await perfilMentor(staff.id);
  const F = ({ name, label, type = "text", value }: { name: string; label: string; type?: string; value: string | number | null }) => (
    <Field label={label} htmlFor={`cf-${name}`}><Input id={`cf-${name}`} name={name} type={type} step={type === "number" ? "any" : undefined} defaultValue={value ?? ""} /></Field>
  );
  return (
    <>
      <PageHeader title="Configurações" description="Seu perfil público, as regras da sessão de mentoria e sua senha."
        actions={<>
          <Link href="/admin/disponibilidade" className={buttonClass("outline", "sm")}>Disponibilidade e Google Calendar</Link>
          {staff.isAdmin && staff.roles.includes("mentor") && <form action={modoMentor}><Button size="sm">Entrar no Modo Mentor</Button></form>}
        </>} />
      <div className="max-w-3xl space-y-5">
        {!p ? <Card><EmptyState title="Você ainda não tem perfil de mentor" /></Card> : (
          <Card className="p-6">
            <ActionForm action={salvarPerfil} className="grid gap-4 sm:grid-cols-2">
              <F name="full_name" label="Nome" value={p.full_name} />
              <F name="headline" label="Frase de apresentação" value={p.headline} />
              <F name="slug" label="Seu link (identificador)" value={p.slug} />
              <F name="timezone" label="Fuso horário" value={p.timezone} />
              <F name="meeting_location" label="Local da chamada" value={p.meeting_location} />
              <F name="avatar_url" label="Foto (link)" value={p.avatar_url} />
              <F name="session_duration_minutes" label="Duração da chamada (min)" type="number" value={p.session_duration_minutes} />
              <F name="buffer_minutes" label="Intervalo entre chamadas (min)" type="number" value={p.buffer_minutes} />
              <F name="booking_window_days" label="Antecedência máxima (dias)" type="number" value={p.booking_window_days} />
              <F name="min_notice_hours" label="Antecedência mínima (horas)" type="number" value={p.min_notice_hours} />
              <div className="sm:col-span-2"><Field label="Instruções para quem agenda" htmlFor="cf-bi"><Textarea id="cf-bi" name="booking_instructions" defaultValue={p.booking_instructions ?? ""} /></Field></div>
              <div className="flex justify-end sm:col-span-2"><Button type="submit" variant="primary">Salvar</Button></div>
            </ActionForm>
          </Card>
        )}
        <PasswordForm />
      </div>
    </>
  );
}
