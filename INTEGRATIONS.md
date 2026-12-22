# Integrações

Regra geral: nenhuma API externa é presumida. Só existe código para o que tem documentação pública ou formato definido por nós. Segredos ficam em variáveis de ambiente; `integration_connections` guarda apenas estado e configuração não sensível (provedores registrados: `university`, `google_calendar`, `ai`, `email` na migration 0002; `scheduler` na 0004). A tela `/admin/integracoes` mostra o estado real de cada uma.

| Integração | Status | O que existe | O que falta |
|---|---|---|---|
| Aristocrata University: catálogo | **Parcial** | Importação JSON/CSV com upsert por `external_id`, cadastro manual de aulas, log em `integration_sync_logs`, contrato `UniversityProvider` | Adaptador API/webhook/banco: depende da documentação e credenciais da University |
| Aristocrata University: progresso | Pendente | Interface `fetchProgress` e tabela `lesson_progress` com `source = 'university'` | Origem dos eventos e vínculo de identidade (e-mail ou SSO) |
| Agendamento de mentorias (mentoria-scheduler) | **Implementado** (opcional) | `src/lib/scheduler/`: API oficial `https://societyagendamentos.app/api/v1` (doc: `../mentoria-scheduler/docs/integracao-api.md`), Bearer `SCHEDULER_API_KEY`. Telas `/app/agendar`, `/app/mentorias`, próxima chamada na visão geral, chamadas no detalhe do mentorado. Detalhes abaixo. | Webhook do scheduler (não existe ainda: mudanças feitas no painel dele só aparecem na próxima consulta); reagendamento atômico (hoje é cancelar + agendar) |
| E-mail transacional (Resend) | **Opcional, implementado** | `src/lib/email.ts` chama `POST https://api.resend.com/emails` quando `RESEND_API_KEY` e `EMAIL_FROM` estão definidos. Usado em convite e redefinição de senha. | Domínio verificado no Resend. Sem configuração, o link de convite aparece no painel para o admin copiar; o de redefinição é registrado no console apenas fora de produção. |
| IA (Mentor IA, refinamento do protocolo) | Pendente (fase 5) | Coluna `protocol_versions.generator` já aceita `ai` e `ai_fallback`; `validatePlan` pronto para validar a saída | Toda a camada. Desenho em [AI_PROTOCOL.md](AI_PROTOCOL.md). |
| Google Calendar / Meet | Pendente (fase 4) | Linha `google_calendar` em `integration_connections`. Os mentores já sincronizam a agenda pelo próprio scheduler. | Sincronizar a rotina do mentorado: OAuth (`GOOGLE_CLIENT_ID/SECRET`), escopos, eventos por bloco |
| Gravação e transcrição de chamadas | Pendente (fase 5) | — | Validação técnica do provedor e consentimento dos participantes |
| Trigger / WhatsApp | Pendente (fase 6) | — | Definir provedor, documentação da API, modelo de opt-in e templates |
| Escalonador · Zenly · Dracul | Pendente (fase 6) | — | Documentação e escopo; nenhum endpoint presumido |

## Agendamento: como funciona

O scheduler é a **única fonte de verdade** de mentores, horários, planos e agendamentos. O Protocol não guarda cópia de disponibilidade e nunca grava no banco dele; regras (limite do plano, número da chamada, conflito) são aplicadas lá.

| Uso no Protocol | Endpoint |
|---|---|
| Lista de mentores com agenda ativa (`/app/agendar`, teste de conexão em `/admin/integracoes`) | `GET /mentors` |
| Horários livres do mentor para o mentorado (21 dias na tela, 31 na revalidação) | `GET /availability?mentorId&menteeEmail&days` |
| Agendar | `POST /bookings` |
| Chamadas do mentorado | `GET /bookings?menteeEmail=` |
| Cancelar | `POST /bookings/:id/cancel` |
| "Liberar no agendamento" (admin, detalhe do mentorado) | `POST /mentees` |

- **Agendar:** antes de `POST /bookings`, o Protocol busca a disponibilidade de novo e só aceita o horário se ele ainda estiver lá. A pauta vai em `notes`, prefixada com `[Aristocrata Protocol]`. Limite de 6 tentativas por hora por aluno.
- **Cancelar:** como o endpoint só recebe o id, o Protocol confere antes, por `GET /bookings`, que a chamada é do mentorado, está confirmada e não começou.
- **Espelho na rotina:** chamadas `confirmada` viram blocos `meeting` travados (`external_ref = scheduler:<id>`, migration 0004), atualizados ao agendar, cancelar e ao abrir `/app/mentorias`. Bloco de chamada que sumiu do scheduler é removido (exceto se já marcado como feito). O planner desvia desses horários.
- **Liberação:** o mentorado só agenda depois que o e-mail é aprovado no scheduler (`POST /mentees`, idempotente). O botão é só do superadmin e nunca aparece/funciona para contas demo.
- **E-mail não liberado:** `GET /availability` devolve disponibilidade **vazia** (não 404) para e-mail não provisionado, então a tela mostra "sem horários" em vez de "acesso não liberado". O cliente trata como "não liberado" qualquer 404 em chamadas com `menteeEmail` ou em `POST /bookings`; na prática, o aviso só aparece quando o scheduler devolve esse 404.
- Sem `SCHEDULER_API_URL`/`SCHEDULER_API_KEY`, as telas mostram que a integração não está configurada; o resto do app funciona.

## Notificações internas

Implementadas sem integração externa: tabela `notifications` com `dedupe_key`, sino no shell, criação via `notify()` (pedido de ajuste do protocolo e "preciso de ajuda" no check-out avisam os mentores atribuídos; chamada agendada avisa o aluno). Envio por e-mail/WhatsApp das notificações é pendente.

## Variáveis

Ver `.env.example`. As variáveis da seção "planejadas" ainda não são lidas pelo código. `UNIVERSITY_*` hoje só alteram a mensagem de status em `universityStatus()`.
