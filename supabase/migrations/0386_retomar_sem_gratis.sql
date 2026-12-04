-- 0386 — "Retomar hoje" sem cara de consulta grátis (pedido da aba Robôs, aprovado pela Ana Carolina, 04/12/2026).
-- 1) Sugestão nova: sem "sem compromisso", com o valor junto do horário.
-- 2) Coluna passou_24h: se a última mensagem do paciente passou de 24 h, o WhatsApp só deixa mandar modelo aprovado
--    ("Chamar o paciente de novo"); a tela avisa e esconde o "Copiar sugestão".
drop function if exists public.anuncio_retomar();
create function public.anuncio_retomar()
returns table (conversa_id uuid, contato text, catarata boolean, ultima_do_paciente timestamptz, ultima_da_clinica timestamptz,
               situacao text, sugestao text, passou_24h boolean)
language sql stable security definer set search_path to '' as $$
  with cir as (
    select * from interno.conversas_cirurgia(now() - interval '3 days', now() + interval '1 minute')
     where not marcou
  ), info as (
    select c.conversa_id, c.catarata, w.nome_salvo, w.nome_contato,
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
                   ': ___ às ___. A consulta é R$ 250 no PIX ou R$ 280 no cartão. Quer que eu deixe reservado no seu nome? ' ||
                   'Se não puder, é só me avisar que eu troco o horário. 😊' end,
         coalesce(i.ult_pac < now() - interval '24 hours', true)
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
