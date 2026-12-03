-- 0312 — Saída automática no fim do expediente (pedido da dona, 03/12/2026): fora do horário de trabalho (trava por
-- horário ligada), as sessões de quem não tem "acesso de fora" são encerradas; no dia seguinte entra de novo com
-- usuário e senha, mesmo que o computador tenha ficado ligado com o sistema aberto (caso do login do Tiago, 03/12).
create or replace function interno.encerrar_sessoes_fora_do_horario()
returns int language plpgsql security definer set search_path to '' as $$
declare n int := 0;
begin
  if not coalesce((select horario_ligado from interno.trava_acesso where id = 1), false) or interno.dentro_do_horario() then
    return 0;
  end if;
  delete from auth.sessions s
  using auth.users u, public.profissionais p
  where s.user_id = u.id and lower(u.email) = lower(p.email)
    and p.funcao <> 'admin' and not p.acesso_externo;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function interno.encerrar_sessoes_fora_do_horario() from public, anon, authenticated;

select cron.unschedule('saida-fim-expediente') where exists (select 1 from cron.job where jobname = 'saida-fim-expediente');
select cron.schedule('saida-fim-expediente', '*/5 * * * *', 'select interno.encerrar_sessoes_fora_do_horario()');
