-- =====================================================================
-- 0293 — Venda da Orientação Cirúrgica também corrige o caixa "em correção" (complementa a 0292, 02/12/2026)
-- Antes, para corrigir valor/forma/cancelar uma venda de caixa já fechado, era preciso devolver o caixa (que voltava a
-- "aberto"). Agora o caixa devolvido fica "em_correcao": a venda passa a aceitar esse estado também.
-- =====================================================================
create or replace function interno.tg_orientacao_venda_caixa()
returns trigger language plpgsql security definer set search_path = '' as $function$
declare
  v_caixa uuid; v_at uuid; v_at_caixa uuid; v_cx_status text; v_cx_data date;
  v_nome text := (select p.nome from public.pacientes p where p.id = new.paciente_id);
  v_desc text := case new.tipo when 'lente' then 'Lente: ' else 'Cirurgia: ' end || new.procedimento || ' (venda nº ' || new.numero || ')';
  v_din numeric := interno.pagamentos_dinheiro(new.forma_pagamento, new.pagamentos, new.valor_total);
  v_din_old numeric := case when tg_op = 'UPDATE' then interno.pagamentos_dinheiro(old.forma_pagamento, old.pagamentos, old.valor_total) else 0 end;
  v_quer boolean := v_din > 0 and new.status <> 'cancelada';
  v_motivo text;
  v_mudou boolean := tg_op = 'UPDATE' and (v_din <> v_din_old or (new.status = 'cancelada' and old.status <> 'cancelada'));
begin
  perform set_config('app.venda_caixa', 'on', true);
  select a.id, a.caixa_id, c.status, c.data into v_at, v_at_caixa, v_cx_status, v_cx_data
  from public.caixa_atendimentos a join public.caixas c on c.id = a.caixa_id
  where a.venda_id = new.id and not a.cancelado;
  if v_at is null then
    if v_quer and (tg_op = 'INSERT' or v_din_old = 0 or old.status = 'cancelada') then
      select c.id into v_caixa from public.caixas c where c.setor = 'orientacao' and c.status = 'aberto';
      if not found then
        raise exception 'Pagamento em dinheiro: abra o caixa da Orientação Cirúrgica (menu Caixa) antes de registrar a venda.';
      end if;
      insert into public.caixa_atendimentos (caixa_id, paciente_nome, paciente_id, medico_id, descricao, valor, venda_id)
      values (v_caixa, coalesce(v_nome, 'Paciente'), new.paciente_id, new.profissional_id, v_desc, v_din, new.id)
      returning id into v_at;
      insert into public.caixa_pagamentos (caixa_id, atendimento_id, forma, parcelas, valor)
      values (v_caixa, v_at, 'dinheiro', 1, v_din);
    end if;
  elsif not v_quer or v_din <> v_din_old then
    if v_cx_status not in ('aberto', 'em_correcao') and not v_mudou then
      perform set_config('app.venda_caixa', '', true);
      return null;
    end if;
    if v_cx_status not in ('aberto', 'em_correcao') then
      raise exception 'O caixa da Orientação Cirúrgica de % já foi fechado. Para mudar o valor, a forma de pagamento ou cancelar esta venda, peça para devolverem esse caixa para correção.',
        to_char(v_cx_data, 'DD/MM/YYYY');
    end if;
    v_motivo := case when new.status = 'cancelada' then 'Venda nº ' || new.numero || ' cancelada: ' || coalesce(new.motivo, '')
                     when not v_quer then 'Venda nº ' || new.numero || ' sem parte em dinheiro (caixa é só dinheiro)'
                     else 'Venda nº ' || new.numero || ' corrigida' end;
    update public.caixa_pagamentos set cancelado = true, motivo_cancelamento = v_motivo where atendimento_id = v_at and not cancelado;
    if not v_quer then
      update public.caixa_atendimentos set cancelado = true, motivo_cancelamento = v_motivo where id = v_at;
    else
      update public.caixa_atendimentos set paciente_nome = coalesce(v_nome, paciente_nome), paciente_id = new.paciente_id,
             medico_id = new.profissional_id, descricao = v_desc, valor = v_din where id = v_at;
      insert into public.caixa_pagamentos (caixa_id, atendimento_id, forma, parcelas, valor)
      values (v_at_caixa, v_at, 'dinheiro', 1, v_din);
    end if;
  elsif v_cx_status in ('aberto', 'em_correcao') then
    update public.caixa_atendimentos set paciente_nome = coalesce(v_nome, paciente_nome), paciente_id = new.paciente_id,
           medico_id = new.profissional_id, descricao = v_desc
     where id = v_at and (paciente_id, medico_id, descricao) is distinct from (new.paciente_id, new.profissional_id, v_desc);
  end if;
  perform set_config('app.venda_caixa', '', true);
  return null;
end $function$;
