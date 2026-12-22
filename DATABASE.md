# Banco de dados

Postgres 15+ (ou PGlite). Migrations em `db/migrations`, aplicadas no boot por `src/lib/db/migrate.ts` e registradas em `schema_migrations`. Cada arquivo roda numa transação com `pg_advisory_xact_lock`: se duas instâncias sobem juntas, a segunda espera e pula o que já foi aplicado. `npm run db:check` aplica tudo num PGlite em memória. Extensão usada: `btree_gist`.

## Tabelas por migration

### 0001_foundation — identidade, sessões, auditoria
| Tabela | Conteúdo |
|---|---|
| `profiles` | uma linha por pessoa (qualquer papel); `status` invited/active/suspended, `timezone`, `onboarding_completed_at`, `is_demo`, `deleted_at` (soft delete). E-mail único e em minúsculas. |
| `user_roles` | papéis (`app_role`) por usuário |
| `mentor_assignments` | mentor/especialista ↔ mentorado (`kind` primary/specialist, `active`) |
| `sessions` | sessões; `id` = sha256 do token do cookie |
| `auth_tokens` | convite e redefinição de senha (hash, expiração, `used_at`) |
| `rate_limits` | contadores de janela fixa |
| `audit_logs` | ações (ator, ação, entidade, dados) |
| `notifications` | notificações por usuário, com `dedupe_key` para idempotência |

Também cria o papel `app_user`, o schema `app` e as funções de autorização (abaixo).

### 0002_university_and_tracks — catálogo, competências, trajetórias, integrações
| Tabela | Conteúdo |
|---|---|
| `skills` | competências (10 iniciais: mineração, modelagem, criação de produto, copywriting, criativos, tráfego pago, tráfego orgânico, análise de métricas, escala, gestão operacional) |
| `university_graduations` → `university_campuses` → `university_subjects` → `university_modules` → `university_lessons` | hierarquia do catálogo; `external_id` único em cada nível |
| `lesson_prerequisites`, `lesson_skills` | grafo de pré-requisitos e competências por aula |
| `lesson_progress` | progresso por aluno/aula (`source` protocol/university) |
| `learning_tracks` | trajetórias `direct` e `organic` |
| `learning_phases` | 11 fases por trajetória (estrutura inicial, editável pelo admin) |
| `phase_lessons`, `phase_skills` | aulas (obrigatória/opcional/complementar) e competências da fase |
| `integration_connections` | estado por provedor (`university`, `google_calendar`, `ai`, `email`); sem segredos |
| `integration_sync_logs` | histórico de sincronizações/importações |

O catálogo nasce vazio. A migration só insere competências, trajetórias, fases e as linhas de `integration_connections`.

### 0003_student_protocol — diagnóstico, protocolo, cronograma, tarefas
| Tabela | Conteúdo |
|---|---|
| `onboarding_responses` | rascunho do onboarding (passo atual + respostas) |
| `student_diagnostics` | diagnóstico consolidado, versões imutáveis |
| `student_availability` | janelas por dia da semana (0 = domingo) |
| `student_tracks` | trajetória(s) do aluno e fase atual |
| `phase_advancements` | histórico de avanço de fase (quem aprovou) |
| `skill_assessments` | avaliações com origem explícita: `self_initial`, `self`, `mentor`, `submissions` |
| `protocol_versions` | versões do protocolo (`generator` deterministic/ai/ai_fallback/manual), snapshot da entrada; uma ativa por aluno |
| `tasks`, `task_history` | tarefas (pessoais/operacionais, origem, obrigatória) e histórico de mudanças |
| `schedule_blocks` | blocos do cronograma (tipo, horário, aula/competência/tarefa, `rationale`, `locked`, `origin`, `skip_reason`) |

### 0004_scheduler_meetings — chamadas do agendamento na rotina
- `schedule_blocks.external_ref` (texto) + índice único parcial `(student_id, external_ref)`. Chamadas confirmadas no mentoria-scheduler viram blocos `meeting`, travados, origem `mentor`, com `external_ref = 'scheduler:<bookingId>'`. O scheduler continua sendo a fonte de verdade; aqui fica só o espelho para o planner desviar do horário.
- Linha `scheduler` em `integration_connections`.

### 0005_daily_checkins — check-in e check-out diário
| Tabela | Conteúdo |
|---|---|
| `daily_checkins` | por aluno/dia: minutos disponíveis, prioridade, bloqueio, energia (1–5) |
| `daily_checkouts` | por aluno/dia: o que executou, dificuldades, minutos trabalhados, tarefa travada, `needs_help` |

Sem penalidade automática. `needs_help` notifica os mentores atribuídos.

## Modelo de acesso

- Consultas em nome de usuário usam `asUser()`: transação com `set_config('app.user_id', …, true)` e `set local role app_user`. `app_user` não é dono das tabelas, então o RLS se aplica.
- `sys()` usa o dono do schema e ignora RLS. Uso restrito a autenticação, rate limit e sistema.
- `sessions`, `auth_tokens` e `rate_limits` não têm GRANT para `app_user`.
- `profiles.password_hash` fica fora dos GRANTs de coluna de `app_user`: não é legível nem gravável por ele.

### Funções (schema `app`, `security definer` exceto `uid`)
| Função | Verdadeira quando |
|---|---|
| `app.uid()` | devolve o usuário de `app.user_id` |
| `app.has_role(r)` | o usuário tem o papel `r` |
| `app.is_admin()` | é superadmin |
| `app.is_staff()` | é superadmin, mentor ou especialista |
| `app.can_access_student(s)` | é o próprio aluno, admin ou mentor ativo atribuído |
| `app.is_staff_for(s)` | admin ou mentor ativo atribuído (não o próprio aluno) |

## Resumo das policies

| Tabelas | Leitura | Escrita |
|---|---|---|
| `profiles` | a própria pessoa, admin, equipe do aluno, aluno vê seus mentores, equipe vê outros membros da equipe | insert: admin; update: a própria pessoa ou admin |
| `user_roles` | o próprio usuário ou equipe | admin |
| `mentor_assignments` | aluno, mentor envolvido ou admin | admin |
| `audit_logs` | admin | insert só com `actor_id = app.uid()` |
| `notifications` | dono | update (só `read_at`) pelo dono; insert para si, pela equipe do aluno, ou do aluno para seus mentores |
| catálogo, competências, trajetórias, fases | qualquer autenticado | admin |
| `university_lessons` | autenticado; rascunho/arquivada só equipe | admin |
| `lesson_progress` | `can_access_student` | o aluno ou `is_staff_for` |
| `integration_connections` | autenticado | admin |
| `integration_sync_logs` | admin | admin |
| `onboarding_responses`, `student_diagnostics`, `student_availability`, `student_tracks`, `protocol_versions`, `schedule_blocks` | `can_access_student` | `can_access_student` |
| `phase_advancements` | `can_access_student` | insert: equipe do aluno ou o próprio aluno |
| `skill_assessments` | `can_access_student` | aluno só `self_initial`/`self`; equipe só `mentor`/`submissions` |
| `tasks` | `can_access_student` | aluno cria só não obrigatória (origem student/system/ai); aluno não exclui nem cancela obrigatória; equipe livre |
| `task_history` | quem acessa a tarefa | insert com `actor_id = app.uid()` |
| `daily_checkins`, `daily_checkouts` | `can_access_student` | só o próprio aluno (`student_id = app.uid()`); sem DELETE |

Não há policy de DELETE para `tasks`: exclusão é soft (`deleted_at`).

## Testes de isolamento

`tests/rls.test.ts` aplica as migrations reais num PGlite em memória e simula `asUser` (10 testes): aluno só vê e altera os próprios dados; mentor só vê os atribuídos; admin vê todos; `password_hash`, `sessions` e `auth_tokens` inacessíveis a `app_user`; aluno não cria nem cancela/exclui tarefa obrigatória; aluno só registra autoavaliação; só admin escreve no catálogo; notificação do aluno só para quem o acompanha.
