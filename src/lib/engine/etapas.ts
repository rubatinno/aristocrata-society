/**
 * Etapas da mentoria e leitura de defasagem por mentorado.
 *
 * A ordem pedagógica é fixa (não dá para criar criativo sem oferta), mas cada
 * pessoa tem uma defasagem diferente em cada etapa. A defasagem (0–100) sai de
 * sinais do diagnóstico e decide o modo da etapa:
 *   prioridade (≥ 60) · reforço (35–59) · revisão rápida (< 35)
 * Etapas em revisão rápida vão para o fim: a rotina começa onde está o buraco.
 *
 * Módulo puro (sem banco). As aulas de cada etapa são ids da University 2027.
 */

/** Chaves das etapas padrão. Etapas criadas no painel de admin ganham chaves novas. */
export type EtapaKey = string;
export type EtapaMode = "prioridade" | "reforco" | "revisao";

export interface EtapaDef {
  key: EtapaKey;
  nome: string;
  resumo: string;
  skills: string[]; // competências (autoavaliação)
  difs: string[]; // valores de DIFFICULTIES que caem nesta etapa
  tem: string[]; // itens de STRUCTURE que indicam que a etapa já está resolvida
  temParcial?: string[]; // itens que resolvem só parte da etapa
  aulas: string[]; // ordem oficial dentro da etapa (aulas sem vídeo entram quando forem publicadas)
  fixa?: boolean; // base da casa: sempre primeiro, sempre prioridade (ex.: Introdução)
  baseValidada?: boolean; // quem já validou oferta tende a ter essa base pronta
  ativa?: boolean; // false = a etapa sai da rotina (as aulas voltam a ser pontuadas soltas)
}

/** Cortes de defasagem: ≥ prioridade = prioridade; ≥ reforço = reforço; abaixo = revisão rápida. */
export interface Limiares { prioridade: number; reforco: number }
export const LIMIARES: Limiares = { prioridade: 60, reforco: 35 };

export const ETAPAS: EtapaDef[] = [
  {
    key: "introducao", nome: "Introdução", resumo: "Como a casa funciona e o compromisso com a execução.",
    skills: [], difs: [], tem: [], fixa: true,
    aulas: ["c:iniciacao:1.1", "c:iniciacao:2.1", "c:carta"],
  },
  {
    key: "mineracao", nome: "Mineração", resumo: "Achar oferta escalada, escolher a certa e modelar.",
    skills: ["mineracao", "modelagem"], difs: ["mineracao", "validacao", "modelagem"],
    tem: ["Tenho produto, quero acelerar a escala"], temParcial: ["Ofertas em potencial"], baseValidada: true,
    aulas: [
      "c:oferta:2.1", "c:oferta:2.2", "c:oferta:2.3", "c:oferta:2.4", "c:oferta:2.5",
      "c:oferta:3.1", "c:oferta:3.2", "c:oferta:3.3", "c:oferta:3.4", "c:oferta:3.5",
      "c:oferta:1.1", "c:oferta:1.2", "c:oferta:1.3",
    ],
  },
  {
    key: "criacao", nome: "Criação", resumo: "Promessa e mecanismo, produto, página e checkout.",
    skills: ["criacao-produto", "copywriting"], difs: ["produto", "paginas", "copy"],
    tem: ["Tenho produto, quero acelerar a escala"], temParcial: ["Produto pronto pra rodar (mas nunca rodei)"], baseValidada: true,
    aulas: [
      "c:oferta:4.2", "c:oferta:4.1",
      "c:oferta:5.1", "c:oferta:5.2", "c:oferta:5.3",
      "c:oferta:6.5", "c:oferta:6.1", "c:oferta:6.2", "c:oferta:6.3", "c:oferta:6.4",
      "c:oferta:7.1", "c:oferta:7.2", "c:oferta:7.3",
      "c:oferta:8.6", "c:oferta:8.7", "c:oferta:8.8",
    ],
  },
  {
    key: "criativo", nome: "Criação de criativo", resumo: "Do absoluto zero: gancho, imagem, UGC, demonstrativo e variações.",
    skills: ["criativos"], difs: ["criativos"],
    tem: ["Criativo"],
    aulas: ["c:trafego:3.1", "c:trafego:3.2", "c:trafego:3.3", "c:trafego:3.4", "c:trafego:3.5", "c:trafego:3.6", "c:oferta:8.9"],
  },
  {
    key: "anuncios", nome: "Conta de anúncios e Facebook Ads", resumo: "Configurar a conta, do básico ao avançado no Face, e trackear.",
    skills: ["trafego-pago", "analise-metricas", "escala"], difs: ["trafego_pago", "otimizacao", "metricas", "escala"],
    tem: [], temParcial: ["Conta de anúncio"],
    aulas: [
      "c:trafego:1.1", "c:trafego:1.2", "c:trafego:1.3", "c:trafego:1.4", "c:trafego:1.5", "c:trafego:1.6",
      "c:trafego:2.1", "c:trafego:2.2",
      "c:trafego:4.1", "c:trafego:4.2", "c:trafego:4.3", "c:trafego:4.4",
      "c:trafego:5.1", "c:trafego:5.2",
      "c:trafego:6.4", "c:trafego:6.5", "c:trafego:6.6", "c:trafego:6.7", "c:trafego:6.8", "c:trafego:6.1",
      "c:trafego:7.1", "c:trafego:7.2",
      "c:trafego:8.1", "c:trafego:8.2",
    ],
  },
];

export const ETAPA_OF = new Map<string, { etapa: EtapaDef; pos: number }>(
  ETAPAS.flatMap((e) => e.aulas.map((id, pos) => [id, { etapa: e, pos }] as const)),
);

export interface EtapaSignals {
  experience: string;
  difficultyValues: string[];
  priorityDifficulty: string | null;
  selfScores: Record<string, number>;
  structure: string[];
}

export interface EtapaReading {
  key: EtapaKey;
  nome: string;
  resumo: string;
  defasagem: number; // 0–100
  mode: EtapaMode;
  fixa: boolean;
  motivos: string[];
}

const SKILL_NOME: Record<string, string> = {
  mineracao: "mineração", modelagem: "modelagem", "criacao-produto": "criação de produto", copywriting: "copy",
  criativos: "criativos", "trafego-pago": "tráfego pago", "analise-metricas": "métricas", escala: "escala",
};
const DIF_NOME: Record<string, string> = {
  mineracao: "mineração", validacao: "validação de oferta", modelagem: "modelagem", produto: "criação de produto",
  paginas: "criação de páginas", copy: "copy", criativos: "criativos", trafego_pago: "tráfego pago",
  otimizacao: "otimização de campanhas", metricas: "métricas", escala: "escala",
};

/** Lê a defasagem de cada etapa. Determinístico: mesma resposta, mesma leitura. */
export function lerDefasagem(s: EtapaSignals, etapas: EtapaDef[] = ETAPAS, limiares: Limiares = LIMIARES): EtapaReading[] {
  const beginner = s.experience === "zero" || s.experience === "studied_no_sale";
  const advanced = s.experience === "validated_offer" || s.experience === "profitable" || s.experience === "scaling";
  return etapas.filter((e) => e.ativa !== false).map((e) => {
    if (e.fixa) return { fixa: true, key: e.key, nome: e.nome, resumo: e.resumo, defasagem: 100, mode: "prioridade", motivos: ["Base da casa: todo mentorado começa aqui."] };
    const motivos: { w: number; t: string }[] = [];
    // 1) Autoavaliação: média das competências da etapa (sem nota = ponto neutro 5).
    const notas = e.skills.map((k) => s.selfScores[k]).filter((v): v is number => typeof v === "number");
    const media = notas.length ? notas.reduce((a, b) => a + b, 0) / notas.length : 5;
    let d = (10 - media) * 8; // 0 → 80, 5 → 40, 10 → 0
    if (notas.length) {
      const pior = e.skills.filter((k) => typeof s.selfScores[k] === "number").reduce((a, b) => (s.selfScores[b]! < s.selfScores[a]! ? b : a));
      const v = s.selfScores[pior]!;
      if (v <= 4) motivos.push({ w: 30, t: `Você se deu ${v}/10 em ${SKILL_NOME[pior] ?? pior}.` });
      else if (v >= 8) motivos.push({ w: 20, t: `Você se avalia bem em ${SKILL_NOME[pior] ?? pior} (${v}/10).` });
    }
    // 2) Dificuldades declaradas.
    if (s.priorityDifficulty && e.difs.includes(s.priorityDifficulty)) {
      d += 35;
      motivos.push({ w: 50, t: `Sua dificuldade nº 1 é ${DIF_NOME[s.priorityDifficulty] ?? s.priorityDifficulty}.` });
    }
    const outras = s.difficultyValues.filter((x) => x !== s.priorityDifficulty && e.difs.includes(x));
    if (outras.length) {
      d += Math.min(2, outras.length) * 12;
      motivos.push({ w: 25, t: `Você marcou dificuldade em ${outras.slice(0, 2).map((x) => DIF_NOME[x] ?? x).join(" e ")}.` });
    }
    // 3) O que já está montado.
    const temTudo = e.tem.find((x) => s.structure.includes(x));
    const temParte = (e.temParcial ?? []).find((x) => s.structure.includes(x));
    if (temTudo) { d -= 45; motivos.push({ w: 40, t: `Você marcou “${temTudo}”.` }); }
    else if (temParte) { d -= 20; motivos.push({ w: 28, t: `Você marcou “${temParte}”.` }); }
    // 4) Estágio.
    if (beginner) { d += 12; motivos.push({ w: 5, t: "Você está começando: a etapa vem completa." }); }
    if (advanced && e.baseValidada) { d -= 18; motivos.push({ w: 15, t: "Você já validou oferta: essa base tende a estar pronta." }); }
    const defasagem = Math.max(0, Math.min(100, Math.round(d)));
    const mode: EtapaMode = defasagem >= limiares.prioridade ? "prioridade" : defasagem >= limiares.reforco ? "reforco" : "revisao";
    return { fixa: false, key: e.key, nome: e.nome, resumo: e.resumo, defasagem, mode, motivos: motivos.sort((a, b) => b.w - a.w).map((x) => x.t).slice(0, 3) };
  });
}

/**
 * Ordem em que as etapas entram na rotina: Introdução, depois as etapas com
 * defasagem na ordem pedagógica, e por fim as de revisão rápida.
 */
export function ordemDasEtapas(leitura: EtapaReading[]): EtapaReading[] {
  const resto = leitura.filter((e) => !e.fixa);
  return [...leitura.filter((e) => e.fixa), ...resto.filter((e) => e.mode !== "revisao"), ...resto.filter((e) => e.mode === "revisao")];
}

/** Aula do catálogo no formato que a sequência das etapas precisa. */
export interface TrilhaLesson {
  id: string;
  externalId?: string | null;
  moduleKey?: string | null; // disciplina: a ordem da etapa vira pré-requisito dentro dela
  tags: string[];
  prerequisites: string[];
}

/**
 * Aplica as etapas configuradas no catálogo carregado: troca as etiquetas
 * `etapa:`/`etapa-pos:` gravadas na importação pelas da configuração atual e
 * refaz os pré-requisitos das aulas da sequência (anterior na mesma disciplina,
 * ou a aula de entrada da Iniciação). Assim, mudar a ordem no painel vale na hora.
 */
export function aplicarEtapas<T extends TrilhaLesson>(catalog: T[], etapas: EtapaDef[]): T[] {
  const ativas = etapas.filter((e) => e.ativa !== false);
  const byExt = new Map(catalog.filter((l) => l.externalId).map((l) => [l.externalId!, l]));
  const ini = (l: TrilhaLesson) => l.tags.includes("campus:iniciacao");
  const naSequencia = new Set<string>();
  for (const e of ativas) for (const ext of e.aulas) { const l = byExt.get(ext); if (l && !ini(l)) naSequencia.add(l.id); }
  const entry = catalog.find(ini)?.id ?? null;
  const out = catalog.map((l) => ({ ...l, tags: l.tags.filter((t) => !t.startsWith("etapa:") && !t.startsWith("etapa-pos:")), prerequisites: [...l.prerequisites] }));
  const idx = new Map(out.map((l, i) => [l.id, i]));
  const prevInModule = new Map<string, string>();
  ativas.forEach((etapa, ei) => {
    etapa.aulas.forEach((ext, pos) => {
      const base = byExt.get(ext);
      if (!base) return;
      const l = out[idx.get(base.id)!]!;
      if (l.tags.some((t) => t.startsWith("etapa:"))) return; // a mesma aula em duas etapas: vale a primeira
      l.tags.push(`etapa:${etapa.key}`, `etapa-pos:${String(ei).padStart(2, "0")}${String(pos).padStart(3, "0")}`);
      if (ini(l)) return;
      const key = l.moduleKey ?? "";
      const before = prevInModule.get(key);
      l.prerequisites = [...l.prerequisites.filter((p) => !naSequencia.has(p) && p !== entry), ...[before ?? entry].filter((x): x is string => Boolean(x))];
      prevInModule.set(key, l.id);
    });
  });
  return out;
}

export const MODE_LABEL: Record<EtapaMode, string> = { prioridade: "Prioridade", reforco: "Reforço", revisao: "Revisão rápida" };
