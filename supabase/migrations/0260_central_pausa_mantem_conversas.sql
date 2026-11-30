-- =====================================================================
-- 0260 — Central: na pausa/almoço as conversas ficam com a atendente; a que o paciente responder vai para a fila
-- =====================================================================
-- Pedido da dona (30/11/2026). Antes (0080): sair de "Disponível" devolvia TODAS as conversas para a fila.
-- Agora:
--  * Ao entrar em Pausa/Almoço, só voltam para a fila as conversas que JÁ esperam resposta (última mensagem é do
--    paciente). As outras continuam com ela.
--  * Se um paciente dela responder enquanto ela está em Pausa/Almoço, aquela conversa sai dela e entra na fila geral
--    (a primeira colega disponível pega). Não volta para ela depois (fica com quem atendeu).
--  * Ao voltar para Disponível, nada muda: ela encontra as conversas que ficaram.
-- Mensagens importadas do celular (whatsapp_importar) não disparam a regra.
-- =====================================================================

create or replace function public.central_mudar_status(p_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  eu uuid := interno.profissional_atual();
  n  int := 0;
begin
  if eu is null or not interno.central_pode_atender(interno.central_meu_setor()) then
    raise exception 'Só quem atende a Central ou a Orientação Cirúrgica usa o status.' using errcode = '42501';
  end if;
  if p_status not in ('disponivel', 'pausa', 'almoco') then
    raise exception 'Status inválido.';
  end if;
  insert into public.central_status (profissional_id, status, desde) values (eu, p_status, now())
  on conflict (profissional_id) do update
    set status = excluded.status,
        desde  = case when public.central_status.status = excluded.status then public.central_status.desde else now() end;
  if p_status <> 'disponivel' then
    -- só as que já esperam resposta (a última mensagem é do paciente)
    update public.whatsapp_conversas set responsavel_id = null
     where responsavel_id = eu and not arquivada
       and ultima_recebida_em is not null
       and ultima_recebida_em >= coalesce(ultima_mensagem_em, ultima_recebida_em);
    get diagnostics n = row_count;
  end if;
  return jsonb_build_object('status', p_status, 'devolvidas', n);
end $$;

-- Paciente respondeu e a atendente da conversa está em Pausa/Almoço → a conversa vai para a fila geral.
-- Roda antes do gatilho "fila" (ordem alfabética: "devolve_pausa" < "fila"), que então marca a hora de entrada na fila.
create or replace function interno.tg_whatsapp_devolve_pausa()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.direcao = 'recebida' and not coalesce(new.importada, false) then
    update public.whatsapp_conversas c
       set responsavel_id = null
     where c.id = new.conversa_id
       and c.responsavel_id is not null
       and not c.arquivada
       and exists (select 1 from public.central_status s
                    where s.profissional_id = c.responsavel_id and s.status <> 'disponivel');
  end if;
  return null;
end $$;
create trigger devolve_pausa after insert on public.whatsapp_mensagens
  for each row execute function interno.tg_whatsapp_devolve_pausa();

revoke execute on function interno.tg_whatsapp_devolve_pausa() from public, anon, authenticated;
