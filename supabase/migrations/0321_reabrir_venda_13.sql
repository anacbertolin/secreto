-- 0321 — Volta para conferência a venda nº 13 (Ciclofotocoagulação, R$ 2.000, PIX, Dr. Max, cirurgia 10/12), cancelada junto com o
-- repasse nº 43 ("erro") pelo Luciano em 03/12. Pedido do Dr. Gelson: "queria que ele voltasse para conferir de novo".
-- A trava da venda não deixa reabrir venda cancelada; ela é desligada só durante esta correção. O repasse nº 43 continua cancelado
-- (histórico); a venda volta a "Com o Luciano (conferência)" para ele lançar de novo (com "ajuste no dia", 0319).
do $$
begin
  if not exists (select 1 from public.orientacao_vendas where numero = 13 and status = 'cancelada' and procedimento = 'Ciclofotocoagulação') then
    raise exception 'A venda nº 13 não está como esperado; revise.';
  end if;
  alter table public.orientacao_vendas disable trigger regras;
  update public.orientacao_vendas set status = 'aguardando', motivo = null, repasse_id = null, conferido_por = null, conferido_em = null
   where numero = 13;
  alter table public.orientacao_vendas enable trigger regras;
end $$;
