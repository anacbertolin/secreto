-- 0343 — Origem do paciente: site/anúncio → WhatsApp da Central → CRM (aba "Site e Google Ads", 03/12/2026,
-- pedido do Dr. Gelson). O site (consumedolhos.com.br) grava cada clique no botão de WhatsApp com um código curto
-- (ex.: "cód. K7P2QX"), que vai no fim da mensagem pronta. Quando a mensagem chega na Central, o sistema reconhece
-- o código e preenche origem/campanha/cidade da conversa (origem_auto = false: a IA não passa por cima).
-- gclid/gbraid/wbraid ficam guardados para devolver ao Google Ads quem virou paciente (conversões offline, passo 2).

create table if not exists public.site_cliques (
  codigo        text primary key check (codigo ~ '^[A-HJ-NP-Z2-9]{6}$'),
  criado_em     timestamptz not null default now(),
  gclid         text check (length(gclid) <= 200),
  gbraid        text check (length(gbraid) <= 200),
  wbraid        text check (length(wbraid) <= 200),
  utm_source    text check (length(utm_source) <= 100),
  utm_medium    text check (length(utm_medium) <= 100),
  utm_campaign  text check (length(utm_campaign) <= 200),
  utm_content   text check (length(utm_content) <= 200),
  utm_term      text check (length(utm_term) <= 200),
  loc           text check (length(loc) <= 20),
  interesse     text check (length(interesse) <= 20),
  pagina        text check (length(pagina) <= 300),
  entrada       text check (length(entrada) <= 300),
  entrada_em    timestamptz,
  referencia    text check (length(referencia) <= 300),
  conversa_id   uuid references public.whatsapp_conversas(id) on delete set null,
  vinculado_em  timestamptz
);
comment on table public.site_cliques is
  'Cliques no botão de WhatsApp do site (0343). O site só INSERE (chave publicável); leitura só gestão (pode_ver_crm).';
create index if not exists site_cliques_conversa on public.site_cliques (conversa_id);
create index if not exists site_cliques_criado on public.site_cliques (criado_em);

alter table public.site_cliques enable row level security;
revoke all on public.site_cliques from anon, authenticated;
grant insert (codigo, gclid, gbraid, wbraid, utm_source, utm_medium, utm_campaign, utm_content, utm_term, loc,
              interesse, pagina, entrada, entrada_em, referencia) on public.site_cliques to anon, authenticated;
grant select on public.site_cliques to authenticated;
drop policy if exists site_cliques_inserir on public.site_cliques;
create policy site_cliques_inserir on public.site_cliques for insert to anon, authenticated
  with check (conversa_id is null and vinculado_em is null);
drop policy if exists site_cliques_ver on public.site_cliques;
create policy site_cliques_ver on public.site_cliques for select to authenticated using ((select interno.pode_ver_crm()));

-- Nomes das campanhas e cidades (os anúncios mandam só números)
create table if not exists public.ads_campanhas (id text primary key, nome text not null);
create table if not exists public.ads_locais (id text primary key, cidade text not null);
alter table public.ads_campanhas enable row level security;
alter table public.ads_locais enable row level security;
revoke all on public.ads_campanhas, public.ads_locais from anon;
grant select on public.ads_campanhas, public.ads_locais to authenticated;
drop policy if exists ads_campanhas_ver on public.ads_campanhas;
create policy ads_campanhas_ver on public.ads_campanhas for select to authenticated using (true);
drop policy if exists ads_locais_ver on public.ads_locais;
create policy ads_locais_ver on public.ads_locais for select to authenticated using (true);

insert into public.ads_campanhas (id, nome) values
  ('22611455884', 'Captação de pacientes - pesquisa'),
  ('24538010081', 'Captação de pacientes - Caxias e Nilópolis'),
  ('24589898524', 'Cirurgia de catarata - pesquisa')
on conflict (id) do update set nome = excluded.nome;

insert into public.ads_locais (id, cidade) values
  ('1001652', 'Nova Iguaçu'), ('1032068', 'São João de Meriti'), ('1031480', 'Belford Roxo'),
  ('1031959', 'Queimados'), ('1031814', 'Mesquita'), ('1031613', 'Duque de Caxias'),
  ('1031845', 'Nilópolis'), ('9196466', 'Duque de Caxias'), ('9196154', 'São João de Meriti')
on conflict (id) do update set cidade = excluded.cidade;

-- Ao chegar mensagem na Central com "cód. XXXXXX": liga o clique à conversa e preenche a origem
create or replace function interno.site_vincular_codigo()
returns trigger language plpgsql security definer set search_path to '' as $$
declare
  v_cod text;
  c public.site_cliques;
  v_cv public.whatsapp_conversas;
  v_origem text;
begin
  v_cod := upper((regexp_match(new.texto, 'c[oó]d(?:igo)?\.?:?\s*([A-Za-z2-9]{6})\y', 'i'))[1]);
  if v_cod is null then return new; end if;

  select * into c from public.site_cliques
   where codigo = v_cod and conversa_id is null and criado_em > now() - interval '30 days';
  if not found then return new; end if;

  select * into v_cv from public.whatsapp_conversas where id = new.conversa_id;
  if not found then return new; end if;

  update public.site_cliques set conversa_id = new.conversa_id, vinculado_em = now() where codigo = v_cod;

  v_origem := case when c.gclid is not null or c.gbraid is not null or c.wbraid is not null
                     or (lower(c.utm_source) = 'google' and lower(c.utm_medium) in ('cpc', 'ppc', 'paid'))
                   then 'Google Ads' else 'Site' end;

  -- Não passa por cima do que uma pessoa já marcou (origem preenchida e origem_auto = false)
  if v_cv.origem is null or v_cv.origem_auto then
    update public.whatsapp_conversas set
      origem = v_origem,
      campanha = coalesce((select a.nome from public.ads_campanhas a where a.id = c.utm_campaign), c.utm_campaign, campanha),
      cidade = coalesce((select l.cidade from public.ads_locais l where l.id = c.loc), cidade),
      origem_auto = false
    where id = new.conversa_id;
  end if;
  return new;
exception when others then
  -- Nunca atrapalhar a chegada da mensagem
  raise warning 'site_vincular_codigo: %', sqlerrm;
  return new;
end $$;
revoke execute on function interno.site_vincular_codigo() from public, anon, authenticated;

drop trigger if exists site_codigo on public.whatsapp_mensagens;
create trigger site_codigo after insert on public.whatsapp_mensagens
  for each row when (new.direcao = 'recebida' and new.texto is not null)
  execute function interno.site_vincular_codigo();
