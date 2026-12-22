/**
 * Grade real da Aristocrata University 2027 (data/university-campus-snapshot.json)
 * passando pelo motor com perfis diferentes: cada um precisa receber a ordem certa.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { campusToRows, type CampusPayload } from "../src/lib/university/aristocrata-catalog";
import { ETAPAS, lerDefasagem, ordemDasEtapas } from "../src/lib/engine/etapas";
import { orderLessons, type CatalogLesson, type PlannerInput, type StudentProfile } from "../src/lib/engine/planner";

const payload = JSON.parse(fs.readFileSync("data/university-campus-snapshot.json", "utf8")) as CampusPayload;
const { rows, skipped } = campusToRows(payload);
const published = rows.filter((r) => r.status === "published");
const catalog: CatalogLesson[] = published.map((r, i) => ({
  id: r.external_id, title: r.title, durationMinutes: r.duration_minutes, tracks: r.tracks, difficulty: r.difficulty,
  priority: r.priority, skills: r.skills, prerequisites: r.prerequisites, order: i + 1, objectives: r.objectives, tags: r.tags,
}));

const week = Array.from({ length: 7 }, (_, i) => ({ enabled: i >= 1 && i <= 5, start: 19 * 60, end: 22 * 60 }));
const input = (o: Partial<PlannerInput>, profile: Partial<StudentProfile>): PlannerInput => ({
  track: "direct", experience: "zero", difficulties: [], prioritySkill: null, dailyMinutes: 120, week, budget: "500",
  catalog, completed: [], phaseMandatory: [], phaseName: null, locked: [], startDay: "2026-11-30", days: 14,
  ...o,
  profile: { difficultyValues: [], priorityDifficulty: null, selfScores: {}, structure: [], goal: null, keywords: [], ...profile },
});
const queue = (i: PlannerInput) => orderLessons(i).queue.map((s) => s.lesson.id);
const CAMPUS = new Map(rows.map((r) => [r.external_id, r.tags.find((t) => t.startsWith("campus:"))!.slice(7)]));
const campusOf = (id: string) => CAMPUS.get(id)!;
const pub = new Set(published.map((r) => r.external_id));
const aulasDa = (key: string) => ETAPAS.find((e) => e.key === key)!.aulas.filter((id) => pub.has(id));
const etapaOf = (id: string) => ETAPAS.find((e) => e.aulas.includes(id))?.key ?? null;
/** Sequência de etapas na ordem em que aparecem na fila (sem repetir). */
const etapasNaFila = (q: string[]) => q.map(etapaOf).filter((k, i, a) => k != null && a.indexOf(k) === i) as string[];

test("grade mapeada inteira: campus conhecidos, só aulas com vídeo publicadas", () => {
  assert.deepEqual(skipped, []);
  assert.equal(rows.length, 107);
  assert.equal(published.length, 73);
  assert.ok(rows.every((r) => r.url?.startsWith("https://app.aristocratauniversity.com.br/#/aula/")));
  assert.ok(!rows.some((r) => r.tags.includes("nao-classificada")), "toda disciplina tem metadados");
  // pré-requisito sempre aponta para aula publicada (senão a aula nunca ficaria elegível)
  const pub = new Set(published.map((r) => r.external_id));
  for (const r of published) for (const p of r.prerequisites) assert.ok(pub.has(p), `${r.external_id} → ${p}`);
});

test("toda aula das etapas existe na grade", () => {
  const all = new Set(rows.map((r) => r.external_id));
  for (const e of ETAPAS) for (const id of e.aulas) assert.ok(all.has(id), `${e.key}: ${id}`);
});

test("todo mundo começa pela Introdução", () => {
  const q = queue(input({ experience: "scaling", track: "direct" }, { priorityDifficulty: "escala", difficultyValues: ["escala"] }));
  assert.deepEqual(q.slice(0, 3), aulasDa("introducao"));
});

test("iniciante sem nada montado: etapas na ordem pedagógica, cada uma na ordem oficial", () => {
  const q = queue(input({ experience: "zero", budget: "500" }, { priorityDifficulty: "mineracao", difficultyValues: ["mineracao"], selfScores: { mineracao: 2 } }));
  assert.deepEqual(etapasNaFila(q), ["introducao", "mineracao", "criacao", "criativo", "anuncios"]);
  const mine = aulasDa("mineracao");
  assert.deepEqual(q.filter((id) => mine.includes(id)), mine);
  const r = orderLessons(input({ experience: "zero" }, { priorityDifficulty: "mineracao", difficultyValues: ["mineracao"], selfScores: { mineracao: 2 } })).queue.find((x) => x.lesson.id === mine[0])!;
  assert.match(r.reasons[0]!, /^Etapa 2 · Mineração — prioridade/);
  assert.match(r.reasons[1]!, /dificuldade nº 1 é mineração/);
});

test("defasagem manda: quem domina mineração e criação e já tem produto começa em criativo/anúncios", () => {
  const signals = { experience: "validated_offer", difficultyValues: ["criativos", "metricas"], priorityDifficulty: "criativos",
    selfScores: { mineracao: 9, modelagem: 8, "criacao-produto": 8, copywriting: 7, criativos: 3, "trafego-pago": 5 }, structure: ["Tenho produto, quero acelerar a escala"] };
  const leitura = lerDefasagem(signals);
  const mode = (k: string) => leitura.find((e) => e.key === k)!.mode;
  assert.equal(mode("mineracao"), "revisao");
  assert.equal(mode("criacao"), "revisao");
  assert.equal(mode("criativo"), "prioridade");
  assert.deepEqual(ordemDasEtapas(leitura).map((e) => e.key), ["introducao", "criativo", "anuncios", "mineracao", "criacao"]);
  const q = queue(input({ experience: "validated_offer", difficulties: ["criativos"], prioritySkill: "criativos" }, signals));
  const order = etapasNaFila(q);
  assert.deepEqual(order.slice(0, 3), ["introducao", "criativo", "anuncios"]);
  assert.deepEqual([...order.slice(3)].sort(), ["criacao", "mineracao"]);
});

test("marcou que já tem criativo e se dá 9: criativo vira revisão no fim", () => {
  const q = queue(input({ experience: "first_sales" }, { structure: ["Criativo"], selfScores: { criativos: 9 }, priorityDifficulty: "trafego_pago", difficultyValues: ["trafego_pago"] }));
  const order = etapasNaFila(q);
  assert.equal(order.at(-1), "criativo");
  assert.ok(order.indexOf("anuncios") < order.indexOf("criativo"));
});

test("trajetória orgânica: etapas sem tráfego pago, depois orgânico", () => {
  const i = input({ experience: "studied_no_sale", track: "organic", budget: "none", difficulties: ["trafego-organico"], prioritySkill: "trafego-organico" },
    { priorityDifficulty: "trafego_organico", difficultyValues: ["trafego_organico"], goal: "first_sale" });
  const ids = queue(i);
  assert.ok(!ids.some((id) => campusOf(id) === "trafego"));
  const inStages = ids.filter((id) => etapaOf(id) != null).length;
  assert.equal(campusOf(ids[inStages]!), "organico");
});

test("depois das etapas, o resto segue a personalização (orgânico/disparos por orçamento)", () => {
  const semVerba = queue(input({ experience: "zero", track: "both", budget: "none" }, {}));
  const comVerba = queue(input({ experience: "zero", track: "both", budget: "30000" }, {}));
  const firstAfter = (q: string[]) => q.find((id) => etapaOf(id) == null)!;
  assert.ok(["organico", "disparos"].includes(campusOf(firstAfter(semVerba))));
  assert.ok(firstAfter(semVerba) !== undefined && firstAfter(comVerba) !== undefined);
});

/* ------------------------------------------- personalização pelo painel */
import { aplicarEtapas, type EtapaDef } from "../src/lib/engine/etapas";
import { DEFAULTS, etapasSchema, semanaPadrao } from "../src/lib/settings/schema";

const withExt = catalog.map((l) => ({ ...l, tags: l.tags ?? [], externalId: l.id, moduleKey: rows.find((r) => r.external_id === l.id)!.subject ?? "" }));

test("padrão do painel = comportamento original (mesma fila)", () => {
  assert.ok(etapasSchema.safeParse(DEFAULTS.etapas).success);
  const prof = { priorityDifficulty: "mineracao", difficultyValues: ["mineracao"] };
  const base = queue(input({}, prof));
  const cfg = aplicarEtapas(withExt, DEFAULTS.etapas.lista);
  assert.deepEqual(queue(input({ catalog: cfg, etapas: DEFAULTS.etapas }, prof)), base);
});

test("painel: inverter a ordem de uma etapa e desligar outra muda a fila na hora", () => {
  const lista: EtapaDef[] = DEFAULTS.etapas.lista.map((e) =>
    e.key === "mineracao" ? { ...e, aulas: [...e.aulas].reverse() } : e.key === "criacao" ? { ...e, ativa: false } : e);
  const cfg = aplicarEtapas(withExt, lista);
  const q = queue(input({ catalog: cfg, etapas: { lista, limiares: DEFAULTS.etapas.limiares } }, { priorityDifficulty: "mineracao", difficultyValues: ["mineracao"] }));
  const mine = lista.find((e) => e.key === "mineracao")!.aulas.filter((id) => pub.has(id));
  assert.deepEqual(q.filter((id) => mine.includes(id)), mine, "segue a ordem nova, sem pré-requisito antigo travando");
  assert.ok(!cfg.some((l) => l.tags?.includes("etapa:criacao")), "etapa desligada some das etiquetas");
});

test("painel: cortes de defasagem e etapa base configuráveis", () => {
  const s = { experience: "first_sales", difficultyValues: [], priorityDifficulty: null, selfScores: {}, structure: [] };
  assert.ok(lerDefasagem(s).filter((e) => !e.fixa).every((e) => e.mode === "reforco"));
  assert.ok(lerDefasagem(s, ETAPAS, { prioridade: 30, reforco: 10 }).filter((e) => !e.fixa).every((e) => e.mode === "prioridade"));
  assert.equal(etapasSchema.safeParse({ ...DEFAULTS.etapas, limiares: { prioridade: 30, reforco: 40 } }).success, false);
  const semana = semanaPadrao({ ...DEFAULTS.rotina, dias: [0, 6] }, "morning");
  assert.deepEqual(semana.map((d) => d.enabled), [true, false, false, false, false, false, true]);
  assert.equal(semana[0]!.start, 480);
});

test("mentoria fora da janela de estudo não estoura o limite diário", async () => {
  const { generatePlan, validatePlan } = await import("../src/lib/engine/planner");
  const i = input({ dailyMinutes: 180, locked: [{ day: "2026-12-02", start: 9 * 60, duration: 60, title: "Mentoria" }] }, { priorityDifficulty: "mineracao", difficultyValues: ["mineracao"] });
  const plan = generatePlan(i);
  assert.deepEqual(validatePlan(plan.blocks, i), []);
  assert.ok(plan.blocks.some((b) => b.day === "2026-12-02"), "o dia da mentoria continua com estudo à noite");
});

test("tempo por dia escolhido no diagnóstico cabe na janela do período", () => {
  const noite6h = semanaPadrao(DEFAULTS.rotina, "night", 360);
  assert.equal(noite6h[1]!.end - noite6h[1]!.start, 360);
  assert.ok(noite6h[1]!.end <= 1440);
  const noite1h = semanaPadrao(DEFAULTS.rotina, "night", 60);
  assert.deepEqual([noite1h[1]!.start, noite1h[1]!.end], [1140, 1380], "janela normal quando cabe");
});
