-- 0413 — Valor estimado de cada paciente do anúncio (pedido do Dr. Gelson, 04/12/2026).
-- Cada "📅 Marquei" ganha um valor pela tabela de preços (vinda da Micrologos), pelo convênio e pelo tipo.
-- Regras (estimativa, medianas para não distorcer):
--   consulta  → particular: R$ 250 (ou a consulta do médico escolhido, se houver na tabela: Dr. Gelson 350, Dr. Renato 500…);
--               convênio: maior preço de consulta daquele convênio.
--   retorno   → 0.
--   exame     → mediana dos exames do convênio (particular: mediana dos exames particulares).
--   procedimento / cirurgia → mediana do tipo no convênio; cirurgia particular = pacote de catarata (R$ 5.500).
alter table public.anuncio_marcacoes add column if not exists convenio_id uuid references public.convenios(id);
alter table public.anuncio_marcacoes add column if not exists valor_estimado numeric(12,2);

create or replace function interno.anuncio_valor(p_convenio_id uuid, p_convenio text, p_tipo text, p_prof uuid)
returns numeric language plpgsql stable security definer set search_path to '' as $$
declare
  v_conv uuid := p_convenio_id;
  v_part boolean;
  v numeric;
begin
  if v_conv is null and coalesce(p_convenio, '') !~* '^\s*(particular|part\.?)?\s*$' then
    select c.id into v_conv from public.convenios c
     where c.ativo and (c.nome ilike p_convenio || '%' or p_convenio ilike split_part(c.nome, ' ', 1) || '%')
     order by length(c.nome) limit 1;
  end if;
  v_part := v_conv is null;
  if p_tipo = 'retorno' then return 0; end if;
  if p_tipo = 'consulta' then
    if v_part then
      select p.valor into v from public.precos p join public.procedimentos pr on pr.id = p.procedimento_id
        join public.profissionais f on f.id = p_prof
       where p.ativo and p.convenio_id is null and pr.tipo = 'consulta'
         and pr.descricao ilike '%' || split_part(regexp_replace(f.nome, '^(Dra?\.?\s+)', '', 'i'), ' ', 1) || '%'
       order by p.valor desc limit 1;
      return coalesce(v, 250);
    end if;
    select max(p.valor) into v from public.precos p join public.procedimentos pr on pr.id = p.procedimento_id
     where p.ativo and p.convenio_id = v_conv and pr.tipo = 'consulta';
    return coalesce(v, 100);
  end if;
  if p_tipo = 'cirurgia' and v_part then return 5500; end if;
  select percentile_cont(0.5) within group (order by p.valor) into v
    from public.precos p join public.procedimentos pr on pr.id = p.procedimento_id
   where p.ativo and p.valor > 0 and pr.tipo = case when p_tipo = 'exame' then 'exame' when p_tipo = 'cirurgia' then 'cirurgia' else 'procedimento' end
     and (case when v_part then p.convenio_id is null else p.convenio_id = v_conv end);
  return round(coalesce(v, 0), 2);
end $$;
revoke execute on function interno.anuncio_valor(uuid, text, text, uuid) from public, anon, authenticated;

create or replace function interno.tg_anuncio_valor() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  new.valor_estimado := interno.anuncio_valor(new.convenio_id, new.convenio, new.tipo, new.profissional_id);
  return new;
end $$;
drop trigger if exists anuncio_valor on public.anuncio_marcacoes;
create trigger anuncio_valor before insert or update of convenio_id, convenio, tipo, profissional_id on public.anuncio_marcacoes
  for each row execute function interno.tg_anuncio_valor();
update public.anuncio_marcacoes set valor_estimado = interno.anuncio_valor(convenio_id, convenio, tipo, profissional_id);

-- CRM → Anúncios: valor marcado e quanto volta para cada real gasto
drop function if exists public.crm_anuncios(date, date);
create function public.crm_anuncios(p_de date, p_ate date)
returns table(campanha text, cidade text, custo numeric, cliques bigint, impressoes bigint, conversas bigint, marcadas bigint,
              vieram bigint, custo_por_conversa numeric, custo_por_marcada numeric, custo_por_veio numeric,
              atualizado_em timestamptz, valor_marcado numeric, retorno numeric)
language plpgsql stable security definer set search_path to '' as $function$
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
  conv as (
    select distinct on (c.conversa_id) c.conversa_id, c.utm_campaign campanha_id,
           case when coalesce(c.loc, '') = '' then '' else coalesce(al.cidade, 'Outro local (' || c.loc || ')') end loc_id
      from public.site_cliques c
      left join public.ads_locais al on al.id = c.loc
     where c.conversa_id is not null
       and (c.gclid is not null or c.gbraid is not null or c.wbraid is not null or lower(c.utm_medium) = 'cpc')
       and (c.criado_em at time zone 'America/Sao_Paulo')::date between p_de and p_ate
     order by c.conversa_id, c.criado_em
  ),
  contatos as (
    select v.campanha_id, v.loc_id,
           count(*) conversas,
           count(*) filter (where exists (select 1 from public.whatsapp_analises a where a.conversa_id = v.conversa_id and a.desfecho = 'marcou')
             or exists (select 1 from public.anuncio_marcacoes m where m.conversa_id = v.conversa_id and m.situacao <> 'desmarcou')) marcadas,
           count(*) filter (where exists (select 1 from public.anuncio_marcacoes m where m.conversa_id = v.conversa_id and m.situacao = 'veio')) vieram,
           coalesce(sum((select sum(m.valor_estimado) from public.anuncio_marcacoes m where m.conversa_id = v.conversa_id and m.situacao <> 'desmarcou')), 0) valor
      from conv v
     group by 1, 2
  ),
  juntos as (
    select coalesce(g.campanha_id, k.campanha_id) campanha_id, coalesce(g.loc_id, k.loc_id) loc_id,
           coalesce(g.custo, 0) custo, coalesce(g.cliques, 0) cliques, coalesce(g.impressoes, 0) impressoes,
           coalesce(k.conversas, 0) conversas, coalesce(k.marcadas, 0) marcadas, coalesce(k.vieram, 0) vieram, g.atualizado_em,
           coalesce(k.valor, 0) valor
      from (select * from gasto where loc_id <> '') g
      full join (select * from contatos where loc_id <> '') k on k.campanha_id = g.campanha_id and k.loc_id = g.loc_id
    union all
    select coalesce(t.campanha_id, k.campanha_id), '' loc_id, coalesce(t.custo, 0), coalesce(t.cliques, 0),
           coalesce(t.impressoes, 0), coalesce(k.conversas, 0), coalesce(k.marcadas, 0), coalesce(k.vieram, 0), t.atualizado_em,
           coalesce(k.valor, 0)
      from (select * from gasto where loc_id = '') t
      full join (select x.campanha_id, sum(x.conversas) conversas, sum(x.marcadas) marcadas, sum(x.vieram) vieram, sum(x.valor) valor
                   from contatos x group by 1) k
        on k.campanha_id = t.campanha_id
  )
  select coalesce(ac.nome, nullif(j.campanha_id, ''), 'Sem campanha identificada'),
         case when j.loc_id = '' then 'Total da campanha' else j.loc_id end,
         j.custo, j.cliques::bigint, j.impressoes::bigint, j.conversas::bigint, j.marcadas::bigint, j.vieram::bigint,
         case when j.conversas > 0 then round(j.custo / j.conversas, 2) end,
         case when j.marcadas > 0 then round(j.custo / j.marcadas, 2) end,
         case when j.vieram > 0 then round(j.custo / j.vieram, 2) end,
         j.atualizado_em,
         j.valor,
         case when j.custo > 0 then round(j.valor / j.custo, 2) end
    from juntos j
    left join public.ads_campanhas ac on ac.id = j.campanha_id
   order by 1, (j.loc_id = '') desc, j.custo desc;
end $function$;
revoke execute on function public.crm_anuncios(date, date) from public, anon;
grant execute on function public.crm_anuncios(date, date) to authenticated;
