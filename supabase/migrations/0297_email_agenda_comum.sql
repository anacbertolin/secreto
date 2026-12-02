-- 0297 — Agenda de endereços comum (pedido da dona, 02/12/2026): "o Max aparece para mim, mas para a Soraline não".
-- Antes a sugestão de endereços (0251) só usava as caixas que a pessoa vê. Agora quem tem acesso a alguma caixa de
-- e-mail recebe sugestões de TODAS as caixas de setor/médico/geral — menos a caixa pessoal ADM (só da Ana Carolina)
-- e a Triagem (e-mails antigos misturados). Só endereço e nome; o conteúdo dos e-mails continua protegido pelo RLS.
create or replace function public.email_contatos()
 returns table(nome text, email text, vezes integer)
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  with permitido as (
    select exists (select 1 from public.email_caixas x where x.ativo and interno.email_pode_caixa(x.id)) as ok
  ), fontes as (
    select case when m.direcao = 'recebida' then m.de else concat_ws(',', m.para, m.cc) end as s, m.quando
      from public.email_mensagens m
      join public.email_conversas c on c.id = m.conversa_id
      join public.email_caixas x on x.id = c.caixa_id
     where (select ok from permitido)
       and x.tipo in ('setor', 'medico', 'geral') and x.endereco <> 'adm@cmdolhos.com.br'
  ), achados as (
    select nullif(trim(x[1]), '') as nome, lower(coalesce(x[2], x[3])) as email, f.quando
      from fontes f,
           regexp_matches(coalesce(f.s, ''),
             '"?([^",<>]*?)"?\s*<([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})>|([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})', 'g') x
  )
  select (array_agg(a.nome order by a.quando desc) filter (where a.nome is not null))[1], a.email, count(*)::int
    from achados a
   where a.email !~ '(no-?reply|nao-?responda|naoresponda|mailer-daemon|postmaster|bounce)'
     and a.email not like 'clinica+%@cmdolhos.com.br'
     and a.email not in ('consumedclinicadeolhos@hotmail.com', 'consumedclinicadeolhos@gmail.com', 'triagem@cmdolhos.com.br')
   group by a.email
   order by count(*) desc
   limit 3000
$function$;
revoke execute on function public.email_contatos() from public, anon;
grant execute on function public.email_contatos() to authenticated;
