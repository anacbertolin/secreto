-- 0359 — CRM → Anúncios agrupa por NOME do lugar (aba "Site e Google Ads", 04/12/2026): o Google usa mais de um código
-- para a mesma cidade (ex.: 1001652 e 9199083 = Nova Iguaçu). Também acerta os acentos dos nomes que vieram do Google.
update public.ads_locais set cidade = case cidade
  when 'Nova Iguacu' then 'Nova Iguaçu' when 'Sao Joao de Meriti' then 'São João de Meriti'
  when 'Nilopolis' then 'Nilópolis' else cidade end
 where cidade in ('Nova Iguacu', 'Sao Joao de Meriti', 'Nilopolis');

create or replace function public.crm_anuncios(p_de date, p_ate date)
returns table (campanha text, cidade text, custo numeric, cliques bigint, impressoes bigint,
               conversas bigint, marcadas bigint, custo_por_conversa numeric, custo_por_marcada numeric, atualizado_em timestamptz)
language plpgsql stable security definer set search_path to '' as $$
#variable_conflict use_column
begin
  if not interno.pode_ver_crm() then raise exception 'sem permissão'; end if;
  return query
  with gasto as (
    select g.campanha_id,
           case when g.loc_id = '' then '' else coalesce(al.cidade, 'Outro local (' || g.loc_id || ')') end loc_id,
           sum(g.custo) custo, sum(g.cliques) cliques, sum(g.impressoes) impressoes, max(g.atualizado_em) atualizado_em
      from public.ads_custos g
      left join public.ads_locais al on al.id = g.loc_id
     where g.dia between p_de and p_ate
     group by 1, 2
  ),
  contatos as (
    select c.utm_campaign as campanha_id,
           case when coalesce(c.loc, '') = '' then '' else coalesce(al.cidade, 'Outro local (' || c.loc || ')') end as loc_id,
           count(distinct c.conversa_id) conversas,
           count(distinct c.conversa_id) filter (where exists (
             select 1 from public.whatsapp_analises a where a.conversa_id = c.conversa_id and a.desfecho = 'marcou')) marcadas
      from public.site_cliques c
      left join public.ads_locais al on al.id = c.loc
     where c.conversa_id is not null
       and (c.gclid is not null or c.gbraid is not null or c.wbraid is not null or lower(c.utm_medium) = 'cpc')
       and (c.criado_em at time zone 'America/Sao_Paulo')::date between p_de and p_ate
     group by 1, 2
  ),
  -- cidades: as linhas por cidade (loc_id <> ''); a linha "Total" de cada campanha usa loc_id = ''
  juntos as (
    select coalesce(g.campanha_id, k.campanha_id) campanha_id, coalesce(g.loc_id, k.loc_id) loc_id,
           coalesce(g.custo, 0) custo, coalesce(g.cliques, 0) cliques, coalesce(g.impressoes, 0) impressoes,
           coalesce(k.conversas, 0) conversas, coalesce(k.marcadas, 0) marcadas, g.atualizado_em
      from (select * from gasto where loc_id <> '') g
      full join (select * from contatos where loc_id <> '') k on k.campanha_id = g.campanha_id and k.loc_id = g.loc_id
    union all
    select coalesce(t.campanha_id, k.campanha_id), '' loc_id, coalesce(t.custo, 0), coalesce(t.cliques, 0),
           coalesce(t.impressoes, 0), coalesce(k.conversas, 0), coalesce(k.marcadas, 0), t.atualizado_em
      from (select * from gasto where loc_id = '') t
      full join (select x.campanha_id, sum(x.conversas) conversas, sum(x.marcadas) marcadas from contatos x group by 1) k
        on k.campanha_id = t.campanha_id
  )
  select coalesce(ac.nome, nullif(j.campanha_id, ''), 'Sem campanha identificada'),
         case when j.loc_id = '' then 'Total da campanha' else j.loc_id end,
         j.custo, j.cliques::bigint, j.impressoes::bigint, j.conversas::bigint, j.marcadas::bigint,
         case when j.conversas > 0 then round(j.custo / j.conversas, 2) end,
         case when j.marcadas > 0 then round(j.custo / j.marcadas, 2) end,
         j.atualizado_em
    from juntos j
    left join public.ads_campanhas ac on ac.id = j.campanha_id
   order by 1, (j.loc_id = '') desc, j.custo desc;
end $$;
revoke execute on function public.crm_anuncios(date, date) from public, anon;
grant execute on function public.crm_anuncios(date, date) to authenticated;
