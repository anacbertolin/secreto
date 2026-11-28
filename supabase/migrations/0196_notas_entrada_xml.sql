-- =====================================================================
-- 0196 — Entrada de nota fiscal de fornecedor pelo XML + "nota em nome de" na venda
--        (pedido do Dr. Gelson, 28/11/2026 — plano em docs/sistema/notas-fiscais.md)
-- =====================================================================
-- 1) O Luciano (ou enfermagem/admin) coloca o XML da nota do fornecedor (Alcon, Hoya…) na tela Estoque.
--    O BANCO lê o XML (não confia no que a tela manda): confere que a nota é para a clínica (CNPJ) e que não
--    foi importada antes (chave de 44 dígitos), e devolve os itens com lote/validade (grupo <rastro>).
--    Ao confirmar, cada item entra no estoque (estoque_itens/estoque_lotes/estoque_movimentos, migração 0024):
--      * o item é reconhecido pelo CNPJ do fornecedor + código do produto (na 1ª vez é criado; da 2ª em diante, sozinho);
--      * cada <rastro> vira um lote (lote, fabricação, validade, quantidade); sem <rastro>, lote "NF <número>";
--      * lente (tipo 'lio') com quantidade 1 no lote: o nº do lote é o nº de série da lente (como na etiqueta);
--      * custo unitário = valor do item com impostos (vItem, ou produto + IPI + frete… − desconto) ÷ quantidade.
--    Os boletos da nota (<dup>) ficam guardados na nota para a lista "Boletos a pagar" (marcar pago).
--    Nada é emitido: é só leitura de nota recebida (sem custo, sem risco fiscal).
-- 2) Venda da Orientação: nota fiscal em nome de outra pessoa (quem pagou), com nome e CPF/CNPJ.
-- =====================================================================

-- ---------- CPF/CNPJ válido (dígitos verificadores) ----------
create or replace function interno.cpf_cnpj_valido(p text)
returns boolean language plpgsql immutable set search_path = '' as $$
declare d text := regexp_replace(coalesce(p, ''), '\D', '', 'g'); s int; r int; i int; pesos int[];
begin
  if length(d) = 11 then
    if d ~ '^(\d)\1{10}$' then return false; end if;
    for k in 10..11 loop
      s := 0;
      for i in 1..k-1 loop s := s + substr(d, i, 1)::int * (k + 1 - i); end loop;
      r := (s * 10) % 11; if r = 10 then r := 0; end if;
      if r <> substr(d, k, 1)::int then return false; end if;
    end loop;
    return true;
  elsif length(d) = 14 then
    if d ~ '^(\d)\1{13}$' then return false; end if;
    for k in 13..14 loop
      pesos := case when k = 13 then array[5,4,3,2,9,8,7,6,5,4,3,2] else array[6,5,4,3,2,9,8,7,6,5,4,3,2] end;
      s := 0;
      for i in 1..k-1 loop s := s + substr(d, i, 1)::int * pesos[i]; end loop;
      r := s % 11; r := case when r < 2 then 0 else 11 - r end;
      if r <> substr(d, k, 1)::int then return false; end if;
    end loop;
    return true;
  end if;
  return false;
end $$;

-- ---------- 2) Nota em nome de outra pessoa ----------
alter table public.orientacao_vendas
  add column nota_nome text,
  add column nota_documento text,
  add constraint orientacao_vendas_nota_terceiro check (
    (nota_nome is null and nota_documento is null)
    or (coalesce(trim(nota_nome), '') <> '' and nota_documento ~ '^\d{11}(\d{3})?$' and interno.cpf_cnpj_valido(nota_documento)));
comment on column public.orientacao_vendas.nota_nome is 'Nota fiscal em nome de outra pessoa (quem pagou). Vazio = no nome do paciente.';
comment on column public.orientacao_vendas.nota_documento is 'CPF (11) ou CNPJ (14 dígitos) de quem recebe a nota, se não for o paciente.';

-- ---------- 1) Notas de entrada ----------
create table public.notas_entrada (
  id              uuid primary key default gen_random_uuid(),
  chave           text not null unique check (chave ~ '^\d{44}$'),
  numero          text not null,
  serie           text,
  emitida_em      timestamptz,
  emitente_cnpj   text,
  emitente_nome   text not null,
  valor_total     numeric(12,2) not null,
  autorizada      boolean not null,               -- veio com o protocolo de autorização da Sefaz
  itens           jsonb not null,                 -- retrato do que foi lido (para conferência)
  duplicatas      jsonb not null default '[]',    -- boletos: [{numero, vencimento, valor, pago_em, pago_por}]
  xml             text not null,
  importada_por   uuid references public.profissionais(id) default interno.profissional_atual(),
  importada_em    timestamptz not null default now()
);
comment on table public.notas_entrada is 'Notas fiscais de fornecedores importadas pelo XML (entrada no estoque e boletos a pagar).';
create index notas_entrada_importada_por_idx on public.notas_entrada (importada_por);
create index notas_entrada_emitida_idx on public.notas_entrada (emitida_em desc);
create trigger auditoria after insert or update or delete on public.notas_entrada for each row execute function interno.tg_auditoria();

alter table public.notas_entrada enable row level security;
revoke all on public.notas_entrada from anon;
create policy le on public.notas_entrada for select to authenticated
  using ((select interno.tem_funcao('faturamento', 'admin', 'enfermagem')));
-- inclui/altera só pelas funções abaixo

alter table public.estoque_itens
  add column fornecedor_cnpj text,
  add column codigo_fornecedor text,
  add column ncm text,
  add column ean text;
create unique index estoque_itens_codigo_fornecedor on public.estoque_itens (fornecedor_cnpj, codigo_fornecedor)
  where fornecedor_cnpj is not null and codigo_fornecedor is not null;

alter table public.estoque_lotes
  add column fabricacao date,
  add column nota_entrada_id uuid references public.notas_entrada(id);
create index estoque_lotes_nota_idx on public.estoque_lotes (nota_entrada_id);

-- ---------- Leitura do XML (no banco) ----------
-- Os xmlns são retirados antes de ler (o xpath do Postgres perde o namespace em nós extraídos).
-- Num nó extraído, o contexto é o documento: caminhos relativos ganham '/*/' na frente.
create or replace function interno.nfe_txt(p_no xml, p_caminho text)
returns text language sql immutable set search_path = '' as $$
  select nullif(trim((xpath(case when left(p_caminho, 1) = '/' then '' else '/*/' end || p_caminho || '/text()', p_no))[1]::text), '')
$$;
create or replace function interno.nfe_num(p_no xml, p_caminho text)
returns numeric language sql immutable set search_path = '' as $$
  select coalesce(interno.nfe_txt(p_no, p_caminho)::numeric, 0)
$$;
create or replace function interno.nfe_xml_limpo(p_xml text)
returns xml language plpgsql immutable set search_path = '' as $$
begin
  if p_xml ~* '<!(DOCTYPE|ENTITY)' then  -- nota fiscal não tem DTD; recusa (proteção contra XML malicioso)
    raise exception 'invalido';
  end if;
  return xmlparse(document regexp_replace(regexp_replace(regexp_replace(coalesce(p_xml, ''), '^' || chr(65279), ''),
    '^\s*<\?xml[^>]*\?>', ''), '\s+xmlns(:\w+)?="[^"]*"', '', 'g'));
exception when others then
  raise exception 'Este arquivo não é o XML de uma nota fiscal eletrônica. Baixe o arquivo .xml da nota (não o PDF).';
end $$;

-- CNPJ da clínica (Consumed Consultórios Médicos Ltda) — só aceita nota destinada a ela
create or replace function interno.clinica_cnpj() returns text language sql immutable set search_path = '' as $$ select '05894660000187' $$;

create or replace function public.nota_entrada_ler(p_xml text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  x xml; inf xml; det xml; ra xml; d xml;
  v_chave text; v_dest text; v_emit text; v_itens jsonb := '[]'; v_rastros jsonb; v_dups jsonb := '[]';
  v_q numeric; v_total numeric; v_item public.estoque_itens; v_ja public.notas_entrada; v_cstat text;
begin
  if not interno.tem_funcao('faturamento', 'admin', 'enfermagem') then
    raise exception 'Você não tem permissão para dar entrada em notas.';
  end if;
  x := interno.nfe_xml_limpo(p_xml);
  inf := (xpath('//infNFe', x))[1];
  if inf is null then
    raise exception 'Este arquivo não é o XML de uma nota fiscal eletrônica (NF-e de produto).';
  end if;
  v_chave := regexp_replace(coalesce((xpath('/*/@Id', inf))[1]::text, ''), '\D', '', 'g');
  if v_chave !~ '^\d{44}$' then raise exception 'Não achei a chave de acesso (44 números) neste XML.'; end if;
  v_dest := coalesce(interno.nfe_txt(inf, 'dest/CNPJ'), interno.nfe_txt(inf, 'dest/CPF'));
  if v_dest is distinct from interno.clinica_cnpj() then
    raise exception 'Esta nota não é para a clínica: foi emitida para % (%).',
      coalesce(interno.nfe_txt(inf, 'dest/xNome'), '?'), coalesce(v_dest, 'sem CNPJ');
  end if;
  v_emit := interno.nfe_txt(inf, 'emit/CNPJ');
  v_cstat := interno.nfe_txt(x, '//protNFe/infProt/cStat');
  select * into v_ja from public.notas_entrada where chave = v_chave;

  for det in select unnest(xpath('/*/det', inf)) loop
    v_q := interno.nfe_num(det, 'prod/qCom');
    v_total := coalesce(interno.nfe_txt(det, 'vItem')::numeric,
      interno.nfe_num(det, 'prod/vProd') + interno.nfe_num(det, 'imposto/IPI/IPITrib/vIPI')
      + interno.nfe_num(det, 'prod/vFrete') + interno.nfe_num(det, 'prod/vSeg') + interno.nfe_num(det, 'prod/vOutro')
      + interno.nfe_num(det, 'imposto/ICMS/*/vICMSST') - interno.nfe_num(det, 'prod/vDesc'));
    v_rastros := '[]';
    for ra in select unnest(xpath('/*/prod/rastro', det)) loop
      v_rastros := v_rastros || jsonb_build_object('lote', interno.nfe_txt(ra, 'nLote'), 'quantidade', interno.nfe_num(ra, 'qLote'),
        'fabricacao', interno.nfe_txt(ra, 'dFab'), 'validade', interno.nfe_txt(ra, 'dVal'));
    end loop;
    v_item := null;
    select * into v_item from public.estoque_itens
     where fornecedor_cnpj = v_emit and codigo_fornecedor = interno.nfe_txt(det, 'prod/cProd');
    v_itens := v_itens || jsonb_build_object(
      'n', (xpath('/*/@nItem', det))[1]::text::int,
      'codigo', interno.nfe_txt(det, 'prod/cProd'),
      'descricao', interno.nfe_txt(det, 'prod/xProd'),
      'ncm', interno.nfe_txt(det, 'prod/NCM'),
      'ean', nullif(interno.nfe_txt(det, 'prod/cEAN'), 'SEM GTIN'),
      'unidade', interno.nfe_txt(det, 'prod/uCom'),
      'quantidade', v_q,
      'valor_total', round(v_total, 2),
      'custo_unitario', case when v_q > 0 then round(v_total / v_q, 2) end,
      'anvisa', interno.nfe_txt(det, 'prod/med/cProdANVISA'),
      'info', interno.nfe_txt(det, 'infAdProd'),
      'rastros', v_rastros,
      'item_id', v_item.id,
      'item_tipo', v_item.tipo,
      'item_descricao', v_item.descricao,
      'item_dioptria', v_item.dioptria);
  end loop;

  for d in select unnest(xpath('/*/cobr/dup', inf)) loop
    v_dups := v_dups || jsonb_build_object('numero', interno.nfe_txt(d, 'nDup'), 'vencimento', interno.nfe_txt(d, 'dVenc'),
      'valor', interno.nfe_num(d, 'vDup'), 'pago_em', null, 'pago_por', null);
  end loop;

  return jsonb_build_object(
    'chave', v_chave,
    'numero', interno.nfe_txt(inf, 'ide/nNF'),
    'serie', interno.nfe_txt(inf, 'ide/serie'),
    'emitida_em', interno.nfe_txt(inf, 'ide/dhEmi'),
    'emitente_cnpj', v_emit,
    'emitente_nome', coalesce(interno.nfe_txt(inf, 'emit/xFant'), interno.nfe_txt(inf, 'emit/xNome')),
    'emitente_razao', interno.nfe_txt(inf, 'emit/xNome'),
    'valor_total', interno.nfe_num(inf, 'total/ICMSTot/vNF'),
    'autorizada', coalesce(v_cstat in ('100', '150'), false),
    'itens', v_itens,
    'duplicatas', v_dups,
    'ja_importada', case when v_ja.id is not null then jsonb_build_object('em', v_ja.importada_em,
       'por', (select nome from public.profissionais where id = v_ja.importada_por)) end);
end $$;

-- p_itens: [{n, ignorar, item_id, tipo, descricao, dioptria}] — só a CLASSIFICAÇÃO vem da tela;
-- quantidades, lotes, validades e valores vêm do XML.
create or replace function public.nota_entrada_importar(p_xml text, p_itens jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v jsonb := public.nota_entrada_ler(p_xml);
  it jsonb; esc jsonb; ra jsonb; v_rastros jsonb;
  v_nota uuid; v_item uuid; v_lote uuid; v_tipo text; v_q numeric; v_lote_txt text; v_serie text; v_prof uuid := interno.profissional_atual();
begin
  if v->'ja_importada' is not null and v->>'ja_importada' <> 'null' then
    raise exception 'Esta nota (nº %) já foi importada em % por %.', v->>'numero',
      to_char((v->'ja_importada'->>'em')::timestamptz at time zone 'America/Sao_Paulo', 'DD/MM/YYYY'), coalesce(v->'ja_importada'->>'por', '?');
  end if;
  insert into public.notas_entrada (chave, numero, serie, emitida_em, emitente_cnpj, emitente_nome, valor_total, autorizada, itens, duplicatas, xml)
  values (v->>'chave', v->>'numero', v->>'serie', (v->>'emitida_em')::timestamptz, v->>'emitente_cnpj', v->>'emitente_nome',
          (v->>'valor_total')::numeric, (v->>'autorizada')::boolean, v->'itens', v->'duplicatas', p_xml)
  returning id into v_nota;

  for it in select * from jsonb_array_elements(v->'itens') loop
    select e into esc from jsonb_array_elements(coalesce(p_itens, '[]')) e where (e->>'n')::int = (it->>'n')::int;
    if coalesce((esc->>'ignorar')::boolean, false) then continue; end if;

    v_item := coalesce(nullif(esc->>'item_id', '')::uuid, nullif(it->>'item_id', '')::uuid);
    if v_item is not null and not exists (select 1 from public.estoque_itens where id = v_item) then v_item := null; end if;
    if v_item is null then
      v_tipo := coalesce(nullif(esc->>'tipo', ''), case when it->>'ncm' = '90213920' then 'lio'
                         when left(it->>'ncm', 4) in ('3003', '3004') then 'medicamento' else 'material' end);
      insert into public.estoque_itens (tipo, descricao, fabricante, dioptria, registro_anvisa, fornecedor_cnpj, codigo_fornecedor, ncm, ean)
      values (v_tipo, coalesce(nullif(trim(esc->>'descricao'), ''), it->>'descricao'), v->>'emitente_nome',
              case when v_tipo = 'lio' then nullif(esc->>'dioptria', '')::numeric end,
              it->>'anvisa', v->>'emitente_cnpj', it->>'codigo', it->>'ncm', it->>'ean')
      returning id into v_item;
    else
      -- item já cadastrado à mão: passa a ser reconhecido pelo código do fornecedor nas próximas notas
      update public.estoque_itens set fornecedor_cnpj = v->>'emitente_cnpj', codigo_fornecedor = it->>'codigo',
             ncm = coalesce(ncm, it->>'ncm'), ean = coalesce(ean, it->>'ean'), registro_anvisa = coalesce(registro_anvisa, it->>'anvisa')
       where id = v_item and fornecedor_cnpj is null
         and not exists (select 1 from public.estoque_itens o where o.fornecedor_cnpj = v->>'emitente_cnpj' and o.codigo_fornecedor = it->>'codigo');
    end if;
    select tipo into v_tipo from public.estoque_itens where id = v_item;

    v_rastros := it->'rastros';
    if jsonb_array_length(v_rastros) = 0 then
      v_rastros := jsonb_build_array(jsonb_build_object('lote', 'NF ' || (v->>'numero'), 'quantidade', it->'quantidade'));
    end if;
    for ra in select * from jsonb_array_elements(v_rastros) loop
      v_q := coalesce(nullif((ra->>'quantidade')::numeric, 0), (it->>'quantidade')::numeric);
      if v_q is null or v_q <= 0 then continue; end if;
      v_lote_txt := coalesce(ra->>'lote', 'NF ' || (v->>'numero'));
      v_serie := case when v_tipo = 'lio' and v_q = 1 and ra->>'lote' is not null then v_lote_txt end;
      v_lote := null;
      if v_serie is not null then
        if exists (select 1 from public.estoque_lotes where item_id = v_item and serie = v_serie) then
          raise exception 'A lente nº de série % (%) já está no estoque. Confira se esta nota não repete outra.', v_serie, it->>'descricao';
        end if;
      else
        -- mesmo lote do mesmo item (outra nota): soma no lote que já existe
        select id into v_lote from public.estoque_lotes
         where item_id = v_item and lote = v_lote_txt and serie is null and validade is not distinct from (ra->>'validade')::date
         order by criado_em limit 1;
      end if;
      if v_lote is null then
      insert into public.estoque_lotes (item_id, lote, serie, validade, fabricacao, fornecedor, nota_fiscal, custo_unitario, nota_entrada_id)
      values (v_item, v_lote_txt, v_serie,
              (ra->>'validade')::date, (ra->>'fabricacao')::date, v->>'emitente_nome', v->>'numero',
              (it->>'custo_unitario')::numeric, v_nota)
      returning id into v_lote;
      end if;
      insert into public.estoque_movimentos (lote_id, tipo, quantidade, motivo, registrado_por)
      values (v_lote, 'entrada', v_q, 'Nota fiscal nº ' || (v->>'numero') || ' — ' || (v->>'emitente_nome'), v_prof);
    end loop;
  end loop;
  return v_nota;
end $$;

-- Boleto da nota pago / não pago (faturamento e administração)
create or replace function public.nota_entrada_boleto(p_nota uuid, p_numero text, p_pago boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not interno.tem_funcao('faturamento', 'admin') then
    raise exception 'Só o faturamento marca boleto como pago.';
  end if;
  update public.notas_entrada n
     set duplicatas = (select jsonb_agg(case when d->>'numero' = p_numero
                         then d || jsonb_build_object('pago_em', case when p_pago then to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') end,
                                                      'pago_por', case when p_pago then interno.profissional_atual() end)
                         else d end order by ord)
                       from jsonb_array_elements(n.duplicatas) with ordinality as t(d, ord))
   where n.id = p_nota and exists (select 1 from jsonb_array_elements(n.duplicatas) d where d->>'numero' = p_numero);
  if not found then raise exception 'Boleto não encontrado.'; end if;
end $$;

revoke execute on function interno.nfe_txt(xml, text), interno.nfe_num(xml, text),
  interno.nfe_xml_limpo(text), interno.clinica_cnpj() from public, anon, authenticated;
revoke execute on function public.nota_entrada_ler(text), public.nota_entrada_importar(text, jsonb),
  public.nota_entrada_boleto(uuid, text, boolean) from public, anon;
grant execute on function public.nota_entrada_ler(text), public.nota_entrada_importar(text, jsonb),
  public.nota_entrada_boleto(uuid, text, boolean) to authenticated;
