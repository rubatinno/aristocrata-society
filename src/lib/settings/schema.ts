/**
 * Personalização pelo painel de admin: formato, padrão e validação de cada
 * bloco. Módulo puro (usado no servidor e nos editores do painel).
 * Sem linha gravada, vale o padrão daqui, que é o comportamento original.
 */
import { z } from "zod";
import { ETAPAS, LIMIARES, type EtapaDef, type Limiares } from "@/lib/engine/etapas";
import { DIFFICULTIES, PERIODS, STANDARD_DAILY_MINUTES, STRUCTURE, STRUCTURE_EXCLUSIVE } from "@/lib/diagnosis/schema";

/* ------------------------------------------------------------- etapas */
export interface EtapasSettings { limiares: Limiares; lista: EtapaDef[] }

const etapaSchema = z.object({
  key: z.string().regex(/^[a-z0-9_-]{2,30}$/, "Chave de etapa inválida."),
  nome: z.string().trim().min(2, "Dê um nome para cada etapa.").max(60),
  resumo: z.string().trim().max(200),
  skills: z.array(z.string().max(60)).max(20),
  difs: z.array(z.string().max(60)).max(30),
  tem: z.array(z.string().max(80)).max(20),
  temParcial: z.array(z.string().max(80)).max(20).optional().default([]),
  aulas: z.array(z.string().max(120)).max(200),
  fixa: z.boolean().optional().default(false),
  baseValidada: z.boolean().optional().default(false),
  ativa: z.boolean().optional().default(true),
});
export const etapasSchema = z.object({
  limiares: z.object({ prioridade: z.number().int().min(1).max(100), reforco: z.number().int().min(0).max(99) })
    .refine((l) => l.reforco < l.prioridade, "O corte de reforço precisa ser menor que o de prioridade."),
  lista: z.array(etapaSchema).min(1).max(15)
    .refine((l) => new Set(l.map((e) => e.key)).size === l.length, "Duas etapas com a mesma chave."),
});

/* -------------------------------------------------------- diagnóstico */
export interface DiagnosticoSettings {
  estrutura: string[]; // "O que você já possui estruturado?"
  exclusivos: [string, string][]; // pares que se excluem
  dificuldades: { value: string; label: string; ativa: boolean }[]; // os valores são fixos (o motor lê), texto e visibilidade não
}
export const diagnosticoSchema = z.object({
  estrutura: z.array(z.string().trim().min(2).max(80)).min(1, "Deixe ao menos uma opção.").max(20)
    .refine((l) => new Set(l).size === l.length, "Opção repetida."),
  exclusivos: z.array(z.tuple([z.string().max(80), z.string().max(80)])).max(20),
  dificuldades: z.array(z.object({ value: z.enum(DIFFICULTIES.map((d) => d.value) as [string, ...string[]]), label: z.string().trim().min(2).max(80), ativa: z.boolean() }))
    .refine((l) => l.some((d) => d.ativa), "Deixe ao menos uma dificuldade visível."),
});

/* ------------------------------------------------------ rotina padrão */
export type Janela = [number, number];
export interface RotinaSettings {
  minutosPorDia: number; // padrão para quem não respondeu (múltiplo de 30, como o diagnóstico exige)
  opcoesMinutos: number[]; // opções da pergunta "Quanto tempo por dia…" no diagnóstico
  dias: number[]; // 0 = domingo
  janelas: Record<string, Janela>; // período produtivo → janela padrão (minutos do dia)
}
export const rotinaSchema = z.object({
  minutosPorDia: z.number().int().min(30).max(720).multipleOf(30, "Use múltiplos de 30 minutos."),
  opcoesMinutos: z.array(z.number().int().min(30).max(720).multipleOf(30)).min(2, "Deixe ao menos duas opções de tempo.").max(12).optional().default([30, 60, 90, 120, 180, 240, 360]),
  dias: z.array(z.number().int().min(0).max(6)).min(1, "Marque ao menos um dia.").max(7),
  janelas: z.record(z.enum(PERIODS.map((p) => p.value) as [string, ...string[]]), z.tuple([z.number().int().min(0).max(1439), z.number().int().min(1).max(1440)]))
    .refine((j) => Object.values(j).every(([a, b]) => b > a), "Em cada janela, o fim precisa ser depois do início."),
});

/* ------------------------------------------------- menu do mentorado */
export interface MenuSettings { ocultos: string[] }
/** Itens que nunca somem: sem eles o mentorado fica sem saída. */
export const MENU_FIXOS = ["/app", "/app/perfil"];
export const menuSchema = z.object({ ocultos: z.array(z.string().regex(/^\/app\/[a-z-]+$/)).max(40).refine((l) => !l.some((h) => MENU_FIXOS.includes(h)), "Visão geral e Meu perfil não podem sair do menu.") });

/* ------------------------------------------------------------ padrões */
export const DEFAULTS = {
  etapas: { limiares: LIMIARES, lista: ETAPAS } satisfies EtapasSettings,
  diagnostico: {
    estrutura: [...STRUCTURE],
    exclusivos: Object.entries(STRUCTURE_EXCLUSIVE).filter(([a, b]) => a < b) as [string, string][],
    dificuldades: DIFFICULTIES.map((d) => ({ value: d.value, label: d.label, ativa: true })),
  } satisfies DiagnosticoSettings,
  rotina: {
    minutosPorDia: STANDARD_DAILY_MINUTES,
    opcoesMinutos: [30, 60, 90, 120, 180, 240, 360],
    dias: [1, 2, 3, 4, 5],
    janelas: { morning: [480, 720], afternoon: [780, 1080], night: [1140, 1380], dawn: [300, 480], variable: [1140, 1380] },
  } satisfies RotinaSettings,
  menu: { ocultos: [] } satisfies MenuSettings,
};
export type SettingKey = keyof typeof DEFAULTS;
export interface SettingsMap { etapas: EtapasSettings; diagnostico: DiagnosticoSettings; rotina: RotinaSettings; menu: MenuSettings }
export const SCHEMAS = { etapas: etapasSchema, diagnostico: diagnosticoSchema, rotina: rotinaSchema, menu: menuSchema } as const;

/** Mapa de exclusão nos dois sentidos, como o onboarding usa. */
export const exclusivosMap = (pares: [string, string][]) =>
  Object.fromEntries(pares.flatMap(([a, b]) => [[a, b], [b, a]])) as Record<string, string>;

/**
 * Semana padrão a partir da rotina configurada e do período produtivo. A janela
 * cresce quando o tempo diário escolhido não cabe nela (ex.: 6 h à noite).
 */
export function semanaPadrao(rotina: RotinaSettings, period: string | null | undefined, minutosPorDia = rotina.minutosPorDia) {
  let [start, end] = rotina.janelas[period ?? ""] ?? rotina.janelas.night ?? [1140, 1380];
  if (end - start < minutosPorDia) {
    end = Math.min(1440, start + minutosPorDia);
    start = Math.max(0, end - minutosPorDia);
  }
  return Array.from({ length: 7 }, (_, i) => ({ enabled: rotina.dias.includes(i), start, end }));
}
