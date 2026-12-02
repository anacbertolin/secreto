-- 0294 — E-mail com formatação (pedido da dona, 02/12/2026): o rascunho guarda também a versão formatada
-- (negrito, cores, tamanho da letra…) feita no editor novo. A coluna `texto` continua com a versão sem formatação.
alter table public.email_rascunhos add column if not exists html text;
comment on column public.email_rascunhos.html is 'Mensagem com formatação (editor do sistema, 0294); texto = a mesma sem formatação.';
