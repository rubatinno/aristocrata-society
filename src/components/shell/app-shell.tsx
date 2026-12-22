"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { Command } from "cmdk";
import {
  Bell, ChevronsLeft, ChevronsRight, ChevronRight, LogOut, Menu, Search, X, ArrowLeftRight, Plus, Check,
} from "lucide-react";
import { Wordmark } from "@/components/brand/logo";
import { Avatar, Kbd, Tooltip } from "@/components/ui/primitives";
import { NavIcon } from "./icon";
import type { NavItem, NavSection } from "@/lib/nav";
import { cn, relativeTime } from "@/lib/utils";
import { logoutAction } from "@/app/(auth)/actions";
import { listNotificationsAction, markNotificationsReadAction } from "@/app/shell-actions";

interface ShellUser {
  fullName: string;
  email: string;
  avatarUrl: string | null;
  roleLabel: string;
}

export function AppShell({
  nav, user, area, switchTo, unread, demo, children,
}: {
  nav: NavSection[];
  user: ShellUser;
  area: "student" | "admin";
  switchTo?: { href: string; label: string };
  unread: number;
  demo: boolean;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("ap:sidebar") === "1");
    } catch {}
  }, []);
  useEffect(() => setMobileOpen(false), [pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toggle = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem("ap:sidebar", c ? "0" : "1");
      } catch {}
      return !c;
    });

  const allItems = useMemo(() => nav.flatMap((s) => s.items), [nav]);
  const active = useMemo(() => {
    const matches = allItems.filter((i) => i.ready && (pathname === i.href || pathname.startsWith(`${i.href}/`)));
    return matches.sort((a, b) => b.href.length - a.href.length)[0];
  }, [allItems, pathname]);

  const sidebar = (isMobile: boolean) => {
    const mini = collapsed && !isMobile;
    return (
      <div className="flex h-full flex-col">
        <div className={cn("flex items-center pt-6 pb-5", mini ? "justify-center px-0" : "justify-between px-5")}>
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={user.fullName} src={user.avatarUrl} size={mini ? 36 : 42} />
            {!mini && (
              <div className="min-w-0 leading-tight">
                <div className="truncate text-[15px] font-semibold text-fg">{user.fullName.split(" ").slice(0, 2).join(" ")}</div>
                <div className="mt-0.5 truncate text-[12px] text-fg-3">{user.roleLabel}</div>
              </div>
            )}
          </div>
          {isMobile && (
            <button onClick={() => setMobileOpen(false)} className="p-1.5 text-fg-3 hover:text-fg" aria-label="Fechar menu"><X size={18} /></button>
          )}
        </div>
        <nav className="flex-1 overflow-y-auto py-3" aria-label="Navegação principal">
          {nav.map((section) => (
            <div key={section.title} className="mb-6">
              {!mini && <div className="px-6 pb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-3">{section.title}</div>}
              {mini && <div className="mx-auto mb-2 h-px w-5 bg-line" />}
              <ul className={cn("space-y-1", mini ? "px-2" : "px-4")}>
                {section.items.map((item) => (
                  <li key={item.href}><SideItem item={item} active={active?.href === item.href} mini={mini} /></li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className={cn("border-t border-line-soft px-4 py-4", mini && "flex flex-col items-center gap-2 px-2")}>
          {switchTo && (
            mini ? (
              <Tooltip label={switchTo.label}>
                <Link href={switchTo.href} className="flex h-10 w-10 items-center justify-center rounded-xl text-fg-3 hover:bg-elevated hover:text-fg"><ArrowLeftRight size={16} /></Link>
              </Tooltip>
            ) : (
              <Link href={switchTo.href} className="mb-2 flex h-10 items-center gap-3 rounded-xl px-3 text-[13px] text-fg-2 hover:bg-elevated hover:text-fg transition-colors">
                <ArrowLeftRight size={16} /> {switchTo.label}
              </Link>
            )
          )}
          <div className={cn("flex items-center", mini ? "flex-col gap-2" : "justify-between px-1")}>
            <Link href={area === "admin" ? "/admin" : "/app"} aria-label="Início"><Wordmark collapsed={mini} /></Link>
            <form action={logoutAction}>
              <Tooltip label="Sair" side={mini ? "right" : "top"}>
                <button type="submit" className="flex h-9 w-9 items-center justify-center rounded-xl text-fg-3 hover:bg-elevated hover:text-fg transition-colors" aria-label="Sair"><LogOut size={15} /></button>
              </Tooltip>
            </form>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-dvh">
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 border-r border-line-soft bg-bg transition-[width] duration-200 ease-out md:block",
          collapsed ? "w-[76px]" : "w-[272px]",
        )}
      >
        {sidebar(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/60 animate-fade-in" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[284px] border-r border-line bg-bg animate-rise">{sidebar(true)}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {demo && (
          <div className="print:hidden border-b border-gold/20 bg-gold-ghost px-4 py-1.5 text-center text-[11.5px] tracking-wide text-gold-light">
            AMBIENTE DE DEMONSTRAÇÃO · dados fictícios, isolados da produção
          </div>
        )}
        <header className="sticky top-0 z-30 flex h-[76px] items-center gap-3 bg-bg/80 px-4 backdrop-blur-xl md:px-8 lg:px-12">
          <button onClick={() => setMobileOpen(true)} className="-ml-1 p-1.5 text-fg-2 md:hidden" aria-label="Abrir menu"><Menu size={18} /></button>
          <button onClick={toggle} className="hidden -ml-2 h-7 w-7 items-center justify-center rounded-md text-fg-3 hover:bg-elevated hover:text-fg md:flex" aria-label={collapsed ? "Expandir menu" : "Recolher menu"}>
            {collapsed ? <ChevronsRight size={15} /> : <ChevronsLeft size={15} />}
          </button>
          <Breadcrumbs area={area} activeLabel={active?.label} pathname={pathname} activeHref={active?.href} />
          <div className="ml-auto flex items-center gap-3">
            <button
              onClick={() => setPaletteOpen(true)}
              className="hidden h-11 items-center gap-2.5 rounded-2xl border border-line bg-surface pl-4 pr-2 text-[13.5px] text-fg-3 hover:border-[#3a3430] hover:text-fg-2 transition-colors sm:flex sm:w-72"
            >
              <Search size={16} /> Buscar qualquer coisa
              <span className="ml-auto flex gap-0.5"><Kbd>⌘</Kbd><Kbd>K</Kbd></span>
            </button>
            <button onClick={() => setPaletteOpen(true)} className="flex h-8 w-8 items-center justify-center rounded-md text-fg-2 sm:hidden" aria-label="Buscar"><Search size={16} /></button>
            <Notifications initialUnread={unread} />
          </div>
        </header>
        <main className="flex-1 px-4 pb-12 pt-2 md:px-8 lg:px-12">
          <div className="mx-auto w-full max-w-[1320px] animate-fade-in">{children}</div>
        </main>
      </div>

      <Palette open={paletteOpen} onOpenChange={setPaletteOpen} items={allItems} area={area} switchTo={switchTo} />
    </div>
  );
}

function SideItem({ item, active, mini }: { item: NavItem; active: boolean; mini: boolean }) {
  const base = cn(
    "relative flex items-center text-[14px] transition-colors duration-150",
    mini ? "h-11 w-11 justify-center mx-auto rounded-xl" : "h-11 gap-3 px-4 rounded-xl",
  );
  if (!item.ready) {
    const label = `${item.label} · chega na fase ${item.phase}`;
    const inner = (
      <span className={cn(base, "cursor-not-allowed text-fg-3/50")} aria-disabled="true">
        <NavIcon name={item.icon} size={18} strokeWidth={1.6} />
        {!mini && <><span className="truncate">{item.label}</span><span className="ml-auto rounded-full border border-line px-1.5 text-[10px] text-fg-3/70">F{item.phase}</span></>}
      </span>
    );
    return <Tooltip label={label}>{inner}</Tooltip>;
  }
  const link = (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(base, active ? "bg-gold font-semibold text-on-gold" : "text-fg-2 hover:bg-elevated hover:text-fg")}
    >
      <NavIcon name={item.icon} size={18} strokeWidth={active ? 2 : 1.6} />
      {!mini && <span className="truncate">{item.label}</span>}
    </Link>
  );
  return mini ? <Tooltip label={item.label}>{link}</Tooltip> : link;
}

function Breadcrumbs({ area, activeLabel, activeHref, pathname }: { area: string; activeLabel?: string; activeHref?: string; pathname: string }) {
  const root = area === "admin" ? { label: "Administração", href: "/admin" } : { label: "Society", href: "/app" };
  const deeper = activeHref && pathname !== activeHref;
  return (
    <nav aria-label="Trilha" className="flex min-w-0 items-center gap-1.5 text-[13px]">
      <Link href={root.href} className="text-fg-3 hover:text-fg-2 transition-colors">{root.label}</Link>
      {activeLabel && activeHref !== root.href && (
        <>
          <ChevronRight size={13} className="text-fg-3/60" />
          <Link href={activeHref!} className={cn("truncate", deeper ? "text-fg-3 hover:text-fg-2" : "text-fg")}>{activeLabel}</Link>
        </>
      )}
      {deeper && (
        <>
          <ChevronRight size={13} className="text-fg-3/60" />
          <span className="truncate text-fg">Detalhe</span>
        </>
      )}
    </nav>
  );
}

type Notif = { id: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string };

function Notifications({ initialUnread }: { initialUnread: number }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notif[] | null>(null);
  const [unread, setUnread] = useState(initialUnread);
  const [, start] = useTransition();
  const router = useRouter();

  const load = () => {
    setOpen((o) => !o);
    if (!open) start(async () => setItems(await listNotificationsAction()));
  };
  const markAll = () =>
    start(async () => {
      await markNotificationsReadAction();
      setUnread(0);
      setItems((it) => it?.map((n) => ({ ...n, read_at: n.read_at ?? new Date().toISOString() })) ?? null);
    });

  return (
    <div className="relative">
      <button onClick={load} className="relative flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface text-fg-2 hover:bg-elevated hover:text-fg transition-colors" aria-label={`Notificações${unread ? `, ${unread} não lidas` : ""}`}>
        <Bell size={16} />
        {unread > 0 && <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-gold ring-2 ring-surface" />}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-14 z-50 w-[360px] rounded-2xl border border-line bg-elevated shadow-[0_16px_40px_-12px_rgb(0_0_0/0.6)] animate-rise">
            <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
              <span className="text-[12.5px] font-medium">Notificações</span>
              {unread > 0 && <button onClick={markAll} className="flex items-center gap-1 text-[11.5px] text-fg-3 hover:text-fg"><Check size={12} /> Marcar como lidas</button>}
            </div>
            <div className="max-h-[360px] overflow-y-auto">
              {items === null ? (
                <div className="space-y-2 p-3.5">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-10" />)}</div>
              ) : items.length === 0 ? (
                <div className="px-4 py-10 text-center text-[12.5px] text-fg-3">Nenhuma notificação por enquanto.</div>
              ) : (
                items.map((n) => (
                  <button key={n.id} onClick={() => { setOpen(false); if (n.link) router.push(n.link); }}
                    className="flex w-full gap-2.5 border-b border-line-soft px-3.5 py-3 text-left last:border-0 hover:bg-hover transition-colors">
                    <span className={cn("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-gold")} />
                    <span className="min-w-0">
                      <span className="block text-[12.5px] text-fg">{n.title}</span>
                      {n.body && <span className="mt-0.5 block text-[12px] text-fg-3 line-clamp-2">{n.body}</span>}
                      <span className="mt-1 block text-[11px] text-fg-3/80">{relativeTime(n.created_at)}</span>
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Palette({ open, onOpenChange, items, area, switchTo }: { open: boolean; onOpenChange: (o: boolean) => void; items: NavItem[]; area: string; switchTo?: { href: string; label: string } }) {
  const router = useRouter();
  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[14vh]">
      <div className="absolute inset-0 bg-black/55 animate-fade-in" onClick={() => onOpenChange(false)} />
      <Command
        label="Paleta de comandos"
        className="relative w-full max-w-[580px] overflow-hidden rounded-2xl border border-line bg-elevated shadow-[0_24px_64px_-16px_rgb(0_0_0/0.7)] animate-rise"
        onKeyDown={(e) => e.key === "Escape" && onOpenChange(false)}
      >
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <Search size={15} className="text-fg-3" />
          <Command.Input autoFocus placeholder="Ir para, criar ou buscar…" className="h-12 flex-1 bg-transparent text-[14px] text-fg placeholder:text-fg-3 outline-none" />
          <Kbd>esc</Kbd>
        </div>
        <Command.List className="max-h-[360px] overflow-y-auto p-1.5">
          <Command.Empty className="py-10 text-center text-[13px] text-fg-3">Nada encontrado.</Command.Empty>
          {area === "student" && (
            <Command.Group heading="Ações" className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.12em] [&_[cmdk-group-heading]]:text-fg-3">
              <PaletteItem onSelect={() => go("/app/tarefas?nova=1")} icon={<Plus size={15} />} label="Nova tarefa pessoal" />
              <PaletteItem onSelect={() => go("/app/rotina")} icon={<NavIcon name="CalendarDays" size={15} />} label="Abrir minha semana" />
            </Command.Group>
          )}
          {area === "admin" && (
            <Command.Group heading="Ações" className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.12em] [&_[cmdk-group-heading]]:text-fg-3">
              <PaletteItem onSelect={() => go("/admin/mentorados?novo=1")} icon={<Plus size={15} />} label="Cadastrar mentorado" />
              <PaletteItem onSelect={() => go("/admin/catalogo?importar=1")} icon={<NavIcon name="Library" size={15} />} label="Importar aulas" />
            </Command.Group>
          )}
          <Command.Group heading="Navegar" className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.12em] [&_[cmdk-group-heading]]:text-fg-3">
            {items.filter((i) => i.ready).map((i) => (
              <PaletteItem key={i.href} value={`${i.label} ${i.keywords ?? ""}`} onSelect={() => go(i.href)} icon={<NavIcon name={i.icon} size={15} />} label={i.label} />
            ))}
            {switchTo && <PaletteItem onSelect={() => go(switchTo.href)} icon={<ArrowLeftRight size={15} />} label={switchTo.label} />}
          </Command.Group>
        </Command.List>
      </Command>
    </div>
  );
}

function PaletteItem({ icon, label, onSelect, value }: { icon: React.ReactNode; label: string; onSelect: () => void; value?: string }) {
  return (
    <Command.Item
      value={value ?? label}
      onSelect={onSelect}
      className="flex h-11 cursor-pointer items-center gap-3 rounded-xl px-3 text-[13.5px] text-fg-2 data-[selected=true]:bg-hover data-[selected=true]:text-fg"
    >
      <span className="text-fg-3">{icon}</span>
      {label}
    </Command.Item>
  );
}
