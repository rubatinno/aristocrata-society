import { Crest } from "@/components/brand/logo";
import { isDemo } from "@/lib/db/client";

const PILLARS = [
  ["A University ensina.", "O conteúdo oficial continua sendo a fonte."],
  ["A Society direciona.", "O que estudar, em que ordem, e o que executar hoje."],
  ["O mentor corrige.", "Feedback humano onde ele faz diferença."],
  ["A inteligência organiza.", "Rotina recalculada sem perder o histórico."],
  ["O mentorado executa.", "Disciplina vira resultado medido."],
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <aside className="hidden lg:flex flex-col justify-between border-r border-line bg-bg-2 px-14 py-12 relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none opacity-[0.5] [background:radial-gradient(600px_300px_at_0%_0%,rgb(200_69_92/0.07),transparent_70%)]" />
        <div className="relative flex items-center gap-3">
          <Crest size={34} />
          <div className="font-serif text-[24px] font-semibold leading-none tracking-[0.02em]">Society</div>
        </div>
        <ol className="relative space-y-6 max-w-md">
          {PILLARS.map(([t, d], i) => (
            <li key={t} className="flex gap-5 animate-rise" style={{ animationDelay: `${i * 60}ms`, animationFillMode: "backwards" }}>
              <span className="mt-[3px] font-mono text-[11px] text-fg-3 num">0{i + 1}</span>
              <div>
                <div className="font-serif text-[24px] leading-tight text-fg">{t}</div>
                <div className="mt-1 text-[13px] text-fg-3">{d}</div>
              </div>
            </li>
          ))}
        </ol>
        <div className="relative text-[11.5px] tracking-[0.3em] text-fg-3">DISCIPLINA · DIRECIONAMENTO · EXECUÇÃO · EVOLUÇÃO</div>
      </aside>
      <main className="flex flex-col items-center justify-center px-4 py-12 sm:px-8">
        {isDemo && (
          <div className="mb-8 rounded-md border border-gold/30 bg-gold-ghost px-3 py-1.5 text-[12px] text-gold-light">
            Ambiente de demonstração — dados fictícios, separados da produção.
          </div>
        )}
        <div className="w-full max-w-[380px] animate-rise">
          <div className="lg:hidden mb-10 flex justify-center"><Crest size={36} /></div>
          {children}
        </div>
      </main>
    </div>
  );
}
