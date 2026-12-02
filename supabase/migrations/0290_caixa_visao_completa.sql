-- =====================================================================
-- 0290 — Caixa simplificado: "visão completa" só para quem administra (dona, 02/12/2026)
-- A dona pediu que o "dinheiro que saiu da gaveta" (entregas ao administrativo e despesas) só seja visto por
-- Luciano, Soraline, Andrea e ela (Ana Carolina, administração). A recepção continua registrando entregas/despesas,
-- mas não vê a lista. Quem dá o "Recebi" (caixa_recebe_entrega) continua vendo as entregas para poder confirmar.
--  * profissionais.caixa_visao_completa (marcado: Luciano, Soraline, Andrea; administração sempre).
--  * caixa_papel('completa').
--  * caixa_saidas (setor recepção): leitura só para visão completa ou quem recebe entregas. Orientação: sem mudança.
-- =====================================================================
alter table public.profissionais add column if not exists caixa_visao_completa boolean not null default false;
comment on column public.profissionais.caixa_visao_completa is
  'Vê o caixa da recepção completo (resumo de valores e o dinheiro que saiu da gaveta). Decisão da dona, 02/12/2026.';
update public.profissionais set caixa_visao_completa = true
 where ativo and nome in ('Luciano Campino Pinto', 'Soraline Juliana', 'Andrea Camilo');

create or replace function interno.caixa_papel(p text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case p
      when 'lancar'   then (pr.funcao = 'recepcao' and not pr.orientacao_cirurgica) or pr.funcao in ('admin', 'faturamento') or pr.acesso_gestao
      when 'conferir' then pr.caixa_conferir or pr.funcao = 'admin'
      when 'aprovar'  then pr.caixa_aprovar  or pr.funcao = 'admin'
      when 'receber'  then pr.caixa_recebe_entrega or pr.funcao = 'admin'
      when 'completa' then pr.caixa_visao_completa or pr.funcao = 'admin'
      when 'ver'      then (pr.funcao = 'recepcao' and not pr.orientacao_cirurgica) or pr.funcao in ('admin', 'faturamento')
                           or pr.caixa_conferir or pr.caixa_aprovar or pr.caixa_recebe_entrega or pr.acesso_gestao
                           or pr.caixa_visao_completa
      else false end
    from public.profissionais pr
    where pr.email = interno.email_atual() and pr.ativo
      and (pr.funcao <> 'admin' or interno.mfa_ok())), false)
$$;

drop policy le on public.caixa_saidas;
create policy le on public.caixa_saidas for select to authenticated using (
  interno.caixa_pode_caixa('ver', caixa_id)
  and (
    (select c.setor from public.caixas c where c.id = caixa_id) = 'orientacao'
    or (select interno.caixa_papel('completa')) or (select interno.caixa_papel('receber'))
  )
);
