-- 0311 — Correção (03/12/2026): bloquear com "infinity" em auth.users.banned_until quebrava o serviço de login
-- ("Database error finding users" ao criar/redefinir senha na tela Equipe). Bloqueio passa a usar 2999-12-31.
update auth.users set banned_until = '2999-12-31 00:00:00+00' where banned_until = 'infinity';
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
  update auth.users set banned_until = case when p_bloquear then '2999-12-31 00:00:00+00'::timestamptz end where id = v_uid;
  if p_bloquear then delete from auth.sessions where user_id = v_uid; end if;
end $$;
