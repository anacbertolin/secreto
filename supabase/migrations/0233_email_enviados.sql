-- 0233 — E-mail: caixa "Enviados" separada da Entrada (pedido da dona, 29/11/2026).
-- A tela passou a mostrar na Entrada só conversas que receberam e-mail; o que a clínica começou e ainda não teve
-- resposta fica em "📤 Enviados". Conversa nova nasce como LIDA (só um e-mail recebido a marca como não lida),
-- para que e-mail enviado não conte como "não lido" no menu.
alter table public.email_conversas alter column nao_lida set default false;
update public.email_conversas set nao_lida = false where ultima_recebida_em is null;
