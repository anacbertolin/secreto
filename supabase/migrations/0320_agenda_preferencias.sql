-- 0320 · Agenda: cada pessoa escolhe o tamanho da letra da lista (pequena / média / grande) — pedido da dona, 03/12/2026.
-- A escolha fica guardada por pessoa (vale em qualquer computador). Cada um lê e grava só a própria.
create table public.agenda_preferencias (
  id               uuid primary key default gen_random_uuid(),
  profissional_id  uuid not null unique references public.profissionais(id) default interno.profissional_atual(),
  tamanho_fonte    text not null default 'm' check (tamanho_fonte in ('p', 'm', 'g')),
  atualizado_em    timestamptz not null default now()
);
alter table public.agenda_preferencias enable row level security;
create policy le on public.agenda_preferencias for select to authenticated using (profissional_id = (select interno.profissional_atual()));
create policy inclui on public.agenda_preferencias for insert to authenticated with check (profissional_id = (select interno.profissional_atual()));
create policy altera on public.agenda_preferencias for update to authenticated
  using (profissional_id = (select interno.profissional_atual())) with check (profissional_id = (select interno.profissional_atual()));
