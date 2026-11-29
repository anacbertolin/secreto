-- 0240 — Liberação por etapas das notas (pedido da dona/Dr. Gelson, 29/11/2026, para começar em 30/11):
-- * liberado: nota de serviço para pessoa física (CPF) — Caixa, Vendas da orientação, avulsa.
-- * bloqueado: nota da lente (NF-e) até liberacao.nfe = true.
-- * nota para empresa (CNPJ): só quem altera notas (Soraline, Luciano, Ana Carolina, Dr. Gelson) e a administração;
--   os outros veem o aviso "fale com a Soraline ou com o Luciano". liberacao.cnpj_todos = true libera para todos.
-- Ligar/desligar: update interno.focus_config set liberacao = liberacao || '{"nfe": true}' where id = 1;
alter table interno.focus_config add column liberacao jsonb not null default '{"nfe": false, "cnpj_todos": false}'::jsonb;

create or replace function public.nota_criar(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_amb text; v_num bigint; v_serie int := 1; v_id uuid := gen_random_uuid(); v_doc text := regexp_replace(coalesce(p->>'tomador_documento', ''), '\D', '', 'g');
  v_valor numeric := round(nullif(p->>'valor', '')::numeric, 2); v_ret boolean := coalesce((p->>'retem_federais')::boolean, false);
  v_origem text := coalesce(p->>'origem', 'avulsa'); v_origem_id uuid := nullif(p->>'origem_id', '')::uuid;
  v_end jsonb := case when jsonb_typeof(p->'tomador_endereco') = 'object' then p->'tomador_endereco' end;
  v_tipo text := coalesce(p->>'tipo', 'nfse'); v_itens jsonb; v_it jsonb; v_imp jsonb;
begin
  if not interno.pode_emitir_nota() then
    raise exception 'Você não tem permissão para emitir nota fiscal.' using errcode = '42501';
  end if;
  if v_tipo not in ('nfse', 'nfe') then raise exception 'Tipo de nota inválido.'; end if;
  -- liberação por etapas (0240): nota da lente e nota para empresa (CNPJ)
  if v_tipo = 'nfe' and not coalesce((select (liberacao->>'nfe')::boolean from interno.focus_config where id = 1), false) then
    raise exception 'A nota da lente ainda não foi liberada no sistema — em breve.';
  end if;
  if length(v_doc) = 14 and not (interno.pode_alterar_nota() or interno.tem_funcao('admin')
       or coalesce((select (liberacao->>'cnpj_todos')::boolean from interno.focus_config where id = 1), false)) then
    raise exception 'Nota para empresa (CNPJ): fale com a Soraline ou com o Luciano — eles sabem se a empresa retém impostos e emitem a nota.';
  end if;
  if not interno.cpf_cnpj_valido(v_doc) then
    raise exception 'CPF/CNPJ de quem recebe a nota não é válido. Confira os números.';
  end if;
  if v_valor is null or v_valor <= 0 then raise exception 'Informe o valor da nota.'; end if;
  if coalesce(trim(p->>'tomador_nome'), '') = '' then raise exception 'Informe o nome de quem recebe a nota.'; end if;
  if coalesce(trim(p->>'descricao'), '') = '' then raise exception 'Informe a descrição.'; end if;
  if v_ret and (length(v_doc) <> 14 or v_tipo = 'nfe') then raise exception 'Retenção de impostos só existe em nota de serviço para empresa (CNPJ).'; end if;
  if v_origem not in ('caixa', 'venda', 'avulsa') then raise exception 'Origem inválida.'; end if;
  if v_origem <> 'avulsa' and v_origem_id is null then raise exception 'Falta o pagamento de origem da nota.'; end if;

  if v_tipo = 'nfe' then
    -- nota de produto: endereço completo é obrigatório e a lente precisa de lote/série e validade
    if v_end is null or length(regexp_replace(coalesce(v_end->>'cep', ''), '\D', '', 'g')) <> 8
       or coalesce(trim(v_end->>'logradouro'), '') = '' or coalesce(trim(v_end->>'bairro'), '') = ''
       or coalesce(trim(v_end->>'cidade'), '') = '' or coalesce(trim(v_end->>'uf'), '') = '' then
      raise exception 'Nota de produto (lente) precisa do endereço completo de quem recebe: CEP, rua, número, bairro e cidade.';
    end if;
    v_it := p->'itens'->0;
    if v_it is null or coalesce(trim(v_it->>'descricao'), '') = '' then raise exception 'Escolha a lente.'; end if;
    if coalesce(trim(v_it->>'lote'), '') = '' and coalesce(trim(v_it->>'serie'), '') = '' then
      raise exception 'Informe o nº de série (ou lote) da lente — está na etiqueta da caixa.';
    end if;
    if nullif(v_it->>'validade', '') is null then raise exception 'Informe a validade da lente (etiqueta da caixa).'; end if;
    v_itens := jsonb_build_array(v_it || jsonb_build_object('quantidade', 1, 'valor', v_valor));
  end if;

  select ambiente_emissao, serie_nfe, nfe_impostos into v_amb, v_serie, v_imp from interno.focus_config where id = 1 for update;
  if not exists (select 1 from interno.focus_config where id = 1 and coalesce(case when v_amb = 'producao' then token else token_homologacao end, '') <> '') then
    raise exception 'A emissão de notas ainda não está configurada (falta o token do Focus NFe). Avise a administração.';
  end if;
  if exists (select 1 from public.notas_fiscais where tipo = v_tipo and origem = v_origem and origem_id = v_origem_id and ambiente = v_amb
             and status in ('processando', 'autorizada') and v_origem_id is not null) then
    raise exception 'Esta venda/pagamento já tem nota fiscal. Veja na tela Notas fiscais.';
  end if;
  if v_tipo = 'nfse' then
    v_serie := 1;
    if v_amb = 'producao' then
      update interno.focus_config set proximo_dps_producao = proximo_dps_producao + 1 where id = 1 returning proximo_dps_producao - 1 into v_num;
    else
      update interno.focus_config set proximo_dps_homologacao = proximo_dps_homologacao + 1 where id = 1 returning proximo_dps_homologacao - 1 into v_num;
    end if;
  end if;

  insert into public.notas_fiscais (id, tipo, ambiente, ref, serie_dps, numero_dps, origem, origem_id, paciente_id, tomador_documento, tomador_nome,
    tomador_email, tomador_telefone, tomador_endereco, descricao, valor, retem_federais, valor_irrf, valor_csrf, valor_iss, itens, valor_icms)
  values (v_id, v_tipo, v_amb, 'nf' || replace(v_id::text, '-', ''), v_serie, v_num, v_origem, v_origem_id, nullif(p->>'paciente_id', '')::uuid,
    v_doc, trim(p->>'tomador_nome'), nullif(trim(coalesce(p->>'tomador_email', '')), ''),
    nullif(regexp_replace(coalesce(p->>'tomador_telefone', ''), '\D', '', 'g'), ''), v_end,
    trim(p->>'descricao'), v_valor, v_ret,
    case when v_ret then round(v_valor * 0.015, 2) else 0 end, case when v_ret then round(v_valor * 0.0465, 2) else 0 end,
    case when v_tipo = 'nfse' then round(v_valor * 0.03, 2) else 0 end, v_itens,
    case when v_tipo = 'nfe' then round(v_valor * (coalesce((v_imp->>'icms_aliquota')::numeric, 0) + coalesce((v_imp->>'fcp_percentual')::numeric, 0)) / 100, 2) else 0 end);
  return v_id;
end $$;
revoke execute on function public.nota_criar(jsonb) from public, anon;
grant execute on function public.nota_criar(jsonb) to authenticated;

create or replace function public.notas_situacao()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ambiente', c.ambiente_emissao, 'token_producao', coalesce(c.token, '') <> '',
    'token_homologacao', coalesce(c.token_homologacao, '') <> '', 'altera', interno.pode_alterar_nota(),
    'processando', (select count(*) from public.notas_fiscais where status = 'processando'),
    'serie_nfe', c.serie_nfe, 'nfe_impostos', c.nfe_impostos,
    'libera_nfe', coalesce((c.liberacao->>'nfe')::boolean, false),
    'pode_cnpj', interno.pode_alterar_nota() or interno.tem_funcao('admin') or coalesce((c.liberacao->>'cnpj_todos')::boolean, false))
  from interno.focus_config c where c.id = 1 and interno.pode_emitir_nota()
$$;
