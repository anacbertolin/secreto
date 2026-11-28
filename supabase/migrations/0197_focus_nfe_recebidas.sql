-- =====================================================================
-- 0197 — Notas de fornecedor chegando SOZINHAS pelo Focus NFe (decisão do Dr. Gelson, 28/11/2026)
-- =====================================================================
-- O Focus NFe (contratado pela clínica) baixa da Receita todas as NF-e emitidas para o CNPJ da clínica.
-- A função Edge `focus-nfe` roda de hora em hora (cron abaixo), pergunta ao Focus o que chegou de novo,
-- dá "ciência da operação" quando precisa (exigência da Receita para liberar o XML completo) e guarda cada
-- nota em public.notas_recebidas. Depois:
--   * se TODOS os produtos da nota já são conhecidos no estoque → entra sozinha (interno.nfe_importar);
--   * se tem produto novo → fica "esperando conferência" e o Luciano confere uma vez na tela Estoque.
-- Nota cancelada pelo fornecedor → marcada como cancelada (não entra).
-- Token da API do Focus: a administração cola na tela (Estoque → Notas de fornecedor); fica em interno.focus_config,
-- que só a função Edge (service_role) lê. Nunca volta para o navegador. Nunca no código nem no chat.
-- As funções de leitura/importação da 0196 ganham uma versão interna (sem checar a pessoa) para a função Edge usar.
-- =====================================================================

create table interno.focus_config (
  id             int primary key default 1 check (id = 1),
  token          text,
  ultima_versao  bigint not null default 0,   -- até onde já buscou na lista de notas recebidas do Focus
  ultima_sinc    timestamptz,
  ultimo_erro    text
);
insert into interno.focus_config (id) values (1);
revoke all on interno.focus_config from public, anon, authenticated;
grant select, update on interno.focus_config to service_role;

create table public.notas_recebidas (
  chave            text primary key check (chave ~ '^\d{44}$'),
  emitente_cnpj    text,
  emitente_nome    text,
  valor_total      numeric(12,2),
  emitida_em       timestamptz,
  situacao         text not null default 'aguardando_xml'
                   check (situacao in ('aguardando_xml', 'conferir', 'importada', 'cancelada', 'erro')),
  motivo           text,                        -- por que está esperando conferência / erro
  xml              text,
  nota_entrada_id  uuid references public.notas_entrada(id),
  recebida_em      timestamptz not null default now(),
  atualizada_em    timestamptz not null default now()
);
comment on table public.notas_recebidas is 'NF-e emitidas para a clínica que chegaram pelo Focus NFe (fila até entrar no estoque).';
create index notas_recebidas_situacao_idx on public.notas_recebidas (situacao);
create index notas_recebidas_nota_idx on public.notas_recebidas (nota_entrada_id);
alter table public.notas_recebidas enable row level security;
revoke all on public.notas_recebidas from anon;
grant select on public.notas_recebidas to authenticated;
create policy le on public.notas_recebidas for select to authenticated
  using ((select interno.tem_funcao('faturamento', 'admin', 'enfermagem')));

create or replace function interno.nfe_ler(p_xml text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  x xml; inf xml; det xml; ra xml; d xml;
  v_chave text; v_dest text; v_emit text; v_itens jsonb := '[]'; v_rastros jsonb; v_dups jsonb := '[]';
  v_q numeric; v_total numeric; v_item public.estoque_itens; v_ja public.notas_entrada; v_cstat text;
begin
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


create or replace function interno.nfe_importar(p_xml text, p_itens jsonb, p_prof uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v jsonb := interno.nfe_ler(p_xml);
  it jsonb; esc jsonb; ra jsonb; v_rastros jsonb;
  v_nota uuid; v_item uuid; v_lote uuid; v_tipo text; v_q numeric; v_lote_txt text; v_serie text; v_prof uuid := p_prof;
begin
  if v->'ja_importada' is not null and v->>'ja_importada' <> 'null' then
    raise exception 'Esta nota (nº %) já foi importada em % por %.', v->>'numero',
      to_char((v->'ja_importada'->>'em')::timestamptz at time zone 'America/Sao_Paulo', 'DD/MM/YYYY'), coalesce(v->'ja_importada'->>'por', '?');
  end if;
  insert into public.notas_entrada (chave, numero, serie, emitida_em, emitente_cnpj, emitente_nome, valor_total, autorizada, itens, duplicatas, xml, importada_por)
  values (v->>'chave', v->>'numero', v->>'serie', (v->>'emitida_em')::timestamptz, v->>'emitente_cnpj', v->>'emitente_nome',
          (v->>'valor_total')::numeric, (v->>'autorizada')::boolean, v->'itens', v->'duplicatas', p_xml, p_prof)
  returning id into v_nota;
  update public.notas_recebidas set situacao = 'importada', nota_entrada_id = v_nota, atualizada_em = now()
   where chave = v->>'chave' and situacao <> 'importada';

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


-- Tela (pessoa da equipe): mesmas regras de antes, agora chamando as internas
create or replace function public.nota_entrada_ler(p_xml text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not interno.tem_funcao('faturamento', 'admin', 'enfermagem') then
    raise exception 'Você não tem permissão para dar entrada em notas.';
  end if;
  return interno.nfe_ler(p_xml);
end $$;

create or replace function public.nota_entrada_importar(p_xml text, p_itens jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if not interno.tem_funcao('faturamento', 'admin', 'enfermagem') then
    raise exception 'Você não tem permissão para dar entrada em notas.';
  end if;
  return interno.nfe_importar(p_xml, p_itens, interno.profissional_atual());
end $$;

-- XML de uma nota da fila (para a tela de conferência)
create or replace function public.nota_recebida_xml(p_chave text)
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  if not interno.tem_funcao('faturamento', 'admin', 'enfermagem') then
    raise exception 'Você não tem permissão para dar entrada em notas.';
  end if;
  return (select xml from public.notas_recebidas where chave = p_chave);
end $$;

-- ---------- Usadas só pela função Edge (service_role) ----------
create or replace function public.focus_config_ler()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('token', token, 'ultima_versao', ultima_versao) from interno.focus_config where id = 1
$$;
create or replace function public.focus_config_gravar(p jsonb)
returns void language sql security definer set search_path = '' as $$
  update interno.focus_config set
    ultima_versao = coalesce((p->>'ultima_versao')::bigint, ultima_versao),
    ultima_sinc   = case when p ? 'ultima_sinc' then (p->>'ultima_sinc')::timestamptz else ultima_sinc end,
    ultimo_erro   = case when p ? 'ultimo_erro' then p->>'ultimo_erro' else ultimo_erro end
  where id = 1
$$;

-- Guarda/atualiza a nota que veio do Focus e tenta dar entrada sozinha
create or replace function public.nota_recebida_guardar(p_chave text, p_resumo jsonb, p_xml text, p_cancelada boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_novos int; r public.notas_recebidas;
begin
  insert into public.notas_recebidas (chave, emitente_cnpj, emitente_nome, valor_total, emitida_em)
  values (p_chave, p_resumo->>'emitente_cnpj', p_resumo->>'emitente_nome',
          nullif(p_resumo->>'valor_total', '')::numeric, nullif(p_resumo->>'emitida_em', '')::timestamptz)
  on conflict (chave) do update set
    emitente_nome = coalesce(excluded.emitente_nome, notas_recebidas.emitente_nome),
    valor_total = coalesce(excluded.valor_total, notas_recebidas.valor_total), atualizada_em = now();
  select * into r from public.notas_recebidas where chave = p_chave;
  if p_cancelada and (r.situacao = 'importada' or exists (select 1 from public.notas_entrada where chave = p_chave)) then
    update public.notas_recebidas set situacao = 'erro', atualizada_em = now(),
           motivo = 'O fornecedor CANCELOU esta nota depois que ela entrou no estoque. Confira os produtos e faça o ajuste.'
     where chave = p_chave and motivo is distinct from 'O fornecedor CANCELOU esta nota depois que ela entrou no estoque. Confira os produtos e faça o ajuste.';
    return 'erro';
  end if;
  if r.situacao in ('importada', 'erro') and r.motivo like 'O fornecedor CANCELOU%' then return 'erro'; end if;
  if r.situacao = 'importada' then return 'importada'; end if;
  if p_cancelada then
    update public.notas_recebidas set situacao = 'cancelada', motivo = 'Cancelada pelo fornecedor', atualizada_em = now() where chave = p_chave;
    return 'cancelada';
  end if;
  if coalesce(p_xml, '') = '' then return r.situacao; end if;
  update public.notas_recebidas set xml = p_xml, atualizada_em = now() where chave = p_chave;
  -- já entrou à mão (XML escolhido na tela)?
  if exists (select 1 from public.notas_entrada where chave = p_chave) then
    update public.notas_recebidas set situacao = 'importada', motivo = null,
           nota_entrada_id = (select id from public.notas_entrada where chave = p_chave) where chave = p_chave;
    return 'importada';
  end if;
  begin
    v := interno.nfe_ler(p_xml);
  exception when others then
    update public.notas_recebidas set situacao = 'erro', motivo = sqlerrm where chave = p_chave;
    return 'erro';
  end;
  select count(*) into v_novos from jsonb_array_elements(v->'itens') i where i->>'item_id' is null;
  if v_novos > 0 then
    update public.notas_recebidas set situacao = 'conferir',
           motivo = case when v_novos = 1 then '1 produto novo' else v_novos || ' produtos novos' end || ': confira uma vez'
     where chave = p_chave;
    return 'conferir';
  end if;
  begin
    perform interno.nfe_importar(p_xml, '[]'::jsonb, null);
  exception when others then
    update public.notas_recebidas set situacao = 'conferir', motivo = sqlerrm where chave = p_chave;
    return 'conferir';
  end;
  return 'importada';
end $$;

-- Situação da conexão (sem o token) — para a tela
create or replace function public.focus_situacao()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('configurado', coalesce(c.token, '') <> '', 'ultima_sinc', c.ultima_sinc,
    'ultimo_erro', c.ultimo_erro,
    'conferir', (select count(*) from public.notas_recebidas where situacao in ('conferir', 'erro')),
    'aguardando', (select count(*) from public.notas_recebidas where situacao = 'aguardando_xml'))
  from interno.focus_config c where c.id = 1 and interno.tem_funcao('faturamento', 'admin', 'enfermagem')
$$;

-- A administração cola o token (nunca volta para a tela)
create or replace function public.focus_definir_token(p_token text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not interno.tem_funcao('admin') then
    raise exception 'Só a administração configura o Focus NFe.' using errcode = '42501';
  end if;
  if coalesce(trim(p_token), '') !~ '^[A-Za-z0-9_-]{16,128}$' then
    raise exception 'Esse não parece o token do Focus NFe. Copie o "Token de produção" no painel do Focus.';
  end if;
  update interno.focus_config set token = trim(p_token), ultimo_erro = null where id = 1;
end $$;

-- ---------- Busca automática de hora em hora (só com token) ----------
create or replace function interno.chamar_focus()
returns void language sql security definer set search_path = '' as $$
  select null::void from (
    select net.http_post(
      url := 'https://ogflxjolbwrzayjtxvhj.supabase.co/functions/v1/focus-nfe',
      headers := jsonb_build_object('Content-Type', 'application/json',
                                    'x-extrator-chave', (select chave from interno.extrator_chave where id = 1)),
      body := '{"acao":"sincronizar"}'::jsonb,
      timeout_milliseconds := 120000)
  ) x
$$;
select cron.schedule('focus-nfe-recebidas', '17 * * * *', $cron$
  select interno.chamar_focus() where exists (select 1 from interno.focus_config where id = 1 and coalesce(token, '') <> '');
$cron$);

revoke execute on function interno.nfe_ler(text), interno.nfe_importar(text, jsonb, uuid), interno.chamar_focus()
  from public, anon, authenticated;
revoke execute on function public.focus_config_ler(), public.focus_config_gravar(jsonb),
  public.nota_recebida_guardar(text, jsonb, text, boolean) from public, anon, authenticated;
grant execute on function public.focus_config_ler(), public.focus_config_gravar(jsonb),
  public.nota_recebida_guardar(text, jsonb, text, boolean) to service_role;
revoke execute on function public.focus_situacao(), public.focus_definir_token(text), public.nota_recebida_xml(text) from public, anon;
grant execute on function public.focus_situacao(), public.focus_definir_token(text), public.nota_recebida_xml(text) to authenticated;
