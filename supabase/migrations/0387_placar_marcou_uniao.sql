-- 0387 — Placar da Central: "marcaram" = a IA viu a marcação OU a telefonia lançou no "📅 Marquei" (pedido da aba Robôs, 04/12/2026).
-- Antes a taxa usava só a IA, que roda de hora em hora e atrasa; agora mostra os dois e a taxa usa a união.
create or replace function public.placar_calcular(p_de date, p_ate date)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare
  d timestamptz := (p_de::timestamp at time zone 'America/Sao_Paulo');
  a timestamptz := ((p_ate + 1)::timestamp at time zone 'America/Sao_Paulo');
  cir record; ger record; cen record; v_custo numeric; v_custo_cat numeric;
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
  select count(*) conversas,
         count(*) filter (where ia) marcou_conversa,
         count(*) filter (where lancou) lancadas,
         count(*) filter (where ia or lancou) marcaram,
         count(*) filter (where conv) convenio_nao_atendido
    into cen
    from (select b.id,
                 exists (select 1 from public.whatsapp_analises x where x.conversa_id = b.id and x.desfecho = 'marcou') ia,
                 exists (select 1 from public.anuncio_marcacoes x where x.conversa_id = b.id and x.situacao <> 'desmarcou') lancou,
                 exists (select 1 from public.whatsapp_analises x where x.conversa_id = b.id and x.desfecho = 'nao_marcou'
                          and x.desfecho_motivo = 'convenio_nao_atendido') conv
            from (select c.id from public.whatsapp_conversas c
                    join public.whatsapp_mensagens m on m.conversa_id = c.id and m.direcao = 'recebida'
                   where c.setor = 'clinica' group by c.id having min(m.quando) >= d and min(m.quando) < a) b) t;
  select coalesce(sum(custo), 0) into v_custo from public.ads_custos where loc_id = '' and dia between p_de and p_ate;
  select coalesce(sum(custo), 0) into v_custo_cat from public.ads_custos where loc_id = '' and campanha_id = '24589898524' and dia between p_de and p_ate;
  return jsonb_build_object(
    'periodo', jsonb_build_object('de', p_de, 'ate', p_ate),
    'cirurgia', jsonb_build_object(
      'conversas', cir.leads, 'do_anuncio', cir.leads_anuncio, 'falaram_de_catarata', cir.catarata,
      'marcaram', cir.marcaram, 'marcaram_do_anuncio', cir.marcaram_anuncio, 'vieram', cir.vieram,
      'taxa_marcacao_pct', case when cir.leads > 0 then round(100.0 * cir.marcaram / cir.leads, 1) end),
    'anuncio_geral', jsonb_build_object('conversas_com_codigo', ger.conversas, 'marcaram', ger.marcaram, 'vieram', ger.vieram),
    'central', jsonb_build_object('conversas', cen.conversas, 'marcaram', cen.marcaram,
      'marcou_pela_conversa', cen.marcou_conversa, 'lancadas_no_marquei', cen.lancadas,
      'convenio_nao_atendido', cen.convenio_nao_atendido,
      'taxa_marcacao_pct', case when cen.conversas > 0 then round(100.0 * cen.marcaram / cen.conversas, 1) end,
      'convenio_nao_atendido_pct', case when cen.conversas > 0 then round(100.0 * cen.convenio_nao_atendido / cen.conversas, 1) end),
    'custo', jsonb_build_object(
      'google_ads_total', v_custo, 'campanha_catarata', v_custo_cat,
      'por_paciente_que_veio', case when ger.vieram > 0 then round(v_custo / ger.vieram, 2) end,
      'catarata_por_cirurgia_que_veio', case when cir.vieram > 0 then round(v_custo_cat / cir.vieram, 2) end));
end $function$;
revoke execute on function public.placar_calcular(date, date) from public, anon;
grant execute on function public.placar_calcular(date, date) to authenticated;
