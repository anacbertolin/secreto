-- 0310 — Botão "Bloquear / Desbloquear login" na tela Equipe (pedido da dona, 03/12/2026).
-- Bloquear: a pessoa não entra mais (de lugar nenhum) e a sessão aberta é encerrada; o cadastro continua igual.
create or replace function public.equipe_bloquear_login(p_profissional uuid, p_bloquear boolean)
returns void language plpgsql security definer set search_path to '' as $$
declare v_email text; v_uid uuid;
begin
  if not interno.tem_funcao('admin') then raise exception 'Só a administração bloqueia ou desbloqueia login.'; end if;
  select lower(email) into v_email from public.profissionais where id = p_profissional;
  if v_email is null then raise exception 'Esta pessoa não tem login.'; end if;
  if v_email = interno.email_atual() then raise exception 'Você não pode bloquear o seu próprio login.'; end if;
  select id into v_uid from auth.users where lower(email) = v_email;
  if v_uid is null then raise exception 'Esta pessoa ainda não criou o login (nunca entrou).'; end if;
  update auth.users set banned_until = case when p_bloquear then 'infinity'::timestamptz end where id = v_uid;
  if p_bloquear then delete from auth.sessions where user_id = v_uid; end if;
end $$;
revoke execute on function public.equipe_bloquear_login(uuid, boolean) from public, anon;
grant execute on function public.equipe_bloquear_login(uuid, boolean) to authenticated;

-- Quem está com o login bloqueado (para a etiqueta na lista da Equipe)
create or replace function public.equipe_logins_bloqueados()
returns setof uuid language sql stable security definer set search_path to '' as $$
  select p.id from public.profissionais p join auth.users u on lower(u.email) = lower(p.email)
  where interno.tem_funcao('admin') and u.banned_until is not null and u.banned_until > now()
$$;
revoke execute on function public.equipe_logins_bloqueados() from public, anon;
grant execute on function public.equipe_logins_bloqueados() to authenticated;
