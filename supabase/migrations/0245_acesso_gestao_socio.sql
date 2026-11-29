-- 0245 — Sócio com acesso de gestão (pedido da dona, 29/11/2026: "o Dr. Gelson tem que ter acesso a tudo: repasse, relatórios…").
-- A administração do sistema continua só com a Ana Carolina (equipe, senhas, configurações). O médico marcado como
-- sócio ganha, além do que já tem como médico, os poderes do faturamento e da recepção (contas, repasse, caixa, notas,
-- relatórios). Marcação "Sócio (acesso de gestão)" na tela Equipe.
alter table public.profissionais add column if not exists acesso_gestao boolean not null default false;
comment on column public.profissionais.acesso_gestao is 'Sócio: além da própria função, tem os acessos do faturamento e da recepção (não é administração).';

update public.profissionais set acesso_gestao = true, altera_notas = true
where funcao = 'medico' and ativo and nome ilike 'Gelson%';

create or replace function interno.tem_funcao(variadic funcoes public.funcao_profissional[])
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(
    (select (p.funcao = any(funcoes) and (p.funcao <> 'admin' or interno.mfa_ok()))
         or (p.acesso_gestao and funcoes && array['faturamento', 'recepcao']::public.funcao_profissional[])
     from public.profissionais p
     where p.email = interno.email_atual() and p.ativo),
    false)
$function$;

create or replace function interno.caixa_papel(p text)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select coalesce((
    select case p
      when 'lancar'   then (pr.funcao = 'recepcao' and not pr.orientacao_cirurgica) or pr.funcao in ('admin', 'faturamento') or pr.acesso_gestao
      when 'conferir' then pr.caixa_conferir or pr.funcao = 'admin'
      when 'aprovar'  then pr.caixa_aprovar  or pr.funcao = 'admin'
      when 'receber'  then pr.caixa_recebe_entrega or pr.funcao = 'admin'
      when 'ver'      then (pr.funcao = 'recepcao' and not pr.orientacao_cirurgica) or pr.funcao in ('admin', 'faturamento')
                           or pr.caixa_conferir or pr.caixa_aprovar or pr.caixa_recebe_entrega or pr.acesso_gestao
      else false end
    from public.profissionais pr
    where pr.email = interno.email_atual() and pr.ativo
      and (pr.funcao <> 'admin' or interno.mfa_ok())), false)
$function$;

create or replace function public.nota_pode_emitir(p_email text)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select exists (select 1 from public.profissionais where lower(email) = lower(p_email) and ativo
                 and (funcao in ('recepcao', 'faturamento', 'admin') or orientacao_cirurgica or altera_notas or acesso_gestao))
$function$;
