-- ============================================================================
-- 0003 — Diagnóstico, disponibilidade, protocolo, cronograma e tarefas.
-- ============================================================================

-- Rascunho do onboarding: salvo a cada passo, permite retomar de onde parou.
create table onboarding_responses (
  student_id   uuid primary key references profiles (id) on delete cascade,
  current_step integer not null default 0,
  answers      jsonb not null default '{}',
  completed_at timestamptz,
  updated_at   timestamptz not null default now()
);

-- Diagnóstico consolidado (versões imutáveis; o mentor pode pedir um novo).
create table student_diagnostics (
  id                   uuid primary key default gen_random_uuid(),
  student_id           uuid not null references profiles (id) on delete cascade,
  version              integer not null,
  track                text not null check (track in ('direct', 'organic', 'both', 'undecided')),
  experience_level     text not null,
  difficulties         text[] not null default '{}',
  priority_difficulty  text,
  daily_minutes        integer not null check (daily_minutes between 30 and 720),
  weekly_minutes       integer not null,
  productive_period    text,
  budget_available     text,
  budget_monthly       text,
  structure            text[] not null default '{}',
  tools                text[] not null default '{}',
  results              jsonb not null default '{}',
  main_goal            text,
  goals                jsonb not null default '{}',
  context              jsonb not null default '{}',
  notes                text,
  created_at           timestamptz not null default now(),
  unique (student_id, version)
);

create table student_availability (
  id           uuid primary key default gen_random_uuid(),
  student_id   uuid not null references profiles (id) on delete cascade,
  weekday      smallint not null check (weekday between 0 and 6),   -- 0 = domingo
  start_minute integer not null check (start_minute between 0 and 1439),
  end_minute   integer not null check (end_minute between 1 and 1440),
  check (end_minute > start_minute)
);
create index student_availability_idx on student_availability (student_id, weekday);

create table student_tracks (
  student_id       uuid not null references profiles (id) on delete cascade,
  track_id         uuid not null references learning_tracks (id) on delete cascade,
  current_phase_id uuid references learning_phases (id) on delete set null,
  started_at       timestamptz not null default now(),
  primary key (student_id, track_id)
);

create table phase_advancements (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references profiles (id) on delete cascade,
  from_phase  uuid references learning_phases (id) on delete set null,
  to_phase    uuid references learning_phases (id) on delete set null,
  approved_by uuid references profiles (id),
  note        text,
  created_at  timestamptz not null default now()
);

-- Avaliações de competência com origem explícita (nunca nota sem critério).
create table skill_assessments (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references profiles (id) on delete cascade,
  skill_id    uuid not null references skills (id) on delete cascade,
  source      text not null check (source in ('self_initial', 'self', 'mentor', 'submissions')),
  score       numeric(4, 1) not null check (score between 0 and 10),
  assessed_by uuid references profiles (id),
  note        text,
  created_at  timestamptz not null default now()
);
create index skill_assessments_idx on skill_assessments (student_id, skill_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Protocolo (versões auditáveis) e blocos do cronograma
-- ---------------------------------------------------------------------------
create table protocol_versions (
  id            uuid primary key default gen_random_uuid(),
  student_id    uuid not null references profiles (id) on delete cascade,
  version       integer not null,
  status        text not null default 'active' check (status in ('active', 'superseded', 'draft')),
  generator     text not null check (generator in ('deterministic', 'ai', 'ai_fallback', 'manual')),
  summary       jsonb not null default '{}',      -- diagnóstico textual, distribuição, alertas
  input_snapshot jsonb not null default '{}',
  starts_on     date not null,
  ends_on       date not null,
  created_by    uuid references profiles (id),
  created_at    timestamptz not null default now(),
  unique (student_id, version)
);
create unique index protocol_versions_one_active on protocol_versions (student_id) where status = 'active';

create table tasks (
  id                uuid primary key default gen_random_uuid(),
  student_id        uuid not null references profiles (id) on delete cascade,
  title             text not null check (length(title) between 1 and 200),
  description       text,
  priority          text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  status            text not null default 'pending' check (status in (
                      'pending', 'in_progress', 'awaiting_review', 'needs_fix', 'done', 'cancelled')),
  kind              text not null default 'operational' check (kind in ('personal', 'operational')),
  origin            text not null default 'student' check (origin in ('student', 'mentor', 'ai', 'system')),
  mandatory         boolean not null default false,
  due_on            date,
  estimated_minutes integer check (estimated_minutes between 5 and 720),
  logged_minutes    integer not null default 0,
  lesson_id         uuid references university_lessons (id) on delete set null,
  checklist         jsonb not null default '[]',
  created_by        uuid references profiles (id),
  completed_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz
);
create index tasks_student_idx on tasks (student_id, status) where deleted_at is null;

create table task_history (
  id         bigint generated always as identity primary key,
  task_id    uuid not null references tasks (id) on delete cascade,
  actor_id   uuid references profiles (id),
  change     jsonb not null,
  reason     text,
  created_at timestamptz not null default now()
);

create table schedule_blocks (
  id                  uuid primary key default gen_random_uuid(),
  student_id          uuid not null references profiles (id) on delete cascade,
  protocol_version_id uuid references protocol_versions (id) on delete cascade,
  day                 date not null,
  start_minute        integer not null check (start_minute between 0 and 1439),
  duration_minutes    integer not null check (duration_minutes between 5 and 720),
  kind                text not null check (kind in (
                        'lesson', 'practice', 'review', 'research', 'analysis',
                        'delivery', 'meeting', 'personal', 'rest')),
  title               text not null,
  description         text,
  objective           text,
  priority            smallint not null default 2 check (priority between 1 and 3),
  status              text not null default 'planned' check (status in (
                        'planned', 'in_progress', 'done', 'skipped', 'rescheduled')),
  lesson_id           uuid references university_lessons (id) on delete set null,
  skill_id            uuid references skills (id) on delete set null,
  task_id             uuid references tasks (id) on delete set null,
  completion_criteria text,
  rationale           text,
  locked              boolean not null default false,
  origin              text not null default 'system' check (origin in ('ai', 'system', 'mentor', 'student')),
  skip_reason         text,
  completed_at        timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (start_minute + duration_minutes <= 1440)
);
create index schedule_blocks_day_idx on schedule_blocks (student_id, day, start_minute);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table onboarding_responses enable row level security;
alter table student_diagnostics enable row level security;
alter table student_availability enable row level security;
alter table student_tracks enable row level security;
alter table phase_advancements enable row level security;
alter table skill_assessments enable row level security;
alter table protocol_versions enable row level security;
alter table tasks enable row level security;
alter table task_history enable row level security;
alter table schedule_blocks enable row level security;

-- Padrão: leitura para o aluno e a equipe atribuída; escrita para o aluno e a equipe.
do $$
declare t text;
begin
  foreach t in array array['onboarding_responses', 'student_diagnostics', 'student_availability',
                           'student_tracks', 'protocol_versions', 'schedule_blocks']
  loop
    execute format('create policy %I on %I for select using (app.can_access_student(student_id))', t || '_read', t);
    execute format('create policy %I on %I for all using (app.can_access_student(student_id)) with check (app.can_access_student(student_id))', t || '_write', t);
    execute format('grant select, insert, update, delete on %I to app_user', t);
  end loop;
end $$;

-- Avanço de fase: só a equipe aprova; o aluno lê.
create policy phase_advancements_read on phase_advancements for select
  using (app.can_access_student(student_id));
create policy phase_advancements_write on phase_advancements for insert
  with check (app.is_staff_for(student_id) or student_id = app.uid());
grant select, insert on phase_advancements to app_user;

-- Avaliações: aluno só registra autoavaliação; mentor registra a dele.
create policy skill_assessments_read on skill_assessments for select
  using (app.can_access_student(student_id));
create policy skill_assessments_insert on skill_assessments for insert with check (
  (student_id = app.uid() and source in ('self_initial', 'self'))
  or (app.is_staff_for(student_id) and source in ('mentor', 'submissions'))
);
grant select, insert on skill_assessments to app_user;

-- Tarefas: o aluno não exclui nem cancela tarefa obrigatória.
create policy tasks_read on tasks for select using (app.can_access_student(student_id));
create policy tasks_insert on tasks for insert with check (
  (student_id = app.uid() and origin = 'student' and not mandatory)
  or app.is_staff_for(student_id)
  or (student_id = app.uid() and origin in ('system', 'ai') and not mandatory)
);
create policy tasks_update on tasks for update
  using (app.can_access_student(student_id))
  with check (
    app.is_staff_for(student_id)
    or (student_id = app.uid() and (not mandatory or (deleted_at is null and status <> 'cancelled')))
  );
grant select, insert, update on tasks to app_user;

create policy task_history_read on task_history for select
  using (exists (select 1 from tasks t where t.id = task_id and app.can_access_student(t.student_id)));
create policy task_history_insert on task_history for insert
  with check (actor_id = app.uid());
grant select, insert on task_history to app_user;
