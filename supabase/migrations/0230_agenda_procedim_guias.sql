-- 0230 — Procedim. e Conta do paciente pela agenda (pedido da dona, 29/11/2026).
-- Rotina: chegada → Procedim. (marca consulta e exames) → Conta do paciente (itens agrupados em guias; juntar ou separar
-- conforme a autorização do convênio) → TISS de cada guia → Conferir (verde) = faturado.
-- Uma conta (atendimento) = todas as `contas` do mesmo agendamento; cada `contas` é UMA guia (lote, impressão e XML
-- continuam iguais). Na Micrologos a mesma conta duplicava itens; aqui o Procedim. grava a lista final (sem duplicar).

-- Procedimentos com o preço do convênio/plano (particular = convênio nulo) para a janela Procedim.
create or replace function public.procedimentos_com_preco(p_convenio uuid, p_plano uuid, p_data date default current_date)
returns table (id uuid, codigo text, descricao text, tipo text, valor numeric)
language sql
stable
security definer
set search_path to ''
as $$
  select p.id, coalesce(l.codigo_guia, p.codigo), p.descricao, p.tipo, l.valor
  from public.procedimentos p
  cross join lateral (select * from interno.preco_linha(p.id, p_convenio, p_plano, coalesce(p_data, current_date))) l
  where p.ativo
    and (select interno.tem_funcao('recepcao', 'faturamento', 'admin'))
  order by p.descricao
$$;
revoke execute on function public.procedimentos_com_preco(uuid, uuid, date) from public, anon;
grant execute on function public.procedimentos_com_preco(uuid, uuid, date) to authenticated;

-- Guia nova (conta) do agendamento, com os dados do convênio do paciente
create or replace function interno.nova_guia_agendamento(p_ag public.agendamentos, p_tipo text)
returns uuid
language plpgsql
security invoker
set search_path to ''
as $$
declare v_pac public.pacientes; v_id uuid;
begin
  select * into v_pac from public.pacientes where id = p_ag.paciente_id;
  insert into public.contas (paciente_id, agendamento_id, data_atendimento, convenio_id, plano_id, tipo_guia,
                             carteirinha, validade_carteirinha, profissional_id, criado_por)
  values (p_ag.paciente_id, p_ag.id, (p_ag.inicio at time zone 'America/Sao_Paulo')::date, p_ag.convenio_id,
          coalesce(p_ag.plano_id, case when p_ag.convenio_id = v_pac.convenio_id then v_pac.plano_id end),
          p_tipo,
          case when p_ag.convenio_id = v_pac.convenio_id then v_pac.convenio_carteirinha end,
          case when p_ag.convenio_id = v_pac.convenio_id then v_pac.convenio_validade end,
          p_ag.profissional_id, interno.profissional_atual())
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function interno.nova_guia_agendamento(public.agendamentos, text) from public, anon;
grant execute on function interno.nova_guia_agendamento(public.agendamentos, text) to authenticated;

-- Grava a lista FINAL de procedimentos do agendamento: [{"procedimento_id": "...", "quantidade": 1}, …]
-- Inclui os novos, ajusta quantidades e tira os desmarcados (só de guias ainda não conferidas).
-- Itens novos: consulta → guia de consulta; demais → guia SP/SADT (particular: uma guia só).
create or replace function public.agenda_procedimentos(p_agendamento uuid, p_itens jsonb, p_abreviar boolean default true)
returns void
language plpgsql
security invoker
set search_path to ''
as $$
declare
  v_ag public.agendamentos;
  r record;
  v_qtd numeric;
  v_item uuid;
  v_tipo_proc text;
  v_tipo_guia text;
  v_conta uuid;
  v_abrev text;
begin
  if not interno.tem_funcao('recepcao', 'faturamento', 'admin') then
    raise exception 'Só recepção, faturamento e administração lançam procedimentos.';
  end if;
  select * into v_ag from public.agendamentos where id = p_agendamento for update;
  if not found then raise exception 'Agendamento não encontrado.'; end if;
  if v_ag.status::text in ('cancelado', 'faltou') then
    raise exception 'Agendamento cancelado ou com falta: não recebe procedimentos.';
  end if;

  -- 1) desmarcados: sai das guias abertas; numa guia já conferida, pede para des-conferir
  for r in
    select i.id, i.procedimento_id, i.descricao, c.status::text as st
    from public.conta_itens i join public.contas c on c.id = i.conta_id
    where c.agendamento_id = p_agendamento and c.status::text <> 'cancelada' and not coalesce(c.arquivada, false)
      and i.procedimento_id is not null
      and not exists (select 1 from jsonb_array_elements(p_itens) e where (e ->> 'procedimento_id')::uuid = i.procedimento_id)
  loop
    if r.st <> 'aberta' then
      raise exception '"%" está numa guia já conferida. Des-confira a guia antes de tirar o item.', r.descricao;
    end if;
    delete from public.conta_itens where id = r.id;
  end loop;

  -- 2) marcados: ajusta a quantidade ou inclui
  for r in select (e ->> 'procedimento_id')::uuid as proc, greatest(coalesce((e ->> 'quantidade')::numeric, 1), 1) as qtd
           from jsonb_array_elements(p_itens) e
  loop
    select i.id, i.quantidade into v_item, v_qtd
    from public.conta_itens i join public.contas c on c.id = i.conta_id
    where c.agendamento_id = p_agendamento and c.status::text <> 'cancelada' and not coalesce(c.arquivada, false)
      and i.procedimento_id = r.proc
    order by i.criado_em limit 1;
    if found then
      if v_qtd <> r.qtd then
        update public.conta_itens set quantidade = r.qtd where id = v_item;
      end if;
      continue;
    end if;
    select tipo into v_tipo_proc from public.procedimentos where id = r.proc;
    v_tipo_guia := case when v_ag.convenio_id is null then 'particular'
                        when v_tipo_proc = 'consulta' then 'consulta' else 'sadt' end;
    select c.id into v_conta from public.contas c
    where c.agendamento_id = p_agendamento and c.status::text = 'aberta' and not coalesce(c.arquivada, false)
      and c.tipo_guia = v_tipo_guia
    order by c.criado_em limit 1;
    if v_conta is null then
      v_conta := interno.nova_guia_agendamento(v_ag, v_tipo_guia);
    end if;
    insert into public.conta_itens (conta_id, procedimento_id, quantidade, data_execucao)
    values (v_conta, r.proc, r.qtd, (v_ag.inicio at time zone 'America/Sao_Paulo')::date);
    v_conta := null;
  end loop;

  -- 3) guias abertas que ficaram vazias são canceladas (contas não se apagam)
  update public.contas c set status = 'cancelada', motivo_cancelamento = 'Guia sem itens (ajuste pela agenda)'
  where c.agendamento_id = p_agendamento and c.status::text = 'aberta' and not coalesce(c.arquivada, false)
    and not exists (select 1 from public.conta_itens i where i.conta_id = c.id);

  -- 4) abreviaturas no começo das notas, como na Micrologos: "{Consulta 1, Mapeamento de Retina 2} …"
  if p_abreviar then
    select string_agg(i.descricao || ' ' || rtrim(to_char(i.quantidade, 'FM999990.99'), '.'), ', ' order by i.criado_em)
    into v_abrev
    from public.conta_itens i join public.contas c on c.id = i.conta_id
    where c.agendamento_id = p_agendamento and c.status::text <> 'cancelada' and not coalesce(c.arquivada, false);
    update public.agendamentos
    set observacoes = nullif(trim(coalesce('{' || v_abrev || '} ', '') ||
                       regexp_replace(coalesce(observacoes, ''), '^\s*\{[^}]*\}\s*', '')), '')
    where id = p_agendamento;
  end if;
end $$;
revoke execute on function public.agenda_procedimentos(uuid, jsonb, boolean) from public, anon;
grant execute on function public.agenda_procedimentos(uuid, jsonb, boolean) to authenticated;

-- Juntar / separar: leva o item para outra guia do MESMO atendimento (p_conta nulo = guia nova do mesmo tipo)
create or replace function public.conta_mover_item(p_item uuid, p_conta uuid default null)
returns uuid
language plpgsql
security invoker
set search_path to ''
as $$
declare v_origem public.contas; v_destino public.contas; v_ag public.agendamentos; v_novo uuid;
begin
  if not interno.tem_funcao('recepcao', 'faturamento', 'admin') then
    raise exception 'Só recepção, faturamento e administração mexem nas guias.';
  end if;
  select c.* into v_origem from public.contas c join public.conta_itens i on i.conta_id = c.id where i.id = p_item;
  if not found then raise exception 'Item não encontrado.'; end if;
  if v_origem.status::text <> 'aberta' then raise exception 'A guia de origem já foi conferida: des-confira antes.'; end if;
  if v_origem.agendamento_id is null then raise exception 'Só dá para separar itens de contas da agenda.'; end if;
  if p_conta is null then
    select * into v_ag from public.agendamentos where id = v_origem.agendamento_id;
    v_novo := interno.nova_guia_agendamento(v_ag, v_origem.tipo_guia);
  else
    select * into v_destino from public.contas where id = p_conta;
    if not found or v_destino.agendamento_id is distinct from v_origem.agendamento_id then
      raise exception 'A guia de destino não é deste atendimento.';
    end if;
    if v_destino.status::text <> 'aberta' then raise exception 'A guia de destino já foi conferida: des-confira antes.'; end if;
    v_novo := p_conta;
  end if;
  update public.conta_itens set conta_id = v_novo where id = p_item;
  update public.contas c set status = 'cancelada', motivo_cancelamento = 'Guia sem itens (itens levados para outra guia)'
  where c.id = v_origem.id and not exists (select 1 from public.conta_itens i where i.conta_id = c.id);
  return v_novo;
end $$;
revoke execute on function public.conta_mover_item(uuid, uuid) from public, anon;
grant execute on function public.conta_mover_item(uuid, uuid) to authenticated;
