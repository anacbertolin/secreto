-- =====================================================================
-- 0238 — Resumo fiscal do mês (pedido do Dr. Gelson/dona, 29/11/2026): o sistema calcula os impostos do mês a partir
--        das notas emitidas pelo sistema, para conferir as guias do contador. Não paga nada nem manda nada para o governo.
-- * Parâmetros (alíquotas, presunções) em interno.fiscal_parametros — Claude ajusta quando a lei muda.
-- * Lucro Presumido. A clínica é "Sociedade Simples Limitada" → presunção de SERVIÇO 32% (IRPJ e CSLL); a de 8%/12%
--   (serviços hospitalares) exige sociedade EMPRESÁRIA + normas da ANVISA (Lei 9.249 art. 15 §1º III "a").
--   Venda de lente (mercadoria): IRPJ 8%, CSLL 12%.
-- * LC 224/2025: +10% nas presunções sobre a receita acima de R$ 5 mi/ano (R$ 1,25 mi por trimestre) — há decisões
--   judiciais suspendendo (TRF-3); parâmetro lc224 liga/desliga.
-- * Só entram as notas emitidas PELO SISTEMA (autorizadas, não canceladas), no ambiente escolhido.
-- =====================================================================
create table interno.fiscal_parametros (
  id int primary key default 1 check (id = 1),
  p jsonb not null,
  atualizado_em timestamptz not null default now()
);
alter table interno.fiscal_parametros enable row level security;
insert into interno.fiscal_parametros (p) values (jsonb_build_object(
  'iss', 3, 'pis', 0.65, 'cofins', 3,
  'irpj', 15, 'irpj_adicional', 10, 'irpj_adicional_limite_trimestre', 60000, 'csll', 9,
  'presuncao_irpj_servico', 32, 'presuncao_csll_servico', 32, 'presuncao_irpj_venda', 8, 'presuncao_csll_venda', 12,
  'lc224', true, 'lc224_limite_trimestre', 1250000,
  'icms', 20, 'fcp', 2));

create or replace function interno.brl(v numeric) returns text language sql immutable set search_path = '' as $$
  select translate(to_char(coalesce(v, 0), 'FM999G999G990D00'), ',.', '.,')
$$;
create or replace function interno.pct(t text) returns text language sql immutable set search_path = '' as $$
  select replace(t, '.', ',')
$$;

create or replace function public.fiscal_resumo(p_mes date, p_ambiente text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_p jsonb; v_amb text; v_ini date := date_trunc('month', p_mes)::date; v_fim date; v_qini date := date_trunc('quarter', p_mes)::date;
  v_qfim date; m record; q record; v_ent numeric; v_nent int;
  v_exc numeric; v_base_irpj numeric; v_base_csll numeric; v_irpj numeric; v_csll numeric;
  v_pis_ret numeric; v_cof_ret numeric; v_csll_ret_m numeric;
begin
  if not (interno.tem_funcao('admin', 'faturamento') or interno.pode_alterar_nota()) then
    raise exception 'Só a administração, o faturamento e quem altera notas veem o resumo fiscal.' using errcode = '42501';
  end if;
  select p into v_p from interno.fiscal_parametros where id = 1;
  v_amb := coalesce(p_ambiente, (select ambiente_emissao from interno.focus_config where id = 1));
  v_fim := (v_ini + interval '1 month')::date;
  v_qfim := (v_qini + interval '3 months')::date;

  -- notas do mês (data de emissão no horário de Brasília)
  select coalesce(sum(valor) filter (where tipo = 'nfse'), 0) serv, coalesce(sum(valor) filter (where tipo = 'nfe'), 0) prod,
         count(*) filter (where tipo = 'nfse') n_serv, count(*) filter (where tipo = 'nfe') n_prod,
         coalesce(sum(valor_iss) filter (where tipo = 'nfse'), 0) iss,
         coalesce(sum(valor_irrf), 0) irrf, coalesce(sum(valor_csrf), 0) csrf,
         coalesce(sum(valor) filter (where retem_federais), 0) com_retencao
    into m
    from public.notas_fiscais
   where ambiente = v_amb and status = 'autorizada'
     and (criado_em at time zone 'America/Sao_Paulo')::date >= v_ini and (criado_em at time zone 'America/Sao_Paulo')::date < v_fim;

  select coalesce(sum(valor) filter (where tipo = 'nfse'), 0) serv, coalesce(sum(valor) filter (where tipo = 'nfe'), 0) prod,
         coalesce(sum(valor_irrf), 0) irrf, coalesce(sum(valor_csrf), 0) csrf
    into q
    from public.notas_fiscais
   where ambiente = v_amb and status = 'autorizada'
     and (criado_em at time zone 'America/Sao_Paulo')::date >= v_qini and (criado_em at time zone 'America/Sao_Paulo')::date < v_qfim;

  -- ICMS destacado nas notas de compra do mês (crédito só da parte REVENDIDA com NF-e — material usado em cirurgia não dá crédito)
  select coalesce(sum(nullif((regexp_match(xml, '<ICMSTot>.*?<vICMS>([0-9.]+)</vICMS>'))[1], '')::numeric), 0), count(*)
    into v_ent, v_nent
    from public.notas_entrada
   where emitida_em >= v_ini and emitida_em < v_fim and coalesce(autorizada, true);

  -- retenções (CSRF 4,65% = PIS 0,65 + COFINS 3 + CSLL 1)
  v_pis_ret := round(m.csrf * 0.65 / 4.65, 2); v_cof_ret := round(m.csrf * 3 / 4.65, 2); v_csll_ret_m := round(m.csrf * 1 / 4.65, 2);

  -- IRPJ/CSLL do trimestre (até agora)
  v_base_irpj := q.serv * (v_p->>'presuncao_irpj_servico')::numeric / 100 + q.prod * (v_p->>'presuncao_irpj_venda')::numeric / 100;
  v_base_csll := q.serv * (v_p->>'presuncao_csll_servico')::numeric / 100 + q.prod * (v_p->>'presuncao_csll_venda')::numeric / 100;
  v_exc := 0;
  if (v_p->>'lc224')::boolean and (q.serv + q.prod) > (v_p->>'lc224_limite_trimestre')::numeric then
    v_exc := (q.serv + q.prod) - (v_p->>'lc224_limite_trimestre')::numeric;
    -- +10% das presunções sobre a parte que passou do limite (proporcional entre serviço e venda)
    v_base_irpj := v_base_irpj + v_exc * 0.10 * v_base_irpj / (q.serv + q.prod);
    v_base_csll := v_base_csll + v_exc * 0.10 * v_base_csll / (q.serv + q.prod);
  end if;
  v_irpj := v_base_irpj * (v_p->>'irpj')::numeric / 100
          + greatest(0, v_base_irpj - (v_p->>'irpj_adicional_limite_trimestre')::numeric) * (v_p->>'irpj_adicional')::numeric / 100;
  v_csll := v_base_csll * (v_p->>'csll')::numeric / 100;

  return jsonb_build_object(
    'mes', v_ini, 'ambiente', v_amb, 'trimestre_inicio', v_qini,
    'receita', jsonb_build_object('servicos', m.serv, 'produtos', m.prod, 'total', m.serv + m.prod,
                                  'notas_servico', m.n_serv, 'notas_produto', m.n_prod, 'com_retencao', m.com_retencao),
    'impostos', jsonb_build_array(
      jsonb_build_object('imposto', 'ISS (prefeitura de Nova Iguaçu)', 'valor', round(m.iss, 2),
        'como', 'ISS ' || interno.pct(v_p->>'iss') || '% sobre as notas de serviço (não retido)', 'vence', 'conferir a data na guia da prefeitura'),
      jsonb_build_object('imposto', 'PIS (DARF 8109)', 'valor', round(greatest(0, (m.serv + m.prod) * (v_p->>'pis')::numeric / 100 - v_pis_ret), 2),
        'como', interno.pct(v_p->>'pis') || '% sobre a receita do mês, menos o PIS retido pelos convênios (' || interno.brl(v_pis_ret) || ')', 'vence', 'dia 25 do mês seguinte (antecipa se não for dia útil)'),
      jsonb_build_object('imposto', 'COFINS (DARF 2172)', 'valor', round(greatest(0, (m.serv + m.prod) * (v_p->>'cofins')::numeric / 100 - v_cof_ret), 2),
        'como', interno.pct(v_p->>'cofins') || '% sobre a receita do mês, menos a COFINS retida pelos convênios (' || interno.brl(v_cof_ret) || ')', 'vence', 'dia 25 do mês seguinte (antecipa se não for dia útil)'),
      jsonb_build_object('imposto', 'ICMS da lente (Fazenda RJ)', 'valor', round(m.prod * (v_p->>'icms')::numeric / 100, 2),
        'como', interno.pct(v_p->>'icms') || '% sobre as notas de lente; pode descontar o ICMS da nota de COMPRA das lentes revendidas', 'vence', 'conferir a data na guia (Fazenda RJ)'),
      jsonb_build_object('imposto', 'FECP (fundo de pobreza, RJ)', 'valor', round(m.prod * (v_p->>'fcp')::numeric / 100, 2),
        'como', interno.pct(v_p->>'fcp') || '% sobre as notas de lente (guia separada do ICMS)', 'vence', 'junto com o ICMS'),
      jsonb_build_object('imposto', 'IRPJ do trimestre (DARF 2089)', 'valor', round(greatest(0, v_irpj - q.irrf), 2), 'trimestral', true,
        'como', 'Lucro presumido: ' || (v_p->>'presuncao_irpj_servico') || '% dos serviços + ' || (v_p->>'presuncao_irpj_venda') || '% das lentes = base ' || interno.brl(round(v_base_irpj, 2))
          || '; 15% + adicional de 10% acima de R$ 60 mil; menos IR retido (' || interno.brl(q.irrf) || '). Soma do trimestre até agora.',
        'vence', 'último dia útil do mês seguinte ao fim do trimestre (pode dividir em 3 cotas)'),
      jsonb_build_object('imposto', 'CSLL do trimestre (DARF 2372)', 'valor', round(greatest(0, v_csll - round(q.csrf / 4.65, 2)), 2), 'trimestral', true,
        'como', 'Lucro presumido: ' || (v_p->>'presuncao_csll_servico') || '% dos serviços + ' || (v_p->>'presuncao_csll_venda') || '% das lentes = base ' || interno.brl(round(v_base_csll, 2))
          || '; 9%; menos a CSLL retida pelos convênios. Soma do trimestre até agora.',
        'vence', 'último dia útil do mês seguinte ao fim do trimestre (pode dividir em 3 cotas)')
    ),
    'retencoes', jsonb_build_object('irrf', m.irrf, 'pis', v_pis_ret, 'cofins', v_cof_ret, 'csll', v_csll_ret_m),
    'icms_compras', jsonb_build_object('valor', v_ent, 'notas', v_nent),
    'trimestre', jsonb_build_object('servicos', q.serv, 'produtos', q.prod, 'acima_limite_lc224', v_exc),
    'avisos', to_jsonb(array_remove(array[
      'Só entram as notas emitidas pelo sistema. Notas feitas fora (portal da prefeitura, Invistto) não aparecem aqui.',
      case when v_exc > 0 then 'O faturamento do trimestre passou de R$ 1,25 milhão: aplicada a regra nova da LC 224/2025 (+10% na presunção sobre o excedente). Há decisões na Justiça suspendendo essa regra — confirme com o contador se a clínica tem ação.' end,
      case when v_amb = 'homologacao' then 'MODO DE TESTE: estes números vêm das notas de teste, não valem.' end,
      'IBS/CBS (reforma): em 2026 aparecem nas notas só para teste; não se paga guia.'
    ], null))
  );
end $$;
revoke execute on function public.fiscal_resumo(date, text) from public, anon;
grant execute on function public.fiscal_resumo(date, text) to authenticated;
