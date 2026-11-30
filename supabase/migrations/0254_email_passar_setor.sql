-- 0254 — E-mail: "📤 Passar para outro setor" (pedido do Dr. Gelson, 30/11/2026).
-- Qualquer pessoa que vê a conversa pode passá-la para outro setor (ou para a caixa ADM), com um recado opcional.
-- Só vira regra para os próximos e-mails do remetente se a pessoa marcar (antes era sempre).
drop function if exists public.email_mover(uuid, uuid);
create or replace function public.email_mover(p_conversa uuid, p_caixa uuid, p_aprender boolean default false, p_nota text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_origem uuid; v_novo uuid; v_quem text; v_motivo text;
begin
  select caixa_id into v_origem from public.email_conversas where id = p_conversa;
  if v_origem is null or not interno.email_pode_caixa(v_origem) then
    raise exception 'Você não tem acesso a esta conversa.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.email_caixas where id = p_caixa and ativo and tipo in ('setor', 'medico', 'geral')) then
    raise exception 'Caixa de destino inválida.';
  end if;
  v_quem := coalesce((select nome from public.profissionais where id = interno.profissional_atual()), 'alguém da equipe');
  v_motivo := left('Passado por ' || v_quem || coalesce(': ' || nullif(trim(p_nota), ''), ''), 300);
  v_novo := interno.email_mover_nucleo(p_conversa, p_caixa, 'manual', v_motivo);
  -- o setor que recebe vê como novo (se não for e-mail antigo do histórico)
  update public.email_conversas set nao_lida = true
   where id = v_novo and coalesce(ultima_mensagem_em, now()) >= now() - interval '30 days';
  perform interno.email_pos_decisao(v_novo, p_caixa, coalesce(p_aprender, false), true, 'manual');
  return v_novo;
end $$;
revoke execute on function public.email_mover(uuid, uuid, boolean, text) from public, anon;
grant execute on function public.email_mover(uuid, uuid, boolean, text) to authenticated;
