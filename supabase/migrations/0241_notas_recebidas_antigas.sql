-- 0241 — Notas de fornecedor "antigas" (decisão da dona/Dr. Gelson, 30/11/2026): a Receita só aceita a ciência da operação
-- até 10 dias depois da emissão (rejeição 596). Notas que chegaram ao sistema já com mais de 10 dias nunca terão o arquivo
-- completo pela Receita: ficam como 'antiga' (fora da lista de espera). Se precisar de alguma, importar o XML do fornecedor.
alter table public.notas_recebidas drop constraint notas_recebidas_situacao_check;
alter table public.notas_recebidas add constraint notas_recebidas_situacao_check
  check (situacao in ('aguardando_xml', 'conferir', 'importada', 'cancelada', 'erro', 'antiga'));
update public.notas_recebidas
   set situacao = 'antiga',
       motivo = 'Nota antiga: a Receita só libera o arquivo até 10 dias depois da emissão. Se precisar dela no estoque, importe o XML enviado pelo fornecedor.'
 where situacao = 'aguardando_xml' and emitida_em < recebida_em - interval '10 days';
