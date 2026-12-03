-- 0319 — "Sala e anestesista serão ajustados no dia da cirurgia" (Dr. Gelson, 03/12/2026).
-- Venda com valor menor que os custos da tabela (ex.: ciclofoto dos 2 olhos por R$ 2.000): o Luciano lança agora com
-- p.ajuste_no_dia = true; o repasse fica "⚠️ ajustar valores no dia" (médico R$ 0 provisório), o ✔ Realizada fica
-- BLOQUEADO até alguém usar "✏️ Ajustar valores" (repasse_ajustar), que refaz a conta e tira a pendência.
alter table public.repasses add column ajuste_pendente boolean not null default false;

-- lançamento: com ajuste_no_dia, entra como a caridade (conta provisória) e marca a pendência
do $$
declare d text := pg_get_functiondef('public.repasse_lancar(jsonb)'::regprocedure);
begin
  if position('case when coalesce((p ->> ''caridade'')::boolean, false) then ''on''' in d) = 0
     or position('  if nullif(p ->> ''venda_id'', '''') is not null then
    perform set_config(''app.venda_lancando'', ''on'', true);' in d) = 0 then
    raise exception 'repasse_lancar mudou; ajuste a 0319.';
  end if;
  d := replace(d, 'case when coalesce((p ->> ''caridade'')::boolean, false) then ''on''',
    'case when coalesce((p ->> ''caridade'')::boolean, false) or coalesce((p ->> ''ajuste_no_dia'')::boolean, false) then ''on''');
  d := replace(d, '  if nullif(p ->> ''venda_id'', '''') is not null then
    perform set_config(''app.venda_lancando'', ''on'', true);',
    '  if coalesce((p ->> ''ajuste_no_dia'')::boolean, false) then
    update public.repasses set ajuste_pendente = true, caridade = false where id = v_id;
  end if;
  if nullif(p ->> ''venda_id'', '''') is not null then
    perform set_config(''app.venda_lancando'', ''on'', true);');
  execute d;

  -- o ajuste do dia tira a pendência
  d := pg_get_functiondef('public.repasse_ajustar(uuid,numeric,jsonb,text,boolean)'::regprocedure);
  if position('caridade = (v_hon < 0), ajustado_em = now()' in d) = 0 then raise exception 'repasse_ajustar mudou; ajuste a 0319.'; end if;
  d := replace(d, 'caridade = (v_hon < 0), ajustado_em = now()', 'caridade = (v_hon < 0), ajustado_em = now(), ajuste_pendente = false');
  execute d;
end $$;

-- ✔ Realizada: bloqueado enquanto faltar o ajuste do dia
create or replace function public.cirurgia_realizada(p_venda uuid, p_repasse uuid, p_realizada boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_data date; v_pend boolean;
begin
  if not interno.pode_cirurgias_dia() then raise exception 'Você não pode marcar cirurgias como realizadas.'; end if;
  if p_venda is not null then
    select v.data_cirurgia, coalesce(r.ajuste_pendente, false) into v_data, v_pend
      from public.orientacao_vendas v left join public.repasses r on r.id = v.repasse_id and r.status <> 'cancelado'
     where v.id = p_venda and v.status <> 'cancelada';
    if not found then raise exception 'Venda não encontrada ou cancelada.'; end if;
  else
    select data_cirurgia, ajuste_pendente into v_data, v_pend from public.repasses where id = p_repasse and status <> 'cancelado';
    if not found then raise exception 'Repasse não encontrado ou cancelado.'; end if;
  end if;
  if p_realizada and v_data is null then raise exception 'Marque primeiro a data da cirurgia.'; end if;
  if p_realizada and v_data > current_date then raise exception 'A cirurgia está marcada para %: só dá para marcar como realizada a partir desse dia.', to_char(v_data, 'DD/MM/YYYY'); end if;
  if p_realizada and v_pend then
    raise exception 'Esta cirurgia ficou com a sala e o anestesista para ajustar no dia. Clique em "✏️ Ajustar valores" antes do ✔ Realizada.';
  end if;
  perform set_config('app.cirurgia_check', 'on', true);
  if p_venda is not null then
    update public.orientacao_vendas
       set realizada_em = case when p_realizada then now() end,
           realizada_por = case when p_realizada then interno.profissional_atual() end
     where id = p_venda;
  else
    update public.repasses
       set realizada_em = case when p_realizada then now() end,
           realizada_por = case when p_realizada then interno.profissional_atual() end
     where id = p_repasse;
  end if;
  perform set_config('app.cirurgia_check', '', true);
end $$;

-- a lista do dia passa a dizer quais estão com ajuste pendente
do $$
declare d text := pg_get_functiondef('public.cirurgias_lista(date,boolean)'::regprocedure);
begin
  if position('realizada_em timestamp with time zone, realizada_por text)' in d) = 0
     or position('v.realizada_em, rp.nome as realizada_por' in d) = 0
     or position('r.forma_pagamento, r.parcelas, r.valor_total, null, r.realizada_em, rp.nome' in d) = 0 then
    raise exception 'cirurgias_lista mudou; ajuste a 0319.';
  end if;
  d := replace(d, 'realizada_em timestamp with time zone, realizada_por text)', 'realizada_em timestamp with time zone, realizada_por text, ajuste_pendente boolean)');
  d := replace(d, 'v.realizada_em, rp.nome as realizada_por', 'v.realizada_em, rp.nome as realizada_por, coalesce(r.ajuste_pendente, false) as ajuste_pendente');
  d := replace(d, 'r.forma_pagamento, r.parcelas, r.valor_total, null, r.realizada_em, rp.nome', 'r.forma_pagamento, r.parcelas, r.valor_total, null, r.realizada_em, rp.nome, r.ajuste_pendente');
  drop function public.cirurgias_lista(date, boolean);
  execute d;
end $$;
revoke execute on function public.cirurgias_lista(date, boolean) from public, anon;
grant execute on function public.cirurgias_lista(date, boolean) to authenticated;
