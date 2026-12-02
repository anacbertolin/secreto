-- =====================================================================
-- 0298 — Caixa: dividir o valor de um paciente entre médicos (pedido da dona e da recepção, 02/12/2026)
-- Ex.: consulta com o Dr. Pedro + campo visual com a Eveline no mesmo paciente: cada parte do valor vai para quem fez.
-- caixa_atendimentos.divisao = lista [{medico_id, valor, item}] (nula = tudo para o médico do lançamento).
-- Regra: quando existe, a soma das partes é igual ao valor do paciente (o banco confere).
-- =====================================================================
create or replace function interno.caixa_divisao_ok(p_divisao jsonb, p_valor numeric)
returns boolean language sql immutable set search_path = '' as $$
  select p_divisao is null or (
    jsonb_typeof(p_divisao) = 'array' and jsonb_array_length(p_divisao) >= 1
    and not exists (
      select 1 from jsonb_array_elements(p_divisao) e
      where jsonb_typeof(e) <> 'object' or coalesce(e->>'medico_id', '') !~ '^[0-9a-f-]{36}$'
         or jsonb_typeof(e->'valor') <> 'number' or (e->>'valor')::numeric < 0)
    and (select round(sum((e->>'valor')::numeric), 2) from jsonb_array_elements(p_divisao) e) = round(p_valor, 2)
  )
$$;

alter table public.caixa_atendimentos add column divisao jsonb;
alter table public.caixa_atendimentos add constraint caixa_atendimentos_divisao_ok check (interno.caixa_divisao_ok(divisao, valor));
comment on column public.caixa_atendimentos.divisao is
  'Divisão do valor entre médicos/profissionais: [{medico_id, valor, item}]. Nula = tudo para medico_id. Pedido da dona, 02/12/2026.';
