/**
 * Motor de geração de cronograma — núcleo determinístico.
 *
 * Função pura: recebe diagnóstico + catálogo real + progresso + compromissos
 * travados e devolve blocos de agenda. Não acessa banco, não chama IA. É a base
 * do protocolo e também o fallback quando a resposta da IA é inválida.
 *
 * Regras obrigatórias implementadas (numeração do briefing, §9):
 *  1 nunca recomenda aula fora do catálogo recebido
 *  2 nunca passa a disponibilidade diária nem a janela do dia
 *  3 respeita pré-requisitos (ordem topológica)
 *  4 não repete aula concluída
 *  5 prioriza as dificuldades declaradas
 *  6 alterna estudo e execução
 *  7 respeita dias de descanso
 *  8 desvia de compromissos já agendados (blocos travados)
 *  9 distribui carga pelo perfil (sem sobrecarga)
 * 11 preserva blocos travados/obrigatórios
 * 12 explica cada recomendação (rationale)
 * 13 adapta execução ao orçamento declarado
 * 14 não promete resultado financeiro (nenhum texto aqui faz isso)
 */
import { addDays, weekdayOf } from "@/lib/utils";
import { MODE_LABEL, lerDefasagem, ordemDasEtapas, type EtapaDef, type EtapaSignals, type Limiares } from "./etapas";

/** Sinais do diagnóstico usados na leitura de defasagem por etapa. */
export function signalsOf(input: Pick<PlannerInput, "experience" | "profile">): EtapaSignals {
  return {
    experience: input.experience,
    difficultyValues: input.profile?.difficultyValues ?? [],
    priorityDifficulty: input.profile?.priorityDifficulty ?? null,
    selfScores: input.profile?.selfScores ?? {},
    structure: input.profile?.structure ?? [],
  };
}

export type BlockKind = "lesson" | "practice" | "review" | "research" | "analysis" | "delivery" | "meeting" | "personal" | "rest";

export interface CatalogLesson {
  id: string;
  title: string;
  durationMinutes: number;
  tracks: string[];
  difficulty: "iniciante" | "intermediario" | "avancado";
  priority: number; // 1 = mais importante
  skills: string[]; // slugs
  prerequisites: string[]; // ids
  order: number; // posição no currículo (graduação > campus > disciplina > módulo > aula)
  objectives: string[];
  tags?: string[]; // dif:*, tem:*, meta:*, midia, baixo-custo, pratica, essencial (ver university/aristocrata.ts)
}

/** O que o diagnóstico diz da pessoa, além de trajetória e dificuldades por competência. */
export interface StudentProfile {
  difficultyValues: string[]; // valores de DIFFICULTIES (mais finos que a competência)
  priorityDifficulty: string | null;
  selfScores: Record<string, number>; // competência → 0..10 (autoavaliação mais recente)
  structure: string[]; // o que já tem montado (STRUCTURE)
  goal: string | null; // GOALS
  keywords: string[]; // palavras do nicho, obstáculo, limitação, metas e observações
}

export interface PlannerInput {
  track: "direct" | "organic" | "both" | "undecided";
  experience: string;
  difficulties: string[]; // slugs de skill, já mapeados
  prioritySkill: string | null;
  dailyMinutes: number;
  week: { enabled: boolean; start: number; end: number }[]; // índice 0 = domingo
  budget: string; // valor de BUDGETS
  catalog: CatalogLesson[];
  completed: string[];
  phaseMandatory: string[]; // aulas obrigatórias da fase atual
  phaseName: string | null;
  locked: { day: string; start: number; duration: number; title: string }[];
  startDay: string; // YYYY-MM-DD
  days: number;
  startMinuteToday?: number; // minutos já passados no primeiro dia
  profile?: StudentProfile;
  etapas?: { lista: EtapaDef[]; limiares: Limiares }; // configuradas no painel (padrão: etapas.ts)
}

export interface PlannedBlock {
  day: string;
  start: number;
  duration: number;
  kind: BlockKind;
  title: string;
  description: string;
  objective: string;
  priority: 1 | 2 | 3;
  lessonId: string | null;
  skill: string | null;
  completionCriteria: string;
  rationale: string;
}

export interface PlanSummary {
  distribution: { study: number; practice: number; review: number };
  plannedMinutes: number;
  availableMinutes: number;
  lessonsConsidered: number;
  lessonsScheduled: number;
  activeDays: number;
  restDays: number;
  warnings: string[];
}

export interface Plan {
  blocks: PlannedBlock[];
  summary: PlanSummary;
}

const SKILL_LABEL: Record<string, string> = {
  mineracao: "Mineração", modelagem: "Modelagem", "criacao-produto": "Criação de produto",
  copywriting: "Copywriting", criativos: "Criativos", "trafego-pago": "Tráfego pago",
  "trafego-organico": "Tráfego orgânico", "analise-metricas": "Análise de métricas",
  escala: "Escala", "gestao-operacional": "Gestão operacional",
};

export function distributionFor(experience: string) {
  switch (experience) {
    case "zero":
    case "studied_no_sale":
      return { study: 0.4, practice: 0.5, review: 0.1 };
    case "first_sales":
      return { study: 0.3, practice: 0.6, review: 0.1 };
    case "validated_offer":
    case "profitable":
      return { study: 0.2, practice: 0.65, review: 0.15 };
    case "scaling":
      return { study: 0.15, practice: 0.65, review: 0.2 };
    default:
      return { study: 0.3, practice: 0.6, review: 0.1 };
  }
}

const beginner = (exp: string) => exp === "zero" || exp === "studied_no_sale";

/** Execução prática ligada à competência, ajustada ao orçamento (regra 13). */
export function practiceFor(skill: string | null, budget: string): { title: string; description: string; criteria: string } {
  const noBudget = budget === "none";
  switch (skill) {
    case "mineracao":
      return { title: "Pesquisa de ofertas", description: "Aplicar o que foi estudado: levantar ofertas ativas no nicho e registrar evidências de escala.", criteria: "Registrar ao menos 5 ofertas com link e observações." };
    case "modelagem":
      return { title: "Modelagem da oferta", description: "Desmontar uma oferta de referência: promessa, mecanismo, preço, entregáveis e bônus.", criteria: "Documento de modelagem com os 5 elementos preenchidos." };
    case "criacao-produto":
      return { title: "Estrutura do produto", description: "Definir módulos, entregáveis e formato do produto a partir da oferta modelada.", criteria: "Sumário do produto com entregáveis definidos." };
    case "copywriting":
      return { title: "Escrita de copy", description: "Escrever ou reescrever um trecho da página/roteiro aplicando a estrutura estudada.", criteria: "Um rascunho completo salvo para revisão." };
    case "criativos":
      return { title: "Produção de criativos", description: "Roteirizar variações de hook e corpo para a oferta em teste.", criteria: "3 roteiros de criativo prontos para avaliação." };
    case "trafego-pago":
      return noBudget
        ? { title: "Estrutura de campanha (sem ativar)", description: "Montar a estrutura da campanha e o plano de teste sem gastar — o orçamento declarado ainda não comporta investimento.", criteria: "Estrutura de campanha documentada, pronta para quando houver orçamento." }
        : { title: "Configuração de campanha", description: "Configurar ou revisar campanhas dentro do orçamento disponível declarado no diagnóstico.", criteria: "Campanha configurada com orçamento compatível ao declarado." };
    case "trafego-organico":
      return { title: "Produção de conteúdo", description: "Roteirizar e/ou gravar conteúdo aplicando o formato estudado.", criteria: "1 conteúdo roteirizado ou gravado." };
    case "analise-metricas":
      return { title: "Leitura de métricas", description: "Levantar os números da operação e anotar o principal gargalo do funil.", criteria: "Relatório curto com métricas e gargalo identificado." };
    case "escala":
      return { title: "Plano de escala", description: "Mapear o que pode ser escalado e os riscos de cada movimento.", criteria: "Plano de escala com próximos passos e limites." };
    case "gestao-operacional":
      return { title: "Organização da operação", description: "Organizar processos, checklists e prioridades da semana.", criteria: "Lista de prioridades da semana atualizada." };
    default:
      return { title: "Execução prática", description: "Aplicar o conteúdo estudado na sua operação.", criteria: "Registrar o que foi feito no check-out do dia." };
  }
}

interface Scored {
  lesson: CatalogLesson;
  score: number;
  reasons: string[];
}

const DIFFICULTY_LABEL: Record<string, string> = {
  mineracao: "mineração de ofertas", validacao: "validação de ofertas", modelagem: "modelagem de ofertas",
  produto: "criação de produto", copy: "copywriting", paginas: "criação de páginas", criativos: "criação de criativos",
  trafego_pago: "tráfego pago", trafego_organico: "tráfego orgânico", metricas: "análise de métricas",
  otimizacao: "otimização de campanhas", escala: "escala", equipe: "gestão de equipe",
  organizacao: "organização e produtividade", consistencia: "consistência na execução",
};
const GOAL_LABEL: Record<string, string> = {
  first_sale: "fazer a primeira venda", first_offer: "validar a primeira oferta", side_income: "renda complementar",
  full_time: "viver do digital", "10k": "R$ 10 mil por mês", "50k": "R$ 50 mil por mês", "100k": "R$ 100 mil por mês",
  scale: "escalar a operação",
};
const STAGE_LEVEL: Record<string, number> = { zero: 0, studied_no_sale: 0, first_sales: 1, validated_offer: 1, profitable: 2, scaling: 2 };
const LEVEL_RANK = { iniciante: 0, intermediario: 1, avancado: 2 } as const;
const LEVEL_LABEL = ["básico", "intermediário", "avançado"];

const STOP = new Set(["para", "como", "mais", "muito", "minha", "minhas", "quero", "porque", "ainda", "sobre", "fazer", "estou", "tenho", "consigo", "conseguir", "preciso", "quando", "depois", "antes", "também", "entre", "todos", "todas", "nunca", "sempre", "dentro", "outro", "outra", "pouco", "tempo", "coisa", "coisas", "aula", "aulas", "dinheiro", "vender", "venda", "vendas", "digital"]);
const fold = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Palavras com peso (5+ letras, sem as comuns) — usado nos textos livres do diagnóstico e nas aulas. */
export function keywordsOf(...texts: (string | null | undefined)[]): string[] {
  const out = new Set<string>();
  for (const t of texts) for (const w of fold(t ?? "").split(/[^a-z0-9]+/)) if (w.length >= 5 && !STOP.has(w)) out.add(w);
  return [...out];
}
const stem = (w: string) => w.slice(0, 6);

/**
 * Pontua cada aula para ESTA pessoa. Cada sinal vira um motivo legível;
 * o mentorado vê os mais fortes no bloco ("por que esta aula").
 */
export function scoreLessons(input: PlannerInput): Scored[] {
  const tracks = input.track === "both" || input.track === "undecided" ? ["direct", "organic"] : [input.track];
  const done = new Set(input.completed);
  const mandatory = new Set(input.phaseMandatory);
  const diff = new Set(input.difficulties);
  const isBeginner = beginner(input.experience);
  const p = input.profile;
  const ideal = STAGE_LEVEL[input.experience] ?? 0;
  const noBudget = input.budget === "none";
  const kw = new Set((p?.keywords ?? []).map(stem));
  const structure = new Set((p?.structure ?? []).map(fold));
  const etapas = new Map(ordemDasEtapas(lerDefasagem(signalsOf(input), input.etapas?.lista, input.etapas?.limiares)).map((e, ordem) => [e.key as string, { ...e, ordem }]));
  const out: Scored[] = [];
  for (const l of input.catalog) {
    if (done.has(l.id)) continue; // regra 4
    if (l.tracks.length && !l.tracks.some((t) => tracks.includes(t))) continue;
    if (isBeginner && l.difficulty === "avancado" && !mandatory.has(l.id)) continue;
    const tags = new Set(l.tags ?? []);
    const why: { w: number; t: string }[] = [];
    const add = (w: number, t?: string) => { score += w; if (t) why.push({ w, t }); };
    let score = (6 - Math.min(5, Math.max(1, l.priority))) * 10;

    if (mandatory.has(l.id)) add(60, `Obrigatória na fase atual${input.phaseName ? ` (${input.phaseName})` : ""}`);
    if (tags.has("essencial")) add(200, "Base da casa: vem antes de tudo");
    // Etapa da mentoria: ordem por defasagem do mentorado (etapas.ts), a não ser que ele já tenha aquilo.
    const etapaKey = [...tags].find((t) => t.startsWith("etapa:"))?.slice(6);
    const etapaPos = Number([...tags].find((t) => t.startsWith("etapa-pos:"))?.slice(13) ?? 0);
    const leitura = etapaKey ? etapas.get(etapaKey) : undefined;

    // Dificuldades: primeiro pela etiqueta fina (dif:*), depois pela competência.
    const pd = p?.priorityDifficulty ?? null;
    let attacksPriority = false;
    if (pd && tags.has(`dif:${pd}`)) {
      add(50, `Ataca sua dificuldade nº 1: ${DIFFICULTY_LABEL[pd] ?? pd}`);
      attacksPriority = true;
    } else if (input.prioritySkill && l.skills.includes(input.prioritySkill)) {
      add(30, `Trabalha sua dificuldade prioritária (${SKILL_LABEL[input.prioritySkill] ?? input.prioritySkill})`);
      attacksPriority = true;
    }
    const otherDiffs = (p?.difficultyValues ?? []).filter((d) => d !== pd && tags.has(`dif:${d}`));
    if (otherDiffs.length) add(Math.min(2, otherDiffs.length) * 16, `Também resolve ${otherDiffs.slice(0, 2).map((d) => DIFFICULTY_LABEL[d] ?? d).join(" e ")}`);
    else if (!attacksPriority) {
      const hit = l.skills.find((s) => diff.has(s));
      if (hit) add(12, `Desenvolve ${SKILL_LABEL[hit] ?? hit}, uma das dificuldades declaradas`);
    }

    // Autoavaliação: nota baixa puxa a aula pra frente, nota alta empurra pra trás.
    const rated = l.skills.filter((s) => p?.selfScores[s] != null).map((s) => ({ s, v: p!.selfScores[s]! }));
    if (rated.length) {
      const low = rated.reduce((a, b) => (b.v < a.v ? b : a));
      if (low.v <= 3) add(14, `Você se deu ${low.v}/10 em ${SKILL_LABEL[low.s] ?? low.s}`);
      else if (low.v <= 5) add(7);
      else if (low.v >= 8 && !attacksPriority) add(-14, `Você já se avalia bem em ${SKILL_LABEL[low.s] ?? low.s} (${low.v}/10): fica para depois`);
    }

    // O que já está montado: aula de montar aquilo perde força (vira revisão).
    const has = [...tags].filter((t) => t.startsWith("tem:")).map((t) => t.slice(4)).find((it) => structure.has(fold(it)));
    if (has) add(attacksPriority ? -10 : -30, `Você já marcou “${has}”: entra mais tarde, como revisão`);
    const naEtapa = Boolean(leitura && !has);
    if (leitura && !has) {
      const sw = 1_000_000 - 100_000 * leitura.ordem - 100 * etapaPos;
      add(sw,
        `Etapa ${leitura.ordem + 1} · ${leitura.nome} — ${MODE_LABEL[leitura.mode].toLowerCase()}${leitura.mode === "revisao" ? "" : ` (defasagem ${leitura.defasagem}%)`}`);
      if (leitura.motivos[0] && !leitura.fixa) why.push({ w: sw - 1, t: leitura.motivos[0] });
    }
    const nextStep = [...tags].filter((t) => t.startsWith("apos:")).map((t) => t.slice(5)).filter((it) => structure.has(fold(it)));
    if (nextStep.length && !has) add(15 + 5 * Math.min(2, nextStep.length - 1), `Próximo passo para quem marcou “${nextStep[0]}”`);

    // Objetivo principal.
    if (p?.goal && tags.has(`meta:${p.goal}`)) add(18, `Acelera seu objetivo: ${GOAL_LABEL[p.goal] ?? p.goal}`);

    // Orçamento.
    if (noBudget && tags.has("midia")) add(-18, "Pede verba de anúncio: vem quando você tiver orçamento");
    if (noBudget && tags.has("baixo-custo")) add(10, "Funciona sem verba de mídia");

    // Nível da aula x estágio da pessoa: do básico ao avançado.
    const gap = LEVEL_RANK[l.difficulty] - ideal;
    if (gap === 0) add(10, `Nível ${LEVEL_LABEL[LEVEL_RANK[l.difficulty]]}, o certo para o seu estágio`);
    else if (gap < 0 && !attacksPriority && !tags.has("essencial")) add(-12 * -gap, "Base que você já deve ter: fica como reforço");
    else if (gap > 0) add(-10 * gap);
    if (isBeginner && tags.has("pratica")) add(8, "Aula prática, feita junto na tela");

    // Palavras do que a pessoa escreveu (nicho, obstáculo, metas) que aparecem na aula.
    if (kw.size) {
      const words = keywordsOf(l.title, ...l.objectives);
      const hits = words.filter((w) => kw.has(stem(w)));
      if (hits.length) add(Math.min(2, hits.length) * 8, `Conversa com o que você escreveu (“${hits[0]}”)`);
    }

    // Desempate pela ordem oficial; para quem começa, a sequência pesa mais.
    score -= l.order * (isBeginner ? 0.15 : 0.01);
    // Na sequência da mentoria a ordem é fixa: motivo contra ("fica para depois") só confundiria.
    const reasons = (naEtapa ? why.filter((x) => x.w > 0) : why).sort((a, b) => (a.w > 0 === b.w > 0 ? Math.abs(b.w) - Math.abs(a.w) : a.w > 0 ? -1 : 1)).slice(0, 3).map((x) => x.t);
    if (!reasons.length) reasons.push("Próxima aula da sequência oficial da trajetória");
    out.push({ lesson: l, score, reasons });
  }
  return out;
}

/** Ordem topológica gulosa: maior pontuação entre as aulas com pré-requisitos satisfeitos. */
export function orderLessons(input: PlannerInput): { queue: Scored[]; blocked: Scored[] } {
  const scored = scoreLessons(input);
  const catalogIds = new Set(input.catalog.map((l) => l.id));
  const satisfied = new Set(input.completed);
  const pending = [...scored];
  const queue: Scored[] = [];
  const blocked: Scored[] = [];
  // Aula com pré-requisito fora do catálogo/publicação nunca fica elegível.
  for (let i = pending.length - 1; i >= 0; i--) {
    if (pending[i]!.lesson.prerequisites.some((p) => !catalogIds.has(p) && !satisfied.has(p))) {
      blocked.push(pending[i]!);
      pending.splice(i, 1);
    }
  }
  while (pending.length) {
    let best = -1;
    for (let i = 0; i < pending.length; i++) {
      const s = pending[i]!;
      if (s.lesson.prerequisites.every((p) => satisfied.has(p)) && (best < 0 || s.score > pending[best]!.score)) best = i;
    }
    if (best < 0) {
      // Pré-requisitos existem mas dependem de aulas excluídas (ex.: trilha diferente): eleva a dependência.
      const needed = new Set(pending.flatMap((s) => s.lesson.prerequisites.filter((p) => !satisfied.has(p))));
      const promotable = input.catalog.filter((l) => needed.has(l.id) && !satisfied.has(l.id) && !queue.some((q) => q.lesson.id === l.id) && !pending.some((p) => p.lesson.id === l.id));
      if (!promotable.length) {
        blocked.push(...pending);
        break;
      }
      for (const l of promotable) pending.push({ lesson: l, score: 0, reasons: ["Pré-requisito de uma aula recomendada"] });
      continue;
    }
    const [pick] = pending.splice(best, 1);
    queue.push(pick!);
    satisfied.add(pick!.lesson.id);
  }
  return { queue, blocked };
}

function freeSegments(start: number, end: number, busy: { start: number; end: number }[]) {
  const segs: { start: number; end: number }[] = [];
  let cur = start;
  for (const b of [...busy].sort((a, b) => a.start - b.start)) {
    if (b.end <= cur || b.start >= end) continue;
    if (b.start > cur) segs.push({ start: cur, end: Math.min(b.start, end) });
    cur = Math.max(cur, b.end);
  }
  if (cur < end) segs.push({ start: cur, end });
  return segs;
}

const roundTo5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);

type DayItem = Omit<PlannedBlock, "day" | "start">;
const MAX_PRACTICE = 75;

/** Funde práticas vizinhas iguais e quebra blocos longos em prática ↔ análise. */
function normalizeDay(items: DayItem[]): DayItem[] {
  const merged: DayItem[] = [];
  for (const it of items) {
    const prev = merged[merged.length - 1];
    if (prev && prev.kind === "practice" && it.kind === "practice" && prev.title === it.title) {
      prev.duration += it.duration;
      continue;
    }
    merged.push({ ...it });
  }
  const out: DayItem[] = [];
  for (const it of merged) {
    if (it.kind !== "practice" || it.duration <= MAX_PRACTICE) {
      out.push(it);
      continue;
    }
    let left = it.duration;
    let i = 0;
    while (left > 0) {
      const chunk = left - 60 < 15 ? left : 60;
      const analysis = i % 2 === 1;
      out.push(
        analysis
          ? {
              ...it,
              duration: chunk,
              kind: "analysis",
              title: "Análise e ajuste",
              description: "Revisar o que foi produzido no bloco anterior, comparar com as referências e corrigir antes de seguir.",
              objective: "Identificar o que melhorar no que acabou de ser executado.",
              completionCriteria: "Ajustes anotados e aplicados.",
              rationale: "Blocos longos alternam execução e análise para manter a qualidade.",
              priority: 2,
            }
          : { ...it, duration: chunk },
      );
      left -= chunk;
      i++;
    }
  }
  return out;
}

export function generatePlan(input: PlannerInput): Plan {
  const dist = distributionFor(input.experience);
  const warnings: string[] = [];
  const { queue, blocked } = orderLessons(input);
  if (!input.catalog.length) warnings.push("O catálogo da University ainda não tem aulas publicadas. O protocolo foi montado só com execução prática; as aulas entram automaticamente após a sincronização.");
  else if (!queue.length) warnings.push("Nenhuma aula compatível e pendente foi encontrada no catálogo para sua trajetória.");
  if (blocked.length) warnings.push(`${blocked.length} aula(s) ficaram de fora porque dependem de pré-requisitos indisponíveis no catálogo.`);
  if (input.track === "undecided") warnings.push("Trajetória ainda não definida: a primeira semana mistura fundamentos das duas frentes. Defina o caminho com seu mentor.");
  if (input.budget === "none") warnings.push("Orçamento declarado: nenhum. Nenhuma atividade exige investimento em anúncios.");

  const blocks: PlannedBlock[] = [];
  let lessonIdx = 0;
  let partial: { s: Scored; remaining: number; part: number; total: number } | null = null;
  let availableMinutes = 0;
  let activeDays = 0;
  let restDays = 0;
  const scheduledLessons = new Set<string>();

  for (let d = 0; d < input.days; d++) {
    const day = addDays(input.startDay, d);
    const win = input.week[weekdayOf(day)];
    if (!win || !win.enabled || win.end <= win.start) {
      restDays++;
      continue; // regra 7
    }
    let winStart = win.start;
    if (d === 0 && input.startMinuteToday != null) winStart = Math.max(winStart, roundTo5(input.startMinuteToday + 5));
    const busy = input.locked.filter((l) => l.day === day).map((l) => ({ start: l.start, end: l.start + l.duration }));
    const segs = freeSegments(winStart, win.end, busy).filter((s) => s.end - s.start >= 15);
    const lockedToday = busy.reduce((a, b) => a + Math.max(0, Math.min(b.end, win.end) - Math.max(b.start, winStart)), 0);
    let capacity = Math.min(input.dailyMinutes - lockedToday, segs.reduce((a, s) => a + s.end - s.start, 0));
    if (capacity < 15) continue;
    activeDays++;
    availableMinutes += capacity;

    const reviewMin = capacity >= 60 ? roundTo5(Math.max(10, capacity * dist.review)) : 0;
    let studyLeft = Math.round(capacity * dist.study);
    capacity -= reviewMin;

    // Sequência do dia: [aula → prática]* → revisão
    const dayItems: Omit<PlannedBlock, "day" | "start">[] = [];
    let used = 0;
    let guard = 0;
    while (used < capacity && guard++ < 20) {
      const room = capacity - used;
      const next: Scored | undefined = partial ? partial.s : queue[lessonIdx];
      let practiceSkill: string | null = input.prioritySkill;
      let lessonTitle: string | null = null;

      if (next && room >= 25 && (studyLeft > 0 || dayItems.length === 0)) {
        const remaining: number = partial ? partial.remaining : Math.max(5, next.lesson.durationMinutes); // bloco mínimo aceito é 5 min
        // Deixa espaço para ao menos 15 min de prática depois da aula (regra 6).
        const maxForLesson = room - 15;
        let take = Math.min(remaining, maxForLesson);
        // Nunca divide deixando sobra menor que 10 min: ou deixa 10+ para depois, ou espera caber inteira.
        if (take < remaining && remaining - take < 10) take = remaining - 10 >= 10 ? remaining - 10 : 0;
        // Aula curta (a University tem várias de 3–8 min) entra inteira; só aula longa exige bloco de 10+ min.
        if (take > 0 && take >= Math.min(10, remaining)) {
          const total: number = partial ? partial.total : Math.ceil(remaining / Math.max(take, 1));
          const isSplit = take < remaining || partial != null;
          const part: number = partial ? partial.part : 1;
          dayItems.push({
            duration: take,
            kind: "lesson",
            title: isSplit ? `${next.lesson.title} (parte ${part})` : next.lesson.title,
            description: next.lesson.objectives[0] ?? "Assistir à aula na Aristocrata University e anotar os pontos-chave.",
            objective: next.lesson.objectives[0] ?? `Estudar ${next.lesson.title}`,
            priority: next.score >= 60 ? 1 : 2,
            lessonId: next.lesson.id,
            skill: next.lesson.skills[0] ?? null,
            completionCriteria: take < remaining ? `Assistir ${take} min da aula e retomar no próximo bloco.` : "Aula assistida até o fim, com anotações dos pontos-chave.",
            rationale: next.reasons.join(" · "),
          });
          scheduledLessons.add(next.lesson.id);
          used += take;
          studyLeft -= take;
          if (take < remaining) partial = { s: next, remaining: remaining - take, part: part + 1, total };
          else {
            partial = null;
            lessonIdx++;
          }
          practiceSkill = next.lesson.skills[0] ?? input.prioritySkill;
          lessonTitle = next.lesson.title;
        }
      }

      const roomAfter = capacity - used;
      if (roomAfter < 15) break;
      const morelessons = (partial || queue[lessonIdx]) && studyLeft > 0;
      const practiceMin = morelessons ? Math.min(roomAfter, roundTo5(Math.max(15, (capacity * dist.practice) / 2))) : roomAfter;
      const p = practiceFor(practiceSkill, input.budget);
      dayItems.push({
        duration: practiceMin,
        kind: "practice",
        title: p.title,
        description: lessonTitle ? `${p.description} Base: “${lessonTitle}”.` : p.description,
        objective: p.criteria,
        priority: practiceSkill === input.prioritySkill ? 1 : 2,
        lessonId: null,
        skill: practiceSkill,
        completionCriteria: p.criteria,
        rationale: lessonTitle ? "Execução logo após o estudo fixa o conteúdo (estudo → execução)." : `Execução focada na sua dificuldade prioritária${practiceSkill ? ` (${SKILL_LABEL[practiceSkill] ?? practiceSkill})` : ""}.`,
      });
      used += practiceMin;
      if (!morelessons) break;
    }
    if (reviewMin) {
      dayItems.push({
        duration: reviewMin,
        kind: "review",
        title: "Revisão e check-out do dia",
        description: "Revisar o que foi executado, registrar dificuldades e ajustar o plano de amanhã.",
        objective: "Fechar o dia com clareza do que avançou e do que travou.",
        priority: 3,
        lessonId: null,
        skill: null,
        completionCriteria: "Check-out registrado.",
        rationale: `Reserva de análise e revisão (${Math.round(dist.review * 100)}% do tempo).`,
      });
    }

    // Encaixa os itens nos segmentos livres, em ordem, sem quebrar blocos.
    let segIdx = 0;
    let cursor = segs[0]!.start;
    for (const item of normalizeDay(dayItems)) {
      while (segIdx < segs.length && cursor + item.duration > segs[segIdx]!.end) {
        segIdx++;
        if (segIdx < segs.length) cursor = segs[segIdx]!.start;
      }
      if (segIdx >= segs.length) break;
      // Blocos que não são aula terminam em múltiplo de 5 min (agenda legível: 19:25, não 19:22).
      let duration = item.duration;
      const drift = (cursor + duration) % 5;
      if (item.kind !== "lesson" && drift && duration - drift >= 10) duration -= drift;
      blocks.push({ ...item, duration, day, start: cursor });
      cursor += duration;
    }
  }

  const plannedMinutes = blocks.reduce((a, b) => a + b.duration, 0);
  return {
    blocks,
    summary: {
      distribution: { study: dist.study, practice: dist.practice, review: dist.review },
      plannedMinutes,
      availableMinutes,
      lessonsConsidered: queue.length,
      lessonsScheduled: scheduledLessons.size,
      activeDays,
      restDays,
      warnings,
    },
  };
}

/**
 * Validador independente do gerador. Usado para o plano determinístico (testes)
 * e para qualquer plano vindo da IA antes de ser salvo.
 */
export function validatePlan(blocks: PlannedBlock[], input: PlannerInput): string[] {
  const errors: string[] = [];
  const catalog = new Map(input.catalog.map((l) => [l.id, l]));
  const done = new Set(input.completed);
  const seenLessons = new Set<string>(input.completed);
  const byDay = new Map<string, PlannedBlock[]>();
  const last = addDays(input.startDay, input.days - 1);

  const sorted = [...blocks].sort((a, b) => (a.day === b.day ? a.start - b.start : a.day < b.day ? -1 : 1));
  for (const b of sorted) {
    if (b.day < input.startDay || b.day > last) errors.push(`Bloco "${b.title}" fora do período.`);
    const win = input.week[weekdayOf(b.day)];
    if (!win?.enabled) errors.push(`Bloco "${b.title}" em dia de descanso (${b.day}).`);
    else if (b.start < win.start || b.start + b.duration > win.end) errors.push(`Bloco "${b.title}" fora da janela disponível em ${b.day}.`);
    if (b.duration < 5) errors.push(`Bloco "${b.title}" com duração inválida.`);
    if (b.kind === "lesson") {
      if (!b.lessonId || !catalog.has(b.lessonId)) errors.push(`Aula inexistente no catálogo: ${b.lessonId ?? "(sem id)"}.`);
      else {
        if (done.has(b.lessonId)) errors.push(`Aula já concluída recomendada: ${b.lessonId}.`);
        const l = catalog.get(b.lessonId)!;
        const missing = l.prerequisites.filter((p) => !seenLessons.has(p));
        if (missing.length) errors.push(`Pré-requisito não respeitado em "${l.title}".`);
        seenLessons.add(b.lessonId);
      }
    }
    if (!byDay.has(b.day)) byDay.set(b.day, []);
    byDay.get(b.day)!.push(b);
  }
  for (const [day, list] of byDay) {
    const total = list.reduce((a, b) => a + b.duration, 0);
    // Igual ao gerador: compromisso fixo só consome o tempo de estudo na parte que cai dentro da janela do dia.
    const w = input.week[weekdayOf(day)];
    const lockedToday = input.locked.filter((l) => l.day === day)
      .reduce((a, l) => a + (w ? Math.max(0, Math.min(l.start + l.duration, w.end) - Math.max(l.start, w.start)) : 0), 0);
    if (total + lockedToday > input.dailyMinutes) errors.push(`Carga de ${day} (${total + lockedToday} min) ultrapassa a disponibilidade diária (${input.dailyMinutes} min).`);
    const all = [...list.map((b) => ({ s: b.start, e: b.start + b.duration })), ...input.locked.filter((l) => l.day === day).map((l) => ({ s: l.start, e: l.start + l.duration }))].sort((a, b) => a.s - b.s);
    for (let i = 1; i < all.length; i++) if (all[i]!.s < all[i - 1]!.e) errors.push(`Conflito de horário em ${day}.`);
  }
  return [...new Set(errors)];
}
