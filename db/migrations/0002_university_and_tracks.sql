-- ============================================================================
-- 0002 — Catálogo da Aristocrata University, competências e trajetórias.
--
-- O catálogo NÃO é inventado aqui: as tabelas nascem vazias e são preenchidas
-- pela integração (UniversityProvider), por importação JSON/CSV ou pelo
-- cadastro manual do administrador. Trajetórias e fases nascem com a estrutura
-- inicial configurável descrita no briefing do produto.
-- ============================================================================

create table skills (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name        text not null,
  description text,
  sort        integer not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Hierarquia: graduação > campus > disciplina > módulo > aula
create table university_graduations (
  id          uuid primary key default gen_random_uuid(),
  external_id text unique,
  name        text not null,
  sort        integer not null default 0,
  is_demo     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table university_campuses (
  id            uuid primary key default gen_random_uuid(),
  graduation_id uuid references university_graduations (id) on delete set null,
  external_id   text unique,
  name          text not null,
  sort          integer not null default 0,
  is_demo       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table university_subjects (
  id          uuid primary key default gen_random_uuid(),
  campus_id   uuid references university_campuses (id) on delete set null,
  external_id text unique,
  name        text not null,
  sort        integer not null default 0,
  is_demo     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table university_modules (
  id          uuid primary key default gen_random_uuid(),
  subject_id  uuid references university_subjects (id) on delete set null,
  external_id text unique,
  name        text not null,
  sort        integer not null default 0,
  is_demo     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table university_lessons (
  id                  uuid primary key default gen_random_uuid(),
  module_id           uuid references university_modules (id) on delete set null,
  external_id         text unique,
  title               text not null,
  description         text,
  sort                integer not null default 0,
  duration_minutes    integer not null check (duration_minutes between 1 and 600),
  url                 text,
  difficulty          text not null default 'iniciante'
                      check (difficulty in ('iniciante', 'intermediario', 'avancado')),
  tracks              text[] not null default '{}',        -- slugs de learning_tracks
  tags                text[] not null default '{}',
  learning_objectives text[] not null default '{}',
  priority            integer not null default 3 check (priority between 1 and 5),
  status              text not null default 'published'
                      check (status in ('draft', 'published', 'archived')),
  recommendable       boolean not null default true,
  transcript          text,
  materials           jsonb not null default '[]',
  exercises           jsonb not null default '[]',
  source              text not null default 'manual'
                      check (source in ('manual', 'json', 'csv', 'api', 'webhook', 'database', 'demo')),
  is_demo             boolean not null default false,
  external_updated_at timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index university_lessons_module_idx on university_lessons (module_id, sort);
create index university_lessons_tracks_idx on university_lessons using gin (tracks);

create table lesson_prerequisites (
  lesson_id       uuid not null references university_lessons (id) on delete cascade,
  prerequisite_id uuid not null references university_lessons (id) on delete cascade,
  primary key (lesson_id, prerequisite_id),
  check (lesson_id <> prerequisite_id)
);

create table lesson_skills (
  lesson_id uuid not null references university_lessons (id) on delete cascade,
  skill_id  uuid not null references skills (id) on delete cascade,
  weight    integer not null default 1 check (weight between 1 and 3),
  primary key (lesson_id, skill_id)
);

create table lesson_progress (
  student_id      uuid not null references profiles (id) on delete cascade,
  lesson_id       uuid not null references university_lessons (id) on delete cascade,
  status          text not null default 'started'
                  check (status in ('started', 'completed')),
  percent         integer not null default 0 check (percent between 0 and 100),
  seconds_studied integer not null default 0,
  completed_at    timestamptz,
  source          text not null default 'protocol' check (source in ('protocol', 'university')),
  updated_at      timestamptz not null default now(),
  primary key (student_id, lesson_id)
);

-- ---------------------------------------------------------------------------
-- Trajetórias e fases (estrutura inicial configurável)
-- ---------------------------------------------------------------------------
create table learning_tracks (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name        text not null,
  description text,
  sort        integer not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table learning_phases (
  id                  uuid primary key default gen_random_uuid(),
  track_id            uuid not null references learning_tracks (id) on delete cascade,
  sort                integer not null,
  name                text not null,
  objective           text,
  description         text,
  completion_criteria text[] not null default '{}',
  deliverables        text[] not null default '{}',
  active              boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index learning_phases_track_idx on learning_phases (track_id, sort);

create table phase_lessons (
  phase_id    uuid not null references learning_phases (id) on delete cascade,
  lesson_id   uuid not null references university_lessons (id) on delete cascade,
  requirement text not null default 'mandatory'
              check (requirement in ('mandatory', 'optional', 'complementary')),
  primary key (phase_id, lesson_id)
);

create table phase_skills (
  phase_id uuid not null references learning_phases (id) on delete cascade,
  skill_id uuid not null references skills (id) on delete cascade,
  primary key (phase_id, skill_id)
);

-- ---------------------------------------------------------------------------
-- Integrações
-- ---------------------------------------------------------------------------
create table integration_connections (
  provider   text primary key,                  -- 'university', 'google_calendar', 'ai', ...
  status     text not null default 'not_configured'
             check (status in ('not_configured', 'configured', 'error', 'disabled')),
  method     text,
  config     jsonb not null default '{}',       -- nunca segredos: segredos ficam em env
  last_sync_at timestamptz,
  updated_by uuid references profiles (id),
  updated_at timestamptz not null default now()
);

create table integration_sync_logs (
  id           uuid primary key default gen_random_uuid(),
  provider     text not null,
  method       text not null,
  status       text not null check (status in ('running', 'success', 'partial', 'error')),
  stats        jsonb not null default '{}',
  errors       jsonb not null default '[]',
  triggered_by uuid references profiles (id),
  started_at   timestamptz not null default now(),
  finished_at  timestamptz
);
create index integration_sync_logs_idx on integration_sync_logs (provider, started_at desc);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table skills enable row level security;
alter table university_graduations enable row level security;
alter table university_campuses enable row level security;
alter table university_subjects enable row level security;
alter table university_modules enable row level security;
alter table university_lessons enable row level security;
alter table lesson_prerequisites enable row level security;
alter table lesson_skills enable row level security;
alter table lesson_progress enable row level security;
alter table learning_tracks enable row level security;
alter table learning_phases enable row level security;
alter table phase_lessons enable row level security;
alter table phase_skills enable row level security;
alter table integration_connections enable row level security;
alter table integration_sync_logs enable row level security;

-- Catálogo: leitura para qualquer usuário autenticado; escrita só admin.
do $$
declare t text;
begin
  foreach t in array array['skills', 'university_graduations', 'university_campuses',
                           'university_subjects', 'university_modules',
                           'lesson_prerequisites', 'lesson_skills', 'learning_tracks',
                           'learning_phases', 'phase_lessons', 'phase_skills']
  loop
    execute format('create policy %I on %I for select using (app.uid() is not null)', t || '_read', t);
    execute format('create policy %I on %I for all using (app.is_admin()) with check (app.is_admin())', t || '_admin', t);
    execute format('grant select, insert, update, delete on %I to app_user', t);
  end loop;
end $$;

-- Aulas: rascunhos e arquivadas só aparecem para a equipe.
create policy university_lessons_read on university_lessons for select
  using (app.uid() is not null and (status = 'published' or app.is_staff()));
create policy university_lessons_admin on university_lessons for all
  using (app.is_admin()) with check (app.is_admin());
grant select, insert, update, delete on university_lessons to app_user;

create policy lesson_progress_read on lesson_progress for select
  using (app.can_access_student(student_id));
create policy lesson_progress_write on lesson_progress for all
  using (student_id = app.uid() or app.is_staff_for(student_id))
  with check (student_id = app.uid() or app.is_staff_for(student_id));
grant select, insert, update, delete on lesson_progress to app_user;

create policy integration_connections_admin on integration_connections for all
  using (app.is_admin()) with check (app.is_admin());
create policy integration_connections_read on integration_connections for select
  using (app.uid() is not null);
grant select, insert, update on integration_connections to app_user;

create policy integration_sync_logs_admin on integration_sync_logs for all
  using (app.is_admin()) with check (app.is_admin());
grant select, insert, update on integration_sync_logs to app_user;

-- ---------------------------------------------------------------------------
-- Estrutura inicial (configurável pelo administrador)
-- ---------------------------------------------------------------------------
insert into skills (slug, name, sort) values
  ('mineracao', 'Mineração', 1),
  ('modelagem', 'Modelagem', 2),
  ('criacao-produto', 'Criação de produto', 3),
  ('copywriting', 'Copywriting', 4),
  ('criativos', 'Criativos', 5),
  ('trafego-pago', 'Tráfego pago', 6),
  ('trafego-organico', 'Tráfego orgânico', 7),
  ('analise-metricas', 'Análise de métricas', 8),
  ('escala', 'Escala', 9),
  ('gestao-operacional', 'Gestão operacional', 10);

insert into learning_tracks (slug, name, description, sort) values
  ('direct', 'Tráfego Direto', 'Mineração, validação, modelagem e escala de ofertas com tráfego pago.', 1),
  ('organic', 'Tráfego Orgânico', 'Posicionamento, conteúdo, audiência e monetização sem mídia paga.', 2);

insert into learning_phases (track_id, sort, name)
select t.id, p.sort, p.name
from learning_tracks t
join (values
  ('direct', 1, 'Fundação operacional'),
  ('direct', 2, 'Mineração de ofertas'),
  ('direct', 3, 'Validação de oportunidades'),
  ('direct', 4, 'Modelagem de ofertas'),
  ('direct', 5, 'Criação de produto'),
  ('direct', 6, 'Construção de páginas e criativos'),
  ('direct', 7, 'Configuração e primeiros testes'),
  ('direct', 8, 'Análise e otimização'),
  ('direct', 9, 'Validação operacional'),
  ('direct', 10, 'Escala'),
  ('direct', 11, 'Expansão e estruturação de equipe'),
  ('organic', 1, 'Fundação e posicionamento'),
  ('organic', 2, 'Pesquisa de mercado'),
  ('organic', 3, 'Definição de nicho e audiência'),
  ('organic', 4, 'Construção de identidade e perfis'),
  ('organic', 5, 'Estratégia de conteúdo'),
  ('organic', 6, 'Produção de conteúdo'),
  ('organic', 7, 'Distribuição e consistência'),
  ('organic', 8, 'Análise de retenção e engajamento'),
  ('organic', 9, 'Monetização'),
  ('organic', 10, 'Otimização e crescimento'),
  ('organic', 11, 'Expansão de canais')
) as p(track, sort, name) on p.track = t.slug;

insert into integration_connections (provider, status) values
  ('university', 'not_configured'),
  ('google_calendar', 'not_configured'),
  ('ai', 'not_configured'),
  ('email', 'not_configured');
