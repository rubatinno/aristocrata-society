import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { asUser } from "@/lib/db/client";
import { Badge, Card, PageHeader, buttonClass } from "@/components/ui/primitives";
import { UniversityConfigForm } from "@/components/admin/university-config";
import { universityStatus } from "@/lib/university/provider";
import { listMentors, schedulerConfigured } from "@/lib/scheduler/client";
import { emailConfigured } from "@/lib/email";
import { relativeTime } from "@/lib/utils";

export const metadata = { title: "Integrações" };

function Status({ ok, label }: { ok: boolean | "pending"; label: string }) {
  return <Badge tone={ok === true ? "ok" : ok === "pending" ? "neutral" : "gold"}>{label}</Badge>;
}

export default async function IntegrationsPage() {
  const admin = await requireAdmin();
  const [uni] = await asUser(admin.id, (tx) => tx.q<{ method: string | null; config: { baseUrl?: string; notes?: string }; last_sync_at: Date | null }>(`select method, config, last_sync_at from integration_connections where provider = 'university'`));
  const us = universityStatus(uni?.method ?? null);
  let scheduler: { ok: boolean; detail: string } = { ok: false, detail: "Defina SCHEDULER_API_URL e SCHEDULER_API_KEY no servidor." };
  if (schedulerConfigured()) {
    try { const m = await listMentors(); scheduler = { ok: true, detail: `Conectado · ${m.length} mentor(es) com agenda ativa` }; }
    catch (e) { scheduler = { ok: false, detail: `Falha ao conectar: ${(e as Error).message}` }; }
  }
  const PLANNED = [
    ["Google Calendar e Google Meet", "Os mentores já sincronizam pelo sistema de mentorias; a sincronização da rotina do mentorado entra na fase 4.", 4],
    ["Mentor IA (Claude)", "Assistente com RAG sobre aulas e documentos autorizados. Exige ANTHROPIC_API_KEY.", 5],
    ["Gravação e transcrição (Recall.ai)", "Depende de validação técnica e consentimento dos participantes.", 5],
    ["Trigger · WhatsApp", "Notificações por WhatsApp, mediante API e permissões.", 6],
    ["Escalonador · Zenly · Dracul Payments", "Métricas e resultados das operações — sem presumir endpoints não documentados.", 6],
  ] as const;
  return (
    <>
      <PageHeader title="Integrações" description="Estado real de cada conexão. Segredos ficam só nas variáveis de ambiente do servidor, nunca no banco ou no navegador." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-6">
          <div className="flex items-start justify-between gap-3"><div><div className="text-[16px] font-semibold">Aristocrata University</div><p className="mt-1 text-[12.5px] text-fg-3">Fonte oficial das aulas. Última sincronização: {relativeTime(uni?.last_sync_at ?? null)}.</p></div>
            <Status ok={us.configured} label={us.configured ? "Configurada" : "Pendente"} /></div>
          {!us.configured && <p className="mt-3 rounded-xl border border-gold/20 bg-gold-ghost px-3.5 py-2.5 text-[12.5px] text-gold-light">{us.reason} <span className="text-fg-2">Ação: {us.action}</span></p>}
          <UniversityConfigForm method={uni?.method ?? "json"} baseUrl={uni?.config?.baseUrl ?? ""} notes={uni?.config?.notes ?? ""} />
          <Link href="/admin/catalogo?importar=1" className={buttonClass("outline", "sm", "mt-2")}>Importar catálogo agora</Link>
        </Card>
        <div className="space-y-5">
          <Card className="p-6">
            <div className="flex items-start justify-between gap-3"><div><div className="text-[16px] font-semibold">Sistema de mentorias (agendamento)</div><p className="mt-1 text-[12.5px] text-fg-3">societyagendamentos.app — fonte de verdade de mentores, horários e chamadas.</p></div><Status ok={scheduler.ok} label={scheduler.ok ? "Conectado" : "Desconectado"} /></div>
            <p className="mt-3 text-[13px] text-fg-2">{scheduler.detail}</p>
          </Card>
          <Card className="p-6">
            <div className="flex items-start justify-between gap-3"><div><div className="text-[16px] font-semibold">E-mail transacional (Resend)</div><p className="mt-1 text-[12.5px] text-fg-3">Convites e recuperação de senha.</p></div><Status ok={emailConfigured()} label={emailConfigured() ? "Configurado" : "Desativado"} /></div>
            {!emailConfigured() && <p className="mt-3 text-[13px] text-fg-2">Sem RESEND_API_KEY e EMAIL_FROM, os links de convite aparecem no painel para a equipe copiar e enviar.</p>}
          </Card>
        </div>
      </div>
      <h2 className="mb-4 mt-10 text-[18px] font-semibold">Previstas no roadmap</h2>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {PLANNED.map(([n, d, ph]) => (
          <Card key={n} className="p-5"><div className="flex items-start justify-between gap-3"><div className="text-[14.5px] font-semibold">{n}</div><Status ok="pending" label={`Fase ${ph}`} /></div><p className="mt-2 text-[12.5px] leading-relaxed text-fg-3">{d}</p></Card>
        ))}
      </div>
    </>
  );
}
