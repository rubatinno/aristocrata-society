export const SKIP_REASONS = {
  time: "Falta de tempo",
  understanding: "Dificuldade de compreensão",
  technical: "Problema técnico",
  dependency: "Dependência de outra tarefa",
  personal: "Imprevisto pessoal",
  longer: "Demorou mais do que o esperado",
  other: "Outro motivo",
} as const;

export type SkipReason = keyof typeof SKIP_REASONS;
