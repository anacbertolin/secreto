-- 0255 — Aviso do endereço novo LIGADO (Dr. Gelson, 30/11/2026). Filtro extra: nunca agenda aviso para endereço de robô
-- ("no.reply", "donotreply", "não responda"...) — a Alcon (no.reply@) tinha escapado do filtro da função.
create or replace function interno.email_avisos_so_pessoas()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.email ~* '(no[-._]?reply|do[-._]?not[-._]?reply|nao[-._]?responda|naoresponder|mailer-daemon|postmaster|bounce|notifica|newsletter)' then
    return null;
  end if;
  return new;
end $$;
drop trigger if exists email_avisos_so_pessoas on public.email_avisos;
create trigger email_avisos_so_pessoas before insert on public.email_avisos
  for each row execute function interno.email_avisos_so_pessoas();
delete from public.email_avisos where situacao = 'pendente'
  and email ~* '(no[-._]?reply|do[-._]?not[-._]?reply|nao[-._]?responda|naoresponder|mailer-daemon|postmaster|bounce|notifica|newsletter)';
