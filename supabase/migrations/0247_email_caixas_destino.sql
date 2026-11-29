-- 0247 — E-mail: lista de caixas para o "Mover para…" (todas as caixas de setor ativas, mesmo as que a pessoa não vê).
-- Só nome e id (nada de e-mails); quem move precisa ver a conversa de origem (conferido em email_mover).
create or replace function public.email_caixas_destino()
returns table (id uuid, nome text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.nome from public.email_caixas c
   where c.ativo and c.tipo in ('setor', 'medico') and interno.profissional_atual() is not null
   order by c.ordem, c.nome
$$;
revoke execute on function public.email_caixas_destino() from public, anon;
grant execute on function public.email_caixas_destino() to authenticated;
