-- 0011 — Colunas de aprovação/telefone legíveis pelo app (só escrita pelo sistema).
grant select (approval, phone, approved_at, approved_by) on profiles to app_user;
