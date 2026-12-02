-- 02/12/2026: quando a separação (triagem ou "Passar para outro setor") junta um e-mail numa conversa que já
-- existia no setor (mesmo fio do Gmail), as datas da conversa não eram recalculadas. A conversa ficava sem
-- "última recebida" e sumia da Entrada (caso Telecall na caixa ADM). Agora recalcula tudo a partir das mensagens.
-- Recalcula contagem, datas, prévia, contato e anexo de uma conversa a partir das mensagens dela.
create or replace function interno.email_recalcular_conversa(p_conversa uuid)
 returns void
 language sql
 security definer
 set search_path to ''
as $function$
  update public.email_conversas c set
    qtd_mensagens = s.qtd,
    ultima_mensagem_em = s.ultima,
    ultima_recebida_em = s.recebida,
    ultima_enviada_em = s.enviada,
    tem_anexo = c.tem_anexo or s.anexo,
    previa = coalesce(left(regexp_replace(coalesce(s.ult_texto, ''), '\s+', ' ', 'g'), 240), c.previa),
    contato = coalesce(s.ult_de, c.contato)
  from (
    select count(*) qtd, max(quando) ultima,
           max(quando) filter (where direcao = 'recebida') recebida,
           max(quando) filter (where direcao = 'enviada') enviada,
           bool_or(coalesce(jsonb_array_length(case when jsonb_typeof(anexos) = 'array' then anexos end), 0) > 0) anexo,
           (array_agg(texto order by quando desc))[1] ult_texto,
           (array_agg(de order by quando desc) filter (where direcao = 'recebida'))[1] ult_de
      from public.email_mensagens where conversa_id = p_conversa
  ) s
  where c.id = p_conversa and s.qtd > 0;
$function$;
revoke all on function interno.email_recalcular_conversa(uuid) from public, anon, authenticated;


create or replace function interno.email_mover_nucleo(p_conversa uuid, p_caixa uuid, p_triagem text, p_motivo text)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v public.email_conversas; v_dest uuid; v_velha boolean;
begin
  select * into v from public.email_conversas where id = p_conversa for update;
  if v.id is null then raise exception 'Conversa não encontrada.'; end if;
  v_velha := coalesce(v.ultima_mensagem_em, now()) < now() - interval '30 days';
  if v.caixa_id = p_caixa then
    update public.email_conversas set triagem = p_triagem, triagem_motivo = p_motivo where id = v.id;
    return v.id;
  end if;
  select id into v_dest from public.email_conversas where caixa_id = p_caixa and gmail_thread_id = v.gmail_thread_id;
  if v_dest is not null then
    update public.email_mensagens m set conversa_id = v_dest
     where m.conversa_id = v.id
       and not exists (select 1 from public.email_mensagens x where x.conversa_id = v_dest and x.gmail_id = m.gmail_id);
    update public.email_avisos set conversa_id = v_dest where conversa_id = v.id;
    update public.email_conversas d set
      triagem = p_triagem, triagem_motivo = p_motivo, origem = coalesce(d.origem, v.origem),
      remetente_humano = coalesce(d.remetente_humano, v.remetente_humano), nao_lida = d.nao_lida or (v.nao_lida and not v_velha),
      arquivada = d.arquivada and v_velha
     where d.id = v_dest;
    perform interno.email_recalcular_conversa(v_dest);
    delete from public.email_conversas where id = v.id;
    return v_dest;
  end if;
  update public.email_conversas set caixa_id = p_caixa, triagem = p_triagem, triagem_motivo = p_motivo,
         arquivada = v_velha, nao_lida = case when v_velha then false else nao_lida end
   where id = v.id;
  return v.id;
end $function$;

-- Conserta as conversas que já ficaram assim.
select interno.email_recalcular_conversa(c.id)
  from public.email_conversas c
 where exists (select 1 from public.email_mensagens m where m.conversa_id = c.id and m.direcao = 'recebida'
                 and (c.ultima_recebida_em is null or m.quando > c.ultima_recebida_em));
