-- 0301 — Nota de convênio igual à do portal do governo (pedido da dona, 02/12/2026, conferindo a NFS-e 1864 da CEDAE Saúde).
-- 1) Arredondamento: o portal nacional CORTA o meio centavo (5.330 × 0,65% = 34,645 → 34,64). As retenções passam a ser
--    calculadas imposto a imposto e cortadas no centavo: IR 1,5%; PIS 0,65% + COFINS 3% + CSLL 1% (= 247,84, não 247,85).
-- 2) O sistema lembra cada empresa/convênio (CNPJ) para quem já emitiu nota: nome, contato, endereço e se RETÉM impostos.
--    Na próxima nota para o mesmo CNPJ, "retém impostos" já vem marcado. A CEDAE Saúde já fica cadastrada (dados da nota 1864).
create table public.notas_tomadores (
  documento text primary key check (documento ~ '^\d{14}$'),
  nome text not null,
  retem_federais boolean not null default false,
  email text, telefone text, endereco jsonb,
  atualizado_em timestamptz not null default now()
);
alter table public.notas_tomadores enable row level security;
create policy notas_tomadores_ler on public.notas_tomadores for select to authenticated using (interno.pode_emitir_nota());

create or replace function interno.notas_tomador_lembrar() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.tipo = 'nfse' and length(new.tomador_documento) = 14 then
    insert into public.notas_tomadores (documento, nome, retem_federais, email, telefone, endereco)
    values (new.tomador_documento, new.tomador_nome, new.retem_federais, new.tomador_email, new.tomador_telefone, new.tomador_endereco)
    on conflict (documento) do update set nome = excluded.nome, retem_federais = excluded.retem_federais,
      email = coalesce(excluded.email, public.notas_tomadores.email), telefone = coalesce(excluded.telefone, public.notas_tomadores.telefone),
      endereco = coalesce(excluded.endereco, public.notas_tomadores.endereco), atualizado_em = now();
  end if;
  return null;
end $$;
revoke execute on function interno.notas_tomador_lembrar() from public, anon, authenticated;
create trigger notas_tomador_lembrar after insert on public.notas_fiscais for each row execute function interno.notas_tomador_lembrar();

insert into public.notas_tomadores (documento, nome, retem_federais, email, telefone, endereco) values
  ('31934805000136', 'CEDAE SAUDE - CAIXA DE ASSISTENCIA DOS EMPREGADOS DA CEDAE', true, 'credenciamento@cedaesaude.org.br', '2130554400',
   '{"cep": "20071003", "logradouro": "AV PRESIDENTE VARGAS", "numero": "463", "complemento": "9º, 12º e 15º andares", "bairro": "CENTRO", "cidade": "Rio de Janeiro", "uf": "RJ", "ibge": "3304557"}')
on conflict (documento) do nothing;

-- retenções e ISS cortados no centavo, como o portal
do $$
declare d text;
begin
  d := pg_get_functiondef('public.nota_criar(jsonb)'::regprocedure);
  if position('case when v_ret then round(v_valor * 0.015, 2) else 0 end, case when v_ret then round(v_valor * 0.0465, 2) else 0 end,' in d) = 0
     or position('case when v_tipo = ''nfse'' then round(v_valor * 0.03, 2) else 0 end' in d) = 0 then
    raise exception 'nota_criar mudou; ajuste a 0301.';
  end if;
  d := replace(d, 'case when v_ret then round(v_valor * 0.015, 2) else 0 end, case when v_ret then round(v_valor * 0.0465, 2) else 0 end,',
    'case when v_ret then trunc(v_valor * 0.015, 2) else 0 end, case when v_ret then trunc(v_valor * 0.0065, 2) + trunc(v_valor * 0.03, 2) + trunc(v_valor * 0.01, 2) else 0 end,');
  d := replace(d, 'case when v_tipo = ''nfse'' then round(v_valor * 0.03, 2) else 0 end', 'case when v_tipo = ''nfse'' then trunc(v_valor * 0.03, 2) else 0 end');
  execute d;
end $$;
