-- =====================================================================
-- 0313 — Conversa interna: "lida" com a hora do servidor
-- A tela marcava a leitura com a hora do computador e só ao abrir a conversa; mensagens que chegavam com a
-- conversa já aberta ficavam "não lidas" (relato da dona, 03/12/2026). Agora a tela chama esta função a cada
-- mensagem nova vista, e a hora vem do servidor (relógio do computador não atrapalha). Nunca volta no tempo.
-- =====================================================================
create or replace function public.interno_marcar_lida(p_conversa uuid)
returns void language sql security invoker set search_path = '' as $$
  update public.interno_participantes
     set lida_em = greatest(lida_em, now())
   where conversa_id = p_conversa
     and profissional_id = (select interno.profissional_atual())
$$;
revoke execute on function public.interno_marcar_lida(uuid) from public, anon;
grant execute on function public.interno_marcar_lida(uuid) to authenticated;
