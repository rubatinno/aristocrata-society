/** Contas do ambiente de demonstração (APP_ENV=demo). Nunca existem na produção. */
export const DEMO_PASSWORD = "demo-protocol-2026";

export const DEMO_ACCOUNTS = [
  { email: "admin@demo.protocol", label: "Superadmin + mentor" },
  { email: "mentora@demo.protocol", label: "Mentora" },
  { email: "iniciante.direto@demo.protocol", label: "Iniciante · tráfego direto" },
  { email: "iniciante.organico@demo.protocol", label: "Iniciante · orgânico" },
  { email: "validado@demo.protocol", label: "Oferta validada" },
  { email: "escala@demo.protocol", label: "Em escala" },
  { email: "pouco.tempo@demo.protocol", label: "Pouco tempo disponível" },
  { email: "novo@demo.protocol", label: "Primeiro acesso (sem diagnóstico)" },
] as const;
