-- 0256 — E-mail: rascunhos (pedido do Dr. Gelson, 30/11/2026). O que a pessoa escreve e não envia fica salvo sozinho
-- (a cada poucos segundos e ao fechar) e aparece na aba "📝 Rascunhos" da caixa, até ela enviar ou descartar.
-- Cada rascunho é só de quem escreveu (RLS). Anexos escolhidos do computador não ficam no rascunho.
create table public.email_rascunhos (
  id                 uuid primary key default gen_random_uuid(),
  profissional_id    uuid not null default interno.profissional_atual() references public.profissionais(id) on delete cascade,
  caixa_id           uuid not null references public.email_caixas(id) on delete cascade,
  modo               text not null default 'novo' check (modo in ('novo', 'responder', 'encaminhar')),
  conversa_id        uuid references public.email_conversas(id) on delete set null,
  responde_a         uuid references public.email_mensagens(id) on delete set null,
  para               text not null default '',
  cc                 text not null default '',
  assunto            text not null default '',
  texto              text not null default '',
  encaminhar_anexos  boolean not null default false,
  anexos_originais   text[] not null default '{}',
  criado_em          timestamptz not null default now(),
  atualizado_em      timestamptz not null default now()
);
comment on table public.email_rascunhos is 'Rascunhos de e-mail (0256): salvos sozinhos enquanto a pessoa escreve; só quem escreveu vê.';
create index email_rascunhos_prof_idx on public.email_rascunhos (profissional_id, caixa_id, atualizado_em desc);
create index email_rascunhos_caixa_idx on public.email_rascunhos (caixa_id);
create index email_rascunhos_conversa_idx on public.email_rascunhos (conversa_id);
create index email_rascunhos_responde_idx on public.email_rascunhos (responde_a);

alter table public.email_rascunhos enable row level security;
create policy rascunho_dono on public.email_rascunhos for all to authenticated
  using (profissional_id = (select interno.profissional_atual()))
  with check (profissional_id = (select interno.profissional_atual()) and (select interno.email_pode_caixa(caixa_id)));
grant select, insert, update, delete on public.email_rascunhos to authenticated;
