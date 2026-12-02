-- =====================================================================
-- 0299 — Faturamento particular da agenda só entra no caixa da recepção de HOJE (02/12/2026)
-- Caso: a paciente Luna foi faturada pela agenda em 02/12 de manhã, mas o caixa de 01/12 ainda estava aberto e ela
-- caiu nele. Agora, se o caixa aberto for de outro dia, o sistema pede para fechar esse caixa e abrir o de hoje.
-- (Mesmo corpo da 0231, só muda a escolha do caixa.)
-- =====================================================================
create or replace function public.conta_particular_faturar(p_conta uuid, p_forma text, p_parcelas int default 1, p_pagador text default null)
returns uuid
language plpgsql
security invoker
set search_path to ''
as $$
declare
  c public.contas; v_caixa uuid; v_data date; v_at uuid; v_desc text; v_nome text; v_total numeric;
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
  select id, data into v_caixa, v_data from public.caixas where setor = 'recepcao' and status = 'aberto' order by aberto_em desc limit 1;
  if v_caixa is null then raise exception 'O caixa da recepção não está aberto. Abra o caixa (menu 💵 Caixa) e fature de novo.'; end if;
  -- 0299: só entra no caixa de HOJE (caso Luna, 02/12: o caixa de ontem ainda aberto recebeu um paciente de hoje)
  if v_data <> (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'O caixa da recepção que está aberto é de % (de outro dia). Feche esse caixa e abra o de hoje (menu 💵 Caixa) antes de faturar.',
      to_char(v_data, 'DD/MM/YYYY');
  end if;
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
