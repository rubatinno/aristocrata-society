-- Cada chamada ao vivo do Society vira uma "chamada em grupo" paga do mentor (public.mentor_discord_calls).
alter table society.live_calls add column if not exists discord_call_id uuid;
