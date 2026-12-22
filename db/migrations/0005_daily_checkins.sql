-- ============================================================================
-- 0005 — Check-in e check-out diário (sem penalidade automática).
-- ============================================================================
create table daily_checkins (
  student_id        uuid not null references profiles (id) on delete cascade,
  day               date not null,
  available_minutes integer check (available_minutes between 0 and 720),
  priority          text check (length(priority) <= 300),
  blocker           text check (length(blocker) <= 600),
  energy            smallint check (energy between 1 and 5),
  created_at        timestamptz not null default now(),
  primary key (student_id, day)
);

create table daily_checkouts (
  student_id      uuid not null references profiles (id) on delete cascade,
  day             date not null,
  executed        text check (length(executed) <= 1500),
  difficulties    text check (length(difficulties) <= 1500),
  worked_minutes  integer check (worked_minutes between 0 and 1440),
  blocked_task    text check (length(blocked_task) <= 600),
  needs_help      boolean not null default false,
  created_at      timestamptz not null default now(),
  primary key (student_id, day)
);

alter table daily_checkins enable row level security;
alter table daily_checkouts enable row level security;
create policy daily_checkins_rw on daily_checkins for all
  using (app.can_access_student(student_id)) with check (student_id = app.uid());
create policy daily_checkouts_rw on daily_checkouts for all
  using (app.can_access_student(student_id)) with check (student_id = app.uid());
grant select, insert, update on daily_checkins, daily_checkouts to app_user;
