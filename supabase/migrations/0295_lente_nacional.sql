-- 0295 — Lente nacional (pedido da dona / Alessandra, 02/12/2026): R$ 700, usada em alguns casos.
-- Entra no catálogo como lente simples (NÃO premium), com a mesma regra das outras na venda ao paciente e no repasse
-- (valor − imposto − taxa do cartão − custo da lente → 20% clínica / 80% médico). Custo de compra: preencher em
-- Repasse → aba Lentes quando a dona informar.
insert into public.lentes_catalogo (codigo, descricao, fabricante, tipo_optico, torica, pre_carregada, custo_compra, preco_venda, observacoes, ativo)
values ('NACIONAL-MONO', 'Lente intraocular nacional (monofocal)', 'Nacional', 'monofocal', false, false, null, 700.00,
        'Incluída em 02/12/2026 a pedido da dona (Alessandra notou a falta). Custo de compra a informar.', true)
on conflict do nothing;

-- "premium" = tudo que não é lente simples (Rayner, Hoya e agora a Nacional)
create or replace function public.orientacao_lentes()
returns table(id uuid, descricao text, fabricante text, premium boolean, preco_venda numeric)
language sql stable security definer set search_path = '' as $$
  select l.id, l.descricao, l.fabricante, l.fabricante not in ('Rayner', 'Hoya', 'Nacional'), l.preco_venda
  from public.lentes_catalogo l
  where l.ativo and l.preco_venda is not null
    and (interno.atende_orientacao() or interno.tem_funcao('faturamento', 'admin'))
  order by l.preco_venda, l.descricao
$$;
