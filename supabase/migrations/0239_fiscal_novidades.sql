-- 0239 — Atualizações fiscais do Claude (pedido da dona/Dr. Gelson, 29/11/2026): toda semana uma tarefa agendada do Claude
-- (plano da conta, sem API) pesquisa mudanças de tributos que afetem a clínica e grava aqui. Aparece na tela Notas fiscais.
create table public.fiscal_novidades (
  id          uuid primary key default gen_random_uuid(),
  titulo      text not null,
  resumo      text not null,              -- o que mudou, em português simples
  impacto     text,                       -- quanto/como afeta a clínica
  acao        text,                       -- o que fazer (e quem)
  urgencia    text not null default 'info' check (urgencia in ('urgente', 'importante', 'info', 'economia')),
  fonte_url   text,
  resolvida   boolean not null default false,
  resolvida_por uuid references public.profissionais(id),
  criado_em   timestamptz not null default now()
);
comment on table public.fiscal_novidades is 'Novidades/alertas fiscais escritos pela tarefa semanal do Claude (0239).';
create index fiscal_novidades_criado_idx on public.fiscal_novidades (criado_em desc);
create index fiscal_novidades_resolvida_por_idx on public.fiscal_novidades (resolvida_por);
alter table public.fiscal_novidades enable row level security;
revoke all on public.fiscal_novidades from anon;
grant select on public.fiscal_novidades to authenticated;
create policy le on public.fiscal_novidades for select to authenticated
  using ((select interno.tem_funcao('admin', 'faturamento') or interno.pode_alterar_nota()));

create or replace function public.fiscal_novidade_resolver(p_id uuid, p_resolvida boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (interno.tem_funcao('admin', 'faturamento') or interno.pode_alterar_nota()) then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  update public.fiscal_novidades set resolvida = p_resolvida,
         resolvida_por = case when p_resolvida then interno.profissional_atual() end where id = p_id;
end $$;
revoke execute on function public.fiscal_novidade_resolver(uuid, boolean) from public, anon;
grant execute on function public.fiscal_novidade_resolver(uuid, boolean) to authenticated;
