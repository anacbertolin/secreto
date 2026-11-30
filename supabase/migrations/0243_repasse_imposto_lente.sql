-- 0243 — Imposto do repasse na VENDA DE LENTE separada = 28% (decisão da dona/Dr. Gelson, 30/11/2026).
-- Lente vendida avulsa sai com NF-e de produto: ICMS 20% + FECP 2% + PIS/COFINS 3,65% + IRPJ/CSLL ≈ 28,7%, menos o crédito
-- do ICMS da compra ≈ 28%. Cirurgia particular (mesmo com lente premium no pacote) continua com o imposto geral (15%).
-- Só para vendas NOVAS: vendas da Orientação registradas a partir de imposto_lente_desde (as antigas mantêm 15%).
alter table public.repasse_config
  add column imposto_lente_pct numeric(5,2) not null default 28 check (imposto_lente_pct between 0 and 100),
  add column imposto_lente_desde timestamptz not null default now();
alter table public.repasses add column lente_avulsa boolean not null default false;
comment on column public.repasses.lente_avulsa is 'Venda de lente separada (NF-e de produto): imposto = repasse_config.imposto_lente_pct (0243).';

create or replace function public.repasse_lancar(p jsonb)
 returns uuid language plpgsql security definer set search_path to ''
as $function$
declare
  v_id uuid; v_custo jsonb; v_total numeric := 0; v_tipo text; v_valor numeric; v_ordem int := 0;
  v_regra text := coalesce(nullif(p ->> 'regra', ''), 'geral'); v_lente boolean := false;
begin
  if not interno.tem_funcao('faturamento', 'admin') then
    raise exception 'Você não tem permissão para lançar repasses.';
  end if;
  if v_regra not in ('geral', 'direto', 'cobranca') then
    raise exception 'Tipo de lançamento inválido.';
  end if;
  -- venda de lente separada (0243): vinda da Orientação → tipo 'lente' registrada a partir da data da regra; lançamento manual → marcado na tela
  if nullif(p ->> 'venda_id', '') is not null then
    select v.tipo = 'lente' and v.criado_em >= c.imposto_lente_desde into v_lente
      from public.orientacao_vendas v, public.repasse_config c where v.id = (p ->> 'venda_id')::uuid limit 1;
  else
    v_lente := coalesce((p ->> 'lente_avulsa')::boolean, false);
  end if;
  v_lente := coalesce(v_lente, false) and v_regra = 'geral';
  for v_custo in select * from jsonb_array_elements(coalesce(p -> 'custos', '[]'::jsonb)) loop
    v_tipo := v_custo ->> 'tipo';
    v_valor := (v_custo ->> 'valor')::numeric;
    if v_tipo is null or v_tipo not in ('sala', 'instrumentacao', 'auxiliar', 'anestesista', 'insumo', 'outro') then
      raise exception 'Tipo de custo inválido.';
    end if;
    if v_valor is null or v_valor < 0 then
      raise exception 'Valor de custo inválido.';
    end if;
    if coalesce(trim(v_custo ->> 'descricao'), '') = '' then
      raise exception 'Descreva cada custo.';
    end if;
    v_total := v_total + round(v_valor, 2);
  end loop;
  if v_regra = 'cobranca' and v_total <= 0 then
    raise exception 'Na cobrança ao médico, informe o que ele deve (taxa de sala, lente…).';
  end if;
  perform set_config('app.repasse_custos', v_total::text, true);
  insert into public.repasses (conta_id, paciente_id, profissional_id, procedimento_id, procedimento, data_cirurgia,
                               data_pagamento, valor_total, forma_pagamento, parcelas, observacoes, regra, pagamentos, lente_avulsa)
  values (nullif(p ->> 'conta_id', '')::uuid, nullif(p ->> 'paciente_id', '')::uuid, (p ->> 'profissional_id')::uuid,
          nullif(p ->> 'procedimento_id', '')::uuid, p ->> 'procedimento', nullif(p ->> 'data_cirurgia', '')::date,
          coalesce((p ->> 'data_pagamento')::date, current_date),
          case when v_regra = 'cobranca' then v_total else (p ->> 'valor_total')::numeric end,
          case when v_regra = 'cobranca' then 'pix' else p ->> 'forma_pagamento' end,
          case when v_regra = 'cobranca' then 1 else coalesce((p ->> 'parcelas')::int, 1) end,
          nullif(trim(p ->> 'observacoes'), ''), v_regra,
          case when v_regra <> 'cobranca' and p ->> 'forma_pagamento' = 'misto' then p -> 'pagamentos' end, v_lente)
  returning id into v_id;
  perform set_config('app.repasse_custos', '', true);
  for v_custo in select * from jsonb_array_elements(coalesce(p -> 'custos', '[]'::jsonb)) loop
    v_ordem := v_ordem + 1;
    v_tipo := v_custo ->> 'tipo';
    insert into public.repasse_custos (repasse_id, tipo, descricao, valor, favorecido_profissional_id, favorecido_nome, ordem)
    values (v_id, v_tipo, trim(v_custo ->> 'descricao'), round((v_custo ->> 'valor')::numeric, 2),
            case when v_tipo in ('sala', 'insumo') or v_regra = 'cobranca' then null else nullif(v_custo ->> 'favorecido_profissional_id', '')::uuid end,
            case when v_tipo in ('sala', 'insumo') or v_regra = 'cobranca' then null else nullif(trim(v_custo ->> 'favorecido_nome'), '') end,
            v_ordem);
  end loop;
  if nullif(p ->> 'venda_id', '') is not null then
    perform set_config('app.venda_lancando', 'on', true);
    update public.orientacao_vendas set status = 'lancada', repasse_id = v_id, conferido_por = interno.profissional_atual(), conferido_em = now()
    where id = (p ->> 'venda_id')::uuid and status = 'aguardando';
    if not found then
      raise exception 'Esta venda da Orientação Cirúrgica não está aguardando conferência (já lançada, devolvida ou cancelada).';
    end if;
    perform set_config('app.venda_lancando', '', true);
  end if;
  return v_id;
end $function$;

-- gatilho do repasse: venda de lente separada usa imposto_lente_pct (troca só esta linha da função de 0060/0187)
do $$
declare d text := pg_get_functiondef('interno.tg_repasse_regras'::regproc);
begin
  if position('new.imposto_pct := v_cfg.imposto_pct;' in d) = 0 then
    raise exception 'tg_repasse_regras mudou; ajuste a migração 0243.';
  end if;
  d := replace(d, 'new.imposto_pct := v_cfg.imposto_pct;',
    'new.imposto_pct := case when new.lente_avulsa then v_cfg.imposto_lente_pct else v_cfg.imposto_pct end;');
  execute d;
end $$;
