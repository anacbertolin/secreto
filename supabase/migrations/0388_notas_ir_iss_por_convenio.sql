-- Caixa Econômica Federal (pedido do Dr. Gelson, 04/12/2026; nota nº 2124 de 17/11/2026 conferida):
-- retém IR de 4,8% (empresa pública federal, IN RFB 1.234/2012, código 6190: 9,45% no total), retém o ISS (3%) e arredonda.
-- Cada convênio passa a guardar o % do IR retido e se retém o ISS. O ISS retido pelo tomador sai da guia de ISS da clínica.

alter table public.notas_tomadores
  add column if not exists ir_pct numeric(5,2) not null default 1.5,
  add column if not exists retem_iss boolean not null default false;
comment on column public.notas_tomadores.ir_pct is 'Percentual do IR retido (1,5% normal; 4,8% órgãos/empresas públicas federais, ex.: Caixa).';
comment on column public.notas_tomadores.retem_iss is 'O tomador retém e paga o ISS à prefeitura (a clínica não paga esse ISS na guia).';

alter table public.notas_fiscais
  add column if not exists iss_retido boolean not null default false,
  add column if not exists ir_pct numeric(5,2);

insert into public.notas_tomadores (documento, nome, retem_federais, arredondamento, ir_pct, retem_iss, endereco)
values ('00360305018585', 'CAIXA ECONOMICA FEDERAL', true, 'arredondar', 4.8, true,
  jsonb_build_object('cep', '26210000', 'logradouro', 'AV MARECHAL FLORIANO PEIXOTO', 'numero', '2370', 'complemento', '',
                     'bairro', 'CENTRO', 'cidade', 'Nova Iguaçu', 'uf', 'RJ', 'ibge', '3303500'))
on conflict (documento) do update set retem_federais = true, arredondamento = 'arredondar', ir_pct = 4.8, retem_iss = true, atualizado_em = now();

do $$
declare d text := pg_get_functiondef('public.nota_criar(jsonb)'::regprocedure); a text;
begin
  a := 'c_irrf numeric; c_pis numeric; c_cof numeric; c_csl numeric;';
  if position(a in d) = 0 then raise exception 'nota_criar: trecho 1'; end if;
  d := replace(d, a, a || E'\n  v_irpct numeric := 1.5; v_issret boolean := false;');

  a := 'select arredondamento into v_regra from public.notas_tomadores where documento = v_doc;';
  if position(a in d) = 0 then raise exception 'nota_criar: trecho 2'; end if;
  d := replace(d, a, 'select arredondamento, ir_pct, retem_iss into v_regra, v_irpct, v_issret from public.notas_tomadores where documento = v_doc;'
    || E'\n    v_irpct := coalesce(v_irpct, 1.5); v_issret := coalesce(v_issret, false);');

  a := 'c_irrf := interno.nota_imposto(v_valor, 1.5, v_regra);';
  if position(a in d) = 0 then raise exception 'nota_criar: trecho 3'; end if;
  d := replace(d, a, 'c_irrf := interno.nota_imposto(v_valor, v_irpct, v_regra);');

  a := 'valor_pis_retido, valor_cofins_retido, valor_csll_retido, impostos_ajustados)';
  if position(a in d) = 0 then raise exception 'nota_criar: trecho 4'; end if;
  d := replace(d, a, 'valor_pis_retido, valor_cofins_retido, valor_csll_retido, impostos_ajustados, iss_retido, ir_pct)');

  a := 'case when v_ret then v_csl end, v_ajust);';
  if position(a in d) = 0 then raise exception 'nota_criar: trecho 5'; end if;
  d := replace(d, a, 'case when v_ret then v_csl end, v_ajust, v_ret and v_issret, case when v_ret then v_irpct end);');
  execute d;
end $$;

-- resumo fiscal: o ISS retido pelo tomador não entra na guia da clínica
do $$
declare d text := pg_get_functiondef('public.fiscal_resumo(date,text)'::regprocedure); a text;
begin
  a := 'coalesce(sum(valor_iss) filter (where tipo = ''nfse''), 0) iss';
  if position(a in d) = 0 then raise exception 'fiscal_resumo: trecho'; end if;
  d := replace(d, a, 'coalesce(sum(valor_iss) filter (where tipo = ''nfse'' and not iss_retido), 0) iss');
  a := '% sobre as notas de serviço (não retido)''';
  if position(a in d) = 0 then raise exception 'fiscal_resumo: texto'; end if;
  d := replace(d, a, '% sobre as notas de serviço (sem o ISS já retido e pago pelos tomadores, como a Caixa)''');
  execute d;
end $$;
