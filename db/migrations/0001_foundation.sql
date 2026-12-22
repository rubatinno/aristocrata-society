-- ============================================================================
-- 0001 — Fundação: identidade, papéis, sessões, auditoria, notificações.
--
-- Modelo de segurança
--   * Toda leitura/escrita feita em nome de um usuário roda numa transação com
--     `set local role app_user` + `set_config('app.user_id', <uuid>, true)`.
--   * app_user NÃO é dono das tabelas, então o Row Level Security se aplica.
--   * Tabelas sensíveis (sessions, auth_tokens) não têm GRANT para app_user:
--     só o código de sistema (dono do schema) chega nelas.
-- ============================================================================

create extension if not exists btree_gist;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'app_user') then
    create role app_user nologin;
  end if;
end $$;
-- Postgres 16+: quem cria o papel não ganha SET automaticamente.
grant app_user to current_user;

create schema if not exists app;
grant usage on schema app to app_user;
grant usage on schema public to app_user;
grant usage on schema society to app_user;

create type app_role as enum ('superadmin', 'mentor', 'specialist', 'student');

-- ---------------------------------------------------------------------------
-- Perfis (um por pessoa, qualquer papel)
-- ---------------------------------------------------------------------------
create table profiles (
  id                      uuid primary key default gen_random_uuid(),
  email                   text not null,
  full_name               text not null,
  avatar_url              text,
  password_hash           text,
  status                  text not null default 'invited'
                          check (status in ('invited', 'active', 'suspended')),
  timezone                text not null default 'America/Sao_Paulo',
  onboarding_completed_at timestamptz,
  last_seen_at            timestamptz,
  is_demo                 boolean not null default false,
  gamification_enabled    boolean not null default true,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  deleted_at              timestamptz,
  constraint profiles_email_lower check (email = lower(email))
);
create unique index profiles_email_key on profiles (email) where deleted_at is null;

create table user_roles (
  user_id    uuid not null references profiles (id) on delete cascade,
  role       app_role not null,
  granted_by uuid references profiles (id),
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

-- Mentor/especialista responsável por um mentorado.
create table mentor_assignments (
  id         uuid primary key default gen_random_uuid(),
  mentor_id  uuid not null references profiles (id) on delete cascade,
  student_id uuid not null references profiles (id) on delete cascade,
  kind       text not null default 'primary' check (kind in ('primary', 'specialist')),
  area       text,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (mentor_id, student_id),
  check (mentor_id <> student_id)
);
create index mentor_assignments_student_idx on mentor_assignments (student_id) where active;

-- ---------------------------------------------------------------------------
-- Autenticação (só sistema)
-- ---------------------------------------------------------------------------
create table sessions (
  id           text primary key,            -- sha256 do token do cookie
  user_id      uuid not null references profiles (id) on delete cascade,
  expires_at   timestamptz not null,
  revoked_at   timestamptz,
  ip           text,
  user_agent   text,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz not null default now()
);
create index sessions_user_idx on sessions (user_id);

create table auth_tokens (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references profiles (id) on delete cascade,
  kind       text not null check (kind in ('invite', 'password_reset')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at    timestamptz,
  created_by uuid references profiles (id),
  created_at timestamptz not null default now()
);

-- Controle de tentativas (rate limiting) persistido no banco.
create table rate_limits (
  key          text primary key,
  window_start timestamptz not null,
  hits         integer not null
);

-- ---------------------------------------------------------------------------
-- Funções de autorização usadas pelas policies
-- ---------------------------------------------------------------------------
create or replace function app.uid() returns uuid
language sql stable as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;

create or replace function app.has_role(r app_role) returns boolean
language sql stable security definer set search_path = society, app, public as $$
  select exists (select 1 from user_roles where user_id = app.uid() and role = r)
$$;

create or replace function app.is_admin() returns boolean
language sql stable security definer set search_path = society, app, public as $$
  select exists (select 1 from user_roles where user_id = app.uid() and role = 'superadmin')
$$;

create or replace function app.is_staff() returns boolean
language sql stable security definer set search_path = society, app, public as $$
  select exists (
    select 1 from user_roles
    where user_id = app.uid() and role in ('superadmin', 'mentor', 'specialist')
  )
$$;

-- O usuário atual pode ver os dados deste mentorado?
create or replace function app.can_access_student(s uuid) returns boolean
language sql stable security definer set search_path = society, app, public as $$
  select s = app.uid()
      or app.is_admin()
      or exists (
        select 1 from mentor_assignments
        where student_id = s and mentor_id = app.uid() and active
      )
$$;

-- Apenas a equipe com acesso (mentor atribuído ou admin) — não o próprio aluno.
create or replace function app.is_staff_for(s uuid) returns boolean
language sql stable security definer set search_path = society, app, public as $$
  select app.is_admin()
      or exists (
        select 1 from mentor_assignments
        where student_id = s and mentor_id = app.uid() and active
      )
$$;

grant execute on all functions in schema app to app_user;

-- ---------------------------------------------------------------------------
-- Auditoria e notificações
-- ---------------------------------------------------------------------------
create table audit_logs (
  id         bigint generated always as identity primary key,
  actor_id   uuid references profiles (id),
  action     text not null,
  entity     text not null,
  entity_id  text,
  data       jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_logs_entity_idx on audit_logs (entity, entity_id);
create index audit_logs_created_idx on audit_logs (created_at desc);

create table notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references profiles (id) on delete cascade,
  category   text not null check (category in (
               'tasks', 'lessons', 'meetings', 'feedback', 'documents',
               'reports', 'achievements', 'schedule', 'system')),
  title      text not null,
  body       text,
  link       text,
  dedupe_key text unique,                       -- idempotência
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table profiles enable row level security;
alter table user_roles enable row level security;
alter table mentor_assignments enable row level security;
alter table audit_logs enable row level security;
alter table notifications enable row level security;

-- profiles: a própria pessoa, admin, a equipe que acompanha o aluno, e o aluno
-- enxerga o perfil de quem o acompanha (nome/avatar do mentor).
create policy profiles_select on profiles for select using (
  id = app.uid()
  or app.is_admin()
  or app.is_staff_for(id)
  or exists (select 1 from mentor_assignments m
             where m.mentor_id = profiles.id and m.student_id = app.uid() and m.active)
  or (app.is_staff() and exists (select 1 from user_roles r
                                 where r.user_id = profiles.id and r.role <> 'student'))
);
create policy profiles_insert on profiles for insert with check (app.is_admin());
create policy profiles_update on profiles for update
  using (id = app.uid() or app.is_admin())
  with check (id = app.uid() or app.is_admin());

-- Coluna password_hash nunca é legível por app_user.
grant select (id, email, full_name, avatar_url, status, timezone,
              onboarding_completed_at, last_seen_at, is_demo, gamification_enabled,
              created_at, updated_at, deleted_at)
  on profiles to app_user;
grant insert (email, full_name, avatar_url, status, timezone, is_demo) on profiles to app_user;
grant update (full_name, avatar_url, timezone, gamification_enabled, updated_at,
              status, deleted_at, onboarding_completed_at)
  on profiles to app_user;

create policy user_roles_select on user_roles for select
  using (user_id = app.uid() or app.is_staff());
create policy user_roles_write on user_roles for all
  using (app.is_admin()) with check (app.is_admin());
grant select, insert, delete on user_roles to app_user;

create policy mentor_assignments_select on mentor_assignments for select
  using (student_id = app.uid() or mentor_id = app.uid() or app.is_admin());
create policy mentor_assignments_write on mentor_assignments for all
  using (app.is_admin()) with check (app.is_admin());
grant select, insert, update, delete on mentor_assignments to app_user;

create policy audit_logs_insert on audit_logs for insert
  with check (actor_id = app.uid());
create policy audit_logs_select on audit_logs for select using (app.is_admin());
grant select, insert on audit_logs to app_user;

create policy notifications_own on notifications for select using (user_id = app.uid());
create policy notifications_update on notifications for update
  using (user_id = app.uid()) with check (user_id = app.uid());
create policy notifications_insert on notifications for insert
  with check (
    user_id = app.uid()
    or app.is_staff_for(user_id)
    -- o mentorado pode avisar a equipe que o acompanha
    or exists (select 1 from mentor_assignments m
               where m.mentor_id = notifications.user_id and m.student_id = app.uid() and m.active)
  );
grant select, insert, update (read_at) on notifications to app_user;
