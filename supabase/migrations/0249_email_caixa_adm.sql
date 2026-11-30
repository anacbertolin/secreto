-- 0249 — E-mail: caixa adm@cmdolhos.com.br da Ana Carolina (diretoria), pedido dela em 30/11/2026.
-- Apelido grátis da conta clinica@ (como os setores). Só a administração vê (sem funções e sem acesso extra);
-- o diretoria@ continua sendo só a conta de administração do Google.
insert into public.email_caixas (endereco, nome, descricao, tipo, profissional_id, remetente, assinatura, ordem)
select 'adm@cmdolhos.com.br', 'ADM (Ana Carolina)', 'Caixa da diretoria — só a Ana Carolina', 'setor',
       (select id from public.profissionais where funcao = 'admin' and ativo order by criado_em limit 1),
       'Ana Carolina – Consumed Clínica de Olhos',
       E'Ana Carolina\nDiretoria\nConsumed Clínica de Olhos\nRua Coronel Bernardino de Melo, 1679\nCentro – Nova Iguaçu\n(21) 2667-0532\n(21) 97294-4307 (WhatsApp)\nwww.consumedolhos.com.br',
       5
on conflict (endereco) do nothing;
