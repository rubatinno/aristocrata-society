-- ============================================================================
-- 0010 — Cadastro aberto + aprovação pela equipe.
-- Quem se cadastra sozinho responde o diagnóstico e espera um mentor/admin
-- aprovar para usar a área (agendar, rotina, aulas). Contas que já existiam
-- (convidadas pela equipe) seguem aprovadas.
-- ============================================================================
alter table profiles
  add column approval text not null default 'approved' check (approval in ('pending', 'approved', 'rejected')),
  add column phone text check (length(phone) <= 30),
  add column approved_at timestamptz,
  add column approved_by uuid references profiles (id) on delete set null;
create index profiles_pending_idx on profiles (created_at) where approval = 'pending' and deleted_at is null;
