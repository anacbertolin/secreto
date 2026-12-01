-- 0276 — Conversa interna aceita print/imagem/arquivo (pedido da dona, 01/12/2026).
-- Arquivos no bucket PRIVADO "interno", pasta = id da conversa; só quem participa da conversa envia e vê.
alter table public.interno_mensagens add column if not exists arquivo_caminho text;
alter table public.interno_mensagens add column if not exists arquivo_nome text;
alter table public.interno_mensagens add column if not exists arquivo_tipo text;
alter table public.interno_mensagens alter column texto set default '';
alter table public.interno_mensagens drop constraint if exists interno_mensagens_texto_check;
alter table public.interno_mensagens add constraint interno_mensagens_texto_check
  check ((length(trim(texto)) > 0 or arquivo_caminho is not null) and length(texto) <= 4000);

insert into storage.buckets (id, name, public, file_size_limit)
values ('interno', 'interno', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = 26214400;

create or replace function interno.interno_pasta_participa(p_nome text)
returns boolean language sql stable security definer set search_path to '' as $$
  select case when split_part(p_nome, '/', 1) ~ '^[0-9a-f-]{36}$'
              then interno.interno_participa(split_part(p_nome, '/', 1)::uuid) else false end
$$;
revoke execute on function interno.interno_pasta_participa(text) from public, anon;
grant execute on function interno.interno_pasta_participa(text) to authenticated;

drop policy if exists interno_participante_le on storage.objects;
create policy interno_participante_le on storage.objects for select to authenticated
  using (bucket_id = 'interno' and (select interno.interno_pasta_participa(name)));
drop policy if exists interno_participante_envia on storage.objects;
create policy interno_participante_envia on storage.objects for insert to authenticated
  with check (bucket_id = 'interno' and (select interno.interno_pasta_participa(name)));
