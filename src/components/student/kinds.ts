import { GraduationCap, Hammer, RefreshCcw, Search, LineChart, Send, Users, User, Coffee } from "lucide-react";

/** Tipos de bloco: rótulo, cor e ícone. Módulo neutro (usado no servidor e no cliente). */
export const KIND: Record<string, { label: string; dot: string; icon: React.ComponentType<{ size?: number; className?: string }>; bar: string }> = {
  lesson: { label: "Aula", dot: "bg-gold", icon: GraduationCap, bar: "border-l-gold bg-gold/[0.07]" },
  practice: { label: "Execução", dot: "bg-ok", icon: Hammer, bar: "border-l-ok bg-ok/[0.08]" },
  review: { label: "Revisão", dot: "bg-review", icon: RefreshCcw, bar: "border-l-review bg-review/[0.08]" },
  analysis: { label: "Análise", dot: "bg-review", icon: LineChart, bar: "border-l-review bg-review/[0.08]" },
  research: { label: "Pesquisa", dot: "bg-ok", icon: Search, bar: "border-l-ok bg-ok/[0.08]" },
  delivery: { label: "Entrega", dot: "bg-gold-deep", icon: Send, bar: "border-l-gold-deep bg-gold/[0.05]" },
  meeting: { label: "Reunião", dot: "bg-info", icon: Users, bar: "border-l-info bg-info/[0.08]" },
  personal: { label: "Pessoal", dot: "bg-fg-3", icon: User, bar: "border-l-fg-3 bg-white/[0.03]" },
  rest: { label: "Descanso", dot: "bg-fg-3", icon: Coffee, bar: "border-l-fg-3 bg-white/[0.02]" },
};
