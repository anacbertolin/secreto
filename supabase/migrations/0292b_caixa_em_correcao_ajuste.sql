-- 0292b — ajuste do gatilho dos lançamentos (caixa em correção): checagem de pagamento só em caixa_pagamentos.
create or replace function interno.tg_caixa_movimento()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
begin
  if tg_op = 'UPDATE' and tg_table_name = 'caixa_saidas' and coalesce(current_setting('app.caixa_entrega', true), '') = 'on' then
    return new;
  end if;
  select c.status into v_status from public.caixas c where c.id = new.caixa_id;
  if v_status = 'em_correcao' then
    if tg_op = 'INSERT' then
      if tg_table_name <> 'caixa_pagamentos' then
        raise exception 'Este caixa está em correção: dá para corrigir e cancelar, mas não lançar paciente ou saída nova. Lance no caixa de hoje.';
      end if;
      if not exists (select 1 from public.caixa_atendimentos a where a.id = new.atendimento_id and a.caixa_id = new.caixa_id) then
        raise exception 'No caixa em correção só dá para lançar pagamento de um paciente deste mesmo caixa.';
      end if;
    end if;
  elsif v_status is distinct from 'aberto' then
    raise exception 'Este caixa já foi fechado: não dá para lançar nem alterar. Peça para devolverem o caixa para correção.';
  end if;
  if tg_op = 'INSERT' then
    new.criado_por := interno.profissional_atual();
    new.criado_em  := now();
    new.cancelado  := false;
    new.cancelado_por := null; new.cancelado_em := null; new.motivo_cancelamento := null;
    if tg_table_name = 'caixa_pagamentos' then
      if exists (select 1 from public.caixa_atendimentos a where a.id = new.atendimento_id and (a.cancelado or a.cortesia)) then
        raise exception 'Este atendimento está cancelado ou é cortesia: não recebe pagamento.';
      end if;
    elsif tg_table_name = 'caixa_saidas' then
      new.recebido_por := null; new.recebido_em := null;
    end if;
    return new;
  end if;
  if new.caixa_id <> old.caixa_id or new.criado_por is distinct from old.criado_por or new.criado_em <> old.criado_em then
    raise exception 'Não é permitido mudar o caixa ou o autor de um lançamento.';
  end if;
  if old.cancelado then
    raise exception 'Este lançamento já foi cancelado.';
  end if;
  if tg_table_name = 'caixa_saidas' then
    if new.recebido_por is distinct from old.recebido_por or new.recebido_em is distinct from old.recebido_em
       or new.tipo is distinct from old.tipo then
      raise exception 'O recebimento da entrega só pode ser marcado pelo botão "Recebi".';
    end if;
    if new.cancelado and old.recebido_em is not null then
      raise exception 'Este dinheiro já foi recebido pelo administrativo: não dá para cancelar a entrega.';
    end if;
  end if;
  if new.cancelado then
    new.cancelado_por := interno.profissional_atual();
    new.cancelado_em  := now();
  end if;
  return new;
end $$;
