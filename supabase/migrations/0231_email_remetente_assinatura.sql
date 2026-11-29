-- 0231 — E-mail: nome da clínica no remetente e assinatura padrão (pedido da dona, 29/11/2026)
--  * email_caixas.remetente = nome que QUEM RECEBE vê (ex.: "Consumed Clínica de Olhos – Financeiro").
--    Na tela do sistema a caixa continua com o nome curto (email_caixas.nome).
--  * Assinatura padrão em cada caixa: setor, clínica, telefone e endereço (dados de app/src/lib/marca.ts).
--    Quando a clínica mudar de nome (Hospital de Olhos da Baixada), trocar aqui ou em Cadastros → E-mail da clínica.
alter table public.email_caixas add column remetente text;
comment on column public.email_caixas.remetente is 'Nome que aparece para quem recebe o e-mail (vazio = usa o nome da caixa).';

update public.email_caixas
   set remetente = 'Consumed Clínica de Olhos – ' || nome,
       assinatura = nome || E'\nConsumed Clínica de Olhos\n(21) 2667-0532\nRua Coronel Bernardino de Melo, 1679 – Centro – Nova Iguaçu/RJ'
 where tipo = 'setor';
