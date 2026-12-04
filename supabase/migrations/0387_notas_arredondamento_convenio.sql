-- Impostos retidos do jeito de cada convênio (pedido do Dr. Gelson, 04/12/2026).
-- A GEAP ARREDONDA os centavos (IR 14,049 → 14,05); a CEDAE e o portal nacional CORTAM (34,645 → 34,64).
-- Cada convênio guarda a sua regra em notas_tomadores.arredondamento. Além disso, quem altera notas (Soraline, Luciano,
-- administração) pode ajustar cada imposto ao demonstrativo do convênio — no máximo 1 centavo de diferença da conta.

alter table public.notas_tomadores
  add column if not exists arredondamento text not null default 'cortar' check (arredondamento in ('cortar', 'arredondar'));
comment on column public.notas_tomadores.arredondamento is 'Como o convênio calcula os impostos retidos: cortar (trunca centavos) ou arredondar.';

alter table public.notas_fiscais
  add column if not exists valor_pis_retido numeric(12,2),
  add column if not exists valor_cofins_retido numeric(12,2),
  add column if not exists valor_csll_retido numeric(12,2),
  add column if not exists impostos_ajustados boolean not null default false;
comment on column public.notas_fiscais.impostos_ajustados is 'Algum imposto retido foi ajustado à mão ao demonstrativo do convênio (até 1 centavo).';

-- GEAP (nota nº 1909 de 06/11/2026, conferida em 04/12): retém e arredonda
insert into public.notas_tomadores (documento, nome, retem_federais, arredondamento, email, telefone, endereco)
values ('03658432002126', 'GEAP AUTOGESTAO EM SAUDE', true, 'arredondar', 'notafiscal.rj@geap.com.br', '2121036161',
  jsonb_build_object('cep', '20210030', 'logradouro', 'AV PRESIDENTE VARGAS', 'numero', '2555', 'complemento', 'SALA 1001 SALA 1002',
                     'bairro', 'CIDADE NOVA', 'cidade', 'Rio de Janeiro', 'uf', 'RJ', 'ibge', '3304557'))
on conflict (documento) do update set retem_federais = true, arredondamento = 'arredondar', atualizado_em = now();

create or replace function interno.nota_imposto(p_valor numeric, p_pct numeric, p_regra text)
returns numeric language sql immutable set search_path to ''
as $$ select case when p_regra = 'arredondar' then round(p_valor * p_pct / 100, 2) else trunc(p_valor * p_pct / 100, 2) end $$;

-- valor informado pelo demonstrativo: aceita até 1 centavo de diferença da conta
create or replace function interno.nota_imposto_informado(p_inf text, p_calc numeric, p_nome text)
returns numeric language plpgsql immutable set search_path to ''
as $$
declare v numeric;
begin
  if coalesce(trim(p_inf), '') = '' then return p_calc; end if;
  v := round(p_inf::numeric, 2);
  if abs(v - p_calc) > 0.01 then
    raise exception 'O % informado (R$ %) está muito diferente da conta (R$ %). Confira o demonstrativo do convênio e o valor da nota.',
      p_nome, to_char(v, 'FM999G999G990D00'), to_char(p_calc, 'FM999G999G990D00');
  end if;
  return v;
end $$;

do $$
declare d text := pg_get_functiondef('public.nota_criar(jsonb)'::regprocedure); a text;
begin
  a := 'v_tipo text := coalesce(p->>''tipo'', ''nfse''); v_itens jsonb;';
  if position(a in d) = 0 then raise exception 'nota_criar: trecho 1'; end if;
  d := replace(d, a, a || E'\n  v_regra text; v_irrf numeric := 0; v_pis numeric := 0; v_cof numeric := 0; v_csl numeric := 0; v_ajust boolean := false;'
    || E'\n  c_irrf numeric; c_pis numeric; c_cof numeric; c_csl numeric;');

  a := '  -- data do atendimento (competência), 0385';
  if position(a in d) = 0 then raise exception 'nota_criar: trecho 2'; end if;
  d := replace(d, a, $x$  -- impostos retidos pela regra do convênio + ajuste ao demonstrativo (0387)
  if v_ret then
    select arredondamento into v_regra from public.notas_tomadores where documento = v_doc;
    v_regra := coalesce(v_regra, 'cortar');
    c_irrf := interno.nota_imposto(v_valor, 1.5, v_regra); c_pis := interno.nota_imposto(v_valor, 0.65, v_regra);
    c_cof := interno.nota_imposto(v_valor, 3, v_regra);    c_csl := interno.nota_imposto(v_valor, 1, v_regra);
    v_irrf := interno.nota_imposto_informado(p->'retencoes'->>'irrf', c_irrf, 'IR');
    v_pis := interno.nota_imposto_informado(p->'retencoes'->>'pis', c_pis, 'PIS');
    v_cof := interno.nota_imposto_informado(p->'retencoes'->>'cofins', c_cof, 'COFINS');
    v_csl := interno.nota_imposto_informado(p->'retencoes'->>'csll', c_csl, 'CSLL');
    v_ajust := (v_irrf, v_pis, v_cof, v_csl) is distinct from (c_irrf, c_pis, c_cof, c_csl);
    if v_ajust and not (interno.pode_alterar_nota() or interno.tem_funcao('admin')) then
      raise exception 'Só a Soraline, o Luciano ou a administração podem ajustar os impostos ao demonstrativo do convênio.';
    end if;
  end if;

$x$ || a);

  a := 'itens, valor_icms, data_competencia, competencia_motivo)';
  if position(a in d) = 0 then raise exception 'nota_criar: trecho 3'; end if;
  d := replace(d, a, 'itens, valor_icms, data_competencia, competencia_motivo, valor_pis_retido, valor_cofins_retido, valor_csll_retido, impostos_ajustados)');

  a := 'case when v_ret then trunc(v_valor * 0.015, 2) else 0 end, case when v_ret then trunc(v_valor * 0.0065, 2) + trunc(v_valor * 0.03, 2) + trunc(v_valor * 0.01, 2) else 0 end,';
  if position(a in d) = 0 then raise exception 'nota_criar: trecho 4'; end if;
  d := replace(d, a, 'v_irrf, v_pis + v_cof + v_csl,');

  a := E'v_comp, v_mot_comp);\n  return v_id;';
  if position(a in d) = 0 then raise exception 'nota_criar: trecho 5'; end if;
  d := replace(d, a, E'v_comp, v_mot_comp, case when v_ret then v_pis end, case when v_ret then v_cof end, case when v_ret then v_csl end, v_ajust);\n  return v_id;');
  execute d;
end $$;

-- substituição: mantém os impostos da nota original quando o valor e a retenção não mudam
do $$
declare d text := pg_get_functiondef('public.nota_substituir(uuid,jsonb)'::regprocedure); a text;
begin
  a := E'\n    ''data_competencia'',';
  if position(a in d) = 0 then raise exception 'nota_substituir: trecho'; end if;
  d := replace(d, a, E'\n    ''retencoes'', case when coalesce(nullif(p->>''valor'', '''')::numeric, o.valor) = o.valor and o.valor_pis_retido is not null'
    || E'\n      then jsonb_build_object(''irrf'', o.valor_irrf, ''pis'', o.valor_pis_retido, ''cofins'', o.valor_cofins_retido, ''csll'', o.valor_csll_retido) end,'
    || a);
  execute d;
end $$;
