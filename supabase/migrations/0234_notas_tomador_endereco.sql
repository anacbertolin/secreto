-- 0234 — Endereço e telefone do tomador na NFS-e (pedido do Dr. Gelson, 29/11/2026): vêm do cadastro do paciente
-- ou são preenchidos na hora. Endereço só vai para a nota se estiver completo (com o código IBGE da cidade, achado pelo CEP).
alter table public.notas_fiscais
  add column tomador_telefone text,
  add column tomador_endereco jsonb;  -- {cep, logradouro, numero, complemento, bairro, cidade, uf, ibge}

create or replace function public.nota_criar(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_amb text; v_num bigint; v_id uuid := gen_random_uuid(); v_doc text := regexp_replace(coalesce(p->>'tomador_documento', ''), '\D', '', 'g');
  v_valor numeric := round(nullif(p->>'valor', '')::numeric, 2); v_ret boolean := coalesce((p->>'retem_federais')::boolean, false);
  v_origem text := coalesce(p->>'origem', 'avulsa'); v_origem_id uuid := nullif(p->>'origem_id', '')::uuid;
  v_end jsonb := case when jsonb_typeof(p->'tomador_endereco') = 'object' then p->'tomador_endereco' end;
begin
  if not interno.pode_emitir_nota() then
    raise exception 'Você não tem permissão para emitir nota fiscal.' using errcode = '42501';
  end if;
  if not interno.cpf_cnpj_valido(v_doc) then
    raise exception 'CPF/CNPJ de quem recebe a nota não é válido. Confira os números.';
  end if;
  if v_valor is null or v_valor <= 0 then raise exception 'Informe o valor da nota.'; end if;
  if coalesce(trim(p->>'tomador_nome'), '') = '' then raise exception 'Informe o nome de quem recebe a nota.'; end if;
  if coalesce(trim(p->>'descricao'), '') = '' then raise exception 'Informe a descrição do serviço.'; end if;
  if v_ret and length(v_doc) <> 14 then raise exception 'Retenção de impostos só existe quando quem recebe a nota é uma empresa (CNPJ).'; end if;
  if v_origem not in ('caixa', 'venda', 'avulsa') then raise exception 'Origem inválida.'; end if;
  if v_origem <> 'avulsa' and v_origem_id is null then raise exception 'Falta o pagamento de origem da nota.'; end if;

  select ambiente_emissao into v_amb from interno.focus_config where id = 1 for update;
  if not exists (select 1 from interno.focus_config where id = 1 and coalesce(case when v_amb = 'producao' then token else token_homologacao end, '') <> '') then
    raise exception 'A emissão de notas ainda não está configurada (falta o token do Focus NFe). Avise a administração.';
  end if;
  if exists (select 1 from public.notas_fiscais where origem = v_origem and origem_id = v_origem_id and ambiente = v_amb
             and status in ('processando', 'autorizada') and v_origem_id is not null) then
    raise exception 'Este pagamento já tem nota fiscal. Veja na tela Notas fiscais.';
  end if;
  if v_amb = 'producao' then
    update interno.focus_config set proximo_dps_producao = proximo_dps_producao + 1 where id = 1 returning proximo_dps_producao - 1 into v_num;
  else
    update interno.focus_config set proximo_dps_homologacao = proximo_dps_homologacao + 1 where id = 1 returning proximo_dps_homologacao - 1 into v_num;
  end if;

  insert into public.notas_fiscais (id, ambiente, ref, numero_dps, origem, origem_id, paciente_id, tomador_documento, tomador_nome,
    tomador_email, tomador_telefone, tomador_endereco, descricao, valor, retem_federais, valor_irrf, valor_csrf, valor_iss)
  values (v_id, v_amb, 'nf' || replace(v_id::text, '-', ''), v_num, v_origem, v_origem_id, nullif(p->>'paciente_id', '')::uuid,
    v_doc, trim(p->>'tomador_nome'), nullif(trim(coalesce(p->>'tomador_email', '')), ''),
    nullif(regexp_replace(coalesce(p->>'tomador_telefone', ''), '\D', '', 'g'), ''), v_end,
    trim(p->>'descricao'), v_valor, v_ret,
    case when v_ret then round(v_valor * 0.015, 2) else 0 end, case when v_ret then round(v_valor * 0.0465, 2) else 0 end,
    round(v_valor * 0.03, 2));
  return v_id;
end $$;
revoke execute on function public.nota_criar(jsonb) from public, anon;
grant execute on function public.nota_criar(jsonb) to authenticated;
