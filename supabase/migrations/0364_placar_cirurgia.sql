-- 0364 — Placar de cirurgia, testes (experimentos) e "Retomar hoje" (aba "Site e Google Ads", 04/12/2026; pedido do Dr. Gelson).
-- Objetivo da casa: converter o máximo de pacientes de CIRURGIA (catarata primeiro) e errar o mínimo.
-- 1) Placar: os mesmos números para as abas Site/Ads e Robôs (pacientes de cirurgia que chegaram, marcaram, vieram, custo).
-- 2) Experimentos: cada ideia vira um teste com antes/depois, avaliado na data marcada.
-- 3) Retomar hoje: conversas de cirurgia na Central que estão se perdendo, para a telefonia agir no mesmo dia.

-- Conversas da Central que são de cirurgia (IA marcou "cirurgia" ou o paciente falou de catarata/cirurgia/operar)
create or replace function interno.conversas_cirurgia(p_de timestamptz, p_ate timestamptz)
returns table (conversa_id uuid, inicio timestamptz, do_anuncio boolean, catarata boolean, marcou boolean, veio boolean)
language sql stable security definer set search_path to '' as $$
  with base as (
    select c.id, min(m.quando) inicio
      from public.whatsapp_conversas c
      join public.whatsapp_mensagens m on m.conversa_id = c.id and m.direcao = 'recebida'
     where c.setor = 'clinica'
     group by c.id
    having min(m.quando) >= p_de and min(m.quando) < p_ate
  )
  select b.id, b.inicio,
         (exists (select 1 from public.site_cliques s where s.conversa_id = b.id
                   and (s.gclid is not null or s.gbraid is not null or s.wbraid is not null or lower(s.utm_medium) = 'cpc'))
          or c.origem = 'Google Ads'),
         exists (select 1 from public.whatsapp_mensagens m where m.conversa_id = b.id and m.direcao = 'recebida'
                   and coalesce(m.texto, m.transcricao, '') ~* 'catarat'),
         (exists (select 1 from public.whatsapp_analises a where a.conversa_id = b.id and a.desfecho = 'marcou')
          or exists (select 1 from public.anuncio_marcacoes x where x.conversa_id = b.id and x.situacao <> 'desmarcou')),
         exists (select 1 from public.anuncio_marcacoes x where x.conversa_id = b.id and x.situacao = 'veio')
    from base b
    join public.whatsapp_conversas c on c.id = b.id
   where exists (select 1 from public.whatsapp_analises a where a.conversa_id = b.id
                  and (a.intencao_principal = 'cirurgia' or 'cirurgia' = any(a.intencoes)))
      or exists (select 1 from public.whatsapp_mensagens m where m.conversa_id = b.id and m.direcao = 'recebida'
                  and coalesce(m.texto, m.transcricao, '') ~* '(catarat|cirurgi|operar (a vista|o olho|os olhos)|lente intraocular|pter[ií]gio)')
      or exists (select 1 from public.anuncio_marcacoes x where x.conversa_id = b.id and x.tipo = 'cirurgia')
$$;
revoke execute on function interno.conversas_cirurgia(timestamptz, timestamptz) from public, anon, authenticated;

-- Placar de um período (datas de São Paulo, fim incluído). Pela tela: só gestão. Direto no banco (tarefas do Claude): liberado.
create or replace function public.placar_calcular(p_de date, p_ate date)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  d timestamptz := (p_de::timestamp at time zone 'America/Sao_Paulo');
  a timestamptz := ((p_ate + 1)::timestamp at time zone 'America/Sao_Paulo');
  cir record; ger record; v_custo numeric; v_custo_cat numeric;
begin
  if nullif(current_setting('request.jwt.claims', true), '') is not null and not interno.pode_ver_crm() then
    raise exception 'sem permissão';
  end if;
  select count(*) leads, count(*) filter (where do_anuncio) leads_anuncio, count(*) filter (where catarata) catarata,
         count(*) filter (where marcou) marcaram, count(*) filter (where do_anuncio and marcou) marcaram_anuncio,
         count(*) filter (where veio) vieram
    into cir from interno.conversas_cirurgia(d, a);
  select count(distinct s.conversa_id) conversas,
         count(distinct s.conversa_id) filter (where exists (select 1 from public.whatsapp_analises x where x.conversa_id = s.conversa_id and x.desfecho = 'marcou')
           or exists (select 1 from public.anuncio_marcacoes x where x.conversa_id = s.conversa_id and x.situacao <> 'desmarcou')) marcaram,
         count(distinct s.conversa_id) filter (where exists (select 1 from public.anuncio_marcacoes x where x.conversa_id = s.conversa_id and x.situacao = 'veio')) vieram
    into ger from public.site_cliques s
   where s.conversa_id is not null and s.criado_em >= d and s.criado_em < a
     and (s.gclid is not null or s.gbraid is not null or s.wbraid is not null or lower(s.utm_medium) = 'cpc');
  select coalesce(sum(custo), 0) into v_custo from public.ads_custos where loc_id = '' and dia between p_de and p_ate;
  select coalesce(sum(custo), 0) into v_custo_cat from public.ads_custos where loc_id = '' and campanha_id = '24589898524' and dia between p_de and p_ate;
  return jsonb_build_object(
    'periodo', jsonb_build_object('de', p_de, 'ate', p_ate),
    'cirurgia', jsonb_build_object(
      'conversas', cir.leads, 'do_anuncio', cir.leads_anuncio, 'falaram_de_catarata', cir.catarata,
      'marcaram', cir.marcaram, 'marcaram_do_anuncio', cir.marcaram_anuncio, 'vieram', cir.vieram,
      'taxa_marcacao_pct', case when cir.leads > 0 then round(100.0 * cir.marcaram / cir.leads, 1) end),
    'anuncio_geral', jsonb_build_object('conversas_com_codigo', ger.conversas, 'marcaram', ger.marcaram, 'vieram', ger.vieram),
    'custo', jsonb_build_object(
      'google_ads_total', v_custo, 'campanha_catarata', v_custo_cat,
      'por_paciente_que_veio', case when ger.vieram > 0 then round(v_custo / ger.vieram, 2) end,
      'catarata_por_cirurgia_que_veio', case when cir.vieram > 0 then round(v_custo_cat / cir.vieram, 2) end));
end $$;
revoke execute on function public.placar_calcular(date, date) from public, anon;
grant execute on function public.placar_calcular(date, date) to authenticated;

-- Placar guardado por semana (segunda a domingo), para ver a tendência
create table if not exists public.placar_semanal (
  semana     date primary key check (extract(isodow from semana) = 1),
  dados      jsonb not null,
  criado_em  timestamptz not null default now()
);
alter table public.placar_semanal enable row level security;
revoke all on public.placar_semanal from anon, authenticated;
grant select on public.placar_semanal to authenticated;
drop policy if exists placar_ver on public.placar_semanal;
create policy placar_ver on public.placar_semanal for select to authenticated using ((select interno.pode_ver_crm()));

-- Experimentos: cada ideia vira um teste com antes/depois
create table if not exists public.experimentos (
  id          uuid primary key default gen_random_uuid(),
  titulo      text not null check (length(titulo) <= 200),
  descricao   text check (length(descricao) <= 2000),
  aba         text not null check (aba in ('site_ads', 'robos', 'equipe', 'outro')),
  metrica     text not null check (length(metrica) <= 200),
  inicio      date not null,
  avaliar_em  date not null,
  antes       jsonb,
  depois      jsonb,
  situacao    text not null default 'em_teste' check (situacao in ('em_teste', 'funcionou', 'nao_funcionou', 'inconclusivo', 'cancelado')),
  conclusao   text check (length(conclusao) <= 2000),
  criado_em   timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table public.experimentos enable row level security;
revoke all on public.experimentos from anon, authenticated;
grant select on public.experimentos to authenticated;
drop policy if exists experimentos_ver on public.experimentos;
create policy experimentos_ver on public.experimentos for select to authenticated using ((select interno.pode_ver_crm()));
drop trigger if exists atualizado_em on public.experimentos;
create trigger atualizado_em before update on public.experimentos for each row execute function interno.tg_atualizado_em();

-- Retomar hoje: conversas de cirurgia da Central (últimos 3 dias) sem marcação, que estão se perdendo
create or replace function public.anuncio_retomar()
returns table (conversa_id uuid, contato text, catarata boolean, ultima_do_paciente timestamptz, ultima_da_clinica timestamptz,
               situacao text, sugestao text)
language sql stable security definer set search_path to '' as $$
  with cir as (
    select * from interno.conversas_cirurgia(now() - interval '3 days', now() + interval '1 minute')
     where not marcou
  ), info as (
    select c.conversa_id, c.catarata, w.nome_salvo, w.nome_contato, w.arquivada,
           (select max(m.quando) from public.whatsapp_mensagens m where m.conversa_id = c.conversa_id and m.direcao = 'recebida') ult_pac,
           (select max(m.quando) from public.whatsapp_mensagens m where m.conversa_id = c.conversa_id and m.direcao = 'enviada') ult_cli,
           (select a.desfecho from public.whatsapp_analises a where a.conversa_id = c.conversa_id order by a.criado_em desc limit 1) desfecho
      from cir c join public.whatsapp_conversas w on w.id = c.conversa_id
  )
  select i.conversa_id,
         split_part(coalesce(nullif(trim(i.nome_salvo), ''), nullif(trim(i.nome_contato), ''), 'Paciente'), ' ', 1),
         i.catarata, i.ult_pac, i.ult_cli,
         case when i.ult_cli is null or i.ult_pac > i.ult_cli then 'sem_resposta_da_clinica' else 'paciente_parou' end,
         case when i.ult_cli is null or i.ult_pac > i.ult_cli
              then 'Responder agora: o paciente está esperando a clínica.'
              else 'Olá, ' || split_part(coalesce(nullif(trim(i.nome_salvo), ''), nullif(trim(i.nome_contato), ''), ''), ' ', 1) ||
                   '! Separei um horário para a sua avaliação' ||
                   case when i.catarata then ' da catarata' else '' end ||
                   ', sem compromisso: ___ às ___. Quer que eu deixe reservado no seu nome? 😊' end
    from info i
   where ((select interno.tem_funcao('recepcao', 'admin')) or (select interno.pode_ver_crm()))
     and coalesce(i.desfecho, 'em_andamento') in ('em_andamento', 'nao_marcou', 'so_duvida')
     and (
       ((i.ult_cli is null or i.ult_pac > i.ult_cli) and i.ult_pac < now() - interval '15 minutes')
       or (i.ult_cli >= i.ult_pac and i.ult_cli < now() - interval '1 hour')
     )
   order by (i.ult_cli is null or i.ult_pac > i.ult_cli) desc, i.catarata desc, greatest(i.ult_pac, i.ult_cli) desc
$$;
revoke execute on function public.anuncio_retomar() from public, anon;
grant execute on function public.anuncio_retomar() to authenticated;
