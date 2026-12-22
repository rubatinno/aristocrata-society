-- ============================================================================
-- 0008 — Personalização pelo painel de admin.
-- Cada chave guarda um bloco de configuração (etapas da rotina, opções do
-- diagnóstico, rotina padrão, menu do mentorado). Sem linha = padrão do código.
-- ============================================================================
create table app_settings (
  key        text primary key check (key ~ '^[a-z_]{2,40}$'),
  value      jsonb not null,
  updated_by uuid references profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table app_settings enable row level security;
create policy app_settings_read on app_settings for select using (app.uid() is not null);
create policy app_settings_write on app_settings for all using (app.is_admin()) with check (app.is_admin());
grant select, insert, update, delete on app_settings to app_user;
