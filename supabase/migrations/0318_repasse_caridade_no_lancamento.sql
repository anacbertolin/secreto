-- 0318 — Caridade também no LANÇAMENTO do repasse (03/12/2026): a Ciclofotocoagulação de hoje foi vendida por R$ 2.000 e
-- imposto + sala + anestesista passam desse valor; o Luciano não conseguia lançar. Com p.caridade = true (caixinha
-- "Caridade — a clínica cobre a diferença" na tela), o médico fica com R$ 0 e centro_cirurgico_total fica negativo
-- (= quanto a clínica cobriu), igual ao ajuste do dia (0317).
do $$
declare d text := pg_get_functiondef('interno.tg_repasse_regras'::regproc);
  antigo text := '      if v_honorarios < 0 then
        raise exception ''Imposto, taxa do cartão e custos (R$ %) passam do valor da cirurgia (R$ %). Confira os valores.'',
          new.imposto_total + new.taxa_interna_total + new.custos_total, new.valor_total;
      end if;
      new.centro_cirurgico_total := round(v_honorarios * new.centro_cirurgico_pct / 100, 2);
      new.medico_total := v_honorarios - new.centro_cirurgico_total;';
begin
  if position(antigo in d) = 0 then raise exception 'tg_repasse_regras mudou; ajuste a 0318.'; end if;
  d := replace(d, antigo, '      if v_honorarios < 0 and coalesce(current_setting(''app.repasse_caridade'', true), '''') <> ''on'' then
        raise exception ''Imposto, taxa do cartão e custos (R$ %) passam do valor da cirurgia (R$ %). Se for caridade, marque "Caridade — a clínica cobre a diferença".'',
          new.imposto_total + new.taxa_interna_total + new.custos_total, new.valor_total;
      end if;
      if v_honorarios < 0 then
        new.centro_cirurgico_total := v_honorarios; new.medico_total := 0; new.caridade := true;
      else
        new.centro_cirurgico_total := round(v_honorarios * new.centro_cirurgico_pct / 100, 2);
        new.medico_total := v_honorarios - new.centro_cirurgico_total;
      end if;');
  execute d;

  d := pg_get_functiondef('public.repasse_lancar(jsonb)'::regprocedure);
  if position('  perform set_config(''app.repasse_custos'', v_total::text, true);' in d) = 0 then raise exception 'repasse_lancar mudou; ajuste a 0318.'; end if;
  d := replace(d, '  perform set_config(''app.repasse_custos'', v_total::text, true);',
    '  perform set_config(''app.repasse_custos'', v_total::text, true);
  perform set_config(''app.repasse_caridade'', case when coalesce((p ->> ''caridade'')::boolean, false) then ''on'' else '''' end, true);');
  d := replace(d, '  perform set_config(''app.repasse_custos'', '''', true);',
    '  perform set_config(''app.repasse_custos'', '''', true);
  perform set_config(''app.repasse_caridade'', '''', true);');
  execute d;
end $$;
