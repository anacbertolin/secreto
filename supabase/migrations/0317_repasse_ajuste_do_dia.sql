-- 0317 — Ajuste de valores no dia da cirurgia (pedido do Dr. Gelson e da dona, 03/12/2026).
-- Desconto grande / caridade: o valor cobrado, a taxa de sala e o anestesista (e auxiliar/instrumentação) são decididos no
-- dia. A tela "Cirurgias do dia" ganha "✏️ Ajustar valores" (antes do ✔ Realizada); o sistema refaz imposto, taxa do cartão,
-- 20% da clínica, parte do médico (metades da sociedade Gelson/Max) e parcelas. Motivo obrigatório e registro de quem mudou.
-- Quem: faturamento, administração e sócios (interno.pode_valores_cirurgias). Depois do ✔ Realizada: só a administração.
-- Caridade: se sala + anestesista + imposto passarem do valor cobrado, com "caridade" marcado o médico fica com R$ 0 e a
-- diferença fica como custo da clínica (centro_cirurgico_total negativo = quanto a clínica cobriu).

alter table public.repasses add column caridade boolean not null default false, add column ajustado_em timestamptz;

create table public.repasse_ajustes (
  id uuid primary key default gen_random_uuid(),
  repasse_id uuid not null references public.repasses(id) on delete cascade,
  feito_por uuid references public.profissionais(id),
  feito_em timestamptz not null default now(),
  motivo text not null,
  caridade boolean not null default false,
  antes jsonb not null,
  depois jsonb not null
);
create index on public.repasse_ajustes (repasse_id);
alter table public.repasse_ajustes enable row level security;
create policy repasse_ajustes_ler on public.repasse_ajustes for select to authenticated using (interno.pode_valores_cirurgias());

-- as travas de "não muda depois de lançado" deixam passar SÓ o ajuste feito por public.repasse_ajustar (app.repasse_ajuste)
do $$
declare d text := pg_get_functiondef('interno.tg_repasse_regras'::regproc);
begin
  if position('  if (new.valor_total, new.forma_pagamento, new.parcelas, new.imposto_pct' in d) = 0 then
    raise exception 'tg_repasse_regras mudou; ajuste a 0317.';
  end if;
  d := replace(d, '  if (new.valor_total, new.forma_pagamento, new.parcelas, new.imposto_pct',
    '  if coalesce(current_setting(''app.repasse_ajuste'', true), '''') = ''on'' then return new; end if;
  if (new.valor_total, new.forma_pagamento, new.parcelas, new.imposto_pct');
  execute d;
end $$;

create or replace function interno.tg_repasse_parcela_calculo() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_status text; v_regra text;
begin
  if tg_op = 'INSERT' then
    return new;
  end if;
  select status, regra into v_status, v_regra from public.repasses where id = old.repasse_id;
  if v_status = 'cancelado' then
    raise exception 'Este repasse foi cancelado: as parcelas não mudam.';
  end if;
  if coalesce(current_setting('app.repasse_ajuste', true), '') = 'on' then return new; end if;
  new.repasse_id := old.repasse_id; new.numero := old.numero; new.valor := old.valor;
  new.imposto := old.imposto; new.taxa_interna := old.taxa_interna; new.custos := old.custos;
  new.centro_cirurgico := old.centro_cirurgico; new.medico := old.medico;
  if v_regra = 'cobranca' and new.pago_medico_em is not null then
    raise exception 'Numa cobrança o médico paga à clínica: marque só "Médico pagou".';
  end if;
  if new.pago_medico_em is not null and new.recebido_em is null then
    raise exception 'Marque que a parcela % entrou antes de marcar o pagamento ao médico.', new.numero;
  end if;
  return new;
end $$;

create or replace function interno.tg_repasse_custo_trava() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  select status into v_status from public.repasses where id = old.repasse_id;
  if v_status = 'cancelado' then
    raise exception 'Este repasse foi cancelado: os custos não mudam.';
  end if;
  if coalesce(current_setting('app.repasse_ajuste', true), '') = 'on' then return new; end if;
  new.repasse_id := old.repasse_id; new.tipo := old.tipo; new.descricao := old.descricao; new.valor := old.valor;
  new.favorecido_profissional_id := old.favorecido_profissional_id; new.favorecido_nome := old.favorecido_nome;
  new.ordem := old.ordem;
  if new.pago_em is not null and old.favorecido_profissional_id is null and old.favorecido_nome is null then
    raise exception 'Este custo fica para a clínica: não há pagamento a marcar.';
  end if;
  return new;
end $$;

-- o que a tela mostra no ajuste
create or replace function public.repasse_ajuste_ler(p_repasse uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'numero', r.numero, 'procedimento', r.procedimento, 'medico', m.nome, 'regra', r.regra,
    'valor_total', r.valor_total, 'forma_pagamento', r.forma_pagamento, 'parcelas', r.parcelas,
    'imposto_pct', r.imposto_pct, 'taxa_interna_pct', r.taxa_interna_pct, 'centro_cirurgico_pct', r.centro_cirurgico_pct,
    'taxa_interna_total', r.taxa_interna_total, 'medico_total', r.medico_total, 'centro_cirurgico_total', r.centro_cirurgico_total,
    'caridade', r.caridade, 'realizada', r.realizada_em is not null, 'status', r.status,
    'pode', r.status <> 'cancelado' and r.regra <> 'cobranca'
            and (r.realizada_em is null or interno.tem_funcao('admin'))
            and not exists (select 1 from public.repasse_parcelas p where p.repasse_id = r.id and p.pago_medico_em <= current_date and r.realizada_em is not null),
    'custos', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'tipo', c.tipo, 'descricao', c.descricao, 'valor', c.valor,
                         'favorecido', coalesce(f.nome, c.favorecido_nome)) order by c.ordem)
                        from public.repasse_custos c left join public.profissionais f on f.id = c.favorecido_profissional_id
                        where c.repasse_id = r.id), '[]'::jsonb),
    'ajustes', coalesce((select jsonb_agg(jsonb_build_object('em', a.feito_em, 'por', pr.nome, 'motivo', a.motivo,
                          'valor_antes', a.antes->'valor_total', 'valor_depois', a.depois->'valor_total') order by a.feito_em)
                         from public.repasse_ajustes a left join public.profissionais pr on pr.id = a.feito_por
                         where a.repasse_id = r.id), '[]'::jsonb))
  from public.repasses r join public.profissionais m on m.id = r.profissional_id
  where r.id = p_repasse and interno.pode_valores_cirurgias()
$$;
revoke execute on function public.repasse_ajuste_ler(uuid) from public, anon;
grant execute on function public.repasse_ajuste_ler(uuid) to authenticated;

-- p_custos: [{id?, tipo, descricao, valor, favorecido_nome?}] — a lista COMPLETA dos custos (os que já existem pelo id;
-- sem id = custo novo, ex.: auxiliar). Custo que não vier na lista fica com valor 0.
create or replace function public.repasse_ajustar(p_repasse uuid, p_valor numeric, p_custos jsonb, p_motivo text, p_caridade boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.repasses; v_antes jsonb; v_valor numeric := round(p_valor, 2); e jsonb; v_ordem int;
  v_custos numeric; v_imp numeric; v_tx numeric; v_bruto numeric; v_hon numeric; v_cc numeric; v_med numeric;
  i int; n int; a numeric(12,2); b numeric(12,2); k numeric(12,2); c numeric(12,2); d numeric(12,2);
  s_a numeric := 0; s_k numeric := 0; s_c numeric := 0; p record; v_vista boolean; v_ids uuid[] := '{}'; v_novo uuid;
begin
  if not interno.pode_valores_cirurgias() then raise exception 'Só o faturamento, a administração e os sócios ajustam valores.'; end if;
  select * into r from public.repasses where id = p_repasse for update;
  if not found then raise exception 'Repasse não encontrado.'; end if;
  if r.status = 'cancelado' then raise exception 'Este repasse foi cancelado.'; end if;
  if r.regra = 'cobranca' then raise exception 'Cobrança (Campo Grande) não tem ajuste por aqui.'; end if;
  if r.realizada_em is not null and not interno.tem_funcao('admin') then
    raise exception 'A cirurgia já está marcada como realizada: só a administração (Ana Carolina) pode ajustar agora.';
  end if;
  if exists (select 1 from public.repasse_parcelas x where x.repasse_id = r.id and x.pago_medico_em <= current_date and r.realizada_em is not null) then
    raise exception 'O médico já recebeu parcela deste repasse. Combine a diferença com ele antes.';
  end if;
  if coalesce(trim(p_motivo), '') = '' or length(trim(p_motivo)) < 4 then raise exception 'Escreva o motivo do ajuste (ex.: caridade, desconto combinado).'; end if;
  if v_valor is null or v_valor <= 0 then raise exception 'Informe o valor cobrado do paciente.'; end if;
  if r.forma_pagamento = 'misto' and v_valor <> r.valor_total then
    raise exception 'Pagamento em mais de uma forma: o valor cobrado não muda por aqui (só os custos). Para mudar o valor, cancele e lance de novo.';
  end if;
  if jsonb_typeof(coalesce(p_custos, '[]'::jsonb)) <> 'array' then raise exception 'Custos inválidos.'; end if;

  v_antes := jsonb_build_object('valor_total', r.valor_total, 'custos_total', r.custos_total, 'imposto_total', r.imposto_total,
    'taxa_interna_total', r.taxa_interna_total, 'centro_cirurgico_total', r.centro_cirurgico_total, 'medico_total', r.medico_total,
    'caridade', r.caridade,
    'custos', (select jsonb_agg(jsonb_build_object('tipo', c2.tipo, 'descricao', c2.descricao, 'valor', c2.valor)) from public.repasse_custos c2 where c2.repasse_id = r.id));

  perform set_config('app.repasse_ajuste', 'on', true);

  -- custos
  select coalesce(max(ordem), 0) into v_ordem from public.repasse_custos where repasse_id = r.id;
  for e in select * from jsonb_array_elements(coalesce(p_custos, '[]'::jsonb)) loop
    if coalesce((e->>'valor')::numeric, 0) < 0 then raise exception 'Custo não pode ser negativo.'; end if;
    if nullif(e->>'id', '') is not null then
      update public.repasse_custos c2 set valor = round((e->>'valor')::numeric, 2),
             pago_em = case when round((e->>'valor')::numeric, 2) > 0 and (c2.favorecido_profissional_id is not null or c2.favorecido_nome is not null)
                            then coalesce(c2.pago_em, r.data_cirurgia) else null end
       where c2.id = (e->>'id')::uuid and c2.repasse_id = r.id;
      v_ids := v_ids || (e->>'id')::uuid;
    elsif coalesce((e->>'valor')::numeric, 0) > 0 then
      if coalesce(e->>'tipo', '') not in ('sala', 'instrumentacao', 'auxiliar', 'anestesista', 'insumo', 'outro') then raise exception 'Tipo de custo inválido.'; end if;
      v_ordem := v_ordem + 1;
      insert into public.repasse_custos (repasse_id, tipo, descricao, valor, favorecido_nome, ordem)
      values (r.id, e->>'tipo', coalesce(nullif(trim(e->>'descricao'), ''), initcap(e->>'tipo')), round((e->>'valor')::numeric, 2),
              nullif(trim(coalesce(e->>'favorecido_nome', '')), ''), v_ordem)
      returning id into v_novo;
      v_ids := v_ids || v_novo;
    end if;
  end loop;
  update public.repasse_custos c2 set valor = 0, pago_em = null where c2.repasse_id = r.id and not (c2.id = any (v_ids));
  select coalesce(sum(valor), 0) into v_custos from public.repasse_custos where repasse_id = r.id;

  -- conta (igual ao lançamento)
  v_imp := round(v_valor * r.imposto_pct / 100, 2);
  if r.forma_pagamento = 'misto' then
    v_tx := r.taxa_interna_total;
  else
    v_bruto := v_valor * coalesce(r.taxa_interna_pct, 0) / 100;
    v_tx := case when r.taxa_arredondamento = 'arredondar' then round(v_bruto, 2) else trunc(v_bruto, 2) end;
  end if;
  v_hon := v_valor - v_imp - v_tx - v_custos;
  if v_hon < 0 and not coalesce(p_caridade, false) then
    raise exception 'Imposto, taxa do cartão e custos (R$ %) passam do valor cobrado (R$ %). Se for caridade, marque "Caridade — a clínica cobre a diferença".',
      v_imp + v_tx + v_custos, v_valor;
  end if;
  if v_hon < 0 then
    v_cc := v_hon; v_med := 0;          -- caridade: o médico não recebe; a clínica cobre a diferença
  else
    v_cc := round(v_hon * r.centro_cirurgico_pct / 100, 2); v_med := v_hon - v_cc;
  end if;

  update public.repasses set valor_total = v_valor, imposto_total = v_imp, taxa_interna_total = v_tx, custos_total = v_custos,
         centro_cirurgico_total = v_cc, medico_total = v_med, caridade = (v_hon < 0), ajustado_em = now()
   where id = r.id;

  -- parcelas
  n := r.parcelas;
  v_vista := r.forma_pagamento in ('dinheiro', 'pix');
  if r.forma_pagamento <> 'misto' then
    for i in 1..n loop
      a := case when i = n then v_imp - trunc(v_imp / n, 2) * (n - 1) else trunc(v_imp / n, 2) end;
      b := case when i = n then v_tx - trunc(v_tx / n, 2) * (n - 1) else trunc(v_tx / n, 2) end;
      k := case when i = n then v_custos - trunc(v_custos / n, 2) * (n - 1) else trunc(v_custos / n, 2) end;
      c := case when i = n then v_cc - trunc(v_cc / n, 2) * (n - 1) else trunc(v_cc / n, 2) end;
      d := case when i = n then v_med - trunc(v_med / n, 2) * (n - 1) else trunc(v_med / n, 2) end;
      update public.repasse_parcelas set valor = a + b + k + c + d, imposto = a, taxa_interna = b, custos = k, centro_cirurgico = c, medico = d,
             valor_recebido = case when v_vista and valor_recebido is not null then v_valor else valor_recebido end
       where repasse_id = r.id and numero = i;
    end loop;
  else
    -- mais de uma forma: o valor de cada parcela não muda; custos e centro cirúrgico na proporção de cada parcela
    for p in select * from public.repasse_parcelas where repasse_id = r.id order by numero loop
      if p.numero = n then
        k := v_custos - s_k; c := v_cc - s_c;
      else
        k := trunc(v_custos * p.valor / v_valor, 2); c := trunc(v_cc * p.valor / v_valor, 2);
      end if;
      s_k := s_k + k; s_c := s_c + c;
      update public.repasse_parcelas set custos = k, centro_cirurgico = c, medico = p.valor - p.imposto - p.taxa_interna - k - c where id = p.id;
    end loop;
  end if;

  -- a venda da Orientação acompanha o valor (nota fiscal e caixa usam a venda)
  if v_valor <> r.valor_total then
    perform set_config('app.venda_lancando', 'on', true);
    update public.orientacao_vendas set valor_total = v_valor where repasse_id = r.id and status = 'lancada';
    perform set_config('app.venda_lancando', '', true);
  end if;

  insert into public.repasse_ajustes (repasse_id, feito_por, motivo, caridade, antes, depois)
  values (r.id, interno.profissional_atual(), trim(p_motivo), v_hon < 0, v_antes,
          jsonb_build_object('valor_total', v_valor, 'custos_total', v_custos, 'imposto_total', v_imp, 'taxa_interna_total', v_tx,
            'centro_cirurgico_total', v_cc, 'medico_total', v_med, 'caridade', v_hon < 0,
            'custos', (select jsonb_agg(jsonb_build_object('tipo', c2.tipo, 'descricao', c2.descricao, 'valor', c2.valor)) from public.repasse_custos c2 where c2.repasse_id = r.id)));

  perform set_config('app.repasse_ajuste', '', true);
  return public.repasse_ajuste_ler(r.id);
end $$;
revoke execute on function public.repasse_ajustar(uuid, numeric, jsonb, text, boolean) from public, anon;
grant execute on function public.repasse_ajustar(uuid, numeric, jsonb, text, boolean) to authenticated;
