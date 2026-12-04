-- Formas de pagamento "Transferência / TED" e "Depósito bancário" na venda da Orientação e no repasse
-- (pedido do Dr. Gelson, 04/12/2026 — a Alessandra não tinha como lançar venda paga por TED/depósito).
-- Tratadas como o PIX: dinheiro já na conta da clínica, sem taxa de cartão, recebido na data do pagamento.

alter table public.orientacao_vendas drop constraint orientacao_vendas_forma_pagamento_check;
alter table public.orientacao_vendas add constraint orientacao_vendas_forma_pagamento_check
  check (forma_pagamento = any (array['dinheiro', 'pix', 'transferencia', 'deposito', 'debito', 'credito', 'misto']));
alter table public.repasses drop constraint repasses_forma_pagamento_check;
alter table public.repasses add constraint repasses_forma_pagamento_check
  check (forma_pagamento = any (array['dinheiro', 'pix', 'transferencia', 'deposito', 'debito', 'credito', 'misto']));

do $$
declare d text; a text;
begin
  -- pagamento em mais de uma forma
  d := pg_get_functiondef('interno.pagamentos_validar(jsonb)'::regprocedure);
  a := 'not in (''dinheiro'', ''pix'', ''debito'', ''credito'')';
  if position(a in d) = 0 then raise exception 'pagamentos_validar: trecho não encontrado'; end if;
  execute replace(d, a, 'not in (''dinheiro'', ''pix'', ''transferencia'', ''deposito'', ''debito'', ''credito'')');

  -- à vista = recebido na hora (como PIX)
  d := pg_get_functiondef('interno.tg_repasse_parcelas_criar()'::regprocedure);
  a := 'new.forma_pagamento in (''dinheiro'', ''pix'')';
  if position(a in d) = 0 then raise exception 'tg_repasse_parcelas_criar: trecho não encontrado'; end if;
  execute replace(d, a, 'new.forma_pagamento in (''dinheiro'', ''pix'', ''transferencia'', ''deposito'')');

  d := pg_get_functiondef('public.repasse_ajustar(uuid,numeric,jsonb,text,boolean)'::regprocedure);
  a := 'r.forma_pagamento in (''dinheiro'', ''pix'')';
  if position(a in d) = 0 then raise exception 'repasse_ajustar: trecho não encontrado'; end if;
  execute replace(d, a, 'r.forma_pagamento in (''dinheiro'', ''pix'', ''transferencia'', ''deposito'')');
end $$;
