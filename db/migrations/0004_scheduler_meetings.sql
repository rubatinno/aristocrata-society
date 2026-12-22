-- ============================================================================
-- 0004 — Chamadas vindas do mentoria-scheduler aparecem na rotina.
-- O scheduler é a fonte de verdade; aqui guardamos só o bloco de agenda
-- (travado) com a referência externa, para o motor desviar do horário.
-- ============================================================================
alter table schedule_blocks add column external_ref text;
create unique index schedule_blocks_external_ref on schedule_blocks (student_id, external_ref) where external_ref is not null;

insert into integration_connections (provider, status, method, config)
values ('scheduler', 'not_configured', 'api', '{"docs":"mentoria-scheduler/docs/integracao-api.md"}')
on conflict (provider) do nothing;
