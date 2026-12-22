-- Ajuste manual de chamadas realizadas e bloqueio manual de acesso (prazo/chamadas esgotados).
-- Aditivo: colunas novas com padrão, nada existente muda.
alter table public.approved_mentees add column if not exists calls_adjust integer not null default 0;
alter table public.approved_mentees add column if not exists access_block text;
alter table public.approved_mentees add column if not exists access_block_note text;
-- Desfazer: alter table public.approved_mentees drop column calls_adjust, drop column access_block, drop column access_block_note;
