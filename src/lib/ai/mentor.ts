import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { Tx } from "@/lib/db/client";
import { latestDiagnosis } from "@/lib/protocol/service";
import { DIFFICULTIES, EXPERIENCE, GOALS, TRACKS, labelOf } from "@/lib/diagnosis/schema";

/** O Mentor IA só liga com chave explícita no servidor; sem ela, a pergunta vai para os mentores. */
export const mentorAiConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

const SYSTEM = `Você é o Mentor IA da Aristocrata Society, a mentoria da Aristocrata para quem vende infoprodutos com tráfego direto, orgânico e disparos.

Responda em português do Brasil, direto e prático, como um mentor experiente que conhece o aluno: no máximo 3 parágrafos curtos ou uma lista curta de passos.
Use o perfil e o cronograma do aluno para personalizar a resposta.
Quando uma aula da Aristocrata University resolver a dúvida, indique pelo nome exato que aparece no catálogo (e o campus). Só cite aulas do catálogo fornecido; nunca invente aula.
Não prometa resultado financeiro nem números de faturamento.
Se a pergunta depende de olhar a conta, a página ou os números do aluno, ou se você não tiver certeza, diga isso e sugira levar o ponto para a próxima mentoria com o mentor humano.`;

export async function answerWithAi(tx: Tx, studentId: string, question: string): Promise<string | null> {
  if (!mentorAiConfigured()) return null;
  const diag = await latestDiagnosis(tx, studentId);
  const catalog = await tx.q<{ title: string; campus: string | null; subject: string | null }>(
    `select l.title, c.name as campus, s.name as subject
       from university_lessons l
       left join university_modules m on m.id = l.module_id
       left join university_subjects s on s.id = m.subject_id
       left join university_campuses c on c.id = s.campus_id
      where l.status = 'published' order by c.sort nulls last, s.sort nulls last, l.sort`,
  );
  const next = await tx.q<{ title: string; day: string }>(
    `select title, day::text from schedule_blocks
      where student_id = $1 and kind = 'lesson' and status = 'planned' and day >= current_date
      order by day, start_minute limit 8`,
    [studentId],
  );
  const ctx = (diag?.context ?? {}) as Record<string, string>;
  const profile = diag
    ? [
        `Trajetória: ${labelOf(TRACKS, diag.track)}`,
        `Estágio: ${labelOf(EXPERIENCE, diag.experience_level)}`,
        `Dificuldades: ${diag.difficulties.map((d) => labelOf(DIFFICULTIES, d)).join(", ")}${diag.priority_difficulty ? ` (principal: ${labelOf(DIFFICULTIES, diag.priority_difficulty)})` : ""}`,
        `Objetivo: ${diag.main_goal ? labelOf(GOALS, diag.main_goal) : "não informado"}`,
        `Já tem montado: ${diag.structure?.length ? diag.structure.join(", ") : "nada"}`,
        ctx.niche ? `Nicho: ${ctx.niche}` : null,
        ctx.obstacle ? `Maior obstáculo: ${ctx.obstacle}` : null,
      ].filter(Boolean).join("\n")
    : "Diagnóstico ainda não preenchido.";

  const client = new Anthropic();
  try {
    const res = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: [
        { type: "text", text: SYSTEM },
        {
          type: "text",
          text: `Catálogo da Aristocrata University (aulas publicadas):\n${catalog.map((l) => `- ${l.title} (${l.campus ?? "University"} · ${l.subject ?? ""})`).join("\n")}`,
          cache_control: { type: "ephemeral" },
        },
      ],
      messages: [{
        role: "user",
        content: `Perfil do aluno:\n${profile}\n\nPróximas aulas no cronograma dele:\n${next.map((n) => `- ${n.day}: ${n.title}`).join("\n") || "- nenhuma agendada"}\n\nPergunta:\n${question}`,
      }],
    });
    if (res.stop_reason === "refusal") return null;
    const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
    return text || null;
  } catch (err) {
    if (err instanceof Anthropic.APIError) {
      console.error(`[mentor-ia] API ${err.status}: ${err.message}`);
      return null;
    }
    throw err;
  }
}
