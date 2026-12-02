-- 0273 · Escala: cada pessoa escolhe como ver a escala (calendário de mesa ou tabela) — pedido da dona, 02/12/2026.
-- A escolha fica guardada por pessoa (vale em qualquer computador). Cada um lê e grava só a própria.
create table public.escala_preferencias (
  id               uuid primary key default gen_random_uuid(),
  profissional_id  uuid not null unique references public.profissionais(id) default interno.profissional_atual(),
  layout           text not null default 'calendario' check (layout in ('calendario', 'tabela')),
  mostrar_todos    boolean not null default false,  -- calendário do setor: mostrar todo mundo (e não só quem folga)
  atualizado_em    timestamptz not null default now()
);
alter table public.escala_preferencias enable row level security;
create policy le on public.escala_preferencias for select to authenticated using (profissional_id = (select interno.profissional_atual()));
create policy inclui on public.escala_preferencias for insert to authenticated with check (profissional_id = (select interno.profissional_atual()));
create policy altera on public.escala_preferencias for update to authenticated
  using (profissional_id = (select interno.profissional_atual())) with check (profissional_id = (select interno.profissional_atual()));
