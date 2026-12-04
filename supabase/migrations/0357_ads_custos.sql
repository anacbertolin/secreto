-- 0357 — Custo por paciente dos anúncios (aba "Site e Google Ads", 04/12/2026, passo 3 pedido pelo Dr. Gelson).
-- Um script dentro do Google Ads (Ferramentas → Scripts, roda 1x por dia) envia gasto, cliques e impressões dos últimos
-- 30 dias por dia × campanha × cidade (loc_id = '' é o total da campanha) para a função Edge `ads-custos`, que grava aqui.
-- O CRM cruza com as conversas da Central que vieram do anúncio (site_cliques, 0343) e o que viraram (whatsapp_analises).

create table if not exists public.ads_custos (
  dia          date not null,
  campanha_id  text not null check (campanha_id ~ '^[0-9]{1,20}$'),
  loc_id       text not null default '' check (loc_id ~ '^[0-9]{0,20}$'),
  cliques      integer not null default 0,
  impressoes   integer not null default 0,
  custo        numeric(12,2) not null default 0,
  conversoes_google numeric(12,2) not null default 0,
  atualizado_em timestamptz not null default now(),
  primary key (dia, campanha_id, loc_id)
);
comment on table public.ads_custos is 'Gasto diário do Google Ads por campanha e cidade (0357). Gravado só pela função ads-custos.';
alter table public.ads_custos enable row level security;
revoke all on public.ads_custos from anon, authenticated;
grant select on public.ads_custos to authenticated;
drop policy if exists ads_custos_ver on public.ads_custos;
create policy ads_custos_ver on public.ads_custos for select to authenticated using ((select interno.pode_ver_crm()));

-- Gravação (só a função Edge, com a mesma chave das conversões)
create or replace function public.ads_custos_gravar(p_chave text, p_linhas jsonb)
returns integer
language plpgsql security definer set search_path to '' as $$
declare n integer := 0; r jsonb;
begin
  if p_chave is null or p_chave is distinct from (select k.chave from interno.ads_conversoes_chave k) then
    raise exception 'chave inválida';
  end if;
  if jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) > 20000 then
    raise exception 'formato inválido';
  end if;
  for r in select * from jsonb_array_elements(p_linhas) loop
    insert into public.ads_custos (dia, campanha_id, loc_id, cliques, impressoes, custo, conversoes_google, atualizado_em)
    values ((r->>'dia')::date, r->>'campanha_id', coalesce(r->>'loc_id', ''),
            coalesce((r->>'cliques')::integer, 0), coalesce((r->>'impressoes')::integer, 0),
            round(coalesce((r->>'custo')::numeric, 0), 2), round(coalesce((r->>'conversoes')::numeric, 0), 2), now())
    on conflict (dia, campanha_id, loc_id) do update set
      cliques = excluded.cliques, impressoes = excluded.impressoes, custo = excluded.custo,
      conversoes_google = excluded.conversoes_google, atualizado_em = now();
    -- nome da campanha (campanhas novas aparecem sozinhas)
    if nullif(r->>'campanha_nome', '') is not null then
      insert into public.ads_campanhas (id, nome) values (r->>'campanha_id', left(r->>'campanha_nome', 200))
      on conflict (id) do update set nome = excluded.nome;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.ads_custos_gravar(text, jsonb) from public, anon, authenticated;
grant execute on function public.ads_custos_gravar(text, jsonb) to service_role;

-- Relatório: por campanha e cidade no período. Só gestão (pode_ver_crm).
-- conversas = conversas da Central ligadas a um clique de anúncio; marcadas = dessas, as que a IA viu marcar consulta.
create or replace function public.crm_anuncios(p_de date, p_ate date)
returns table (campanha text, cidade text, custo numeric, cliques bigint, impressoes bigint,
               conversas bigint, marcadas bigint, custo_por_conversa numeric, custo_por_marcada numeric, atualizado_em timestamptz)
language plpgsql stable security definer set search_path to '' as $$
#variable_conflict use_column
begin
  if not interno.pode_ver_crm() then raise exception 'sem permissão'; end if;
  return query
  with gasto as (
    select g.campanha_id, g.loc_id, sum(g.custo) custo, sum(g.cliques) cliques, sum(g.impressoes) impressoes,
           max(g.atualizado_em) atualizado_em
      from public.ads_custos g
     where g.dia between p_de and p_ate
     group by 1, 2
  ),
  contatos as (
    select c.utm_campaign as campanha_id, coalesce(c.loc, '') as loc_id,
           count(distinct c.conversa_id) conversas,
           count(distinct c.conversa_id) filter (where exists (
             select 1 from public.whatsapp_analises a where a.conversa_id = c.conversa_id and a.desfecho = 'marcou')) marcadas
      from public.site_cliques c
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
         case when j.loc_id = '' then 'Total da campanha' else coalesce(al.cidade, 'Outro local (' || j.loc_id || ')') end,
         j.custo, j.cliques::bigint, j.impressoes::bigint, j.conversas::bigint, j.marcadas::bigint,
         case when j.conversas > 0 then round(j.custo / j.conversas, 2) end,
         case when j.marcadas > 0 then round(j.custo / j.marcadas, 2) end,
         j.atualizado_em
    from juntos j
    left join public.ads_campanhas ac on ac.id = j.campanha_id
    left join public.ads_locais al on al.id = j.loc_id
   order by 1, (j.loc_id = '') desc, j.custo desc;
end $$;
revoke execute on function public.crm_anuncios(date, date) from public, anon;
grant execute on function public.crm_anuncios(date, date) to authenticated;
