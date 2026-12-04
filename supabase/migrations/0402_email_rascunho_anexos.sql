-- 04/12/2026 (pedido da dona): o anexo colocado num rascunho de e-mail fica guardado junto com ele.
-- Antes o arquivo ficava só na tela e sumia ao fechar. Agora vai para a pasta privada `email-rascunhos`
-- (cada pessoa só mexe na própria pasta: <profissional>/<rascunho>/<arquivo>) e a lista fica na coluna `anexos`.
alter table public.email_rascunhos add column if not exists anexos jsonb not null default '[]'::jsonb;
comment on column public.email_rascunhos.anexos is 'Anexos guardados do rascunho (0402): [{nome, tipo, tamanho, caminho}] no bucket email-rascunhos.';

insert into storage.buckets (id, name, public, file_size_limit)
values ('email-rascunhos', 'email-rascunhos', false, 26214400)
on conflict (id) do nothing;

drop policy if exists email_rascunhos_le on storage.objects;
drop policy if exists email_rascunhos_envia on storage.objects;
drop policy if exists email_rascunhos_apaga on storage.objects;
create policy email_rascunhos_le on storage.objects for select to authenticated
  using (bucket_id = 'email-rascunhos' and (storage.foldername(name))[1] = (select interno.profissional_atual())::text);
create policy email_rascunhos_envia on storage.objects for insert to authenticated
  with check (bucket_id = 'email-rascunhos' and (storage.foldername(name))[1] = (select interno.profissional_atual())::text);
create policy email_rascunhos_apaga on storage.objects for delete to authenticated
  using (bucket_id = 'email-rascunhos' and (storage.foldername(name))[1] = (select interno.profissional_atual())::text);
