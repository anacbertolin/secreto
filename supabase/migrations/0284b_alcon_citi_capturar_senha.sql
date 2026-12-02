-- Tira a senha do e-mail "Portal de Cobrança - AlconBrasil - Login de Acesso" (linha "Senha : XXXX") e guarda em
-- interno.alcon_portal.citi_senha. Devolve só se achou (nunca a senha).
create or replace function public.alcon_citi_capturar_senha() returns boolean language plpgsql security definer set search_path = '' as $$
declare v_txt text; v_quando timestamptz; v_senha text;
begin
  select regexp_replace(regexp_replace(regexp_replace(coalesce(m.html, m.texto), '<(style|head)[\s\S]*?</\1>', ' ', 'gi'), '<[^>]+>', ' ', 'g'), '\s+', ' ', 'g'), m.quando
    into v_txt, v_quando
    from public.email_mensagens m
   where m.direcao = 'recebida' and m.de ilike '%guastitecnologia%' and m.assunto ilike '%Login de Acesso%'
   order by m.quando desc limit 1;
  if v_txt is null then return false; end if;
  if v_quando <= coalesce((select citi_senha_em from interno.alcon_portal where id = 1), '-infinity') then return false; end if;
  v_senha := substring(v_txt from '(?i)\mSenha\s*:\s*(\S+)');
  if coalesce(v_senha, '') = '' then return false; end if;
  update interno.alcon_portal set citi_senha = v_senha, citi_senha_em = v_quando where id = 1;
  return true;
end $$;
revoke execute on function public.alcon_citi_capturar_senha() from public, anon, authenticated;
grant execute on function public.alcon_citi_capturar_senha() to service_role;

create or replace function public.alcon_citi_ler() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('usuario', citi_usuario, 'senha', citi_senha) from interno.alcon_portal where id = 1
$$;
create or replace function public.alcon_citi_gravar_senha(p_senha text) returns void language sql security definer set search_path = '' as $$
  update interno.alcon_portal set citi_senha = p_senha, citi_senha_em = now() where id = 1
$$;
revoke execute on function public.alcon_citi_ler(), public.alcon_citi_gravar_senha(text) from public, anon, authenticated;
grant execute on function public.alcon_citi_ler(), public.alcon_citi_gravar_senha(text) to service_role;

select public.alcon_citi_capturar_senha();
