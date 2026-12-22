import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "postgres"],
  poweredByHeader: false,
  // Documentos do mentorado aceitam anexo de até 5 MB.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  // As migrations são lidas do disco no boot: precisam ir junto no deploy serverless.
  outputFileTracingIncludes: { "/**": ["./db/migrations/**"] },
  // Endereços do agendamento antigo (links salvos, e-mails, WhatsApp) levam à tela equivalente do Society.
  async redirects() {
    const r = (source: string, destination: string) => ({ source, destination, permanent: false });
    return [
      r("/agendar", "/app/agendar"),
      r("/agendar/anotacoes", "/app/anotacoes"),
      r("/agendar/progresso", "/app/progresso"),
      r("/agendar/produtos", "/app/produtos"),
      r("/agendar/aulas", "/app/aulas-mentoria"),
      r("/agendar/historico", "/app/mentorias"),
      r("/agendar/links", "/app/mentorias"),
      r("/dashboard", "/admin"),
      r("/dashboard/agenda", "/admin/calendario"),
      r("/dashboard/aprovacoes", "/admin/aprovacoes"),
      r("/dashboard/mentorados", "/admin/membros"),
      r("/dashboard/equipe", "/admin/equipe"),
      r("/dashboard/chamadas", "/admin/chamadas"),
      r("/dashboard/financeiro", "/admin/financeiro"),
      r("/dashboard/controle", "/admin/controle"),
      r("/dashboard/gestao", "/admin/gestao"),
      r("/dashboard/discord", "/admin/discord"),
      r("/dashboard/produtos", "/admin/produtos"),
      r("/dashboard/aulas", "/admin/aulas-mentoria"),
      r("/dashboard/configuracoes", "/admin/configuracoes"),
      r("/dashboard/disponibilidade", "/admin/disponibilidade"),
      r("/dashboard/planos", "/admin/planos"),
      r("/dashboard/:path*", "/admin"),
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
        ],
      },
    ];
  },
};

export default nextConfig;
