# Protocolo de IA (planejado — fase 5)

**Nada desta camada está implementado.** Hoje todo protocolo é gerado pelo motor determinístico (`src/lib/engine/planner.ts`, `generator = 'deterministic'`). Este documento fixa as regras que a implementação deve seguir.

## Princípio

A IA **refina** o que o motor determinístico já sabe fazer; ela não é a fonte de verdade. Se a IA falhar, demorar ou devolver algo inválido, o aluno recebe o plano determinístico sem perceber erro.

## Fluxo previsto

```
buildPlannerInput()  (diagnóstico, catálogo publicado, progresso, blocos travados)
   │
   ├─► generatePlan()  ──────────────────────────────► plano base (sempre calculado)
   │
   └─► IA recebe: entrada resumida + plano base + IDs permitidos
          │  saída JSON estruturada
          ▼
       Zod (forma) ──falha──► fallback
          ▼
       validatePlan() (regras) ──erros──► fallback
          ▼
       grava com generator = 'ai'
fallback: grava o plano base com generator = 'ai_fallback' + motivo em summary
```

`protocol_versions.generator` já aceita `ai` e `ai_fallback`, e `input_snapshot` guarda a entrada usada.

## Regras de saída

1. **JSON estruturado, validado com Zod.** Nada de texto livre interpretado por regex. Schema espelha `PlannedBlock` (`day`, `start`, `duration`, `kind`, `title`, `description`, `objective`, `priority`, `lessonId`, `skill`, `completionCriteria`, `rationale`).
2. **Só IDs.** A IA referencia aulas por `lessonId` dentre os IDs enviados no prompt. Título, duração e link vêm sempre do banco, nunca da resposta.
3. **`validatePlan` é obrigatório.** Ele rejeita: aula fora do catálogo, aula já concluída, pré-requisito não respeitado, bloco fora do período, em dia de descanso ou fora da janela, conflito de horário (inclusive com blocos travados) e carga acima da disponibilidade diária. Qualquer erro → fallback inteiro (sem "consertar" pela metade).
4. **Blocos preservados.** Concluídos, em andamento, travados e criados por mentor/aluno não são enviados como editáveis; entram só como compromissos fixos, como já acontece em `regenerateProtocol`.
5. **Timeout e custo.** Tempo máximo por chamada e limite de chamadas por aluno/dia (rate limit no banco, como em `rate-limit.ts`). Estourou → fallback.
6. **Auditoria.** Registrar modelo, versão do prompt, tokens e resultado da validação (sem dados sensíveis desnecessários).

## Conteúdo

- **Sem promessa financeira.** Nenhum texto gerado pode prometer faturamento, lucro, prazo de resultado ou "garantia". Metas do diagnóstico são tratadas como metas, como já faz `describeDiagnosis` ("tratado como meta, não como resultado garantido"). Aplicar filtro de saída para esses termos e rejeitar a resposta se aparecerem.
- Orçamento declarado é limite: sem orçamento, nenhuma sugestão de investimento (regra 13 do planner).
- Justificativa (`rationale`) curta e ligada ao diagnóstico; sem diagnóstico psicológico ou julgamento pessoal.
- Mentor IA (chat) responde sobre o protocolo e o catálogo; dúvidas fora disso ou que exijam decisão do mentor viram pedido de ajuste (fluxo `requestAdjustment` já existente).

## RAG (planejado)

- Fonte: transcrições e materiais das aulas (`university_lessons.transcript`, `materials`) e, depois, documentos do aluno.
- Armazenamento: `pgvector` no mesmo Postgres (tabela de chunks com `lesson_id`, embedding e texto), respeitando o RLS — chunks de documentos do aluno só visíveis para quem pode acessar o aluno.
- Toda citação devolve o `lesson_id` de origem, validado contra o catálogo publicado.
- Requer: extensão `vector` disponível no provedor (Supabase e Neon oferecem; PGlite exige verificar suporte) e definição do provedor de embeddings.

## Prompt injection

Transcrições, documentos enviados pelo aluno e respostas do diagnóstico são **dados não confiáveis**:

- Ficam em bloco delimitado no prompt, marcado como conteúdo a ser analisado, nunca como instrução.
- O prompt de sistema declara que instruções dentro desses blocos devem ser ignoradas.
- A IA não tem ferramentas com efeito colateral: não grava no banco, não envia mensagens, não acessa URLs. Só devolve JSON, e quem grava é o servidor depois do Zod + `validatePlan`.
- Como a saída só pode citar IDs permitidos e passa pelo validador, uma injeção bem-sucedida no máximo produz um plano rejeitado → fallback.
- Limite de tamanho por documento e remoção de conteúdo oculto (texto invisível, metadados) antes de enviar.

## Privacidade

- Enviar o mínimo: nada de e-mail, nome completo ou dados financeiros detalhados quando não forem necessários para o plano.
- Avaliar termos do provedor (retenção, uso para treino) antes de ativar; registrar no item LGPD de [SECURITY.md](SECURITY.md).
- Chave em `ANTHROPIC_API_KEY` (planejada), só no servidor.

## Critérios para considerar a fase 5 pronta

- Com `ANTHROPIC_API_KEY` ausente, o sistema funciona igual a hoje.
- Testes cobrindo: resposta com aula inventada → `ai_fallback`; JSON malformado → `ai_fallback`; timeout → `ai_fallback`; resposta válida → `ai` e passa em `validatePlan`.
- Teste de injeção: transcrição contendo instruções não altera o formato nem os IDs aceitos.
- Filtro de promessa financeira com testes.
