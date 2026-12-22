# Society absorve o agendamento (Mentorias + Pessoas)

Decisão de 30/11/2026: o Society vira o sistema único dos mentorados, no **mesmo Supabase** do
mentoria-scheduler (`exolpquopsxaljrlbzig`): mesmo login, mesmos dados, nada copiado. Os módulos
entram um por vez; quando tudo estiver igual, o Society assume `societyagendamentos.app`.
Escopo: **Mentorias** e **Pessoas**. Fora por enquanto: financeiro, produtos, controle/gestão,
Discord, aulas próprias do agendamento.

Levantamento completo das regras: feito em 30/11 a partir do código e das 40 migrations do scheduler.

## Como o banco fica

- Tabelas do agendamento continuam em `public` (intocadas): `profiles`, `mentee_profiles`,
  `approved_mentees`, `plans`, `bookings`, `availability_rules`, `availability_dates`,
  `mentee_links`, `mentor_google_tokens`, `get_busy_ranges()`, trigger `handle_new_user`.
- Tabelas do Society vão para o schema `society` (search_path `society, public`): evita o choque
  de nomes (`profiles` existe nos dois).
- Identidade única: `society.profiles.id = auth.users.id`. Cargo vem de `approved_mentees.role`
  + `profiles.is_admin` + dono protegido (`owner.ts`).
- Desenvolvimento: réplica local (PGlite) com as 40 migrations + simulação de `auth`
  (testado: todas sobem). Nada toca produção até a virada.

## Fases

| Fase | Entrega | Status |
|---|---|---|
| 0. Fundação | schema `society` ✅; réplica local do Supabase (db/supabase + simulação de auth) ✅; login pelo Supabase Auth e cargos unificados ⏳ (vai junto com Pessoas) | 🟡 |
| 1. Mentorias · mentorado | Agendar com as regras do scheduler (`src/lib/mentorias/`, 8 testes em `tests/mentorias.test.ts`), histórico, plano e uso, links e grupo; mentorado não cancela | ✅ (falta Google Calendar na reserva, fase 2) |
| 2. Mentorias · equipe | Agenda (realizada, ausência, cancelar, reagendar/trocar mentor, chamada manual, "aguardando resolução"), disponibilidade semanal e por data com nº de chamada, configurações do mentor, planos e plano/validade na aba Mentorias de cada mentorado (`src/lib/mentorias/equipe.ts`) ✅ · Créditos saiu do menu em 30/11 a pedido · Google Calendar e lembretes 30/5/1 min ⏳ (dependem das chaves do Google/Resend; entram na virada) | 🟡 |
| 3. Pessoas | ✅ 30/11: cadastro aberto com WhatsApp (/cadastro) → diagnóstico → espera aprovação (/aguardando); mentor/admin aprova ou recusa em Mentorados (aprovar libera área, entra em approved_mentees, vira mentor principal e refaz a rotina). ⏳ Falta: login pelo Supabase Auth, membros (senha, remover acesso = ban), equipe, dono protegido, "ver como" | ⏳ |
| 4. Virada | `SUPABASE_DATABASE_URL`; conferir políticas reais; redirect do Google OAuth; cron; domínio | ⏳ |

## Regras que precisam ficar idênticas

- Semana (dom–sáb), mês e fim do plano são calculados no relógio do servidor, que em produção é
  UTC. O Society roda em UTC para dar o mesmo resultado.
- Não existe tabela de créditos: limites contam reservas não canceladas; o "uso" exibido conta só
  realizadas + ausências. Cancelar devolve o crédito.
- Mentorado não cancela nem reagenda; só mentor/admin.
- Plano encerrado (validade vencida ou todas as chamadas do plano marcadas/feitas) = sem horários, agendar bloqueado e aviso na área do mentorado.
- Nenhum e-mail na reserva; só lembretes 30/5/1 min (Resend). Sem link de Meet automático.
- Cadastro novo passa pelo trigger `handle_new_user` com metadata `{role, full_name, phone}`.

## Antes da virada

- **Possível falha de segurança no agendamento atual:** pelas migrations, qualquer usuário logado
  (inclusive mentorado) pode alterar `approved_mentees` (ex.: se aprovar) e apagar `mentee_links`.
  Conferir as políticas reais em produção (`select * from pg_policies where tablename in
  ('approved_mentees','mentee_links')`) e fechar antes da virada.
- Se o endereço mudar, cada mentor reconecta o Google Calendar.
