-- Fecha as regras (RLS) de approved_mentees e mentee_links: antes, qualquer pessoa logada (inclusive mentorado)
-- podia ler, criar, alterar e apagar aprovações e links. Agora só mentor/admin (quem tem linha em public.profiles).
-- Também remove a política que deixava qualquer logado criar o próprio perfil de "mentor" (caminho para burlar o resto).
-- O Society e o /api/v1 acessam como dono do banco (ignoram RLS) e não são afetados.
-- Desfazer: scripts/seguranca-aprovados-producao-desfazer.sql

drop policy if exists "Mentores veem a lista de aprovados" on public.approved_mentees;
drop policy if exists "Mentores adicionam aprovados" on public.approved_mentees;
drop policy if exists "Mentores atualizam aprovados" on public.approved_mentees;
drop policy if exists "Mentores removem aprovados" on public.approved_mentees;

create policy "Mentores veem a lista de aprovados" on public.approved_mentees for select
  using (exists (select 1 from public.profiles p where p.id = auth.uid())
         or lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
create policy "Mentores adicionam aprovados" on public.approved_mentees for insert
  with check (exists (select 1 from public.profiles p where p.id = auth.uid()));
create policy "Mentores atualizam aprovados" on public.approved_mentees for update
  using (exists (select 1 from public.profiles p where p.id = auth.uid()))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid()));
create policy "Mentores removem aprovados" on public.approved_mentees for delete
  using (exists (select 1 from public.profiles p where p.id = auth.uid()));

drop policy if exists "Mentores veem os links" on public.mentee_links;
drop policy if exists "Mentores adicionam links" on public.mentee_links;
drop policy if exists "Mentores removem links" on public.mentee_links;

create policy "Mentores veem os links" on public.mentee_links for select
  using (exists (select 1 from public.profiles p where p.id = auth.uid())
         or exists (select 1 from public.approved_mentees a where a.id = mentee_links.mentee_id
                      and lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))));
create policy "Mentores adicionam links" on public.mentee_links for insert
  with check (exists (select 1 from public.profiles p where p.id = auth.uid()));
create policy "Mentores removem links" on public.mentee_links for delete
  using (exists (select 1 from public.profiles p where p.id = auth.uid()));

-- Perfis de mentor nascem pelo gatilho do cadastro e pelo servidor, nunca direto pelo navegador.
drop policy if exists "Mentor cria o próprio perfil" on public.profiles;
