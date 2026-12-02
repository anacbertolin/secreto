-- 0283 — Robô do site de compras da Alcon (digital.myalcon.com, login Okta "MyAlcon ID") — pedido da dona, 02/12/2026.
-- O robô (Playwright, serviço "robo-alcon" no Railway) fala com o sistema só pela função Edge "alcon-boletos", com a
-- chave própria interno.robo_chave (não é a chave do extrator). Pela função ele: pega o e-mail/senha guardados na tela
-- (interno.alcon_portal), pega o código de verificação que a Alcon mandar por e-mail (se pedir), manda o relatório
-- das telas e registra os boletos (public.boletos, origem 'portal', referencia = nº do título).
create table interno.robo_chave (
  id int primary key default 1 check (id = 1),
  chave text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  criada_em timestamptz not null default now()
);
insert into interno.robo_chave (id) values (1);
alter table interno.robo_chave enable row level security;

create or replace function public.robo_chave_ok(p_chave text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from interno.robo_chave where id = 1 and chave = p_chave and length(coalesce(p_chave, '')) = 64)
$$;
revoke execute on function public.robo_chave_ok(text) from public, anon, authenticated;
grant execute on function public.robo_chave_ok(text) to service_role;

-- agora o acesso guardado é o do site de compras (MyAlcon ID = e-mail); o portal do Citi não é usado
update interno.alcon_portal set usuario = 'consumedclinicadeolhos@hotmail.com', ultimo_erro = null where id = 1;

-- código de verificação que a Alcon/Okta manda por e-mail (chega pelo encaminhamento do Hotmail): o mais recente
-- dos últimos 15 minutos, de remetente Okta/Alcon, com 6 dígitos no assunto ou no texto
create or replace function public.alcon_codigo_verificacao(p_desde timestamptz)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(substring(m.assunto from '(?<!\d)(\d{6})(?!\d)'),
                  substring(regexp_replace(coalesce(m.texto, regexp_replace(coalesce(m.html, ''), '<[^>]+>', ' ', 'g')), '\s+', ' ', 'g')
                            from '(?i)(?:c[oó]digo|code)[^0-9]{0,80}(\d{6})(?!\d)'))
    from public.email_mensagens m
   where m.direcao = 'recebida' and m.quando >= greatest(p_desde, now() - interval '15 minutes')
     and (m.de ilike '%okta%' or m.de ilike '%alcon%' or m.assunto ilike '%myalcon%' or m.assunto ilike '%verifica%')
   order by m.quando desc limit 1
$$;
revoke execute on function public.alcon_codigo_verificacao(timestamptz) from public, anon, authenticated;
grant execute on function public.alcon_codigo_verificacao(timestamptz) to service_role;

-- a tela passa a falar do site de compras
create or replace function public.alcon_situacao()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('usuario', usuario, 'tem_senha', coalesce(senha, '') <> '', 'ultima_sinc', ultima_sinc,
    'ultimo_erro', ultimo_erro, 'resumo', case when ultimo_resumo ? 'boletos' then ultimo_resumo->'boletos' end)
  from interno.alcon_portal where id = 1 and interno.tem_funcao('faturamento', 'admin')
$$;
