/**
 * Módulos de registro do mentorado (cliente e servidor usam a mesma definição).
 * Cada campo = uma coluna da tabela. O servidor valida com Zod gerado daqui;
 * o nome da tabela nunca vem do cliente, só a chave do módulo.
 */
export type FieldType = "text" | "textarea" | "money" | "date" | "select" | "url" | "number" | "checkbox";
export type Tone = "neutral" | "gold" | "ok" | "bad" | "info" | "review";

export interface FieldDef {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  max?: number;
  min?: number;
  options?: { value: string; label: string; tone?: Tone }[];
  placeholder?: string;
  hint?: string;
  half?: boolean; // ocupa meia linha no formulário
  defaultValue?: string | number | boolean;
}

export interface ModuleDef {
  key: ModuleKey;
  table: string;
  singular: string;
  newLabel: string;
  titleField: string;
  badgeField?: string;
  orderBy: string;
  fields: FieldDef[];
}

export type ModuleKey = "offers" | "notes" | "achievements" | "reports";

const today = () => new Date().toISOString().slice(0, 10);

export const MODULES: Record<ModuleKey, ModuleDef> = {
  offers: {
    key: "offers", table: "student_offers", singular: "oferta", newLabel: "Nova oferta", titleField: "name", badgeField: "status",
    orderBy: "case status when 'active' then 0 when 'validating' then 1 when 'idea' then 2 when 'paused' then 3 else 4 end, updated_at desc",
    fields: [
      { name: "name", label: "Nome da oferta", type: "text", required: true, max: 160, placeholder: "Ex.: Kit de atividades para alfabetização" },
      { name: "status", label: "Situação", type: "select", required: true, half: true, defaultValue: "idea", options: [
        { value: "idea", label: "Ideia", tone: "neutral" }, { value: "validating", label: "Em validação", tone: "gold" },
        { value: "active", label: "Ativa", tone: "ok" }, { value: "paused", label: "Pausada", tone: "info" }, { value: "ended", label: "Encerrada", tone: "bad" },
      ] },
      { name: "price_cents", label: "Preço (R$)", type: "money", half: true, min: 0 },
      { name: "product_type", label: "Tipo de produto", type: "text", max: 80, half: true, placeholder: "E-book, curso, kit…" },
      { name: "niche", label: "Nicho", type: "text", max: 120, half: true },
      { name: "page_url", label: "Link da página", type: "url", max: 600, placeholder: "https://", half: true },
      { name: "creatives_url", label: "Drive de criativos", type: "url", max: 600, placeholder: "https://drive.google.com/…", half: true, hint: "Pasta com os criativos da oferta. Deixe o compartilhamento como “qualquer pessoa com o link” para o mentor abrir." },
      { name: "notes", label: "Anotações", type: "textarea", max: 4000, placeholder: "Ângulo, promessa, resultados dos testes…" },
    ],
  },
  notes: {
    key: "notes", table: "student_notes", singular: "anotação", newLabel: "Nova anotação", titleField: "title", badgeField: "tag",
    orderBy: "pinned desc, updated_at desc",
    fields: [
      { name: "title", label: "Título", type: "text", required: true, max: 200 },
      { name: "tag", label: "Etiqueta", type: "text", max: 40, half: true, placeholder: "Ex.: aula, ideia, mentoria" },
      { name: "pinned", label: "Fixar no topo", type: "checkbox", half: true, defaultValue: false },
      { name: "body", label: "Texto", type: "textarea", max: 20000 },
    ],
  },
  achievements: {
    key: "achievements", table: "student_achievements", singular: "conquista", newLabel: "Registrar conquista", titleField: "title", badgeField: "category",
    orderBy: "achieved_on desc, created_at desc",
    fields: [
      { name: "title", label: "O que você conquistou", type: "text", required: true, max: 160, placeholder: "Ex.: Primeira venda da oferta X" },
      { name: "category", label: "Tipo", type: "select", required: true, half: true, defaultValue: "sale", options: [
        { value: "sale", label: "Venda", tone: "ok" }, { value: "revenue", label: "Faturamento", tone: "gold" }, { value: "launch", label: "Lançamento", tone: "info" },
        { value: "skill", label: "Habilidade", tone: "review" }, { value: "habit", label: "Hábito", tone: "neutral" }, { value: "other", label: "Outro", tone: "neutral" },
      ] },
      { name: "achieved_on", label: "Data", type: "date", required: true, half: true, defaultValue: "today" },
      { name: "value_cents", label: "Valor (R$), se tiver", type: "money", min: 0 },
      { name: "description", label: "Detalhes", type: "textarea", max: 2000 },
    ],
  },
  reports: {
    key: "reports", table: "student_reports", singular: "relatório", newLabel: "Novo relatório semanal", titleField: "week_start",
    orderBy: "week_start desc",
    fields: [
      { name: "week_start", label: "Semana de (segunda-feira)", type: "date", required: true, half: true, defaultValue: "monday" },
      { name: "score", label: "Nota da semana (1 a 10)", type: "number", min: 1, max: 10, half: true },
      { name: "wins", label: "O que deu certo", type: "textarea", max: 3000 },
      { name: "challenges", label: "O que travou", type: "textarea", max: 3000 },
      { name: "next_focus", label: "Foco da próxima semana", type: "textarea", max: 3000 },
    ],
  },
};

/** Valores padrão resolvidos no cliente ("today" e "monday" viram datas). */
export function resolveDefault(f: FieldDef): string | number | boolean | undefined {
  if (f.defaultValue === "today") return today();
  if (f.defaultValue === "monday") {
    const d = new Date();
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  }
  return f.defaultValue;
}

export const brl = (cents: number | null | undefined) =>
  cents == null ? null : (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const DOC_STATUS: Record<"draft" | "submitted" | "needs_fix" | "approved", { label: string; tone: "neutral" | "gold" | "bad" | "ok" }> = {
  draft: { label: "Rascunho", tone: "neutral" }, submitted: { label: "Em avaliação", tone: "gold" },
  needs_fix: { label: "Pede correção", tone: "bad" }, approved: { label: "Aprovado", tone: "ok" },
};
