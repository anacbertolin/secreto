-- 0279 — Arquivo de pagamentos para o Itaú (SISPAG CNAB 240, manual "SISPAG CNAB versão 085", out/2020)
-- Pedido da dona (02/12/2026): o sistema monta o arquivo com os boletos escolhidos; o Luciano envia no Itaú Empresas
-- (Transmissão de arquivos) e a Ana Carolina aprova no app do Itaú (alçada). Nada é pago sem a aprovação dela no banco.
-- * Boleto bancário: lote forma 30 (boleto do Itaú) ou 31 (outros bancos), segmentos J + J-52 (CNPJ de quem recebe é obrigatório).
-- * Conta de consumo/tributo com código de barras (começa com 8): lote forma 13, segmento O.
-- * Tipo de pagamento 20 (fornecedores). Data do pagamento = vencimento (ou hoje, se o vencimento já passou).
-- * Conta debitada: agência 7352, conta 13853-6 (DAC conferido pelo módulo 10) — em public.boletos_config.

alter table public.boletos
  add column beneficiario_doc text,          -- CNPJ/CPF de quem recebe (tirado do PDF ou digitado) — exigido pelo Itaú (J-52)
  add column itau_remessa_id uuid,
  add column itau_enviado_em timestamptz;

create table public.boletos_config (
  id int primary key default 1 check (id = 1),
  itau_agencia text not null, itau_conta text not null, itau_dac text not null,
  empresa_cnpj text not null, empresa_nome text not null,
  endereco text, numero text, complemento text, cidade text, cep text, uf text,
  proxima_remessa int not null default 1
);
insert into public.boletos_config (itau_agencia, itau_conta, itau_dac, empresa_cnpj, empresa_nome, endereco, numero, complemento, cidade, cep, uf)
values ('7352', '13853', '6', '05894660000187', 'CONSUMED CONSULTORIOS MEDICOS LTDA', 'RUA CORONEL BERNARDINO DE MELO', '1679', '', 'NOVA IGUACU', '26255140', 'RJ');
alter table public.boletos_config enable row level security;
revoke all on public.boletos_config from anon;
grant select on public.boletos_config to authenticated;
create policy le on public.boletos_config for select to authenticated using ((select interno.tem_funcao('faturamento', 'admin')));

create table public.itau_remessas (
  id uuid primary key default gen_random_uuid(),
  numero int not null,
  nome_arquivo text not null,
  conteudo text not null,
  quantidade int not null,
  total numeric(14,2) not null,
  criado_por uuid references public.profissionais(id),
  criado_em timestamptz not null default now(),
  desfeita_em timestamptz
);
create index itau_remessas_criado_por_idx on public.itau_remessas (criado_por);
create index boletos_itau_remessa_idx on public.boletos (itau_remessa_id);
alter table public.boletos add constraint boletos_itau_remessa_fk foreign key (itau_remessa_id) references public.itau_remessas(id);
alter table public.itau_remessas enable row level security;
revoke all on public.itau_remessas from anon;
grant select on public.itau_remessas to authenticated;
create policy le on public.itau_remessas for select to authenticated using ((select interno.tem_funcao('faturamento', 'admin')));

-- ---------- ajudantes de formato CNAB ----------
create or replace function interno.cnab_x(p text, n int) returns text language sql immutable set search_path = '' as $$
  select rpad(left(regexp_replace(upper(interno.sem_acento(coalesce(p, ''))), '[^A-Z0-9 .,/&-]', ' ', 'g'), n), n, ' ')
$$;
create or replace function interno.cnab_9(p text, n int) returns text language sql immutable set search_path = '' as $$
  select lpad(right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), n), n, '0')
$$;
create or replace function interno.cnab_v(p numeric, n int) returns text language sql immutable set search_path = '' as $$
  select lpad(round(coalesce(p, 0) * 100)::bigint::text, n, '0')
$$;
create or replace function interno.cnab_d(p date) returns text language sql immutable set search_path = '' as $$
  select to_char(p, 'DDMMYYYY')
$$;

-- ---------- registrar: agora guarda também o CNPJ de quem recebe ----------
create or replace function public.boleto_registrar(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_id uuid; v_venc date; v_doc text := nullif(regexp_replace(coalesce(p->>'beneficiario_doc', ''), '\D', '', 'g'), '');
begin
  begin
    v := interno.boleto_decodificar(p->>'codigo');
  exception when others then return null;
  end;
  v_venc := coalesce((v->>'vencimento')::date, nullif(p->>'vencimento', '')::date);
  -- do e-mail: não traz boleto vencido há mais de 30 dias (histórico antigo)
  if p->>'origem' = 'email' and v_venc is not null and v_venc < current_date - 30 then return null; end if;
  insert into public.boletos (linha, tipo, banco, valor, vencimento, beneficiario, beneficiario_doc, origem, mensagem_id, arquivo, criado_por)
  values (v->>'linha', v->>'tipo', v->>'banco', coalesce((v->>'valor')::numeric, nullif(p->>'valor', '')::numeric), v_venc,
          nullif(trim(coalesce(p->>'beneficiario', '')), ''), v_doc, coalesce(p->>'origem', 'email'),
          nullif(p->>'mensagem_id', '')::uuid, nullif(p->>'arquivo', ''), nullif(p->>'criado_por', '')::uuid)
  on conflict (linha) do update set arquivo = coalesce(public.boletos.arquivo, excluded.arquivo),
    beneficiario = coalesce(public.boletos.beneficiario, excluded.beneficiario),
    beneficiario_doc = coalesce(public.boletos.beneficiario_doc, excluded.beneficiario_doc)
  returning id into v_id;
  return v_id;
end $$;

drop function public.boleto_adicionar(text, text, date);
create or replace function public.boleto_adicionar(p_codigo text, p_beneficiario text, p_vencimento date default null, p_doc text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_id uuid; v_doc text := nullif(regexp_replace(coalesce(p_doc, ''), '\D', '', 'g'), '');
begin
  if not interno.tem_funcao('faturamento', 'admin') then raise exception 'Só o faturamento cadastra boletos.'; end if;
  if v_doc is not null and not interno.cpf_cnpj_valido(v_doc) then raise exception 'CNPJ/CPF de quem recebe não é válido.'; end if;
  v := interno.boleto_decodificar(p_codigo);
  if exists (select 1 from public.boletos where linha = v->>'linha') then
    raise exception 'Este boleto já está no sistema.';
  end if;
  insert into public.boletos (linha, tipo, banco, valor, vencimento, beneficiario, beneficiario_doc, origem, criado_por)
  values (v->>'linha', v->>'tipo', v->>'banco', (v->>'valor')::numeric, coalesce((v->>'vencimento')::date, p_vencimento),
          nullif(trim(coalesce(p_beneficiario, '')), ''), v_doc, 'manual', interno.profissional_atual())
  returning id into v_id;
  return v_id;
end $$;

-- completar o CNPJ de quem recebe (quando o PDF não trouxe)
create or replace function public.boleto_definir_doc(p_id uuid, p_doc text, p_beneficiario text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_doc text := regexp_replace(coalesce(p_doc, ''), '\D', '', 'g');
begin
  if not interno.tem_funcao('faturamento', 'admin') then raise exception 'Só o faturamento altera boletos.'; end if;
  if not interno.cpf_cnpj_valido(v_doc) then raise exception 'CNPJ/CPF não é válido. Confira os números.'; end if;
  update public.boletos set beneficiario_doc = v_doc, beneficiario = coalesce(nullif(trim(coalesce(p_beneficiario, '')), ''), beneficiario)
   where id = p_id;
  if not found then raise exception 'Boleto não encontrado.'; end if;
end $$;

-- ---------- gerar o arquivo ----------
-- p_itens: [{id, beneficiario_doc?}] — o CNPJ pode vir da nota do fornecedor (a tela manda quando o boleto não tem).
create or replace function public.itau_gerar_remessa(p_itens jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.boletos_config; b record; v_rem uuid := gen_random_uuid(); v_num int; v_linhas text[] := '{}';
  v_lote int := 0; v_seq int; v_qtd_lote int; v_tot_lote numeric; v_reg int := 0; v_forma text; v_bc text;
  v_pag date; v_doc text; v_total numeric := 0; v_qtd int := 0; v_nome text; v_hdr_lote text; v_agora timestamp := now() at time zone 'America/Sao_Paulo';
  it jsonb;
begin
  if not interno.tem_funcao('faturamento', 'admin') then raise exception 'Só o faturamento gera o arquivo do banco.'; end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then raise exception 'Escolha pelo menos um boleto.'; end if;
  select * into c from public.boletos_config where id = 1 for update;

  -- CNPJ vindo da nota (quando o boleto não tem)
  for it in select * from jsonb_array_elements(p_itens) loop
    v_doc := regexp_replace(coalesce(it->>'beneficiario_doc', ''), '\D', '', 'g');
    if v_doc <> '' and interno.cpf_cnpj_valido(v_doc) then
      update public.boletos set beneficiario_doc = coalesce(beneficiario_doc, v_doc) where id = (it->>'id')::uuid;
    end if;
  end loop;

  -- conferências
  for b in select * from public.boletos where id in (select (e->>'id')::uuid from jsonb_array_elements(p_itens) e) loop
    if b.pago_em is not null or b.ignorado then raise exception 'O boleto de % (%) já está pago ou foi tirado da lista.', coalesce(b.beneficiario, '?'), interno.brl(b.valor); end if;
    if b.itau_enviado_em is not null then raise exception 'O boleto de % (%) já foi para outro arquivo do Itaú. Desfaça aquele arquivo antes.', coalesce(b.beneficiario, '?'), interno.brl(b.valor); end if;
    if coalesce(b.valor, 0) <= 0 then raise exception 'O boleto de % não tem valor no código — pague pelo app do banco.', coalesce(b.beneficiario, '?'); end if;
    if b.tipo = 'bancario' and coalesce(b.beneficiario_doc, '') = '' then
      raise exception 'Falta o CNPJ de quem recebe o boleto de % (%). O Itaú exige: clique em "CNPJ" no boleto e digite (está no PDF).', coalesce(b.beneficiario, '?'), interno.brl(b.valor);
    end if;
  end loop;

  v_num := c.proxima_remessa;
  update public.boletos_config set proxima_remessa = proxima_remessa + 1 where id = 1;

  -- header de arquivo
  v_linhas := v_linhas || ('341' || '0000' || '0' || repeat(' ', 6) || '080' || '2' || interno.cnab_9(c.empresa_cnpj, 14) || repeat(' ', 20)
    || interno.cnab_9(c.itau_agencia, 5) || ' ' || interno.cnab_9(c.itau_conta, 12) || ' ' || interno.cnab_9(c.itau_dac, 1)
    || interno.cnab_x(c.empresa_nome, 30) || interno.cnab_x('BANCO ITAU SA', 30) || repeat(' ', 10) || '1'
    || to_char(v_agora, 'DDMMYYYY') || to_char(v_agora, 'HH24MISS') || repeat('0', 9) || '00000' || repeat(' ', 69));
  v_reg := 1;

  -- um lote por forma de pagamento: 30 (boleto Itaú), 31 (boleto de outro banco), 13 (conta de consumo/tributo)
  foreach v_forma in array array['30', '31', '13'] loop
    v_seq := 0; v_tot_lote := 0;
    for b in select * from public.boletos
              where id in (select (e->>'id')::uuid from jsonb_array_elements(p_itens) e)
                and case v_forma when '30' then tipo = 'bancario' and banco = '341' when '31' then tipo = 'bancario' and banco <> '341'
                                 else tipo = 'arrecadacao' end
              order by vencimento nulls last, valor loop
      if v_seq = 0 then
        v_lote := v_lote + 1;
        v_hdr_lote := '341' || lpad(v_lote::text, 4, '0') || '1' || 'C' || '20' || v_forma || '030' || ' ' || '2' || interno.cnab_9(c.empresa_cnpj, 14)
          || repeat(' ', 20) || interno.cnab_9(c.itau_agencia, 5) || ' ' || interno.cnab_9(c.itau_conta, 12) || ' ' || interno.cnab_9(c.itau_dac, 1)
          || interno.cnab_x(c.empresa_nome, 30) || repeat(' ', 30) || repeat(' ', 10) || interno.cnab_x(c.endereco, 30) || interno.cnab_9(c.numero, 5)
          || interno.cnab_x(c.complemento, 15) || interno.cnab_x(c.cidade, 20) || interno.cnab_9(c.cep, 8) || interno.cnab_x(c.uf, 2)
          || repeat(' ', 8) || repeat(' ', 10);
        v_linhas := v_linhas || v_hdr_lote;
      end if;
      v_seq := v_seq + 1;
      v_bc := interno.boleto_decodificar(b.linha)->>'barras';
      v_pag := greatest(coalesce(b.vencimento, current_date), (now() at time zone 'America/Sao_Paulo')::date);
      if v_forma in ('30', '31') then
        -- segmento J
        v_linhas := v_linhas || ('341' || lpad(v_lote::text, 4, '0') || '3' || lpad(v_seq::text, 5, '0') || 'J' || '000' || v_bc
          || interno.cnab_x(b.beneficiario, 30) || interno.cnab_d(coalesce(b.vencimento, v_pag)) || interno.cnab_v(b.valor, 15)
          || interno.cnab_v(0, 15) || interno.cnab_v(0, 15) || interno.cnab_d(v_pag) || interno.cnab_v(b.valor, 15)
          || repeat('0', 15) || interno.cnab_x(replace(b.id::text, '-', ''), 20) || repeat(' ', 13) || repeat(' ', 15) || repeat(' ', 10));
        -- segmento J-52 (pagador = clínica; quem recebe = CNPJ do boleto)
        v_linhas := v_linhas || ('341' || lpad(v_lote::text, 4, '0') || '3' || lpad(v_seq::text, 5, '0') || 'J' || '000' || '52'
          || '2' || interno.cnab_9(c.empresa_cnpj, 15) || interno.cnab_x(c.empresa_nome, 40)
          || case when length(b.beneficiario_doc) = 11 then '1' else '2' end || interno.cnab_9(b.beneficiario_doc, 15) || interno.cnab_x(b.beneficiario, 40)
          || '0' || repeat('0', 15) || repeat(' ', 40) || repeat(' ', 53));
      else
        -- segmento O (código de barras de 44 números + 4 brancos)
        v_linhas := v_linhas || ('341' || lpad(v_lote::text, 4, '0') || '3' || lpad(v_seq::text, 5, '0') || 'O' || '000' || rpad(v_bc, 48, ' ')
          || interno.cnab_x(b.beneficiario, 30) || interno.cnab_d(coalesce(b.vencimento, v_pag)) || 'REA' || repeat('0', 15)
          || interno.cnab_v(b.valor, 15) || interno.cnab_d(v_pag) || repeat('0', 15) || repeat(' ', 3) || repeat('0', 9) || repeat(' ', 3)
          || interno.cnab_x(replace(b.id::text, '-', ''), 20) || repeat(' ', 21) || repeat(' ', 15) || repeat(' ', 10));
      end if;
      v_tot_lote := v_tot_lote + b.valor;
      v_total := v_total + b.valor; v_qtd := v_qtd + 1;
      update public.boletos set itau_remessa_id = v_rem, itau_enviado_em = now() where id = b.id;
    end loop;
    if v_seq > 0 then
      -- registros do lote = header + detalhes (J e J-52 contam os dois) + trailer
      v_qtd_lote := 2 + v_seq * case when v_forma = '13' then 1 else 2 end;
      v_linhas := v_linhas || case when v_forma = '13'
        then '341' || lpad(v_lote::text, 4, '0') || '5' || repeat(' ', 9) || lpad(v_qtd_lote::text, 6, '0') || interno.cnab_v(v_tot_lote, 18)
             || repeat('0', 15) || repeat(' ', 174) || repeat(' ', 10)
        else '341' || lpad(v_lote::text, 4, '0') || '5' || repeat(' ', 9) || lpad(v_qtd_lote::text, 6, '0') || interno.cnab_v(v_tot_lote, 18)
             || repeat('0', 18) || repeat(' ', 171) || repeat(' ', 10) end;
      v_reg := v_reg + v_qtd_lote;
    end if;
  end loop;
  if v_qtd = 0 then raise exception 'Nenhum boleto válido escolhido.'; end if;

  v_reg := v_reg + 1;
  v_linhas := v_linhas || ('341' || '9999' || '9' || repeat(' ', 9) || lpad(v_lote::text, 6, '0') || lpad(v_reg::text, 6, '0') || repeat(' ', 211));

  -- conferência de tamanho: toda linha tem 240 posições
  if exists (select 1 from unnest(v_linhas) l where length(l) <> 240) then
    raise exception 'Erro interno ao montar o arquivo (linha com tamanho errado). Avise o Claude.';
  end if;

  v_nome := 'ITAU_PAGAMENTOS_' || to_char(v_agora, 'YYYYMMDD_HH24MI') || '_' || lpad(v_num::text, 4, '0') || '.txt';
  insert into public.itau_remessas (id, numero, nome_arquivo, conteudo, quantidade, total, criado_por)
  values (v_rem, v_num, v_nome, array_to_string(v_linhas, E'\r\n') || E'\r\n', v_qtd, v_total, interno.profissional_atual());
  return jsonb_build_object('id', v_rem, 'nome', v_nome, 'conteudo', array_to_string(v_linhas, E'\r\n') || E'\r\n', 'quantidade', v_qtd, 'total', v_total);
end $$;

-- desfazer um arquivo (ex.: não foi enviado ao banco, ou o banco recusou): os boletos voltam a poder ir em outro arquivo
create or replace function public.itau_desfazer_remessa(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not interno.tem_funcao('faturamento', 'admin') then raise exception 'Só o faturamento desfaz o arquivo do banco.'; end if;
  update public.itau_remessas set desfeita_em = now() where id = p_id and desfeita_em is null;
  if not found then raise exception 'Arquivo não encontrado (ou já desfeito).'; end if;
  update public.boletos set itau_remessa_id = null, itau_enviado_em = null where itau_remessa_id = p_id and pago_em is null;
end $$;

revoke execute on function interno.cnab_x(text, int), interno.cnab_9(text, int), interno.cnab_v(numeric, int), interno.cnab_d(date)
  from public, anon, authenticated;
revoke execute on function public.boleto_registrar(jsonb) from public, anon, authenticated;
grant execute on function public.boleto_registrar(jsonb) to service_role;
revoke execute on function public.boleto_adicionar(text, text, date, text), public.boleto_definir_doc(uuid, text, text),
  public.itau_gerar_remessa(jsonb), public.itau_desfazer_remessa(uuid) from public, anon;
grant execute on function public.boleto_adicionar(text, text, date, text), public.boleto_definir_doc(uuid, text, text),
  public.itau_gerar_remessa(jsonb), public.itau_desfazer_remessa(uuid) to authenticated;
