import "server-only";
import type { ImportRow } from "./import";

/**
 * UniversityProvider — contrato único para qualquer origem do catálogo.
 *
 * A plataforma da Aristocrata University ainda não teve a documentação técnica
 * entregue, então NENHUM endpoint é presumido aqui. Os adaptadores concretos
 * (REST, webhook, banco autorizado) serão escritos sobre este contrato quando
 * a documentação e as credenciais existirem. Ver UNIVERSITY_INTEGRATION.md.
 */
export interface LessonProgressEvent {
  externalStudentId: string; // id do aluno na University (vinculado por e-mail ou SSO)
  externalLessonId: string;
  status: "started" | "completed";
  percent: number;
  secondsStudied?: number;
  completedAt?: string;
}

export interface UniversityProvider {
  readonly method: "api" | "webhook" | "database" | "json" | "csv" | "manual";
  /** Lê o catálogo completo (ou incremental desde `since`) no formato canônico. */
  fetchCatalog(since?: Date): Promise<ImportRow[]>;
  /** Progresso de aulas, quando a origem expõe. */
  fetchProgress?(since?: Date): Promise<LessonProgressEvent[]>;
  /** Link direto da aula na University (o Protocol nunca hospeda o vídeo). */
  lessonUrl(externalLessonId: string): string | null;
}

export type ProviderStatus =
  | { configured: false; reason: string; action: string }
  | { configured: true; method: UniversityProvider["method"] };

/** Estado da integração, para a tela de Integrações. Segredos ficam só em variáveis de ambiente. */
export function universityStatus(method: string | null): ProviderStatus {
  if (method === "json" || method === "csv" || method === "manual") return { configured: true, method };
  if (method === "api" || method === "database") {
    const hasCreds = Boolean(process.env.UNIVERSITY_API_BASE_URL && process.env.UNIVERSITY_API_TOKEN);
    return hasCreds
      ? { configured: false, reason: "Credenciais presentes, mas o adaptador depende da documentação oficial da University.", action: "Enviar a documentação da API para implementação do adaptador." }
      : { configured: false, reason: "Sem credenciais da University.", action: "Definir UNIVERSITY_API_BASE_URL e UNIVERSITY_API_TOKEN no servidor." };
  }
  if (method === "webhook") {
    return process.env.UNIVERSITY_WEBHOOK_SECRET
      ? { configured: false, reason: "Segredo do webhook definido; aguardando o formato oficial dos eventos.", action: "Enviar exemplos de payload da University." }
      : { configured: false, reason: "Webhook sem segredo de assinatura.", action: "Definir UNIVERSITY_WEBHOOK_SECRET no servidor." };
  }
  return { configured: false, reason: "Nenhum método escolhido.", action: "Escolha o método de integração ou importe um JSON/CSV." };
}
