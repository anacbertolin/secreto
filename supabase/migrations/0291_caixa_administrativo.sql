-- =====================================================================
-- 0291 — Caixa do Administrativo ("cofre do Luciano") (pedido da dona, 02/12/2026)
--  * O dinheiro em ESPÉCIE dos caixas da recepção e da Orientação Cirúrgica entra aqui sozinho quando o caixa é APROVADO
--    (Luciano/Sol). Valor = dinheiro contado na gaveta − fundo de troco que ficou na gaveta + entregas do dia ao administrativo.
--    O fundo de troco não entra (é devolvido à Soraline todo fim de dia e volta à recepção no dia seguinte). PIX/cartão: banco.
--  * Saídas: pagamentos feitos com esse dinheiro e depósitos no banco (Luciano lança). Não deixa pagar mais que o saldo
--    (o Luciano aprova o caixa primeiro e depois paga — decisão da dona).
--  * Saldo inicial: o Luciano informa quanto tem guardado (uma vez).
--  * Quem usa: visão completa do caixa (Luciano, Soraline, Andrea — por enquanto — e administração).
--  * Caixas com data anterior a 02/12/2026 não geram entrada (esse dinheiro já está no saldo inicial).
--  * Caixa da recepção/orientação: nenhuma saída (despesa/entrega) pode ser maior que o dinheiro que está na gaveta.
--  * Os 3 pagamentos do administrativo lançados por engano no caixa da recepção de 02/12 (Segurança, Estacionamento,
--    Dra. Gisele) são cancelados lá e registrados aqui como saídas.
-- =====================================================================

create table public.adm_caixa_movimentos (
  id                  uuid primary key default gen_random_uuid(),
  data                date not null default (now() at time zone 'America/Sao_Paulo')::date,
  tipo                text not null check (tipo in ('saldo_inicial', 'entrada_caixa', 'pagamento', 'deposito')),
  valor               numeric(12,2) not null check (valor > 0),
  caixa_id            uuid unique references public.caixas(id),            -- entrada vinda de um caixa aprovado
  descricao           text not null check (length(trim(descricao)) > 1),
  beneficiario        text,
  comprovante_path    text,                                                -- foto do recibo/nota (bucket adm-comprovantes)
  cancelado           boolean not null default false,
  motivo_cancelamento text,
  cancelado_por       uuid references public.profissionais(id),
  cancelado_em        timestamptz,
  criado_por          uuid references public.profissionais(id) default interno.profissional_atual(),
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now(),
  check (not cancelado or coalesce(trim(motivo_cancelamento), '') <> '')
);
comment on table public.adm_caixa_movimentos is 'Caixa do Administrativo: dinheiro em espécie vindo dos caixas aprovados e pagamentos/depósitos feitos com ele.';
create index adm_caixa_mov_data_idx on public.adm_caixa_movimentos (data desc, criado_em desc);
create index adm_caixa_mov_criado_por_idx on public.adm_caixa_movimentos (criado_por);
create index adm_caixa_mov_cancelado_por_idx on public.adm_caixa_movimentos (cancelado_por);
create unique index adm_caixa_um_saldo_inicial on public.adm_caixa_movimentos ((true)) where tipo = 'saldo_inicial' and not cancelado;
create trigger atualizado_em before update on public.adm_caixa_movimentos for each row execute function interno.tg_atualizado_em();
create trigger auditoria after insert or update or delete on public.adm_caixa_movimentos for each row execute function interno.tg_auditoria();

alter table public.adm_caixa_movimentos enable row level security;
revoke all on public.adm_caixa_movimentos from anon;
revoke insert, update, delete, truncate on public.adm_caixa_movimentos from authenticated;   -- só pelas funções abaixo
create policy le on public.adm_caixa_movimentos for select to authenticated using ((select interno.caixa_papel('completa')));

create or replace function public.adm_caixa_saldo()
returns numeric language sql stable security definer set search_path = '' as $$
  select case when interno.caixa_papel('completa') then
    coalesce(sum(case when m.tipo in ('saldo_inicial', 'entrada_caixa') then m.valor else -m.valor end), 0)
  end
  from public.adm_caixa_movimentos m where not m.cancelado
$$;

-- saldo inicial: a pessoa informa quanto tem guardado AGORA; o sistema ajusta pelos movimentos já registrados
create or replace function public.adm_caixa_saldo_inicial(p_agora numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare v_mov numeric;
begin
  if not interno.caixa_papel('completa') then raise exception 'Você não tem acesso ao Caixa do Administrativo.'; end if;
  if p_agora is null or p_agora < 0 then raise exception 'Informe quanto dinheiro está guardado agora (pode ser 0).'; end if;
  if exists (select 1 from public.adm_caixa_movimentos where tipo = 'saldo_inicial' and not cancelado) then
    raise exception 'O saldo inicial já foi informado.';
  end if;
  select coalesce(sum(case when tipo = 'entrada_caixa' then valor else -valor end), 0) into v_mov
    from public.adm_caixa_movimentos where not cancelado;
  if p_agora - v_mov <= 0 then
    raise exception 'Com esse valor o saldo inicial ficaria zerado ou negativo. Confira o valor guardado.';
  end if;
  insert into public.adm_caixa_movimentos (tipo, valor, descricao, data)
  values ('saldo_inicial', p_agora - v_mov, 'Saldo inicial (dinheiro guardado quando o Caixa do Administrativo começou)',
          date '2026-12-02');
end $$;

create or replace function public.adm_caixa_lancar(p_tipo text, p_valor numeric, p_descricao text, p_beneficiario text,
                                                  p_comprovante text, p_data date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_saldo numeric;
begin
  if not interno.caixa_papel('completa') then raise exception 'Você não tem acesso ao Caixa do Administrativo.'; end if;
  if p_tipo not in ('pagamento', 'deposito') then raise exception 'Tipo inválido.'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'Informe o valor.'; end if;
  if coalesce(trim(p_descricao), '') = '' then raise exception 'Escreva o que foi pago.'; end if;
  select coalesce(sum(case when tipo in ('saldo_inicial', 'entrada_caixa') then valor else -valor end), 0) into v_saldo
    from public.adm_caixa_movimentos where not cancelado;
  if p_valor > v_saldo then
    raise exception 'O Caixa do Administrativo só tem R$ % agora. Aprove o caixa antes de pagar (o dinheiro entra na aprovação).',
      to_char(v_saldo, 'FM999G999G990D00');
  end if;
  insert into public.adm_caixa_movimentos (tipo, valor, descricao, beneficiario, comprovante_path, data, criado_por)
  values (p_tipo, p_valor, trim(p_descricao), nullif(trim(coalesce(p_beneficiario, '')), ''), nullif(p_comprovante, ''),
          coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date), interno.profissional_atual())
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.adm_caixa_cancelar(p_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare m record;
begin
  if not interno.caixa_papel('completa') then raise exception 'Você não tem acesso ao Caixa do Administrativo.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escreva o motivo.'; end if;
  select * into m from public.adm_caixa_movimentos where id = p_id for update;
  if m.id is null or m.cancelado then raise exception 'Lançamento não encontrado ou já cancelado.'; end if;
  if m.tipo = 'entrada_caixa' then raise exception 'A entrada de um caixa aprovado não se cancela aqui: reabra o caixa (só a administração).'; end if;
  update public.adm_caixa_movimentos set cancelado = true, motivo_cancelamento = trim(p_motivo),
    cancelado_por = interno.profissional_atual(), cancelado_em = now() where id = p_id;
end $$;

revoke execute on function public.adm_caixa_saldo(), public.adm_caixa_saldo_inicial(numeric),
  public.adm_caixa_lancar(text, numeric, text, text, text, date), public.adm_caixa_cancelar(uuid, text) from public, anon;
grant execute on function public.adm_caixa_saldo(), public.adm_caixa_saldo_inicial(numeric),
  public.adm_caixa_lancar(text, numeric, text, text, text, date), public.adm_caixa_cancelar(uuid, text) to authenticated;

-- ---------- entrada automática quando um caixa é aprovado ----------
create or replace function interno.adm_caixa_valor_do_caixa(p_caixa uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select greatest(0,
           coalesce(c.dinheiro_recebido, c.contado_dinheiro, 0)
         - (c.fundo_troco - coalesce((select sum(s.valor) from public.caixa_saidas s where s.caixa_id = c.id and not s.cancelado and s.tipo = 'entrega_fundo'), 0))
         + coalesce((select sum(s.valor) from public.caixa_saidas s where s.caixa_id = c.id and not s.cancelado and s.tipo = 'entrega_adm'), 0))
  from public.caixas c where c.id = p_caixa
$$;

create or replace function interno.tg_adm_caixa_entrada()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v numeric;
begin
  if new.status = 'aprovado' and old.status is distinct from 'aprovado' and new.data >= date '2026-12-02' then
    v := interno.adm_caixa_valor_do_caixa(new.id);
    if v > 0 then
      insert into public.adm_caixa_movimentos (tipo, valor, caixa_id, descricao, data, criado_por)
      values ('entrada_caixa', v, new.id,
              'Dinheiro do caixa ' || case new.setor when 'orientacao' then 'da Orientação Cirúrgica' else 'da recepção' end
              || ' de ' || to_char(new.data, 'DD/MM/YYYY'),
              (now() at time zone 'America/Sao_Paulo')::date, interno.profissional_atual())
      on conflict (caixa_id) do update set valor = excluded.valor, cancelado = false, motivo_cancelamento = null,
        cancelado_por = null, cancelado_em = null;
    end if;
  elsif old.status = 'aprovado' and new.status is distinct from 'aprovado' then
    -- caixa reaberto depois de aprovado: a entrada sai do Caixa do Administrativo até aprovar de novo
    update public.adm_caixa_movimentos set cancelado = true, motivo_cancelamento = 'Caixa reaberto para correção',
      cancelado_em = now() where caixa_id = new.id and not cancelado;
  end if;
  return new;
end $$;
create trigger adm_caixa_entrada after update of status on public.caixas
  for each row execute function interno.tg_adm_caixa_entrada();
revoke execute on function interno.tg_adm_caixa_entrada(), interno.adm_caixa_valor_do_caixa(uuid) from public, anon, authenticated;

-- ---------- trava: saída do caixa da recepção/orientação não pode passar do dinheiro na gaveta ----------
create or replace function interno.tg_caixa_saida_limite()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_gaveta numeric;
begin
  if new.cancelado then return new; end if;
  select c.fundo_troco
       + coalesce((select sum(p.valor) from public.caixa_pagamentos p where p.caixa_id = c.id and p.forma = 'dinheiro' and not p.cancelado), 0)
       - coalesce((select sum(s.valor) from public.caixa_saidas s where s.caixa_id = c.id and not s.cancelado and s.id <> new.id), 0)
    into v_gaveta from public.caixas c where c.id = new.caixa_id;
  if new.valor > v_gaveta + 0.004 then
    raise exception 'Na gaveta só tem R$ % agora. Pagamento do administrativo não se lança aqui: use o “Caixa do administrativo”.',
      to_char(greatest(v_gaveta, 0), 'FM999G999G990D00');
  end if;
  return new;
end $$;
create trigger limite_gaveta before insert on public.caixa_saidas for each row execute function interno.tg_caixa_saida_limite();
revoke execute on function interno.tg_caixa_saida_limite() from public, anon, authenticated;

-- ---------- comprovantes (fotos de recibo/nota) ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('adm-comprovantes', 'adm-comprovantes', false, 20971520)
on conflict (id) do nothing;
drop policy if exists adm_comprovantes_le on storage.objects;
create policy adm_comprovantes_le on storage.objects for select to authenticated
  using (bucket_id = 'adm-comprovantes' and (select interno.caixa_papel('completa')));
drop policy if exists adm_comprovantes_envia on storage.objects;
create policy adm_comprovantes_envia on storage.objects for insert to authenticated
  with check (bucket_id = 'adm-comprovantes' and (select interno.caixa_papel('completa')));

-- ---------- 02/12: os 3 pagamentos do administrativo saem do caixa da recepção e vêm para cá ----------
do $$
declare s record;
begin
  for s in select cs.* from public.caixa_saidas cs join public.caixas c on c.id = cs.caixa_id
           where c.setor = 'recepcao' and c.data = date '2026-12-02' and c.status = 'aberto' and not cs.cancelado
             and cs.tipo = 'despesa' and cs.motivo in ('Segurança Leitão', 'Estacionamento', 'Drª Gisele ( cirurgia)')
  loop
    update public.caixa_saidas set cancelado = true,
      motivo_cancelamento = 'Pagamento do administrativo (fora da gaveta) — passado para o Caixa do Administrativo'
    where id = s.id;
    insert into public.adm_caixa_movimentos (tipo, valor, descricao, beneficiario, data, criado_por, criado_em)
    values ('pagamento', s.valor, s.motivo, null, date '2026-12-02', s.criado_por, s.criado_em);
  end loop;
end $$;
