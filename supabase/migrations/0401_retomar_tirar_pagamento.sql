-- 0401 — "🔁 Retomar hoje" v3 (pedido da aba Robôs, aprovado pela Ana Carolina, 04/12/2026).
-- 1) Botão "Tirar da lista" (guarda quem e quando; volta só se o paciente escrever de novo).
-- 2) Sai sozinho quando o paciente recusou (interno.conversa_recusou, 0398).
-- 3) Convênio / particular / não disse (interno.conversa_pagamento, 0398) com a sugestão certa para cada um.
create table if not exists public.anuncio_retomar_tirados (
  conversa_id  uuid primary key references public.whatsapp_conversas(id) on delete cascade,
  tirado_por   uuid references public.profissionais(id),
  tirado_em    timestamptz not null default now()
);
alter table public.anuncio_retomar_tirados enable row level security;
revoke all on public.anuncio_retomar_tirados from anon, authenticated;
grant select on public.anuncio_retomar_tirados to authenticated;
drop policy if exists tirados_ver on public.anuncio_retomar_tirados;
create policy tirados_ver on public.anuncio_retomar_tirados for select to authenticated
  using ((select interno.tem_funcao('recepcao', 'admin')) or (select interno.pode_ver_crm()));

create or replace function public.anuncio_retomar_tirar(p_conversa uuid)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not interno.tem_funcao('recepcao', 'admin') then raise exception 'sem permissão'; end if;
  insert into public.anuncio_retomar_tirados (conversa_id, tirado_por, tirado_em)
  values (p_conversa, interno.eu_profissional(), now())
  on conflict (conversa_id) do update set tirado_por = excluded.tirado_por, tirado_em = excluded.tirado_em;
end $$;
revoke execute on function public.anuncio_retomar_tirar(uuid) from public, anon;
grant execute on function public.anuncio_retomar_tirar(uuid) to authenticated;

drop function if exists public.anuncio_retomar();
create function public.anuncio_retomar()
returns table (conversa_id uuid, contato text, catarata boolean, ultima_do_paciente timestamptz, ultima_da_clinica timestamptz,
               situacao text, sugestao text, passou_24h boolean, pagamento text, plano text, aviso text)
language sql stable security definer set search_path to '' as $$
  with cir as (
    select * from interno.conversas_cirurgia(now() - interval '3 days', now() + interval '1 minute')
     where not marcou
  ), info as (
    select c.conversa_id, c.catarata,
           split_part(coalesce(nullif(trim(w.nome_salvo), ''), nullif(trim(w.nome_contato), ''), ''), ' ', 1) nome,
           (select max(m.quando) from public.whatsapp_mensagens m where m.conversa_id = c.conversa_id and m.direcao = 'recebida') ult_pac,
           (select max(m.quando) from public.whatsapp_mensagens m where m.conversa_id = c.conversa_id and m.direcao = 'enviada') ult_cli,
           (select a.desfecho from public.whatsapp_analises a where a.conversa_id = c.conversa_id order by a.criado_em desc limit 1) desfecho,
           (select t.tirado_em from public.anuncio_retomar_tirados t where t.conversa_id = c.conversa_id) tirado_em,
           pg.tipo pag, pg.plano
      from cir c join public.whatsapp_conversas w on w.id = c.conversa_id
      cross join lateral interno.conversa_pagamento(c.conversa_id) pg
     where not interno.conversa_recusou(c.conversa_id)
  )
  select i.conversa_id, coalesce(nullif(i.nome, ''), 'Paciente'), i.catarata, i.ult_pac, i.ult_cli,
         case when i.ult_cli is null or i.ult_pac > i.ult_cli then 'sem_resposta_da_clinica' else 'paciente_parou' end,
         case when i.ult_cli is null or i.ult_pac > i.ult_cli
              then 'Responder agora: o paciente está esperando a clínica.'
              when i.pag = 'convenio' then
                   'Olá' || case when i.nome <> '' then ', ' || i.nome else '' end || '! Separei um horário para a sua avaliação' || case when i.catarata then ' da catarata' else '' end ||
                   ' pelo seu convênio: ___ às ___. É só trazer a carteirinha e um documento com foto. Se ainda não conferimos a sua ' ||
                   'carteirinha, me manda uma foto dela (ou os 4 primeiros números) que eu confirmo a rede. Quer que eu deixe reservado ' ||
                   'no seu nome? Se não puder, é só me avisar que eu troco o horário. 😊'
              when i.pag = 'particular' then
                   'Olá' || case when i.nome <> '' then ', ' || i.nome else '' end || '! Separei um horário para a sua avaliação' || case when i.catarata then ' da catarata' else '' end ||
                   ': ___ às ___. A consulta é R$ 250 no PIX ou R$ 280 no cartão. Quer que eu deixe reservado no seu nome? ' ||
                   'Se não puder, é só me avisar que eu troco o horário. 😊'
              else 'Olá' || case when i.nome <> '' then ', ' || i.nome else '' end || '! Separei um horário para a sua avaliação' || case when i.catarata then ' da catarata' else '' end ||
                   ': ___ às ___. Pode ser pelo seu convênio ou particular (R$ 250 no PIX ou R$ 280 no cartão). Como prefere? ' ||
                   'Se não puder nesse horário, é só me avisar que eu troco. 😊' end,
         coalesce(i.ult_pac < now() - interval '24 hours', true),
         coalesce(i.pag, 'nao_disse'), i.plano,
         case when i.pag = 'convenio' and i.plano ~* 'unimed' then 'Unimed: só Dr. Gelson ou Dra. Gisele' end
    from info i
   where ((select interno.tem_funcao('recepcao', 'admin')) or (select interno.pode_ver_crm()))
     and coalesce(i.desfecho, 'em_andamento') in ('em_andamento', 'nao_marcou', 'so_duvida')
     and (i.tirado_em is null or i.ult_pac > i.tirado_em)
     and (
       ((i.ult_cli is null or i.ult_pac > i.ult_cli) and i.ult_pac < now() - interval '15 minutes')
       or (i.ult_cli >= i.ult_pac and i.ult_cli < now() - interval '1 hour')
     )
   order by (i.ult_cli is null or i.ult_pac > i.ult_cli) desc, i.catarata desc, greatest(i.ult_pac, i.ult_cli) desc
$$;
revoke execute on function public.anuncio_retomar() from public, anon;
grant execute on function public.anuncio_retomar() to authenticated;
