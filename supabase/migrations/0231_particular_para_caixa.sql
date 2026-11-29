-- 0231 — Particular faturado pela agenda vai sozinho para o caixa da recepção (pedido da dona, 29/11/2026).
-- Na Conta do paciente (agenda → 🧾 Fatura), a guia particular tem "💵 Faturar e mandar ao caixa": pede só a forma de
-- pagamento (sugerida pela escolha da chegada) e lança no caixa da recepção aberto o paciente, o médico, o que fez e o
-- valor, já com o pagamento. A recepção só confere o caixa. Desfazer (des-conferir) tira do caixa enquanto ele está aberto.
-- O lançamento ligado à conta só se corrige pela conta (como as vendas da orientação).

alter table public.caixa_atendimentos add column if not exists conta_id uuid references public.contas(id);
create unique index if not exists caixa_atendimentos_conta_uk on public.caixa_atendimentos (conta_id) where conta_id is not null and not cancelado;
comment on column public.caixa_atendimentos.conta_id is 'Conta particular faturada pela agenda que gerou este lançamento (migração 0231).';

-- lançamento que veio de uma conta: só muda pela conta
create or replace function interno.tg_caixa_conta()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare v_conta uuid;
begin
  if tg_table_name = 'caixa_pagamentos' then
    select a.conta_id into v_conta from public.caixa_atendimentos a where a.id = new.atendimento_id;
  else
    v_conta := new.conta_id;
    if tg_op = 'UPDATE' and new.conta_id is distinct from old.conta_id then
      raise exception 'Não é permitido mudar a conta ligada a um lançamento do caixa.';
    end if;
  end if;
  if v_conta is not null and coalesce(current_setting('app.conta_caixa', true), '') <> 'on' then
    raise exception 'Este lançamento veio do faturamento da agenda: corrija pela Conta do paciente (agenda → 🧾 Fatura → Des-conferir).';
  end if;
  return new;
end $$;
drop trigger if exists conta_caixa on public.caixa_atendimentos;
create trigger conta_caixa before insert or update on public.caixa_atendimentos for each row execute function interno.tg_caixa_conta();
drop trigger if exists conta_caixa on public.caixa_pagamentos;
create trigger conta_caixa before insert or update on public.caixa_pagamentos for each row execute function interno.tg_caixa_conta();

-- Faturar a conta particular e lançar no caixa da recepção aberto
create or replace function public.conta_particular_faturar(p_conta uuid, p_forma text, p_parcelas int default 1, p_pagador text default null)
returns uuid
language plpgsql
security invoker
set search_path to ''
as $$
declare
  c public.contas; v_caixa uuid; v_at uuid; v_desc text; v_nome text; v_total numeric;
begin
  if not interno.tem_funcao('recepcao', 'faturamento', 'admin') then
    raise exception 'Só recepção, faturamento e administração faturam.';
  end if;
  select * into c from public.contas where id = p_conta for update;
  if not found then raise exception 'Conta não encontrada.'; end if;
  if c.convenio_id is not null then raise exception 'Esta guia é de convênio: use “Conferir TISS”.'; end if;
  if c.status::text <> 'aberta' then raise exception 'Esta conta já foi faturada.'; end if;
  select coalesce(sum(i.valor_total), 0), string_agg(i.descricao || case when i.quantidade <> 1 then ' x' || rtrim(to_char(i.quantidade, 'FM999990.99'), '.') else '' end, ' + ' order by i.criado_em)
  into v_total, v_desc
  from public.conta_itens i where i.conta_id = p_conta;
  if v_desc is null then raise exception 'A conta não tem itens: use 📋 Procedim. antes.'; end if;
  if exists (select 1 from public.conta_itens i where i.conta_id = p_conta and i.valor_unitario is null) then
    raise exception 'Há item sem preço na conta: confira a tabela particular.';
  end if;
  select id into v_caixa from public.caixas where setor = 'recepcao' and status = 'aberto' order by aberto_em desc limit 1;
  if v_caixa is null then raise exception 'O caixa da recepção não está aberto. Abra o caixa (menu 💵 Caixa) e fature de novo.'; end if;
  if v_total > 0 and coalesce(p_forma, '') not in ('dinheiro', 'pix', 'debito', 'credito_vista', 'credito_parcelado') then
    raise exception 'Escolha a forma de pagamento.';
  end if;
  select coalesce(nullif(trim(p.nome_social), ''), p.nome) into v_nome from public.pacientes p where p.id = c.paciente_id;

  perform set_config('app.conta_caixa', 'on', true);
  insert into public.caixa_atendimentos (caixa_id, paciente_nome, paciente_id, medico_id, descricao, valor, tabela, conta_id,
                                         cortesia, motivo_cortesia)
  values (v_caixa, v_nome, c.paciente_id, c.profissional_id, v_desc, v_total, 'particular', p_conta,
          v_total = 0, case when v_total = 0 then 'Sem cobrança na tabela (ex.: revisão, sessão de pacote já pago)' end)
  returning id into v_at;
  if v_total > 0 then
    insert into public.caixa_pagamentos (caixa_id, atendimento_id, forma, parcelas, valor, pagador)
    values (v_caixa, v_at, p_forma, case when p_forma = 'credito_parcelado' then greatest(coalesce(p_parcelas, 2), 2) else 1 end,
            v_total, nullif(trim(coalesce(p_pagador, '')), ''));
  end if;
  update public.contas set status = 'paga',
    forma_pagamento = case when v_total = 0 then 'cortesia' when p_forma like 'credito%' then 'credito' else p_forma end,
    parcelas = case when p_forma = 'credito_parcelado' then greatest(coalesce(p_parcelas, 2), 2) else 1 end,
    recebido_em = now()
  where id = p_conta;
  perform set_config('app.conta_caixa', 'off', true);
  return v_at;
end $$;
revoke execute on function public.conta_particular_faturar(uuid, text, int, text) from public, anon;
grant execute on function public.conta_particular_faturar(uuid, text, int, text) to authenticated;

-- Desfazer: tira do caixa (enquanto aberto) e volta a conta para "a conferir"
create or replace function public.conta_particular_desfazer(p_conta uuid, p_motivo text)
returns void
language plpgsql
security invoker
set search_path to ''
as $$
declare c public.contas; a public.caixa_atendimentos; v_quem uuid := interno.profissional_atual();
begin
  if not interno.tem_funcao('recepcao', 'faturamento', 'admin') then
    raise exception 'Só recepção, faturamento e administração desfazem o faturamento.';
  end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escreva o motivo.'; end if;
  select * into c from public.contas where id = p_conta for update;
  if not found or c.convenio_id is not null or c.status::text <> 'paga' then
    raise exception 'Só dá para desfazer uma conta particular já faturada.';
  end if;
  if exists (select 1 from public.repasses r where r.conta_id = p_conta and r.status::text <> 'cancelado') then
    raise exception 'Esta conta tem repasse ao médico lançado: cancele o repasse antes.';
  end if;
  select * into a from public.caixa_atendimentos where conta_id = p_conta and not cancelado;
  perform set_config('app.conta_caixa', 'on', true);
  if found then
    update public.caixa_pagamentos set cancelado = true, motivo_cancelamento = 'Faturamento desfeito: ' || trim(p_motivo),
      cancelado_por = v_quem, cancelado_em = now()
    where atendimento_id = a.id and not cancelado;
    update public.caixa_atendimentos set cancelado = true, motivo_cancelamento = 'Faturamento desfeito: ' || trim(p_motivo),
      cancelado_por = v_quem, cancelado_em = now()
    where id = a.id;
  end if;
  update public.contas set status = 'aberta', forma_pagamento = null, parcelas = null, recebido_em = null where id = p_conta;
  perform set_config('app.conta_caixa', 'off', true);
end $$;
revoke execute on function public.conta_particular_desfazer(uuid, text) from public, anon;
grant execute on function public.conta_particular_desfazer(uuid, text) to authenticated;
