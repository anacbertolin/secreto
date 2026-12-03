-- 0330 — Foto de cada pessoa da equipe (pedido da dona, 03/12/2026: Central igual ao Micrologos, opção "bolinhas").
-- Bucket PRIVADO "equipe-fotos"; pasta = id do profissional. Toda a equipe logada vê as fotos;
-- cada um troca só a própria (a administração troca a de qualquer um).
alter table public.profissionais add column if not exists foto_caminho text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('equipe-fotos', 'equipe-fotos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 2097152,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- A pasta do arquivo é a da própria pessoa (ou quem envia é admin)?
create or replace function interno.equipe_foto_pode(p_nome text)
returns boolean language sql stable security definer set search_path to '' as $$
  select interno.profissional_atual() is not null
     and (split_part(p_nome, '/', 1) = interno.profissional_atual()::text or interno.tem_funcao('admin'))
$$;
revoke execute on function interno.equipe_foto_pode(text) from public, anon;
grant execute on function interno.equipe_foto_pode(text) to authenticated;

drop policy if exists equipe_fotos_le on storage.objects;
create policy equipe_fotos_le on storage.objects for select to authenticated
  using (bucket_id = 'equipe-fotos' and (select interno.profissional_atual()) is not null);
drop policy if exists equipe_fotos_envia on storage.objects;
create policy equipe_fotos_envia on storage.objects for insert to authenticated
  with check (bucket_id = 'equipe-fotos' and (select interno.equipe_foto_pode(name)));
drop policy if exists equipe_fotos_apaga on storage.objects;
create policy equipe_fotos_apaga on storage.objects for delete to authenticated
  using (bucket_id = 'equipe-fotos' and (select interno.equipe_foto_pode(name)));

-- Grava (ou tira, com null) a foto. Sem p_profissional = a própria pessoa.
create or replace function public.equipe_definir_foto(p_caminho text, p_profissional uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  alvo uuid := coalesce(p_profissional, interno.profissional_atual());
begin
  if alvo is null or interno.profissional_atual() is null then raise exception 'Entre no sistema primeiro.' using errcode = '42501'; end if;
  if alvo <> interno.profissional_atual() and not interno.tem_funcao('admin') then
    raise exception 'Só a administração troca a foto de outra pessoa.' using errcode = '42501';
  end if;
  if p_caminho is not null and split_part(p_caminho, '/', 1) <> alvo::text then
    raise exception 'Caminho da foto inválido.';
  end if;
  update public.profissionais set foto_caminho = p_caminho where id = alvo;
end $$;
revoke execute on function public.equipe_definir_foto(text, uuid) from public, anon;
grant execute on function public.equipe_definir_foto(text, uuid) to authenticated;
