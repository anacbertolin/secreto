-- =====================================================================
-- 0292 — Caixa "Em correção" (pedido da dona, 02/12/2026)
-- Exemplo: a paciente Luna foi lançada no caixa de 01/12 e no de 02/12; o de 01/12 não podia ser corrigido porque o de
-- 02/12 estava aberto (só um caixa aberto por setor). Agora:
--  * Devolver para correção / Reabrir (administração) levam o caixa para 'em_correcao' (não 'aberto'): pode existir junto
--    com o caixa aberto do dia.
--  * Em correção só se corrige: cancelar/ajustar lançamentos, cancelar saídas e lançar pagamento de um paciente DAQUELE caixa
--    (ex.: trocar a forma). Não entra paciente novo nem saída nova.
--  * "Concluir correção" recalcula o esperado e a diferença (mantém o dinheiro contado no fechamento) e volta para 'fechado':
--    passa de novo pela conferência e pela aprovação. Se estava aprovado, a entrada no Caixa do Administrativo é cancelada ao
--    sair de 'aprovado' e refeita na nova aprovação (gatilho da 0291).
-- =====================================================================
alter table public.caixas drop constraint caixas_status_check;
alter table public.caixas add constraint caixas_status_check
  check (status in ('aberto', 'em_correcao', 'fechado', 'dinheiro_conferido', 'conferido', 'aprovado', 'cancelado'));
alter table public.caixas
  add column correcao_concluida_por uuid references public.profissionais(id),
  add column correcao_concluida_em  timestamptz;
create index caixas_correcao_concluida_por_idx on public.caixas (correcao_concluida_por);

-- regras dos lançamentos: aceita também caixa em correção (com limites)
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

-- devolver: vai para "em correção" (pode existir junto com o caixa aberto do dia)
create or replace function public.caixa_devolver(p_caixa uuid, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_status text; v_quem uuid;
begin
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escreva o motivo da devolução.'; end if;
  select status, dinheiro_conferido_por into v_status, v_quem from public.caixas where id = p_caixa for update;
  if v_status = 'fechado' and not interno.caixa_papel('conferir') then raise exception 'Só quem confere pode devolver o caixa.'; end if;
  if v_status = 'dinheiro_conferido' and v_quem is distinct from interno.profissional_atual() and not interno.caixa_corrige() then
    raise exception 'Só quem está conferindo este caixa pode devolvê-lo.';
  end if;
  if v_status = 'conferido' and not interno.caixa_papel('aprovar') then raise exception 'Só quem aprova pode devolver um caixa conferido.'; end if;
  if v_status is null or v_status not in ('fechado', 'dinheiro_conferido', 'conferido') then
    raise exception 'Só dá para devolver um caixa fechado, em conferência ou conferido.';
  end if;
  update public.caixas set status = 'em_correcao',
    dinheiro_conferido_por = null, dinheiro_conferido_em = null, dinheiro_recebido = null, obs_dinheiro = null,
    check_cartoes_em = null, obs_cartoes = null, check_pix_em = null, obs_pix = null, check_notas_em = null, obs_notas = null,
    conferido_por = null, conferido_em = null,
    devolvido_por = interno.profissional_atual(), devolvido_em = now(), motivo_devolucao = trim(p_motivo)
  where id = p_caixa;
end $$;

-- reabrir (administração autorizada): também vai para "em correção"
create or replace function public.caixa_reabrir(p_caixa uuid, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  if not interno.caixa_corrige() then raise exception 'Só a administração autorizada pode reabrir um caixa.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escreva o motivo da reabertura.'; end if;
  select status into v_status from public.caixas where id = p_caixa for update;
  if v_status is null or v_status not in ('fechado', 'dinheiro_conferido', 'conferido', 'aprovado') then
    raise exception 'Só dá para reabrir um caixa fechado, em conferência, conferido ou aprovado.';
  end if;
  update public.caixas set status = 'em_correcao',
    dinheiro_conferido_por = null, dinheiro_conferido_em = null, dinheiro_recebido = null, obs_dinheiro = null,
    check_cartoes_em = null, obs_cartoes = null, check_pix_em = null, obs_pix = null, check_notas_em = null, obs_notas = null,
    conferido_por = null, conferido_em = null, aprovado_por = null, aprovado_em = null,
    reaberto_por = interno.profissional_atual(), reaberto_em = now(), motivo_reabertura = trim(p_motivo)
  where id = p_caixa;
end $$;

-- concluir a correção: recalcula e volta para "fechado" (conferência e aprovação de novo)
create or replace function public.caixa_concluir_correcao(p_caixa uuid, p_obs text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_esp numeric; v_contado numeric;
begin
  if not interno.caixa_pode_caixa('lancar', p_caixa) then raise exception 'Você não pode corrigir este caixa.'; end if;
  select contado_dinheiro into v_contado from public.caixas where id = p_caixa and status = 'em_correcao' for update;
  if not found then raise exception 'Este caixa não está em correção.'; end if;
  v_esp := public.caixa_esperado_dinheiro(p_caixa);
  update public.caixas set status = 'fechado',
    esperado_dinheiro = v_esp, contado_dinheiro = coalesce(v_contado, v_esp), diferenca_dinheiro = coalesce(v_contado, v_esp) - v_esp,
    obs_fechamento = case when nullif(trim(coalesce(p_obs, '')), '') is null then obs_fechamento
                          else concat_ws(' · ', obs_fechamento, 'Correção: ' || trim(p_obs)) end,
    correcao_concluida_por = interno.profissional_atual(), correcao_concluida_em = now()
  where id = p_caixa;
end $$;
revoke execute on function public.caixa_concluir_correcao(uuid, text) from public, anon;
grant execute on function public.caixa_concluir_correcao(uuid, text) to authenticated;
