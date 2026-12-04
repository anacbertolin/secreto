-- 04/12/2026 (pedido da dona): excluir e-mail. A conversa vai para a Lixeira do sistema (pode ser restaurada) e é
-- apagada de vez depois de 30 dias. Quem vê a caixa pode excluir. Se chegar e-mail novo na conversa, ela volta
-- sozinha para a Entrada (como no Gmail). Nada muda no Google.
alter table public.email_conversas
  add column if not exists excluida_em timestamptz,
  add column if not exists excluida_por uuid references public.profissionais(id) on delete set null;
create index if not exists email_conversas_excluida_idx on public.email_conversas (caixa_id, excluida_em) where excluida_em is not null;
create index if not exists email_conversas_excluida_por_idx on public.email_conversas (excluida_por) where excluida_por is not null;

create or replace function public.email_excluir(p_conversa uuid, p_excluir boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
declare v_caixa uuid;
begin
  select caixa_id into v_caixa from public.email_conversas where id = p_conversa;
  if v_caixa is null or not interno.email_pode_caixa(v_caixa) then
    raise exception 'Você não tem acesso a esta caixa de e-mail.' using errcode = '42501';
  end if;
  update public.email_conversas
     set excluida_em = case when p_excluir then now() end,
         excluida_por = case when p_excluir then interno.profissional_atual() end,
         nao_lida = case when p_excluir then false else nao_lida end
   where id = p_conversa;
end $$;
revoke all on function public.email_excluir(uuid, boolean) from public, anon;
grant execute on function public.email_excluir(uuid, boolean) to authenticated;

-- E-mail novo recebido numa conversa excluída: ela sai da Lixeira
create or replace function interno.email_tirar_da_lixeira()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.direcao = 'recebida' then
    update public.email_conversas set excluida_em = null, excluida_por = null
     where id = new.conversa_id and excluida_em is not null;
  end if;
  return new;
end $$;
revoke all on function interno.email_tirar_da_lixeira() from public, anon, authenticated;
drop trigger if exists email_tirar_da_lixeira on public.email_mensagens;
create trigger email_tirar_da_lixeira after insert on public.email_mensagens
  for each row execute function interno.email_tirar_da_lixeira();

-- Contagem (não lidas / sem resposta) ignora a Lixeira
create or replace function public.email_contagem()
 returns table(caixa_id uuid, nao_lidas bigint, sem_resposta bigint)
 language sql stable security definer set search_path to ''
as $function$
  select c.id,
         count(v.id) filter (where v.nao_lida and not v.arquivada),
         count(v.id) filter (where not v.arquivada and v.ultima_recebida_em is not null
                               and v.ultima_recebida_em < now() - interval '2 days'
                               and (v.ultima_enviada_em is null or v.ultima_enviada_em < v.ultima_recebida_em))
    from public.email_caixas c
    left join public.email_conversas v on v.caixa_id = c.id and v.excluida_em is null
   where c.ativo and interno.email_pode_caixa(c.id)
   group by c.id
$function$;

-- Esvazia a Lixeira: apaga de vez o que está lá há mais de 30 dias (todo dia às 4h17 de Brasília)
create or replace function interno.email_esvaziar_lixeira()
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from public.email_conversas where excluida_em < now() - interval '30 days';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function interno.email_esvaziar_lixeira() from public, anon, authenticated;
select cron.unschedule('email-esvaziar-lixeira') where exists (select 1 from cron.job where jobname = 'email-esvaziar-lixeira');
select cron.schedule('email-esvaziar-lixeira', '17 7 * * *', 'select interno.email_esvaziar_lixeira()');
