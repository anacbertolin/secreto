-- 0355 — Linha-modelo temporária no CSV de conversões (aba "Site e Google Ads", 04/12/2026).
-- A Central de dados do Google Ads não avança para "Mapear campos" com o arquivo só com cabeçalho. Enquanto
-- interno.ads_conversoes_chave.modelo_ate estiver no futuro, o CSV traz 1 linha de exemplo com um GCLID inventado
-- ("TESTE_CONFIGURACAO_NAO_IMPORTAR"), que o Google não consegue ligar a nenhum clique: se for importada, dá erro
-- naquela linha e NÃO cria conversão. Desliga sozinha (2 h).
alter table interno.ads_conversoes_chave add column if not exists modelo_ate timestamptz;

create or replace function public.ads_conversoes_csv(p_chave text)
returns text
language plpgsql stable security definer set search_path to '' as $$
declare v text; v_modelo boolean;
begin
  if p_chave is null or p_chave is distinct from (select k.chave from interno.ads_conversoes_chave k) then
    raise exception 'chave inválida';
  end if;
  select coalesce(k.modelo_ate > now(), false) into v_modelo from interno.ads_conversoes_chave k;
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
  if v_modelo then
    v := concat_ws(E'\n', v, format('TESTE_CONFIGURACAO_NAO_IMPORTAR,Consulta marcada (sistema),%s,,',
                                    to_char(now() at time zone 'America/Sao_Paulo' - interval '1 hour', 'YYYY-MM-DD HH24:MI:SS')));
  end if;
  return 'Parameters:TimeZone=America/Sao_Paulo' || E'\n'
      || 'Google Click ID,Conversion Name,Conversion Time,Conversion Value,Conversion Currency'
      || coalesce(E'\n' || v, '') || E'\n';
end $$;
revoke execute on function public.ads_conversoes_csv(text) from public, anon, authenticated;
grant execute on function public.ads_conversoes_csv(text) to service_role;

update interno.ads_conversoes_chave set modelo_ate = now() + interval '2 hours';
