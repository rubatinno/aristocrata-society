# Roadmap

Fonte do status de cada módulo na interface: `src/lib/nav.ts` (`ready: true` = entregue; `ready: false` + `phase` = aparece desabilitado com o selo da fase). As fases 3–6 seguem a numeração de `nav.ts`. Os nomes das fases 1, 2 e 7 e o texto de cada passo do fluxo de aceite foram reconstruídos a partir do código. Conferir com o briefing original antes de usar como contrato.

Legenda: ✅ feito nesta entrega · 🟡 parcial · ⏳ pendente

## Fase 1 — Fundação ✅

Autenticação, papéis, banco com RLS, shell e design system.

- [x] `/setup` cria o primeiro superadmin e deixa de existir depois disso.
- [x] Login com rate limit (IP e e-mail); mensagem idêntica para e-mail inexistente e senha errada.
- [x] Convite e redefinição por link de uso único com expiração (7 dias / 2 h).
- [x] Usuário suspenso perde o acesso (sessões revogadas).
- [x] Troca de senha revoga as outras sessões.
- [x] Toda consulta de usuário roda com `app_user` + RLS; `password_hash` inacessível a `app_user`. Coberto por `tests/rls.test.ts`.
- [x] Migrations automáticas no boot, com advisory lock e incluídas no bundle serverless; roda sem `DATABASE_URL` em dev (PGlite).
- [x] Ambiente demo isolado (`npm run dev:demo`) com contas por perfil.
- [x] Shell com navegação por papel, paleta ⌘K, notificações, módulos futuros desabilitados com a fase.
- [x] Headers de segurança, HSTS em produção.
- [x] `audit_logs` para ações administrativas, consultável em `/admin/logs`.

## Fase 2 — Diagnóstico, catálogo, protocolo e rotina ✅

- [x] Onboarding em etapas salva rascunho e retoma de onde parou.
- [x] Conclusão grava diagnóstico versionado, disponibilidade, trajetória com fase inicial e autoavaliação (`self_initial`).
- [x] Geração determinística do protocolo, com relatório das etapas e da distribuição estudo/execução/revisão.
- [x] Planner só usa aulas publicadas e respeita janela, carga diária, descanso, pré-requisitos, blocos travados e orçamento (`tests/planner.test.ts`).
- [x] Protocolo versionado: regenerar preserva blocos feitos, em andamento, travados e criados por pessoas.
- [x] Aluno: visão geral, trajetória, rotina semanal, tarefas, aulas, habilidades, perfil, disponibilidade.
- [x] Blocos: concluir, iniciar, pular com motivo, reagendar; pré-visualizar e aplicar reorganização da semana.
- [x] Check-in e check-out diário ("Seu dia"); "preciso de ajuda" notifica os mentores.
- [x] Tarefas com regras no banco: aluno não exclui nem cancela tarefa obrigatória.
- [x] Pedido de ajuste notifica os mentores atribuídos e cria tarefa.
- [x] Catálogo (`/admin/catalogo`): CRUD, importação JSON/CSV com upsert por `external_id` e descarte de ciclos, mapa de dependências, logs de sincronização.
- [x] Admin: mentorados (lista + detalhe com abas geral, diagnóstico, cronograma, tarefas, mentorias, histórico), equipe, trajetórias, competências, integrações, logs.
- [x] Equipe regenera protocolo, trava blocos, cria tarefa obrigatória, aprova avanço de fase.
- [x] 21 testes (`npm test`): 11 do planner + 10 de isolamento RLS.

## Abas entregues em 30/11/2026 (todas clicáveis)

Mentorado: Minhas ofertas, Deep Work, Anotações, Mentor IA, Documentos, Conquistas, Relatórios.
Equipe: Planos, Alertas, Entregas, Relatórios, Calendário, Disponibilidade, Créditos.
Tabelas em `db/migrations/0006_student_workspace.sql` (RLS: o aluno cria e mexe no que é dele; a equipe atribuída lê, avalia e comenta).
Cadastros simples saem de `src/lib/workspace/modules.ts`. Planos, disponibilidade e créditos continuam no scheduler (fonte de verdade): as telas mostram o uso na Society e levam ao painel dele.

## Fase 3 — Entregas e documentos 🟡

Módulos: Documentos (aluno), Entregas (admin).
- [x] Aluno envia documento (arquivo até 5 MB, link ou texto) para avaliação; ainda sem vínculo com tarefa/bloco.
- [x] Mentor aprova ou pede correção (`needs_fix`) com comentário; aluno é notificado.
- [x] Armazenamento de arquivos com acesso restrito (bytea no Postgres + RLS; trocar por storage quando passar de poucos MB por aluno).
- [ ] Avaliação `submissions` em `skill_assessments` a partir das entregas revisadas.

## Fase 4 — Mentorias e agenda 🟡

Agendamento entregue pela integração com o mentoria-scheduler, que é a fonte de verdade de mentores, planos, créditos e horários ([INTEGRATIONS.md](INTEGRATIONS.md)).
- [x] Admin libera o mentorado no scheduler ("Liberar no agendamento"); nunca para contas demo.
- [x] Aluno escolhe mentor e horário livre (`/app/agendar`); o horário é revalidado na disponibilidade atual antes de agendar.
- [x] Aluno vê e cancela suas chamadas (`/app/mentorias`), com checagem de posse antes do cancelamento.
- [x] Chamada confirmada entra na rotina como bloco `meeting` travado e o planner desvia dela.
- [x] Próxima chamada na visão geral do aluno; chamadas na aba Mentorias do detalhe do mentorado.
- [ ] Telas admin de Planos, Calendário, Disponibilidade e Créditos no Protocol (hoje geridos no painel do scheduler).
- [ ] Google Calendar para a rotina do mentorado.
- [ ] Atualização em tempo real (o scheduler não tem webhook; mudanças feitas no painel dele aparecem na próxima consulta).

## Fase 5 — IA, briefings, alertas e relatórios 🟡

Módulos: Mentor IA, Relatórios (aluno); Alertas, Relatórios (admin). Desenho em [AI_PROTOCOL.md](AI_PROTOCOL.md).
- [ ] Refinamento por IA devolve só IDs de aula, validado por Zod + `validatePlan`; inválido → `ai_fallback`.
- [x] Mentor IA: com `ANTHROPIC_API_KEY` responde na hora (Claude Opus 5.5, conhece diagnóstico, cronograma e catálogo); sem a chave, a pergunta vai para os mentores em Alertas.
- [ ] Briefing pré-chamada para o mentor.
- [x] Alertas para a equipe: perguntas sem resposta, pedidos de ajuda, entregas paradas, sinais de atenção.
- [x] Relatório semanal do aluno com números automáticos da rotina; mentor comenta. (Consolidado geral pendente.)
- [ ] RAG sobre transcrições com pgvector, citações por `lesson_id`.

## Fase 6 — Operação e evolução 🟡

Módulos: Minhas ofertas, Deep Work, Anotações, Conquistas.
- [x] Registro de ofertas (situação, preço, nicho, página, notas).
- [x] Timer de foco com histórico e registro manual (ainda não ligado a um bloco específico).
- [x] Anotações com busca e fixação (ainda não vinculadas a aula/bloco).
- [x] Conquistas: contadores automáticos + registro de vendas/marcos. (`gamification_enabled` ainda não respeitado.)
- [ ] Trigger/WhatsApp; Escalonador, Zenly, Dracul (escopo e documentação a definir).

## Fase 7 — University e conformidade 🟡

- [x] Adaptador da grade da University 2027 (`/api/area/campus`), com classificação por disciplina para o motor ([UNIVERSITY_INTEGRATION.md](UNIVERSITY_INTEGRATION.md)).
- [ ] Progresso do aluno na University (a API só devolve o progresso da sessão logada; precisa de rota de serviço na University).
- [ ] SSO com a University, se disponível.
- [ ] Itens LGPD pendentes ([SECURITY.md](SECURITY.md)): consentimento, exportação, exclusão/anonimização, retenção.
- [ ] CSP; limpeza periódica de sessões e tokens expirados.

## Fluxo de aceite (ponta a ponta)

| # | Passo | Status |
|---|---|---|
| 1 | Subir o app e as migrations aplicarem sozinhas (dev sem banco; produção com `DATABASE_URL`) | ✅ |
| 2 | Criar o superadmin em `/setup`; a tela some depois | ✅ |
| 3 | Importar o catálogo por JSON/CSV e revisar o mapa de dependências | ✅ |
| 4 | Configurar trajetórias, fases e aulas obrigatórias | ✅ |
| 5 | Cadastrar equipe e mentorado, atribuir mentor, obter o convite | ✅ |
| 6 | Mentorado ativa a conta pelo convite | ✅ |
| 7 | Primeiro login leva ao onboarding, que retoma de onde parou | ✅ |
| 8 | Concluir o diagnóstico e ver a geração do protocolo passo a passo | ✅ |
| 9 | Visão geral com missões do dia, KPIs e recomendação | ✅ |
| 10 | Check-in e check-out do dia; pedido de ajuda chega ao mentor | ✅ |
| 11 | Concluir, pular (com motivo) e reagendar blocos; reorganizar a semana | ✅ |
| 12 | Tarefas pessoais; tarefa obrigatória do mentor não pode ser excluída/cancelada (RLS) | ✅ |
| 13 | Alterar disponibilidade (nova versão do diagnóstico) e perfil/senha | ✅ |
| 14 | Mentor acompanha o mentorado no detalhe: trava bloco, cria tarefa, regenera preservando o travado, aprova fase | ✅ |
| 15 | Admin consulta logs e integrações; suspende um usuário e o acesso cai | ✅ |
| 16 | Admin libera o mentorado no agendamento | ✅ (via scheduler) |
| 17 | Mentorado escolhe mentor e horário disponível e agenda com pauta | ✅ (via scheduler) |
| 18 | A chamada aparece na rotina como compromisso travado e o protocolo desvia dela | ✅ |
| 19 | Mentorado vê e cancela a chamada; o cancelamento reflete no scheduler e na rotina | ✅ (via scheduler) |
| 20 | Mentor recebe briefing antes da chamada | ⏳ |
| 21 | Feedback/resumo pós-chamada registrado e visível ao aluno | ⏳ |
| 22 | Mentor IA responde com base no protocolo e nas aulas | ⏳ |
| 23 | Protocolo refinado por IA, com fallback determinístico | ⏳ |
| 24 | Relatório semanal do mentorado | ⏳ |
| 25 | Alertas e relatório consolidado para a equipe | ⏳ |
