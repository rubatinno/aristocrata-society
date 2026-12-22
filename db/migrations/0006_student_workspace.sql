-- ============================================================================
-- 0006 — Espaço do mentorado: ofertas, anotações, conquistas, relatórios
-- semanais, sessões de Deep Work, documentos/entregas e perguntas ao Mentor IA.
-- Tudo é criado pelo próprio aluno; a equipe atribuída lê e comenta/avalia.
-- ============================================================================

create table student_offers (
  id              uuid primary key default gen_random_uuid(),
  student_id      uuid not null references profiles (id) on delete cascade,
  name            text not null check (length(name) between 1 and 160),
  product_type    text check (length(product_type) <= 80),
  niche           text check (length(niche) <= 120),
  price_cents     integer check (price_cents between 0 and 100000000),
  status          text not null default 'idea' check (status in ('idea', 'validating', 'active', 'paused', 'ended')),
  page_url        text check (length(page_url) <= 600),
  notes           text check (length(notes) <= 4000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index student_offers_student_idx on student_offers (student_id, updated_at desc);

create table student_notes (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references profiles (id) on delete cascade,
  title       text not null check (length(title) between 1 and 200),
  body        text check (length(body) <= 20000),
  tag         text check (length(tag) <= 40),
  pinned      boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index student_notes_student_idx on student_notes (student_id, pinned desc, updated_at desc);

create table student_achievements (
  id           uuid primary key default gen_random_uuid(),
  student_id   uuid not null references profiles (id) on delete cascade,
  title        text not null check (length(title) between 1 and 160),
  category     text not null default 'other' check (category in ('sale', 'revenue', 'launch', 'skill', 'habit', 'other')),
  achieved_on  date not null default current_date,
  value_cents  integer check (value_cents between 0 and 1000000000),
  description  text check (length(description) <= 2000),
  created_by   uuid references profiles (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index student_achievements_student_idx on student_achievements (student_id, achieved_on desc);

create table student_reports (
  id              uuid primary key default gen_random_uuid(),
  student_id      uuid not null references profiles (id) on delete cascade,
  week_start      date not null,
  score           smallint check (score between 1 and 10),
  wins            text check (length(wins) <= 3000),
  challenges      text check (length(challenges) <= 3000),
  next_focus      text check (length(next_focus) <= 3000),
  mentor_comment  text check (length(mentor_comment) <= 3000),
  commented_by    uuid references profiles (id),
  commented_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (student_id, week_start)
);

create table focus_sessions (
  id               uuid primary key default gen_random_uuid(),
  student_id       uuid not null references profiles (id) on delete cascade,
  intention        text not null check (length(intention) between 1 and 300),
  planned_minutes  integer not null check (planned_minutes between 5 and 480),
  started_at       timestamptz not null default now(),
  ended_at         timestamptz,
  minutes          integer check (minutes between 0 and 720),
  outcome          text check (length(outcome) <= 1000),
  created_at       timestamptz not null default now()
);
create index focus_sessions_student_idx on focus_sessions (student_id, started_at desc);
create unique index focus_sessions_one_open on focus_sessions (student_id) where ended_at is null;

create table student_documents (
  id              uuid primary key default gen_random_uuid(),
  student_id      uuid not null references profiles (id) on delete cascade,
  title           text not null check (length(title) between 1 and 200),
  description     text check (length(description) <= 3000),
  link_url        text check (length(link_url) <= 600),
  file_name       text check (length(file_name) <= 200),
  file_type       text check (length(file_type) <= 120),
  file_size       integer check (file_size between 0 and 5242880),
  file_data       bytea,
  status          text not null default 'draft' check (status in ('draft', 'submitted', 'needs_fix', 'approved')),
  submitted_at    timestamptz,
  review_comment  text check (length(review_comment) <= 3000),
  reviewed_by     uuid references profiles (id),
  reviewed_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (link_url is not null or file_data is not null or description is not null)
);
create index student_documents_student_idx on student_documents (student_id, updated_at desc);
create index student_documents_review_idx on student_documents (status, submitted_at) where status = 'submitted';

create table mentor_questions (
  id           uuid primary key default gen_random_uuid(),
  student_id   uuid not null references profiles (id) on delete cascade,
  question     text not null check (length(question) between 3 and 4000),
  answer       text check (length(answer) <= 12000),
  answered_by  uuid references profiles (id),
  source       text check (source in ('ai', 'mentor')),
  answered_at  timestamptz,
  created_at   timestamptz not null default now()
);
create index mentor_questions_student_idx on mentor_questions (student_id, created_at desc);
create index mentor_questions_open_idx on mentor_questions (created_at) where answered_at is null;

-- ---------------------------------------------------------------------------
-- RLS: o aluno cria e mexe no que é dele; a equipe atribuída lê e avalia.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['student_offers', 'student_notes', 'student_achievements', 'student_reports',
                           'focus_sessions', 'student_documents', 'mentor_questions'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for select using (app.can_access_student(student_id))', t || '_read', t);
    execute format('create policy %I on %I for insert with check (student_id = app.uid())', t || '_insert', t);
    execute format('create policy %I on %I for update using (app.can_access_student(student_id)) with check (app.can_access_student(student_id))', t || '_update', t);
    execute format('create policy %I on %I for delete using (student_id = app.uid())', t || '_delete', t);
    execute format('grant select, insert, update, delete on %I to app_user', t);
  end loop;
end $$;

-- A equipe registra conquistas do mentorado também.
create policy student_achievements_staff_insert on student_achievements for insert with check (app.is_staff_for(student_id));
