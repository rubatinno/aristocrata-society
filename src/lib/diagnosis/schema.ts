/**
 * Diagnóstico inicial: opções e validação. Compartilhado entre o onboarding
 * (cliente) e o servidor — a mesma regra valida os dois lados.
 */
import { z } from "zod";

export const TRACKS = [
  { value: "direct", label: "Tráfego Direto", description: "Ofertas validadas, anúncios pagos e escala de operação." },
  { value: "organic", label: "Tráfego Orgânico", description: "Audiência, conteúdo e monetização sem mídia paga." },
  { value: "both", label: "Ambos", description: "Construir as duas frentes em paralelo, com prioridade definida." },
  { value: "undecided", label: "Ainda não sei", description: "Preciso de direcionamento para escolher o caminho certo." },
] as const;

export const EXPERIENCE = [
  { value: "zero", label: "Estou começando absolutamente do zero." },
  { value: "studied_no_sale", label: "Já estudei, mas nunca realizei uma venda." },
  { value: "first_sales", label: "Já realizei minhas primeiras vendas." },
  { value: "validated_offer", label: "Já validei uma oferta." },
  { value: "profitable", label: "Já possuo uma operação lucrativa." },
  { value: "scaling", label: "Quero escalar uma operação existente." },
] as const;

export const DIFFICULTIES = [
  { value: "mineracao", label: "Mineração de ofertas", skill: "mineracao" },
  { value: "validacao", label: "Validação de ofertas", skill: "mineracao" },
  { value: "modelagem", label: "Modelagem de ofertas", skill: "modelagem" },
  { value: "produto", label: "Criação de produtos", skill: "criacao-produto" },
  { value: "copy", label: "Copywriting", skill: "copywriting" },
  { value: "paginas", label: "Criação de páginas", skill: "copywriting" },
  { value: "criativos", label: "Criação de criativos", skill: "criativos" },
  { value: "trafego_pago", label: "Tráfego pago", skill: "trafego-pago" },
  { value: "trafego_organico", label: "Tráfego orgânico", skill: "trafego-organico" },
  { value: "metricas", label: "Análise de métricas", skill: "analise-metricas" },
  { value: "otimizacao", label: "Otimização de campanhas", skill: "trafego-pago" },
  { value: "escala", label: "Escala", skill: "escala" },
  { value: "equipe", label: "Gestão de equipe", skill: "gestao-operacional" },
  { value: "organizacao", label: "Organização e produtividade", skill: "gestao-operacional" },
  { value: "consistencia", label: "Consistência na execução", skill: "gestao-operacional" },
] as const;

export const PERIODS = [
  { value: "morning", label: "Manhã" },
  { value: "afternoon", label: "Tarde" },
  { value: "night", label: "Noite" },
  { value: "dawn", label: "Madrugada" },
  { value: "variable", label: "Horários variáveis" },
] as const;

export const BUDGETS = [
  { value: "none", label: "Ainda não tenho orçamento", max: 0 },
  { value: "500", label: "Até R$ 500", max: 500 },
  { value: "2000", label: "R$ 500 a R$ 2.000", max: 2000 },
  { value: "5000", label: "R$ 2.000 a R$ 5.000", max: 5000 },
  { value: "10000", label: "R$ 5.000 a R$ 10.000", max: 10000 },
  { value: "30000", label: "R$ 10.000 a R$ 30.000", max: 30000 },
  { value: "30000+", label: "Acima de R$ 30.000", max: Infinity },
] as const;

/** O que já está montado. O texto é o valor salvo e as etiquetas `tem:`/`apos:` do catálogo apontam para ele. */
export const STRUCTURE = [
  "Produto pronto pra rodar (mas nunca rodei)",
  "Tenho produto, quero acelerar a escala",
  "Conta de anúncio",
  "Criativo",
  "Ofertas em potencial",
] as const;
/** Opção fixa no fim da lista: exclui todas as outras. O motor não lê (é o mesmo que não ter nada). */
export const STRUCTURE_NONE = "Nada ainda";
/** Pares que não fazem sentido juntos: marcar um desmarca o outro. */
export const STRUCTURE_EXCLUSIVE: Record<string, string> = {
  "Produto pronto pra rodar (mas nunca rodei)": "Tenho produto, quero acelerar a escala",
  "Tenho produto, quero acelerar a escala": "Produto pronto pra rodar (mas nunca rodei)",
};

export const TOOLS = [
  "Escalonador", "Zenly", "Trigger", "Persona Builder", "ChatGPT", "Claude", "Canva",
  "Ferramentas de criação de páginas", "Ferramentas de análise de métricas",
] as const;

export const GOALS = [
  { value: "first_sale", label: "Realizar minha primeira venda." },
  { value: "first_offer", label: "Validar minha primeira oferta." },
  { value: "side_income", label: "Construir uma fonte de renda complementar." },
  { value: "full_time", label: "Viver exclusivamente do digital." },
  { value: "10k", label: "Atingir R$ 10 mil mensais." },
  { value: "50k", label: "Atingir R$ 50 mil mensais." },
  { value: "100k", label: "Atingir R$ 100 mil mensais." },
  { value: "scale", label: "Escalar uma operação existente." },
  { value: "custom", label: "Outro objetivo personalizado." },
] as const;

export const SELF_SKILLS = [
  ["mineracao", "Mineração"], ["modelagem", "Modelagem"], ["criacao-produto", "Criação de produto"],
  ["copywriting", "Copywriting"], ["criativos", "Criativos"], ["trafego-pago", "Tráfego pago"],
  ["trafego-organico", "Tráfego orgânico"], ["analise-metricas", "Análise de métricas"],
  ["escala", "Escala"], ["gestao-operacional", "Gestão operacional"],
] as const;

const vals = <T extends readonly { value: string }[]>(arr: T) => arr.map((a) => a.value) as [T[number]["value"], ...T[number]["value"][]];

export const dayWindow = z.object({
  enabled: z.boolean(),
  start: z.number().int().min(0).max(1439),
  end: z.number().int().min(1).max(1440),
});

const money = z.number().min(0).max(100_000_000).nullable();

/** Respostas finais — tudo obrigatório o que o motor precisa. */
export const diagnosisSchema = z
  .object({
    track: z.enum(vals(TRACKS)),
    experience: z.enum(vals(EXPERIENCE)),
    difficulties: z.array(z.enum(vals(DIFFICULTIES))).min(1, "Selecione ao menos uma dificuldade."),
    priorityDifficulty: z.enum(vals(DIFFICULTIES)),
    dailyMinutes: z.number().int().min(30).max(720).multipleOf(30),
    week: z.array(dayWindow).length(7),
    period: z.enum(vals(PERIODS)),
    budgetAvailable: z.enum(vals(BUDGETS)),
    budgetMonthly: z.enum(vals(BUDGETS)).nullable().optional().default(null), // pergunta removida do diagnóstico em 30/11/2026
    structure: z.array(z.string().max(80)).max(20),
    tools: z.array(z.string().max(80)).max(30).default([]),
    results: z.object({
      none: z.boolean(),
      bestMonth: money,
      last30Revenue: money,
      last30AdSpend: money,
      estimatedProfit: z.number().min(-100_000_000).max(100_000_000).nullable(),
      offersTested: z.number().int().min(0).max(10_000).nullable(),
      offersValidated: z.number().int().min(0).max(10_000).nullable(),
    }),
    mainGoal: z.enum(vals(GOALS)),
    customGoal: z.string().max(300).optional().default(""),
    goals: z.object({
      d7: z.string().max(400),
      d30: z.string().max(400),
      d60: z.string().max(400),
      d90: z.string().max(400),
    }).default({ d7: "", d30: "", d60: "", d90: "" }),
    context: z.object({
      otherJob: z.enum(["yes", "no", "part"]),
      team: z.enum(["solo", "team"]),
      niche: z.string().max(160).optional().default(""), // pergunta removida do diagnóstico em 30/11/2026
      skill: z.string().max(300),
      obstacle: z.string().max(600),
      limitation: z.string().max(600),
    }),
    selfAssessment: z.record(z.string(), z.number().min(0).max(10)),
    notes: z.string().max(4000),
  })
  .refine((d) => d.difficulties.includes(d.priorityDifficulty), {
    message: "A dificuldade prioritária precisa estar entre as selecionadas.",
    path: ["priorityDifficulty"],
  })
  .refine((d) => d.week.some((w) => w.enabled && w.end > w.start), {
    message: "Selecione pelo menos um dia disponível.",
    path: ["week"],
  })
  .refine((d) => d.week.every((w) => !w.enabled || w.end > w.start), {
    message: "Em cada dia, o horário final precisa ser depois do inicial.",
    path: ["week"],
  });

export type Diagnosis = z.infer<typeof diagnosisSchema>;

/** Rascunho: tudo opcional, mas com os mesmos limites de tamanho. */
export const draftSchema = z.record(z.string(), z.unknown()).refine((v) => JSON.stringify(v).length < 40_000, "Rascunho muito grande.");

export function defaultWeek(): Diagnosis["week"] {
  // Domingo..Sábado — começa vazio: o mentorado precisa declarar a própria realidade.
  return Array.from({ length: 7 }, () => ({ enabled: false, start: 19 * 60, end: 22 * 60 }));
}

/**
 * Disponibilidade padrão (a pergunta saiu do diagnóstico em 30/11/2026):
 * 2 h por dia, segunda a sexta, na janela do período mais produtivo.
 */
export const STANDARD_DAILY_MINUTES = 120;
const PERIOD_WINDOW: Record<string, [number, number]> = {
  morning: [8 * 60, 12 * 60], afternoon: [13 * 60, 18 * 60], night: [19 * 60, 23 * 60], dawn: [5 * 60, 8 * 60], variable: [19 * 60, 23 * 60],
};
export function standardWeek(period: string | null | undefined): Diagnosis["week"] {
  const [start, end] = PERIOD_WINDOW[period ?? ""] ?? PERIOD_WINDOW.night!;
  return Array.from({ length: 7 }, (_, i) => ({ enabled: i >= 1 && i <= 5, start, end }));
}

export function weeklyMinutes(week: Diagnosis["week"], dailyCap: number): number {
  return week.reduce((acc, w) => acc + (w.enabled ? Math.min(w.end - w.start, dailyCap) : 0), 0);
}

export const labelOf = <T extends readonly { value: string; label: string }[]>(arr: T, v: string | null | undefined) =>
  arr.find((a) => a.value === v)?.label ?? "—";
