-- 0277 — Boletos da nota de fornecedor aparecem ASSIM QUE A NOTA CHEGA (pedido da dona, 02/12/2026),
-- mesmo antes da conferência dos produtos novos. Assim nenhum vencimento se perde se a conferência atrasar.
-- * notas_recebidas ganha numero e duplicatas (lidos do XML por gatilho).
-- * nota_recebida_boleto marca pago/desfaz enquanto a nota não entrou no estoque.
-- * Quando a nota entra (nota_entrada_importar ou automática), o "pago" já marcado passa para notas_entrada.
alter table public.notas_recebidas
  add column numero text,
  add column duplicatas jsonb not null default '[]';

create or replace function interno.tg_recebida_boletos()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_antes jsonb := case when tg_op = 'UPDATE' then old.duplicatas else '[]' end;
begin
  if new.xml is not null and (tg_op = 'INSERT' or new.xml is distinct from old.xml or new.numero is null) then
    begin
      v := interno.nfe_ler(new.xml);
      new.numero := coalesce(v->>'numero', new.numero);
      -- mantém o "pago" que já tinha sido marcado
      new.duplicatas := coalesce((select jsonb_agg(d || coalesce((select jsonb_build_object('pago_em', o->>'pago_em', 'pago_por', o->>'pago_por')
                                   from jsonb_array_elements(v_antes) o where o->>'numero' = d->>'numero' and o->>'pago_em' is not null), '{}') order by ord)
                                  from jsonb_array_elements(coalesce(v->'duplicatas', '[]')) with ordinality as t(d, ord)), '[]');
    exception when others then null;
    end;
  end if;
  return new;
end $$;
create trigger notas_recebidas_boletos before insert or update of xml on public.notas_recebidas
  for each row execute function interno.tg_recebida_boletos();

-- ao entrar no estoque, leva o "pago" marcado antes da conferência
create or replace function interno.tg_entrada_pagos()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  select duplicatas into r from public.notas_recebidas where chave = new.chave;
  if r is not null and exists (select 1 from jsonb_array_elements(r) o where o->>'pago_em' is not null) then
    new.duplicatas := (select jsonb_agg(d || coalesce((select jsonb_build_object('pago_em', o->>'pago_em', 'pago_por', o->>'pago_por')
                         from jsonb_array_elements(r) o where o->>'numero' = d->>'numero' and o->>'pago_em' is not null), '{}') order by ord)
                       from jsonb_array_elements(new.duplicatas) with ordinality as t(d, ord));
  end if;
  return new;
end $$;
create trigger notas_entrada_pagos before insert on public.notas_entrada
  for each row execute function interno.tg_entrada_pagos();

create or replace function public.nota_recebida_boleto(p_chave text, p_numero text, p_pago boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not interno.tem_funcao('faturamento', 'admin') then
    raise exception 'Só o faturamento marca boleto como pago.';
  end if;
  update public.notas_recebidas n
     set duplicatas = (select jsonb_agg(case when d->>'numero' = p_numero
                         then d || jsonb_build_object('pago_em', case when p_pago then to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') end,
                                                      'pago_por', case when p_pago then interno.profissional_atual() end)
                         else d end order by ord)
                       from jsonb_array_elements(n.duplicatas) with ordinality as t(d, ord)),
         atualizada_em = now()
   where n.chave = p_chave and n.nota_entrada_id is null
     and exists (select 1 from jsonb_array_elements(n.duplicatas) d where d->>'numero' = p_numero);
  if not found then raise exception 'Boleto não encontrado (a nota pode já ter entrado no estoque — atualize a tela).'; end if;
end $$;
revoke execute on function interno.tg_recebida_boletos(), interno.tg_entrada_pagos() from public, anon, authenticated;
revoke execute on function public.nota_recebida_boleto(text, text, boolean) from public, anon;
grant execute on function public.nota_recebida_boleto(text, text, boolean) to authenticated;

-- preenche as notas que já chegaram (o gatilho lê o XML)
update public.notas_recebidas set xml = xml where xml is not null and situacao <> 'antiga';
