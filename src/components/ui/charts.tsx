import { cn } from "@/lib/utils";

export function Donut({ value, size = 84, stroke = 8, tone = "gold", label }: { value: number | null; size?: number; stroke?: number; tone?: "gold" | "ok"; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value ?? 0));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#24201d" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={tone === "gold" ? "var(--color-gold)" : "var(--color-ok)"} strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} className="transition-[stroke-dashoffset] duration-700" />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[17px] font-semibold num">{label ?? (value == null ? "—" : `${v}%`)}</span>
    </div>
  );
}

/** Linha com área (SVG), valores 0–100; null vira lacuna. */
export function LineArea({ points, labels, className }: { points: (number | null)[]; labels: string[]; className?: string }) {
  const W = 420, H = 170, P = { l: 36, r: 16, t: 22, b: 26 };
  const iw = W - P.l - P.r, ih = H - P.t - P.b;
  const xy = points.map((v, i) => (v == null ? null : ([P.l + (iw * i) / Math.max(1, points.length - 1), P.t + ih * (1 - v / 100)] as const)));
  const valid = xy.filter(Boolean) as (readonly [number, number])[];
  const line = valid.map((p, i) => `${i ? "L" : "M"}${p[0]},${p[1]}`).join(" ");
  const area = valid.length ? `${line} L${valid[valid.length - 1]![0]},${P.t + ih} L${valid[0]![0]},${P.t + ih} Z` : "";
  const last = valid[valid.length - 1];
  const lastVal = [...points].reverse().find((v) => v != null);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={cn("w-full", className)} role="img" aria-label="Evolução semanal">
      <defs><linearGradient id="la" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#c8455c" stopOpacity="0.35" /><stop offset="100%" stopColor="#c8455c" stopOpacity="0" /></linearGradient></defs>
      {[0, 25, 50, 75, 100].map((g) => (
        <g key={g}><line x1={P.l} x2={W - P.r} y1={P.t + ih * (1 - g / 100)} y2={P.t + ih * (1 - g / 100)} stroke="#1f1b19" /><text x={P.l - 8} y={P.t + ih * (1 - g / 100) + 3.5} textAnchor="end" fontSize="10" fill="#8f867a">{g}%</text></g>
      ))}
      {area && <path d={area} fill="url(#la)" />}
      {line && <path d={line} fill="none" stroke="#c8455c" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />}
      {valid.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="3.5" fill="#c8455c" stroke="#141211" strokeWidth="2" />)}
      {last && lastVal != null && (
        <g><rect x={last[0] - 22} y={last[1] - 30} width="44" height="20" rx="6" fill="#e8a3ae" /><text x={last[0]} y={last[1] - 16} textAnchor="middle" fontSize="11" fontWeight="600" fill="#160d0e">{lastVal}%</text></g>
      )}
      {labels.map((l, i) => <text key={l} x={P.l + (iw * i) / Math.max(1, labels.length - 1)} y={H - 6} textAnchor="middle" fontSize="10.5" fill="#8f867a">{l}</text>)}
    </svg>
  );
}
