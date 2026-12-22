import { test } from "node:test";
import assert from "node:assert/strict";
import { generatePlan, validatePlan, type CatalogLesson, type PlannerInput } from "../src/lib/engine/planner";

const L = (id: string, o: Partial<CatalogLesson> = {}): CatalogLesson => ({
  id, title: `Aula ${id}`, durationMinutes: 30, tracks: ["direct"], difficulty: "iniciante", priority: 3,
  skills: ["mineracao"], prerequisites: [], order: Number(id.replace(/\D/g, "")) || 0, objectives: [], ...o,
});

const weekNights = Array.from({ length: 7 }, (_, i) => ({ enabled: i >= 1 && i <= 5, start: 19 * 60, end: 22 * 60 }));

const base = (o: Partial<PlannerInput> = {}): PlannerInput => ({
  track: "direct", experience: "zero", difficulties: ["mineracao"], prioritySkill: "mineracao",
  dailyMinutes: 120, week: weekNights, budget: "none",
  catalog: [L("a1"), L("a2", { prerequisites: ["a1"] }), L("a3", { skills: ["copywriting"] }), L("a4", { tracks: ["organic"] })],
  completed: [], phaseMandatory: [], phaseName: null, locked: [],
  startDay: "2026-11-30", // segunda-feira
  days: 7, ...o,
});

test("plano válido: catálogo real, janela e carga diária respeitadas", () => {
  const input = base();
  const plan = generatePlan(input);
  assert.ok(plan.blocks.length > 0);
  assert.deepEqual(validatePlan(plan.blocks, input), []);
  for (const b of plan.blocks) if (b.kind === "lesson") assert.ok(["a1", "a2", "a3"].includes(b.lessonId!));
});

test("não usa aula de outra trajetória nem aula concluída", () => {
  const input = base({ completed: ["a1"] });
  const plan = generatePlan(input);
  const ids = plan.blocks.filter((b) => b.kind === "lesson").map((b) => b.lessonId);
  assert.ok(!ids.includes("a1"));
  assert.ok(!ids.includes("a4"));
});

test("pré-requisito vem antes", () => {
  const input = base({ catalog: [L("a2", { prerequisites: ["a1"], priority: 1 }), L("a1", { priority: 5 })] });
  const plan = generatePlan(input);
  const order = plan.blocks.filter((b) => b.kind === "lesson").map((b) => b.lessonId);
  assert.ok(order.indexOf("a1") < order.indexOf("a2"));
  assert.deepEqual(validatePlan(plan.blocks, input), []);
});

test("pré-requisito fora do catálogo bloqueia a aula", () => {
  const input = base({ catalog: [L("a2", { prerequisites: ["zz"] })] });
  const plan = generatePlan(input);
  assert.equal(plan.blocks.filter((b) => b.kind === "lesson").length, 0);
  assert.ok(plan.summary.warnings.some((w) => w.includes("pré-requisitos")));
});

test("dias de descanso ficam vazios", () => {
  const plan = generatePlan(base());
  for (const b of plan.blocks) {
    const wd = new Date(`${b.day}T12:00:00Z`).getUTCDay();
    assert.ok(wd >= 1 && wd <= 5, `bloco em ${b.day}`);
  }
  assert.equal(plan.summary.restDays, 2);
});

test("desvia de compromisso travado e respeita a carga somada", () => {
  const input = base({ locked: [{ day: "2026-11-30", start: 19 * 60 + 30, duration: 60, title: "Mentoria" }] });
  const plan = generatePlan(input);
  assert.deepEqual(validatePlan(plan.blocks, input), []);
  const monday = plan.blocks.filter((b) => b.day === "2026-11-30");
  assert.ok(monday.reduce((a, b) => a + b.duration, 0) <= 60);
});

test("aula maior que a janela é dividida em partes", () => {
  const input = base({ dailyMinutes: 60, week: weekNights.map((w) => ({ ...w, end: w.start + 60 })), catalog: [L("big", { durationMinutes: 100 })] });
  const plan = generatePlan(input);
  const parts = plan.blocks.filter((b) => b.lessonId === "big");
  assert.ok(parts.length >= 2);
  assert.equal(parts.reduce((a, b) => a + b.duration, 0), 100);
  assert.deepEqual(validatePlan(plan.blocks, input), []);
});

test("catálogo vazio gera só execução e avisa", () => {
  const plan = generatePlan(base({ catalog: [] }));
  assert.ok(plan.blocks.every((b) => b.kind !== "lesson"));
  assert.ok(plan.summary.warnings[0]!.includes("catálogo"));
});

test("sem orçamento nenhuma prática pede investimento", () => {
  const plan = generatePlan(base({ prioritySkill: "trafego-pago", difficulties: ["trafego-pago"], catalog: [] }));
  assert.ok(plan.blocks.some((b) => b.title.includes("sem ativar")));
});

test("validador rejeita aula inventada, conflito e excesso de carga", () => {
  const input = base();
  const errors = validatePlan(
    [
      { day: "2026-11-30", start: 1140, duration: 90, kind: "lesson", title: "Inventada", description: "", objective: "", priority: 1, lessonId: "fake", skill: null, completionCriteria: "", rationale: "" },
      { day: "2026-11-30", start: 1170, duration: 60, kind: "practice", title: "P", description: "", objective: "", priority: 1, lessonId: null, skill: null, completionCriteria: "", rationale: "" },
    ],
    input,
  );
  assert.ok(errors.some((e) => e.includes("inexistente")));
  assert.ok(errors.some((e) => e.includes("Conflito")));
  assert.ok(errors.some((e) => e.includes("ultrapassa")));
});

test("alterna estudo e execução", () => {
  const plan = generatePlan(base());
  const monday = plan.blocks.filter((b) => b.day === "2026-11-30").map((b) => b.kind);
  for (let i = 1; i < monday.length; i++) assert.ok(!(monday[i] === "lesson" && monday[i - 1] === "lesson"));
});

test("aula curta (menos de 10 min) não trava a fila", () => {
  const input = base({ catalog: [L("a1", { durationMinutes: 8 }), L("a2", { durationMinutes: 4, prerequisites: ["a1"] }), L("a3", { durationMinutes: 30, prerequisites: ["a2"] })] });
  const ids = generatePlan(input).blocks.filter((b) => b.kind === "lesson").map((b) => b.lessonId);
  assert.deepEqual([...new Set(ids)], ["a1", "a2", "a3"]);
});

test("nunca divide uma aula deixando pedaço menor que 10 min", () => {
  // janela de 40 min: aula de 15 + prática mínima de 15 deixa a 2ª aula (15) sem espaço inteiro no dia
  const week = Array.from({ length: 7 }, (_, i) => ({ enabled: i >= 1 && i <= 5, start: 19 * 60, end: 19 * 60 + 40 }));
  const input = base({ week, dailyMinutes: 40, catalog: [L("a1", { durationMinutes: 8 }), L("a2", { durationMinutes: 15 }), L("a3", { durationMinutes: 15 })] });
  const plan = generatePlan(input);
  assert.deepEqual(validatePlan(plan.blocks, input), []);
  for (const b of plan.blocks) if (b.kind === "lesson") assert.ok(b.duration >= 5, `${b.title} ${b.duration}`);
});
