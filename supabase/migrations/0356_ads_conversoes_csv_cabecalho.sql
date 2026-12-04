-- 0356 — CSV de conversões no formato que a Central de dados do Google Ads lê (aba "Site e Google Ads", 04/12/2026):
-- a 1ª linha passa a ser o cabeçalho (sem "Parameters:TimeZone=…", que a Central de dados tratava como nome de coluna)
-- e o fuso vai na própria hora (ex.: 2026-12-03 10:00:00-03:00; o Brasil não tem horário de verão desde 2019).
-- Colunas: Google Click ID, Conversion Name, Conversion Time. A linha-modelo (0355) continua até modelo_ate (+2 h).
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
    from (select c.gclid, min(a.criado_em) as quando
            from public.site_cliques c
            join public.whatsapp_analises a on a.conversa_id = c.conversa_id
           where c.gclid is not null and c.gclid ~ '^[A-Za-z0-9_-]+$'
             and c.criado_em > now() - interval '85 days'
             and a.desfecho = 'marcou'
             and a.criado_em >= c.criado_em
           group by c.gclid) x;
  if v_modelo then
    v := concat_ws(E'\n', v, format('TESTE_CONFIGURACAO_NAO_IMPORTAR,Consulta marcada (sistema),%s',
                                    to_char(now() at time zone 'America/Sao_Paulo' - interval '1 hour', 'YYYY-MM-DD HH24:MI:SS') || '-03:00'));
  end if;
  return 'Google Click ID,Conversion Name,Conversion Time' || coalesce(E'\n' || v, '') || E'\n';
end $$;
revoke execute on function public.ads_conversoes_csv(text) from public, anon, authenticated;
grant execute on function public.ads_conversoes_csv(text) to service_role;

update interno.ads_conversoes_chave set modelo_ate = now() + interval '2 hours';
