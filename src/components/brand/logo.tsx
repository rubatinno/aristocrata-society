import { cn } from "@/lib/utils";

/** Brasão do Society (águias e cervo, versão creme para fundo escuro), o mesmo do societyagendamentos.app. */
export function Crest({ size = 28, className }: { size?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/society-mark.png" alt="" aria-hidden width={Math.round(size * 1.76)} height={size}
      className={cn("shrink-0 object-contain", className)} style={{ height: size, width: "auto" }} />
  );
}

export function Wordmark({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <Crest size={collapsed ? 22 : 26} />
      {!collapsed && <div className="font-serif text-[20px] font-semibold leading-none tracking-[0.02em] text-fg">Society</div>}
    </div>
  );
}
