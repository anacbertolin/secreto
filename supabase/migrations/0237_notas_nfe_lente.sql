-- =====================================================================
-- 0237 — NF-e (nota de PRODUTO) da lente vendida pela Orientação, pelo Focus NFe
--        Pedido do Dr. Gelson (29/11/2026): "a nota da lente existe no sistema a partir de hoje; não quero mais o Invistto".
-- =====================================================================
-- * Mesma tabela das notas de serviço (public.notas_fiscais), com tipo = 'nfe'.
-- * Série e número: o Focus numera sozinho pela série configurada NO PAINEL DO FOCUS (o campo serie_nfe abaixo é só referência;
--   o teste de 29/11 mostrou que o Focus ignora a série enviada). A série 1 foi usada pelo Invistto: no painel, usar série 2.
-- * Dados da lente na nota (campo itens): código, descrição, lote/série, validade, fabricação, registro ANVISA.
-- * Impostos da NF-e em interno.focus_config.nfe_impostos (ajustáveis sem mexer no programa):
--   ICMS RJ 20% + FECP 2% (CST 00 — sem isenção para 9021.39.20, ver docs/sistema/notas-fiscais.md),
--   PIS 0,65% / COFINS 3% (Lucro Presumido, cumulativo), IBS/CBS 200/200030 (dispositivos médicos — teste 2026).
-- * Quem emite: os mesmos das notas de serviço; cancelar: só quem tem altera_notas.
-- =====================================================================

alter table interno.focus_config
  add column serie_nfe int not null default 2 check (serie_nfe between 1 and 889),
  add column nfe_impostos jsonb not null default jsonb_build_object(
    'icms_situacao_tributaria', '00', 'icms_aliquota', 20, 'fcp_percentual', 2, 'icms_origem', '2',
    'pis_situacao_tributaria', '01', 'pis_aliquota', 0.65, 'cofins_situacao_tributaria', '01', 'cofins_aliquota', 3,
    'ncm', '90213920', 'cfop', '5102',
    'ibs_cbs_situacao_tributaria', '200', 'ibs_cbs_classificacao_tributaria', '200030');
comment on column interno.focus_config.nfe_impostos is 'Impostos da NF-e de lente (0237). icms_origem 2 = estrangeira comprada no Brasil (Alcon/Rayner vendem daqui); 1 = importada direto pela clínica.';

alter table public.notas_fiscais drop constraint notas_fiscais_tipo_check;
alter table public.notas_fiscais add constraint notas_fiscais_tipo_check check (tipo in ('nfse', 'nfe'));
alter table public.notas_fiscais alter column numero_dps drop not null;
alter table public.notas_fiscais drop constraint notas_fiscais_ambiente_serie_dps_numero_dps_key;
alter table public.notas_fiscais add constraint notas_fiscais_numero_unico unique (tipo, ambiente, serie_dps, numero_dps);
alter table public.notas_fiscais
  add column itens jsonb,          -- NF-e: [{codigo, descricao, lote, serie, validade, fabricacao, anvisa, quantidade, valor}]
  add column chave_nfe text,
  add column valor_icms numeric(12,2) not null default 0;
comment on column public.notas_fiscais.numero_nfse is 'Número da nota autorizada (NFS-e ou NF-e).';

drop index public.notas_fiscais_uma_por_origem;
create unique index notas_fiscais_uma_por_origem on public.notas_fiscais (tipo, origem, origem_id, ambiente)
  where origem_id is not null and status in ('processando', 'autorizada');

-- ---------- nota_criar: agora também NF-e (p.tipo = 'nfe', p.itens) ----------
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

-- ---------- função Edge lê também a série e os impostos da NF-e ----------
create or replace function public.notas_config_ler()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('token_producao', token, 'token_homologacao', token_homologacao, 'ambiente', ambiente_emissao,
    'dps_extra', dps_extra, 'serie_nfe', serie_nfe, 'nfe_impostos', nfe_impostos)
    from interno.focus_config where id = 1
$$;
revoke execute on function public.notas_config_ler() from public, anon, authenticated;
grant execute on function public.notas_config_ler() to service_role;

-- a tela mostra os impostos da lente antes de emitir (sem tokens)
create or replace function public.notas_situacao()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ambiente', c.ambiente_emissao, 'token_producao', coalesce(c.token, '') <> '',
    'token_homologacao', coalesce(c.token_homologacao, '') <> '', 'altera', interno.pode_alterar_nota(),
    'processando', (select count(*) from public.notas_fiscais where status = 'processando'),
    'serie_nfe', c.serie_nfe, 'nfe_impostos', c.nfe_impostos)
  from interno.focus_config c where c.id = 1 and interno.pode_emitir_nota()
$$;

-- nota_atualizar: guarda também a chave da NF-e
create or replace function public.nota_atualizar(p_id uuid, p jsonb)
returns void language sql security definer set search_path = '' as $$
  update public.notas_fiscais set
    status             = coalesce(p->>'status', status),
    numero_nfse        = coalesce(p->>'numero_nfse', numero_nfse),
    serie_dps          = coalesce((p->>'serie')::int, serie_dps),
    chave_nfe          = coalesce(p->>'chave_nfe', chave_nfe),
    codigo_verificacao = coalesce(p->>'codigo_verificacao', codigo_verificacao),
    url                = coalesce(p->>'url', url),
    url_pdf            = coalesce(p->>'url_pdf', url_pdf),
    caminho_xml        = coalesce(p->>'caminho_xml', caminho_xml),
    mensagem           = case when p ? 'mensagem' then p->>'mensagem' else mensagem end,
    cancelada_por      = coalesce((p->>'cancelada_por')::uuid, cancelada_por),
    cancelada_em       = coalesce((p->>'cancelada_em')::timestamptz, cancelada_em),
    motivo_cancelamento = coalesce(p->>'motivo_cancelamento', motivo_cancelamento)
  where id = p_id
$$;
revoke execute on function public.nota_atualizar(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.nota_atualizar(uuid, jsonb) to service_role;
