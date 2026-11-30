-- 0250 — E-mail adm@: assinatura com "Ana Carolina Moura Brasil" e nome do remetente "Administração – Consumed Clínica de Olhos"
-- (pedido da Ana Carolina, 30/11/2026; igual ao nome já trocado no Gmail). As outras caixas não mudam.
update public.email_caixas
   set assinatura = regexp_replace(assinatura, '^Ana Carolina\n', E'Ana Carolina Moura Brasil\n'),
       remetente = 'Administração – Consumed Clínica de Olhos'
 where endereco = 'adm@cmdolhos.com.br';
