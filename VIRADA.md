# Virada: Society assume o societyagendamentos.app

Levantado em 21/12/2026. Banco não muda (mesmo Supabase `exolpquopsxaljrlbzig`), tabelas `public.*` não mudam.

## Como o cron funciona hoje

- `GET /api/cron/reminders` com `Authorization: Bearer <CRON_SECRET>`, **a cada minuto** (os `reminder_*_sent_at` da cópia de 19/12 batem sempre nos segundos :00 a :04).
- O agendamento não tem `vercel.json`, então não é cron da Vercel. As duas contas Hostinger foram conferidas: não há cron para ele (só o do central-app).
- Sobra um serviço externo, muito provavelmente **cron-job.org** (é o que o `.env.example` antigo cita). **Confirmar entrando na conta antes da virada.**

O Society usa o mesmo caminho e o mesmo cabeçalho. Mantendo domínio e `CRON_SECRET`, **o job não muda**. Se os dois sistemas forem chamados ao mesmo tempo, não há e-mail duplicado: quem marca a coluna primeiro envia.

## Quem consome `/api/v1`

Nenhum consumidor encontrado nos projetos da pasta `claudinho`. O único era o próprio Society, que desde 30/11 lê o banco direto. A API foi portada mesmo assim (`/mentors`, `/availability`, `/bookings`, `/bookings/:id/cancel`, `/mentees`). Antes da virada, olhar nos logs do projeto antigo na Vercel se alguém de fora chama `/api/v1`.

Diferença: `POST /mentees` agora também cria o perfil em `society.profiles`, para a pessoa conseguir entrar.

## Variáveis de ambiente (projeto de produção do Society)

| No Society | No agendamento antigo | Observação |
|---|---|---|
| `DATABASE_URL` | (não existia) | Postgres do Supabase, pelo pooler |
| `APP_URL` | `NEXT_PUBLIC_APP_URL` | `https://societyagendamentos.app`, sem barra no fim |
| `SUPABASE_AUTH_URL` | `NEXT_PUBLIC_SUPABASE_URL` | login com a senha atual |
| `SUPABASE_ANON_KEY` | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | |
| `SUPABASE_SERVICE_ROLE_KEY` | mesmo nome | só `POST /api/v1/mentees` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | mesmos nomes | **mesmo cliente OAuth**, senão as conexões dos mentores param |
| `RESEND_API_KEY`, `EMAIL_FROM` | mesmos nomes | |
| `CRON_SECRET` | mesmo nome | mesmo valor do antigo |
| `INTEGRATION_API_KEY` | mesmo nome | mesmo valor, se houver consumidor |

`APP_ENV` fica vazio. Não definir `TZ` (as regras contam semana e mês em UTC).

**Ambiente de teste (`society-teste`):** não configurar `RESEND_API_KEY`, `GOOGLE_*` nem `CRON_SECRET`. Ele tem dados reais e mandaria e-mail para mentorados de verdade.

## Google: redirect URI

`https://societyagendamentos.app/api/auth/google/callback`, o **mesmo de hoje**. No mesmo domínio, nada muda no Google Cloud e ninguém reconecta: os tokens continuam em `mentor_google_tokens`. Se for testar em outro endereço, adicionar `{APP_URL}/api/auth/google/callback` nos redirects autorizados.

A conexão agora fica em **Disponibilidade** (antes em Configurações). O Google não é lido para calcular horários ocupados, nem antes nem agora: ocupado = reservas não canceladas.

## Bloqueios: resolver antes de marcar a data

1. **Popular `society.profiles` em produção.** `scripts/importar-producao.ts` só roda no Neon de teste. Sem os perfis (mesmo id do `auth.users`), ninguém entra, e a tela de mentor não funciona. Falta um script de produção só de inserção, sem `truncate`.
2. **Cadastro novo pelo Society não cria login em `auth.users`.** Quem se cadastrar depois da virada não existe no sistema antigo, o que pesa na volta atrás e nas telas que dependem de `mentee_profiles`.
3. **Políticas do banco** (`approved_mentees`, `mentee_links`): ver `MIGRACAO_AGENDAMENTO.md`.
4. **Projeto Vercel de produção.** A pasta está ligada ao `society-teste`. O domínio está em outra conta da Vercel (diferente da `aristocracy1`): é preciso acesso a ela.
5. **Endereços antigos** (`/agendar`, `/agendar?mentor=`, `/dashboard/...`) não existem no Society. Criar redirecionamentos para `/app/agendar` e `/admin`. O link "painel antigo" (`SCHEDULER_PANEL_URL`) também precisa sair.
6. Dois testes em `tests/mentorias.test.ts` falham porque usam datas fixas de dezembro que já passaram.

## Passo a passo

Antes (sem afetar o antigo):
1. Resolver os bloqueios acima.
2. Backup do Supabase.
3. Criar o projeto de produção com as variáveis, região São Paulo (`gru1`). Atenção: **o primeiro boot com `DATABASE_URL` grava na produção** (cria o schema `society` e roda as migrations). Só fazer depois do backup.
4. Rodar a importação dos perfis e conferir contagens.
5. No endereço provisório: login de mentor, admin e mentorado; `GET /api/cron/reminders` sem cabeçalho deve dar 401. Não chamar com o segredo (envia lembretes reais se houver chamada na janela).

Virada (escolher um horário sem chamada nos próximos 60 minutos):

6. Mover `societyagendamentos.app` para o projeto novo. Manter o projeto antigo no ar, com o endereço `.vercel.app` dele.
7. No cron-job.org, conferir URL (`https://societyagendamentos.app/api/cron/reminders`), cabeçalho e intervalo de 1 minuto. Ver se a próxima execução responde 200 `{"ok":true,...}`. Se vier `"disabled":true`, falta `RESEND_API_KEY`.
8. Com uma conta de teste: conectar/conferir o Google do mentor, agendar, reagendar, cancelar. Ver o evento nascer, mudar e sumir na agenda (o convite chega no e-mail da conta de teste).
9. Acompanhar o primeiro lembrete real (30, 5 e 1 min) e os logs do dia.

## Volta atrás

1. Devolver o domínio ao projeto antigo. Cron, redirect do Google e API voltam juntos, sem mexer em variável.
2. Não apagar o schema `society`: o sistema antigo não o enxerga.
3. Reservas, eventos (`google_event_id`) e lembretes enviados estão nas mesmas tabelas: o antigo continua de onde o novo parou.
4. O que **não** volta: senhas trocadas e contas criadas só no Society. Listar os perfis criados desde a virada e convidar essas pessoas no antigo.

Gatilhos para voltar: ninguém consegue entrar, reserva falhando, lembrete sem sair em uma chamada real.
