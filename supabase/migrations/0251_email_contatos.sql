-- 0251 — E-mail: sugestão de endereços ao escrever (pedido do Dr. Gelson, 30/11/2026).
-- Lista quem já trocou e-mail com as caixas que a pessoa vê (SECURITY INVOKER: as regras RLS de email_mensagens
-- decidem o que entra). Nome + e-mail + quantas vezes; sem robôs ("não responda").
create or replace function public.email_contatos()
returns table (nome text, email text, vezes int)
language sql stable security invoker set search_path = '' as $$
  with fontes as (
    select case when m.direcao = 'recebida' then m.de else concat_ws(',', m.para, m.cc) end as s, m.quando
      from public.email_mensagens m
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
   group by a.email
   order by count(*) desc
   limit 3000
$$;
revoke execute on function public.email_contatos() from public, anon;
grant execute on function public.email_contatos() to authenticated;
