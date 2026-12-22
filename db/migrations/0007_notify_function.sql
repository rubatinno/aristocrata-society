-- ============================================================================
-- 0007 — Aviso idempotente entre pessoas.
-- `insert ... on conflict do nothing` sob RLS exige que quem grava consiga LER
-- a linha (política de select), e o mentorado não lê as notificações do mentor:
-- o "preciso de ajuda" falhava inteiro. A função confere a mesma regra da
-- política de insert e grava como dona da tabela.
-- ============================================================================
create or replace function app.notify(p_user uuid, p_category text, p_title text, p_body text, p_link text, p_dedupe text)
returns void language plpgsql security definer set search_path = society, app, public as $$
begin
  if not (
    p_user = app.uid()
    or app.is_staff_for(p_user)
    or exists (select 1 from mentor_assignments m where m.mentor_id = p_user and m.student_id = app.uid() and m.active)
  ) then
    raise exception 'notify: sem permissão para avisar este usuário' using errcode = '42501';
  end if;
  insert into notifications (user_id, category, title, body, link, dedupe_key)
  values (p_user, p_category, p_title, p_body, p_link, p_dedupe)
  on conflict (dedupe_key) do nothing;
end $$;
revoke all on function app.notify(uuid, text, text, text, text, text) from public;
grant execute on function app.notify(uuid, text, text, text, text, text) to app_user;
