import { requireStudent } from "@/lib/auth/session";
import { AppShell } from "@/components/shell/app-shell";
import { STUDENT_NAV } from "@/lib/nav";
import { unreadCount } from "@/lib/notifications";
import { isDemo } from "@/lib/db/client";
import { getSetting } from "@/lib/settings";
import { menteeStanding } from "@/lib/mentorias/service";
import { ViewBanner } from "@/components/admin/view-banner";
import { LiveBanner } from "@/components/live/live-banner";
import { liveForBanner } from "@/lib/live";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const user = await requireStudent();
  const unread = await unreadCount(user.id);
  // Personalização › Menu do mentorado: itens ocultos saem da barra lateral e da busca.
  const { ocultos } = await getSetting("menu");
  const hidden = new Set(ocultos);
  const standing = await menteeStanding(user.email).catch(() => null);
  const nav = STUDENT_NAV.map((s) => ({ ...s, items: s.items.filter((i) => !hidden.has(i.href)) })).filter((s) => s.items.length);
  return (
    <AppShell
      nav={nav}
      area="student"
      demo={isDemo}
      unread={unread}
      user={{ fullName: user.fullName, email: user.email, avatarUrl: user.avatarUrl, roleLabel: "Mentorado" }}
      switchTo={user.isStaff ? { href: "/admin", label: "Ir para administração" } : undefined}
    >
      <LiveBanner live={await liveForBanner()} />
      <ViewBanner user={user} />
      {standing?.ended && (
        <div className="mb-5 rounded-2xl border border-bad/30 bg-bad-ghost px-5 py-4 text-[13px] text-[#e59393]">
          <span className="font-semibold">Sua mentoria chegou ao fim</span>
          {" · "}{standing.ended.reason === "calls" ? "todas as chamadas do seu plano foram realizadas" : "o prazo do seu plano terminou"}. Novas chamadas ficam bloqueadas.
          <a href="https://delfrancco.com/whatsapp" target="_blank" rel="noopener noreferrer" className="ml-3 inline-flex rounded-full bg-gold px-4 py-1.5 text-[12.5px] font-semibold text-[#14110a] hover:opacity-90">Renovar mentoria</a>
        </div>
      )}
      {children}
    </AppShell>
  );
}
