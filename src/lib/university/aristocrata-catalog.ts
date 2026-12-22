import type { ImportRow } from "./import";
import { ETAPAS } from "../engine/etapas";

/**
 * Adaptador da Aristocrata University 2027 (app.aristocratauniversity.com.br).
 *
 * A University expõe a grade em `GET /api/area/campus` (sessão por cookie):
 * cursos (campus) → graus → módulos (disciplinas) → aulas { id, titulo, duracao (s), breve }.
 * `breve` = aula anunciada que ainda não tem vídeo: entra como rascunho e nunca vai pro cronograma.
 *
 * A University não diz o que cada disciplina resolve. Isso vive aqui, em CAMPUS_META:
 * nível, trajetória, competências e as etiquetas que o motor cruza com o diagnóstico.
 *
 * Etiquetas (tags) lidas pelo motor (src/lib/engine/planner.ts):
 *   dif:<valor>   resolve a dificuldade <valor> do diagnóstico (DIFFICULTIES)
 *   tem:<item>    dispensável para quem já tem <item> montado (STRUCTURE)
 *   meta:<valor>  acelera o objetivo principal <valor> (GOALS)
 *   midia         exige verba de anúncio para aplicar
 *   baixo-custo   canal que funciona sem verba de mídia
 *   pratica       aula "mão na massa" (speedrun, ao vivo)
 *   essencial     base da casa, vem antes de tudo
 */

export const UNIVERSITY_BASE = "https://app.aristocratauniversity.com.br";
export const lessonUrl = (id: string) => `${UNIVERSITY_BASE}/#/aula/${id}`;

type Level = ImportRow["difficulty"];

/** Textos de STRUCTURE (diagnóstico). `tem:` = dispensável para quem já tem; `apos:` = próximo passo de quem já tem. */
const S = {
  pronto: "Produto pronto pra rodar (mas nunca rodei)",
  escala: "Tenho produto, quero acelerar a escala",
  conta: "Conta de anúncio",
  criativo: "Criativo",
  ofertas: "Ofertas em potencial",
} as const;
const tem = (...k: (keyof typeof S)[]) => k.map((x) => `tem:${S[x]}`);
const apos = (...k: (keyof typeof S)[]) => k.map((x) => `apos:${S[x]}`);
interface ModuleMeta {
  level: Level;
  skills: string[];
  tags: string[];
  objective: string;
}
interface CampusMeta {
  label: string;
  tracks: ("direct" | "organic")[];
  priority: number;
  modules: Record<string, ModuleMeta>; // chave = título da disciplina na University
}

const ESSENCIAL: ModuleMeta = { level: "iniciante", skills: ["gestao-operacional"], tags: ["essencial", "dif:consistencia", "dif:organizacao"], objective: "Entender como a casa funciona e assumir o compromisso com a execução." };

export const CAMPUS_META: Record<string, CampusMeta> = {
  campus_iniciacao: {
    label: "Iniciação", tracks: [], priority: 1,
    modules: {
      "Início da Jornada": ESSENCIAL,
      "Carta de Compromisso": ESSENCIAL,
      "Estrutura da Universidade": ESSENCIAL,
      "Mapeando sua Trajetória": { ...ESSENCIAL, objective: "Saber em que ponto da trajetória você está e qual o próximo passo." },
      "Fórum & Jogo": { ...ESSENCIAL, tags: ["essencial"], objective: "Usar o fórum e o Aristoland para tirar dúvidas e manter o ritmo." },
    },
  },
  campus_oferta: {
    label: "Campus da Oferta", tracks: [], priority: 2,
    modules: {
      "Calendário Sazonal": { level: "iniciante", skills: ["mineracao"], tags: ["dif:validacao", ...tem("ofertas", "escala"), "meta:first_offer", "meta:first_sale"], objective: "Escolher a data e a sazonalidade certas para lançar a oferta." },
      "Mineração": { level: "iniciante", skills: ["mineracao"], tags: ["dif:mineracao", "dif:validacao", ...tem("ofertas", "escala"), "meta:first_offer", "meta:first_sale"], objective: "Encontrar ofertas escaladas e ler os sinais de que estão vendendo." },
      "Escolha e Modelagem": { level: "iniciante", skills: ["modelagem", "mineracao"], tags: ["dif:modelagem", "dif:validacao", ...tem("escala"), ...apos("ofertas"), "meta:first_offer"], objective: "Escolher nicho com teto de escala e modelar a oferta por ângulo ou estrutura." },
      "Copy & Mecanismo": { level: "iniciante", skills: ["copywriting"], tags: ["dif:copy", "dif:paginas", "dif:modelagem"], objective: "Escrever a promessa e o mecanismo único da oferta." },
      "Produto": { level: "iniciante", skills: ["criacao-produto"], tags: ["dif:produto", ...tem("pronto", "escala"), "meta:first_offer"], objective: "Criar o produto e o primeiro entregável." },
      "Funil & Gamificação": { level: "intermediario", skills: ["copywriting", "criacao-produto"], tags: ["dif:paginas", "dif:copy", ...tem("escala")], objective: "Escolher o tipo de funil e montar a página." },
      "Checkout & Esteira": { level: "intermediario", skills: ["criacao-produto"], tags: ["dif:paginas", ...tem("escala"), ...apos("pronto"), "meta:10k"], objective: "Montar checkout, order bump e upsell para subir o ticket." },
      "Do Zero ao Checkout": { level: "intermediario", skills: ["mineracao", "criacao-produto"], tags: ["pratica", "dif:consistencia", ...tem("escala"), ...apos("ofertas"), "meta:first_sale", "meta:first_offer"], objective: "Fazer, junto na tela, o caminho inteiro da mineração ao checkout." },
    },
  },
  campus_trafego: {
    label: "Campus do Tráfego Direto", tracks: ["direct"], priority: 3,
    modules: {
      "Estrutura & Ativos": { level: "intermediario", skills: ["trafego-pago"], tags: ["dif:trafego_pago", ...tem("conta"), ...apos("pronto"), "midia"], objective: "Montar gerenciador, perfil de navegação, página e pixel." },
      "Contingência": { level: "intermediario", skills: ["trafego-pago"], tags: ["dif:trafego_pago", ...apos("conta"), "midia"], objective: "Proteger a operação contra bloqueios de conta." },
      "Criativos": { level: "intermediario", skills: ["criativos"], tags: ["dif:criativos", ...tem("criativo"), ...apos("pronto")], objective: "Produzir ganchos, imagens, UGC e variações de criativo." },
      "Teste de Criativos": { level: "intermediario", skills: ["trafego-pago", "criativos"], tags: ["dif:trafego_pago", "dif:otimizacao", "dif:validacao", "midia", ...apos("pronto", "criativo", "conta"), "meta:first_sale", "meta:first_offer"], objective: "Subir o teste certo (ABO x CBO) com CPA máximo e ideal definidos." },
      "Leitura de Métricas": { level: "intermediario", skills: ["analise-metricas"], tags: ["dif:metricas", "dif:otimizacao", "dif:validacao", "midia", ...apos("escala")], objective: "Ler os cenários do teste e decidir o que fazer quando não vende." },
      "Escala por Nivelamento": { level: "avancado", skills: ["escala", "trafego-pago"], tags: ["dif:escala", "dif:otimizacao", "midia", "pratica", ...apos("escala"), "meta:scale", "meta:10k", "meta:50k", "meta:100k", "meta:full_time"], objective: "Escalar por nivelamento (N0 a N3), horizontal e vertical." },
      "Tracking": { level: "avancado", skills: ["analise-metricas"], tags: ["dif:metricas", "dif:escala", ...apos("escala"), "meta:scale", "meta:50k", "meta:100k"], objective: "Trackear vendas para decidir escala com dado confiável." },
      "Do Zero até a Escala": { level: "avancado", skills: ["escala", "trafego-pago"], tags: ["pratica", "dif:escala", "midia", "meta:scale"], objective: "Ver a operação inteira, do teste à escala." },
    },
  },
  campus_organico: {
    label: "Campus do Orgânico", tracks: ["organic"], priority: 3,
    modules: {
      "Posicionamento": { level: "iniciante", skills: ["trafego-organico"], tags: ["dif:trafego_organico", "baixo-custo"], objective: "Definir o posicionamento do perfil." },
      "Conteúdo que Vende": { level: "intermediario", skills: ["trafego-organico", "copywriting"], tags: ["dif:trafego_organico", "dif:copy", "baixo-custo", "meta:first_sale"], objective: "Criar conteúdo que gera venda, não só alcance." },
      "TikTok": { level: "intermediario", skills: ["trafego-organico"], tags: ["dif:trafego_organico", "baixo-custo"], objective: "Começar no TikTok e treinar o algoritmo para o seu nicho." },
      "Instagram": { level: "intermediario", skills: ["trafego-organico"], tags: ["dif:trafego_organico", "baixo-custo"], objective: "Estruturar o Instagram e fazer stories que engajam." },
      "Captando Leads com Palavras": { level: "intermediario", skills: ["trafego-organico", "copywriting"], tags: ["dif:trafego_organico", "dif:copy", "baixo-custo", "meta:first_sale"], objective: "Captar leads com ManyChat por comentário e resposta nos stories." },
      "Lives": { level: "avancado", skills: ["trafego-organico"], tags: ["dif:trafego_organico", "baixo-custo", "meta:10k"], objective: "Vender ao vivo." },
    },
  },
  campus_disparos: {
    label: "Campus de Disparos", tracks: [], priority: 4,
    modules: {
      "Infraestrutura & Chip": { level: "intermediario", skills: ["gestao-operacional"], tags: ["baixo-custo", "dif:organizacao"], objective: "Montar a infraestrutura de chips para disparo." },
      "Aquecimento": { level: "intermediario", skills: ["gestao-operacional"], tags: ["baixo-custo"], objective: "Aquecer os números antes de disparar." },
      "Grupos & Listas": { level: "intermediario", skills: ["gestao-operacional"], tags: ["baixo-custo"], objective: "Encontrar grupos e extrair listas de contatos qualificados." },
      "Copy para Disparos": { level: "intermediario", skills: ["copywriting"], tags: ["baixo-custo", "dif:copy"], objective: "Escrever a mensagem e os áudios do disparo." },
      "Disparos na Prática": { level: "avancado", skills: ["gestao-operacional"], tags: ["baixo-custo", "pratica", "meta:first_sale"], objective: "Criar o fluxo e fazer o primeiro disparo." },
      "Mestre do X1": { level: "avancado", skills: ["copywriting"], tags: ["baixo-custo", "dif:copy", "meta:first_sale"], objective: "Fechar vendas na conversa individual." },
      "PapaLead": { level: "avancado", skills: ["gestao-operacional"], tags: ["baixo-custo"], objective: "Automatizar a captação de leads." },
    },
  },
  campus_socios: {
    label: "Campus dos Sócios", tracks: [], priority: 5,
    modules: {
      "Como Funciona Ser Sócio": { level: "avancado", skills: ["gestao-operacional"], tags: [], objective: "Entender o modelo de sócio." },
      "Divulgar as Ferramentas": { level: "avancado", skills: ["trafego-organico"], tags: ["baixo-custo"], objective: "Divulgar as ferramentas da casa." },
      "Fechando no X1": { level: "avancado", skills: ["copywriting"], tags: ["dif:copy"], objective: "Fechar sócios na conversa individual." },
      "Receber na Dracul": { level: "avancado", skills: ["gestao-operacional"], tags: [], objective: "Receber pela Dracul." },
    },
  },
};

/**
 * Ajuste fino por aula, quando a disciplina mistura temas (ex.: os SpeedRuns).
 * Soma etiquetas e troca as competências da disciplina para aquela aula.
 */
export const LESSON_META: Record<string, { skills?: string[]; tags: string[] }> = {
  "c:oferta:8.6": { skills: ["mineracao", "criacao-produto"], tags: ["dif:mineracao", "dif:paginas", "dif:produto"] },
  "c:oferta:8.7": { skills: ["criacao-produto"], tags: ["dif:produto", "dif:paginas"] },
  "c:oferta:8.8": { skills: ["criacao-produto"], tags: ["dif:paginas", "meta:10k"] },
  "c:oferta:8.9": { skills: ["criativos"], tags: ["dif:criativos"] },
  "c:trafego:3.1": { tags: ["dif:copy"] },
  "c:trafego:4.4": { tags: ["dif:escala"] },
  "c:trafego:1.6": { skills: ["trafego-pago", "analise-metricas"], tags: ["dif:metricas"] },
};

// ---------------------------------------------------------------------------
// Formato da resposta de /api/area/campus (só o que usamos)
// ---------------------------------------------------------------------------
export interface CampusAula { id: string; titulo: string; duracao: number | null; breve?: boolean; descricao?: string | null }
export interface CampusModulo { id: string; titulo: string; aulas: CampusAula[] }
export interface CampusCurso { id: string; titulo: string; subtitulo?: string | null; graus: { modulos: CampusModulo[] }[] }
export interface CampusPayload { cursos: CampusCurso[] }

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/gi, " ").trim().toLowerCase();

function metaFor(campus: CampusMeta, title: string): ModuleMeta {
  const hit = Object.entries(campus.modules).find(([k]) => norm(k) === norm(title));
  // Disciplina nova que ainda não foi classificada: entra pelo nível do campus, sem etiquetas.
  return hit?.[1] ?? { level: campus.priority <= 2 ? "iniciante" : "intermediario", skills: [], tags: ["nao-classificada"], objective: "" };
}

/**
 * Converte a grade em linhas do catálogo.
 * Pré-requisitos: cada aula exige a anterior da mesma disciplina (sequência oficial)
 * e a primeira de cada disciplina fora da Iniciação exige a abertura da casa.
 * Entre disciplinas a ordem é decidida pelo motor, aula a aula, por mentorado.
 */
export function campusToRows(payload: CampusPayload): { rows: ImportRow[]; skipped: string[] } {
  const rows: ImportRow[] = [];
  const skipped: string[] = [];
  let entry: string | null = null;
  for (const curso of payload.cursos) {
    const campus = CAMPUS_META[curso.id];
    if (!campus) { skipped.push(`Campus "${curso.titulo}" (${curso.id}) não mapeado.`); continue; }
    const modulos = curso.graus.flatMap((g) => g.modulos);
    modulos.forEach((m, mi) => {
      const meta = metaFor(campus, m.titulo);
      let prev: string | null = null;
      m.aulas.forEach((a, ai) => {
        const ready = !a.breve;
        const generic = /^aula \d+$/i.test(a.titulo.trim());
        const minutes = a.duracao ? Math.max(5, Math.min(600, Math.ceil(a.duracao / 60))) : 15; // bloco mínimo de 5 min na agenda
        const prerequisites = ready ? [prev ?? (curso.id !== "campus_iniciacao" ? entry : null)].filter((x): x is string => Boolean(x)) : [];
        rows.push({
          external_id: a.id,
          title: generic ? `${m.titulo} · ${a.titulo}` : a.titulo,
          description: a.descricao ?? null,
          duration_minutes: minutes,
          url: lessonUrl(a.id),
          difficulty: meta.level,
          tracks: campus.tracks,
          skills: LESSON_META[a.id]?.skills ?? meta.skills,
          tags: [...new Set([...meta.tags, ...(LESSON_META[a.id]?.tags ?? []), `campus:${curso.id.replace("campus_", "")}`, ...(a.duracao ? [] : ready ? ["atividade"] : [])])],
          prerequisites,
          objectives: meta.objective ? [meta.objective] : [],
          priority: campus.priority,
          status: ready ? "published" : "draft",
          graduation: "Aristocrata University 2027",
          campus: campus.label,
          subject: m.titulo,
          module: m.titulo,
          order: mi * 100 + ai,
          transcript: null,
          updated_at: null,
        });
        if (ready) {
          prev = a.id;
          if (curso.id === "campus_iniciacao" && !entry) entry = a.id;
        }
      });
    });
  }
  applyTrilha(rows, entry);
  return { rows, skipped };
}

/**
 * Marca cada aula com a etapa da mentoria (src/lib/engine/etapas.ts) e faz os
 * pré-requisitos seguirem a ordem da etapa dentro de cada disciplina.
 */
function applyTrilha(rows: ImportRow[], entry: string | null) {
  const byId = new Map(rows.map((r) => [r.external_id, r]));
  const prevInModule = new Map<string, string>();
  ETAPAS.forEach((etapa, ei) => {
    etapa.aulas.forEach((id, pos) => {
      const r = byId.get(id);
      if (!r) return;
      r.tags = [...new Set([...r.tags, `etapa:${etapa.key}`, `etapa-pos:${String(ei).padStart(2, "0")}${String(pos).padStart(3, "0")}`])];
      if (r.status !== "published") return;
      const key = `${r.campus}|${r.subject}`;
      const before = prevInModule.get(key);
      if (!r.tags.includes("campus:iniciacao")) r.prerequisites = [before ?? entry].filter((x): x is string => Boolean(x));
      prevInModule.set(key, id);
    });
  });
}

