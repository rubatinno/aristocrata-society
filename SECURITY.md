# Segurança

## Autenticação (`src/lib/auth`)

| Item | Implementação |
|---|---|
| Hash de senha | scrypt (N=16384, r=8, p=1, salt 16 bytes, saída 64 bytes), formato `scrypt$N$r$p$salt$hash`, comparação com `timingSafeEqual`. Sem conta, roda um scrypt de mesmo custo para não vazar existência pelo tempo de resposta. |
| Política de senha | mínimo 10 caracteres, letras e números (Zod) |
| Sessão | token aleatório de 32 bytes no cookie `ap_session` (httpOnly, `sameSite=lax`, `secure` em produção, 30 dias). O banco guarda só o sha256. `last_used_at` atualizado no máximo a cada 5 min. Logout revoga a sessão. |
| Sessão válida | não revogada, não expirada, perfil `active` e não excluído. Suspender um usuário revoga todas as sessões dele (e a checagem de status barra qualquer sessão restante). |
| Convite | token de uso único, 7 dias; emitir outro invalida o anterior. Ativa o perfil ao definir a senha. |
| Redefinição | token de uso único, 2 horas. A resposta é a mesma exista ou não o e-mail. Definir senha por token revoga todas as sessões do usuário. |
| Troca de senha logado | exige a senha atual e revoga todas as outras sessões (mantém a atual). |
| Primeiro admin | `/setup` só funciona enquanto não existir superadmin (verificado na página e dentro da transação da action). |
| Redirect pós-login | `next` aceito só se começa com `/` e não com `//`. |
| Proxy | `src/proxy.ts` só checa presença do cookie; a autorização real é feita por `requireUser/requireStudent/requireStaff/requireAdmin` e pelo RLS. |

## Rate limiting (`rate-limit.ts`)

Janela fixa persistida em `rate_limits` (funciona com várias instâncias serverless).

| Chave | Limite |
|---|---|
| login por IP | 30 / 15 min |
| login por e-mail (sha256) | 8 / 15 min |
| pedido de redefinição por IP | 5 / 15 min |
| conclusão do onboarding por usuário | 10 / hora |
| agendamento de chamada por usuário | 6 / hora |

O IP vem do primeiro valor de `x-forwarded-for`; atrás de um proxy que não define esse header, todos caem na chave `local`.

## Autorização no banco

Detalhes em [DATABASE.md](DATABASE.md).

- Toda consulta de usuário passa por `asUser()` → `set local role app_user` + `app.user_id`. O RLS é a barreira final, mesmo que o código erre um filtro.
- `sys()` ignora RLS e é usado apenas em autenticação, rate limit e operações de sistema.
- `password_hash` não é selecionável por `app_user` (GRANT por coluna). `sessions`, `auth_tokens`, `rate_limits` não têm GRANT para `app_user`.
- `asUser` rejeita `userId` que não seja UUID.
- Ações administrativas gravam `audit_logs` na mesma transação.
- Isolamento coberto por `tests/rls.test.ts` (10 testes, migrations reais em PGlite).

## Entrada

Server Actions validam com Zod (tamanhos máximos, enums, UUIDs). Importação do catálogo: URLs só `https://`, limites por campo, `external_id` duplicado rejeitado, pré-requisitos que formam ciclo descartados com aviso. Rascunho do onboarding limitado a 40 KB. SQL sempre parametrizado; nomes de tabela interpolados só a partir de listas fixas no código.

## Headers (`next.config.ts`)

Em todas as rotas: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`. Em produção, também `Strict-Transport-Security: max-age=63072000; includeSubDomains`. `poweredByHeader: false`. Metadados com `robots: noindex, nofollow`.

Pendente: Content-Security-Policy.

## Agendamento (mentoria-scheduler)

- `SCHEDULER_API_KEY` só no servidor (`src/lib/scheduler/client.ts` é `server-only`); o navegador nunca fala direto com o scheduler.
- O Protocol não grava no banco do scheduler; tudo passa pela API oficial, que aplica as regras (limite do plano, conflito).
- Agendar: o horário enviado só é aceito se aparecer na disponibilidade buscada no momento, para aquele mentorado.
- Cancelar: o endpoint do scheduler só recebe o id, então o Protocol confere antes, via `GET /bookings?menteeEmail=`, que a chamada é do mentorado logado, está confirmada e ainda não começou.
- "Liberar no agendamento" (`POST /mentees`) é exclusivo do superadmin e recusado para contas `is_demo`.
- Respostas do scheduler validadas com Zod; timeout de 12 s.

## Segredos

Somente em variáveis de ambiente (`.env.example`). `integration_connections.config` não guarda segredos. `.env*` está no `.gitignore` (exceto `.env.example`).

## Pendências conhecidas

- Sem limpeza periódica de `sessions` expiradas, `auth_tokens` usados e `rate_limits` antigos.
- Sem 2FA.
- Sem CSP.

## LGPD

| Item | Status |
|---|---|
| Dados mínimos para o serviço (diagnóstico, disponibilidade, progresso) | feito |
| Controle de acesso por papel e por vínculo mentor↔aluno, no banco | feito |
| Trilha de auditoria de ações administrativas | feito |
| Soft delete (`profiles.deleted_at`, `tasks.deleted_at`) e suspensão de acesso | feito |
| Dados de demonstração isolados em outro banco e marcados `is_demo` | feito |
| Segredos fora do banco e do código | feito |
| Política de privacidade e termo de consentimento no primeiro acesso | pendente |
| Exportação dos dados do titular | pendente |
| Exclusão definitiva / anonimização a pedido do titular | pendente |
| Política de retenção (logs, sessões, diagnósticos antigos) | pendente |
| Registro de operações de tratamento e encarregado (DPO) definido | pendente |
| Compartilhamento com o mentoria-scheduler limitado a e-mail, nome, horário e pauta da chamada | feito |
| Avaliação dos dados enviados a provedores de IA (fase 5) | pendente |
| Criptografia em repouso | depende do provedor Postgres escolhido |
