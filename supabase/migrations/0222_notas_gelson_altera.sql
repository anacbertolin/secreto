-- 0222 — Dr. Gelson também pode cancelar/alterar notas fiscais (pedido dele, 29/11/2026).
-- Quem tem altera_notas passa também a ver a tela Notas fiscais (mesmo sendo médico).
update public.profissionais set altera_notas = true where id = '9427ca60-b330-4d71-8131-97ca80b35a0d'; -- Dr. Gelson

create or replace function interno.pode_emitir_nota() returns boolean language sql stable security definer set search_path = '' as $$
  select interno.tem_funcao('recepcao', 'faturamento', 'admin') or interno.atende_orientacao()
      or exists (select 1 from public.profissionais where id = interno.profissional_atual() and ativo and altera_notas)
$$;
create or replace function public.nota_pode_emitir(p_email text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profissionais where lower(email) = lower(p_email) and ativo
                 and (funcao in ('recepcao', 'faturamento', 'admin') or orientacao_cirurgica or altera_notas))
$$;
