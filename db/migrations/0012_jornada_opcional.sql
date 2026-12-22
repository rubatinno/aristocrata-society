-- ============================================================================
-- 0012 — Contas que vieram do agendamento entram direto na área, sem passar
-- pelo diagnóstico. O diagnóstico vira o "Personalizar sua Jornada", opcional,
-- no topo da área do mentorado.
-- ============================================================================
alter table profiles add column origem text check (origem in ('agendamento'));
grant select (origem) on profiles to app_user;
