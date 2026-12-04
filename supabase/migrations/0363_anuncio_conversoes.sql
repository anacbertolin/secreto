-- 0363 — Marcações lançadas com "📅 Marquei" (0362) passam a contar: no envio diário ao Google Ads ("Consulta marcada
-- (sistema)") e na aba CRM → Anúncios, que ganha "Vieram" e "Custo por paciente que veio" (aba "Site e Google Ads", 04/12/2026).
create or replace function public.ads_conversoes_csv(p_chave text)
returns text
language plpgsql stable security definer set search_path to '' as $$
declare v text; v_modelo boolean;
begin
  if p_chave is null or p_chave is distinct from (select k.chave from interno.ads_conversoes_chave k) then
    raise exception 'chave inválida';
  end if;
  select coalesce(k.modelo_ate > now(), false) into v_modelo from interno.ads_conversoes_chave k;
  select string_agg(format('%s,%s,%s', x.gclid, 'Consulta marcada (sistema)',
                           to_char(x.quando at time zone 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI:SS') || '-03:00'),
                    E'\n' order by x.quando)
    into v
    from (select y.gclid, min(y.quando) as quando from (
            -- a IA viu a consulta combinada na conversa
            select c.gclid, a.criado_em as quando
              from public.site_cliques c
              join public.whatsapp_analises a on a.conversa_id = c.conversa_id
             where a.desfecho = 'marcou' and a.criado_em >= c.criado_em
               and c.gclid is not null and c.gclid ~ '^[A-Za-z0-9_-]+$' and c.criado_em > now() - interval '85 days'
            union all
            -- a telefonia lançou com "📅 Marquei" (0362)
            select c.gclid, m.criado_em
              from public.site_cliques c
              join public.anuncio_marcacoes m on m.conversa_id = c.conversa_id
             where m.situacao <> 'desmarcou' and m.criado_em >= c.criado_em
               and c.gclid is not null and c.gclid ~ '^[A-Za-z0-9_-]+$' and c.criado_em > now() - interval '85 days'
           ) y group by y.gclid) x;
  if v_modelo then
    v := concat_ws(E'\n', v, format('TESTE_CONFIGURACAO_NAO_IMPORTAR,Consulta marcada (sistema),%s',
                                    to_char(now() at time zone 'America/Sao_Paulo' - interval '1 hour', 'YYYY-MM-DD HH24:MI:SS') || '-03:00'));
  end if;
  return 'Google Click ID,Conversion Name,Conversion Time' || coalesce(E'\n' || v, '') || E'\n';
end $$;
revoke execute on function public.ads_conversoes_csv(text) from public, anon, authenticated;
grant execute on function public.ads_conversoes_csv(text) to service_role;


drop function if exists public.crm_anuncios(date, date);
create or replace function public.crm_anuncios(p_de date, p_ate date)
returns table (campanha text, cidade text, custo numeric, cliques bigint, impressoes bigint,
               conversas bigint, marcadas bigint, vieram bigint, custo_por_conversa numeric, custo_por_marcada numeric,
               custo_por_veio numeric, atualizado_em timestamptz)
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
             select 1 from public.whatsapp_analises a where a.conversa_id = c.conversa_id and a.desfecho = 'marcou')
             or exists (select 1 from public.anuncio_marcacoes m where m.conversa_id = c.conversa_id and m.situacao <> 'desmarcou')) marcadas,
           count(distinct c.conversa_id) filter (where exists (
             select 1 from public.anuncio_marcacoes m where m.conversa_id = c.conversa_id and m.situacao = 'veio')) vieram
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
           coalesce(k.conversas, 0) conversas, coalesce(k.marcadas, 0) marcadas, coalesce(k.vieram, 0) vieram, g.atualizado_em
      from (select * from gasto where loc_id <> '') g
      full join (select * from contatos where loc_id <> '') k on k.campanha_id = g.campanha_id and k.loc_id = g.loc_id
    union all
    select coalesce(t.campanha_id, k.campanha_id), '' loc_id, coalesce(t.custo, 0), coalesce(t.cliques, 0),
           coalesce(t.impressoes, 0), coalesce(k.conversas, 0), coalesce(k.marcadas, 0), coalesce(k.vieram, 0), t.atualizado_em
      from (select * from gasto where loc_id = '') t
      full join (select x.campanha_id, sum(x.conversas) conversas, sum(x.marcadas) marcadas, sum(x.vieram) vieram from contatos x group by 1) k
        on k.campanha_id = t.campanha_id
  )
  select coalesce(ac.nome, nullif(j.campanha_id, ''), 'Sem campanha identificada'),
         case when j.loc_id = '' then 'Total da campanha' else j.loc_id end,
         j.custo, j.cliques::bigint, j.impressoes::bigint, j.conversas::bigint, j.marcadas::bigint, j.vieram::bigint,
         case when j.conversas > 0 then round(j.custo / j.conversas, 2) end,
         case when j.marcadas > 0 then round(j.custo / j.marcadas, 2) end,
         case when j.vieram > 0 then round(j.custo / j.vieram, 2) end,
         j.atualizado_em
    from juntos j
    left join public.ads_campanhas ac on ac.id = j.campanha_id
   order by 1, (j.loc_id = '') desc, j.custo desc;
end $$;
revoke execute on function public.crm_anuncios(date, date) from public, anon;
grant execute on function public.crm_anuncios(date, date) to authenticated;
