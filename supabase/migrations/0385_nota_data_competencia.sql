-- Data do atendimento (competência) na nota de serviço — pedido do Dr. Gelson, 04/12/2026.
-- A data de EMISSÃO continua sendo sempre "agora" (a Receita não aceita outra). O que pode mudar é a COMPETÊNCIA
-- (quando o serviço foi feito): ex.: alguém esqueceu de emitir ontem, ou o convênio pede a data da fatura.
-- Regras: nunca no futuro; motivo obrigatório quando não for hoje; até o 1º dia do mês passado qualquer um que emite;
-- antes disso só quem altera notas (Ana Carolina, Soraline, Luciano, Dr. Gelson). Nota da lente (NF-e) não tem competência.
-- O ISS e o resumo fiscal passam a contar a nota no mês da competência.

alter table public.notas_fiscais
  add column if not exists data_competencia date,
  add column if not exists competencia_motivo text;

comment on column public.notas_fiscais.data_competencia is 'Data em que o serviço foi feito (competência da NFS-e). Nulo nas notas antigas = dia da emissão.';
comment on column public.notas_fiscais.competencia_motivo is 'Por que a data do atendimento é diferente do dia da emissão (quem mudou = emitida_por).';

-- nota_criar: aceita data_competencia + competencia_motivo
do $$
declare d text := pg_get_functiondef('public.nota_criar(jsonb)'::regprocedure); a text;
begin
  a := 'v_tipo text := coalesce(p->>''tipo'', ''nfse''); v_itens jsonb;';
  if position(a in d) = 0 then raise exception 'nota_criar: trecho 1 não encontrado'; end if;
  d := replace(d, a, a || E'\n  v_hoje date := (now() at time zone ''America/Sao_Paulo'')::date; v_comp date;'
    || E'\n  v_mot_comp text := nullif(trim(coalesce(p->>''competencia_motivo'', '''')), '''');');

  a := 'if v_origem <> ''avulsa'' and v_origem_id is null then raise exception ''Falta o pagamento de origem da nota.''; end if;';
  if position(a in d) = 0 then raise exception 'nota_criar: trecho 2 não encontrado'; end if;
  d := replace(d, a, a || $x$

  -- data do atendimento (competência), 0385
  v_comp := coalesce(nullif(p->>'data_competencia', '')::date, v_hoje);
  if v_tipo = 'nfe' then v_comp := v_hoje; end if;
  if v_comp > v_hoje then raise exception 'A data do atendimento não pode ser no futuro.'; end if;
  if v_comp = v_hoje then v_mot_comp := null;
  elsif coalesce(current_setting('app.nota_substituindo', true), '') <> 'on' then
    if v_mot_comp is null or length(v_mot_comp) < 4 then
      raise exception 'Escreva o motivo de a data do atendimento não ser hoje (ex.: esqueceu de emitir ontem; convênio pediu a data da fatura).';
    end if;
    if v_comp < (date_trunc('month', v_hoje) - interval '1 month')::date and not (interno.pode_alterar_nota() or interno.tem_funcao('admin')) then
      raise exception 'Data do atendimento antes do mês passado: só a Ana Carolina, a Soraline, o Luciano ou o Dr. Gelson podem emitir esta nota.';
    end if;
  end if;$x$);

  a := 'itens, valor_icms)';
  if position(a in d) = 0 then raise exception 'nota_criar: trecho 3 não encontrado'; end if;
  d := replace(d, a, 'itens, valor_icms, data_competencia, competencia_motivo)');

  a := E'else 0 end);\n  return v_id;';
  if position(a in d) = 0 then raise exception 'nota_criar: trecho 4 não encontrado'; end if;
  d := replace(d, a, E'else 0 end, v_comp, v_mot_comp);\n  return v_id;');
  execute d;
end $$;

-- nota_substituir: a nota nova mantém a competência da original (regra E0059 do portal nacional)
do $$
declare d text := pg_get_functiondef('public.nota_substituir(uuid,jsonb)'::regprocedure); a text;
begin
  a := '''retem_federais'', coalesce((p->>''retem_federais'')::boolean, o.retem_federais)))';
  if position(a in d) = 0 then raise exception 'nota_substituir: trecho não encontrado'; end if;
  d := replace(d, a, '''retem_federais'', coalesce((p->>''retem_federais'')::boolean, o.retem_federais),'
    || E'\n    ''data_competencia'', coalesce(o.data_competencia, (o.criado_em at time zone ''America/Sao_Paulo'')::date)))');
  execute d;
end $$;

-- resumo fiscal: cada nota conta no mês da competência (como a prefeitura conta o ISS)
do $$
declare d text := pg_get_functiondef('public.fiscal_resumo(date,text)'::regprocedure); a text;
begin
  a := '(criado_em at time zone ''America/Sao_Paulo'')::date';
  if position(a in d) = 0 then raise exception 'fiscal_resumo: trecho não encontrado'; end if;
  d := replace(d, a, 'coalesce(data_competencia, (criado_em at time zone ''America/Sao_Paulo'')::date)');
  a := '''Só entram as notas emitidas pelo sistema.';
  if position(a in d) = 0 then raise exception 'fiscal_resumo: aviso não encontrado'; end if;
  d := replace(d, a, '''Cada nota conta no mês da data do atendimento (competência), como a prefeitura conta o ISS. ' || substr(a, 2));
  execute d;
end $$;

-- sugestão de data para a tela de emitir: data do atendimento do caixa / da cirurgia
create or replace function public.nota_competencia_sugerida(p_origem text default 'avulsa', p_origem_id uuid default null)
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_hoje date := (now() at time zone 'America/Sao_Paulo')::date; v_sug date; v_pode boolean;
begin
  if not interno.pode_emitir_nota() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  v_pode := interno.pode_alterar_nota() or interno.tem_funcao('admin');
  if p_origem = 'caixa' and p_origem_id is not null then
    select (criado_em at time zone 'America/Sao_Paulo')::date into v_sug from public.caixa_atendimentos where id = p_origem_id;
  elsif p_origem = 'venda' and p_origem_id is not null then
    select coalesce((realizada_em at time zone 'America/Sao_Paulo')::date,
                    case when data_cirurgia <= v_hoje then data_cirurgia end, data_pagamento)
      into v_sug from public.orientacao_vendas where id = p_origem_id;
  end if;
  if v_sug is null or v_sug > v_hoje then v_sug := v_hoje; end if;
  return jsonb_build_object('hoje', v_hoje, 'sugerida', v_sug, 'pode_antiga', v_pode,
    'limite', case when v_pode then null else (date_trunc('month', v_hoje) - interval '1 month')::date end);
end $$;

revoke all on function public.nota_competencia_sugerida(text, uuid) from public, anon;
grant execute on function public.nota_competencia_sugerida(text, uuid) to authenticated;
