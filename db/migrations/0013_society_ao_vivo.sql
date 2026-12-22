-- ============================================================================
-- 0013 — Encontro "Society" ao vivo: o mentor cadastra o link e o horário
-- (início e fim); a área toda mostra o banner "Ao vivo" e o cronômetro.
-- Acesso sempre pelo servidor (sys), com checagem de papel nas ações.
-- ============================================================================
create table society.live_calls (
  id          uuid primary key default gen_random_uuid(),
  host_id     uuid references profiles (id) on delete set null,
  title       text not null default 'Imersão em Grupo (Ao Vivo)' check (length(title) between 1 and 120),
  url         text not null check (url ~* '^https?://'),
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  ended_at    timestamptz,
  created_at  timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index live_calls_window_idx on society.live_calls (ends_at, starts_at);
