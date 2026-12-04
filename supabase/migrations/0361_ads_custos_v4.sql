-- 0361 — Script do Ads v4 (aba "Site e Google Ads", 04/12/2026): cidade pelo "Local do usuário"; o gasto sem cidade vai para
-- loc_id '0' = "Sem cidade identificada" (a soma das cidades passa a bater com o total). Acentos dos nomes que o Google manda
-- sem acento são corrigidos ao cadastrar o lugar.
insert into public.ads_locais (id, cidade) values ('0', 'Sem cidade identificada') on conflict (id) do update set cidade = excluded.cidade;

create or replace function public.ads_custos_gravar(p_chave text, p_linhas jsonb)
returns integer
language plpgsql security definer set search_path to '' as $$
declare n integer := 0; r jsonb;
begin
  if p_chave is null or p_chave is distinct from (select k.chave from interno.ads_conversoes_chave k) then
    raise exception 'chave inválida';
  end if;
  if jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) > 20000 then
    raise exception 'formato inválido';
  end if;
  -- Os números por cidade de cada dia × campanha enviados são trocados inteiros (evita sobrar linha de cidade antiga).
  -- Só apaga se o envio trouxe linhas por cidade (se o Google falhar nas cidades, mantém o que havia).
  if exists (select 1 from jsonb_array_elements(p_linhas) e where coalesce(e->>'loc_id', '') <> '') then
    delete from public.ads_custos c
     where c.loc_id <> ''
       and exists (select 1 from jsonb_array_elements(p_linhas) e
                    where coalesce(e->>'loc_id', '') = '' and (e->>'dia')::date = c.dia and e->>'campanha_id' = c.campanha_id);
  end if;
  for r in select * from jsonb_array_elements(p_linhas) loop
    insert into public.ads_custos (dia, campanha_id, loc_id, cliques, impressoes, custo, conversoes_google, atualizado_em)
    values ((r->>'dia')::date, r->>'campanha_id', coalesce(r->>'loc_id', ''),
            coalesce((r->>'cliques')::integer, 0), coalesce((r->>'impressoes')::integer, 0),
            round(coalesce((r->>'custo')::numeric, 0), 2), round(coalesce((r->>'conversoes')::numeric, 0), 2), now())
    on conflict (dia, campanha_id, loc_id) do update set
      cliques = excluded.cliques, impressoes = excluded.impressoes, custo = excluded.custo,
      conversoes_google = excluded.conversoes_google, atualizado_em = now();
    if nullif(r->>'campanha_nome', '') is not null then
      insert into public.ads_campanhas (id, nome) values (r->>'campanha_id', left(r->>'campanha_nome', 200))
      on conflict (id) do update set nome = excluded.nome;
    end if;
    if coalesce(r->>'loc_id', '') <> '' and nullif(r->>'loc_nome', '') is not null then
      insert into public.ads_locais (id, cidade) values (r->>'loc_id', left(
        replace(replace(replace(replace(replace(r->>'loc_nome', 'Nova Iguacu', 'Nova Iguaçu'), 'Sao Joao de Meriti', 'São João de Meriti'),
          'Nilopolis', 'Nilópolis'), 'Niteroi', 'Niterói'), 'Petropolis', 'Petrópolis'), 120))
      on conflict (id) do nothing;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.ads_custos_gravar(text, jsonb) from public, anon, authenticated;
grant execute on function public.ads_custos_gravar(text, jsonb) to service_role;
