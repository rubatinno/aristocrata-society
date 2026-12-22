import { requireStaff } from "@/lib/auth/session";
import { AppShell } from "@/components/shell/app-shell";
import { ADMIN_NAV } from "@/lib/nav";
import { unreadCount } from "@/lib/notifications";
import { isDemo } from "@/lib/db/client";
import { ViewBanner } from "@/components/admin/view-banner";
import { LiveBanner } from "@/components/live/live-banner";
import { liveForBanner } from "@/lib/live";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireStaff();
  const unread = await unreadCount(user.id);
  // Mentores/especialistas veem só o que é deles; itens só de admin ficam ocultos.
  const adminOnly = new Set(["/admin/equipe", "/admin/catalogo", "/admin/trajetorias", "/admin/competencias", "/admin/integracoes", "/admin/logs", "/admin/planos", "/admin/gestao", "/admin/financeiro", "/admin/controle", "/admin/aulas-mentoria", "/admin/chamadas", "/admin/alertas", "/admin/entregas", "/admin/relatorios", "/admin/personalizacao/etapas", "/admin/personalizacao/diagnostico", "/admin/personalizacao/rotina", "/admin/personalizacao/menu"]);
  // Mentor abre direto na Agenda: ela sai de "Agendamentos" e vira o primeiro item; "Visão geral" é só de admin.
  const agenda = ADMIN_NAV.flatMap((s) => s.items).find((i) => i.href === "/admin/calendario")!;
  const nav = user.isAdmin ? ADMIN_NAV : [
    { title: "Hoje", items: [agenda] },
    ...ADMIN_NAV.map((s) => ({ ...s, items: s.items.filter((i) => !adminOnly.has(i.href) && i.href !== "/admin" && i.href !== "/admin/calendario") })).filter((s) => s.items.length),
  ];
  const roleLabel = user.isAdmin ? "Superadministrador" : user.roles.includes("mentor") ? "Mentor" : "Especialista";
  return (
    <AppShell
      nav={nav}
      area="admin"
      demo={isDemo}
      unread={unread}
      user={{ fullName: user.fullName, email: user.email, avatarUrl: user.avatarUrl, roleLabel }}
      switchTo={user.isStudent ? { href: "/app", label: "Ir para minha área" } : undefined}
    >
      <LiveBanner live={await liveForBanner()} />
      <ViewBanner user={user} />
      {children}
    </AppShell>
  );
}
