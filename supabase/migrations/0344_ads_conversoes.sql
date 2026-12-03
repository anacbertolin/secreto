-- 0344 — Conversões do sistema para o Google Ads (aba "Site e Google Ads", 03/12/2026, pedido do Dr. Gelson).
-- O Google Ads busca uma vez por dia (upload programado por HTTPS) a lista de cliques de anúncio (gclid) cuja conversa no
-- WhatsApp da Central terminou em CONSULTA MARCADA (desfecho da IA em whatsapp_analises). Assim o Google aprende quem vira
-- paciente, não só quem clica. Sai só o gclid + data/hora + nome da conversão: nenhum dado do paciente.
-- Entrega: função Edge `ads-conversoes` (sem login; exige a chave guardada em interno.ads_conversoes_chave).

create table if not exists interno.ads_conversoes_chave (
  id    boolean primary key default true check (id),
  chave text not null
);
alter table interno.ads_conversoes_chave enable row level security;
revoke all on interno.ads_conversoes_chave from public, anon, authenticated;
insert into interno.ads_conversoes_chave (chave)
  values (encode(extensions.gen_random_bytes(18), 'hex'))
on conflict (id) do nothing;

-- CSV no formato de importação de conversões de clique do Google Ads (fuso de São Paulo).
-- Uma linha por clique que virou consulta marcada (últimos 85 dias; o Google guarda o gclid por 90).
-- Só a função Edge (service_role) chama; ela confere a chave antes.
create or replace function public.ads_conversoes_csv(p_chave text)
returns text
language plpgsql stable security definer set search_path to '' as $$
declare v text;
begin
  if p_chave is null or p_chave is distinct from (select k.chave from interno.ads_conversoes_chave k) then
    raise exception 'chave inválida';
  end if;
  select string_agg(format('%s,%s,%s,,', x.gclid, 'Consulta marcada (sistema)',
                           to_char(x.quando at time zone 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI:SS')), E'\n' order by x.quando)
    into v
    from (select c.gclid, min(a.criado_em) as quando
            from public.site_cliques c
            join public.whatsapp_analises a on a.conversa_id = c.conversa_id
           where c.gclid is not null and c.gclid ~ '^[A-Za-z0-9_-]+$'
             and c.criado_em > now() - interval '85 days'
             and a.desfecho = 'marcou'
             and a.criado_em >= c.criado_em
           group by c.gclid) x;
  return 'Parameters:TimeZone=America/Sao_Paulo' || E'\n'
      || 'Google Click ID,Conversion Name,Conversion Time,Conversion Value,Conversion Currency'
      || coalesce(E'\n' || v, '') || E'\n';
end $$;
revoke execute on function public.ads_conversoes_csv(text) from public, anon, authenticated;
grant execute on function public.ads_conversoes_csv(text) to service_role;
