-- Volta às regras antigas (permissivas). Só para emergência.
drop policy if exists "Mentores veem a lista de aprovados" on public.approved_mentees;
drop policy if exists "Mentores adicionam aprovados" on public.approved_mentees;
drop policy if exists "Mentores atualizam aprovados" on public.approved_mentees;
drop policy if exists "Mentores removem aprovados" on public.approved_mentees;
create policy "Mentores veem a lista de aprovados" on public.approved_mentees for select using (auth.uid() is not null);
create policy "Mentores adicionam aprovados" on public.approved_mentees for insert with check (auth.uid() is not null);
create policy "Mentores atualizam aprovados" on public.approved_mentees for update using (auth.uid() is not null);
create policy "Mentores removem aprovados" on public.approved_mentees for delete using (auth.uid() is not null);
drop policy if exists "Mentores veem os links" on public.mentee_links;
drop policy if exists "Mentores adicionam links" on public.mentee_links;
drop policy if exists "Mentores removem links" on public.mentee_links;
create policy "Mentores veem os links" on public.mentee_links for select using (auth.uid() is not null);
create policy "Mentores adicionam links" on public.mentee_links for insert with check (auth.uid() is not null);
create policy "Mentores removem links" on public.mentee_links for delete using (auth.uid() is not null);
drop policy if exists "Mentor cria o próprio perfil" on public.profiles;
create policy "Mentor cria o próprio perfil" on public.profiles for insert with check (auth.uid() = id);
