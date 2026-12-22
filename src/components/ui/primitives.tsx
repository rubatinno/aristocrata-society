import * as React from "react";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------- Button */
type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "outline";
type ButtonSize = "sm" | "md" | "lg" | "icon";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-ivory text-ink hover:bg-[#f6efe1] font-semibold",
  secondary: "bg-elevated text-fg border border-line hover:bg-hover hover:border-[#3a3430]",
  outline: "border border-line text-fg-2 hover:text-fg hover:bg-elevated",
  ghost: "text-fg-2 hover:text-fg hover:bg-elevated",
  danger: "bg-bad-ghost text-bad border border-bad/30 hover:bg-bad/20",
};
const sizes: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[12.5px] gap-1.5 rounded-lg",
  md: "h-10 px-4 text-[13.5px] gap-2 rounded-xl",
  lg: "h-12 px-6 text-[14.5px] gap-2 rounded-xl",
  icon: "h-9 w-9 rounded-xl justify-center",
};

export function buttonClass(variant: ButtonVariant = "secondary", size: ButtonSize = "md", className?: string) {
  return cn(
    "inline-flex items-center whitespace-nowrap select-none transition-[background,color,border,transform,opacity] duration-150",
    "disabled:opacity-45 disabled:pointer-events-none active:translate-y-px",
    variants[variant],
    sizes[size],
    className,
  );
}

export function Button({
  variant = "secondary",
  size = "md",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <button className={buttonClass(variant, size, className)} {...props} />;
}

/* ---------------------------------------------------------------- Inputs */
export const inputClass =
  "w-full h-10 rounded-xl bg-bg-2 border border-line px-3.5 text-[13.5px] text-fg placeholder:text-fg-3 " +
  "transition-colors duration-150 hover:border-[#3a3430] focus:border-gold/60 focus:outline-none focus:ring-2 focus:ring-gold/10 " +
  "disabled:opacity-50";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return <input ref={ref} className={cn(inputClass, className)} {...props} />;
  },
);

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...props }, ref) {
    return <textarea ref={ref} className={cn(inputClass, "h-auto min-h-24 py-2.5 leading-relaxed resize-y", className)} {...props} />;
  },
);

export function Select({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        inputClass,
        "appearance-none pr-8 bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%2371717A%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-no-repeat bg-[right_10px_center]",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("block text-[12.5px] font-medium text-fg-2 mb-1.5", className)} {...props} />;
}

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: string; error?: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error ? <p className="mt-1.5 text-[12px] text-bad">{error}</p> : hint ? <p className="mt-1.5 text-[12px] text-fg-3">{hint}</p> : null}
    </div>
  );
}

/* ---------------------------------------------------------------- Surfaces */
export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-2xl border border-line bg-surface", className)} {...props} />;
}

export function CardHeader({ title, description, action, icon }: { title: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-[16px] font-semibold tracking-[-0.01em] text-fg">
          {icon ? <span className="text-fg-3">{icon}</span> : null}
          {title}
        </div>
        {description ? <p className="mt-1 text-[12.5px] text-fg-3">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

/* ---------------------------------------------------------------- Badge */
type Tone = "neutral" | "gold" | "ok" | "bad" | "info" | "review";
const tones: Record<Tone, string> = {
  neutral: "bg-elevated text-fg-2 border-line",
  gold: "bg-gold-ghost text-gold-light border-gold/25",
  ok: "bg-ok-ghost text-[#9cc0aa] border-ok/30",
  bad: "bg-bad-ghost text-[#e59393] border-bad/30",
  info: "bg-info-ghost text-[#a6bde0] border-info/30",
  review: "bg-review-ghost text-[#c3b4e0] border-review/30",
};
export function Badge({ tone = "neutral", className, ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 h-6 px-2.5 rounded-full border text-[11px] font-medium whitespace-nowrap", tones[tone], className)}
      {...props}
    />
  );
}

/* ---------------------------------------------------------------- Progress */
export function Progress({ value, className, tone = "gold" }: { value: number; className?: string; tone?: "gold" | "ok" }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={cn("h-1 w-full rounded-full bg-line overflow-hidden", className)} role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full transition-[width] duration-500 ease-out", tone === "gold" ? "bg-gold" : "bg-ok")} style={{ width: `${v}%` }} />
    </div>
  );
}

/* ---------------------------------------------------------------- Misc */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} />;
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-line bg-bg-2 px-1 font-mono text-[10.5px] text-fg-3">{children}</kbd>;
}

export function Avatar({ name, src, size = 28 }: { name: string; src?: string | null; size?: number }) {
  const ini = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={name} width={size} height={size} className="shrink-0 rounded-full object-cover border border-line" style={{ width: size, height: size }} />
  ) : (
    <span
      className="inline-flex items-center justify-center rounded-full bg-elevated border border-line text-fg-2 font-medium shrink-0"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
      aria-hidden
    >
      {ini}
    </span>
  );
}

export function EmptyState({ icon, title, description, action }: { icon?: React.ReactNode; title: string; description?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center px-6 py-12">
      {icon ? <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-bg-2 text-fg-3">{icon}</div> : null}
      <div className="text-[14px] font-medium text-fg">{title}</div>
      {description ? <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-fg-3">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: React.ReactNode; actions?: React.ReactNode; eyebrow?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between mb-8">
      <div className="min-w-0">
        {eyebrow ? <div className="mb-2 text-[11.5px] uppercase tracking-[0.14em] text-fg-3">{eyebrow}</div> : null}
        <h1 className="text-[28px] font-semibold tracking-[-0.025em] text-fg md:text-[32px]">{title}</h1>
        {description ? <p className="mt-2 text-[14.5px] text-fg-2 max-w-2xl">{description}</p> : null}
      </div>
      {actions ? <div className="flex items-center gap-2 shrink-0">{actions}</div> : null}
    </div>
  );
}

export function Tooltip({ label, children, side = "right" }: { label: string; children: React.ReactNode; side?: "right" | "top" | "bottom" }) {
  const pos =
    side === "right" ? "left-full top-1/2 -translate-y-1/2 ml-2" : side === "top" ? "bottom-full left-1/2 -translate-x-1/2 mb-2" : "top-full left-1/2 -translate-x-1/2 mt-2";
  return (
    <span className="relative inline-flex group/tt">
      {children}
      <span
        role="tooltip"
        className={cn(
          "pointer-events-none absolute z-50 whitespace-nowrap rounded-md border border-line bg-elevated px-2 py-1 text-[11.5px] text-fg",
          "opacity-0 scale-95 transition-[opacity,transform] duration-150 group-hover/tt:opacity-100 group-hover/tt:scale-100 group-focus-within/tt:opacity-100",
          pos,
        )}
      >
        {label}
      </span>
    </span>
  );
}

export function Stat({ label, value, hint, accent }: { label: string; value: React.ReactNode; hint?: React.ReactNode; accent?: boolean }) {
  return (
    <div>
      <div className="text-[11.5px] uppercase tracking-[0.12em] text-fg-3">{label}</div>
      <div className={cn("mt-2 text-[26px] font-semibold tracking-[-0.02em] num", accent ? "text-gold-light" : "text-fg")}>{value}</div>
      {hint ? <div className="mt-1 text-[12px] text-fg-3">{hint}</div> : null}
    </div>
  );
}
