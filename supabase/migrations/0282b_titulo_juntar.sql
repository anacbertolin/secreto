-- 0282b — Boleto com código que chega SEM o nº do título (PDF anexado à mão, e-mail) e bate com um título da Alcon
-- que estava esperando o código (mesmo valor, vencimento até 5 dias): completa a MESMA linha em vez de duplicar.
create or replace function interno.titulo_aguardando(p_valor numeric, p_venc date, p_doc text)
returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.boletos
   where tipo = 'avulsa' and referencia is not null and linha is null and pago_em is null and not ignorado
     and valor = p_valor and (p_venc is null or abs(vencimento - p_venc) <= 5)
     and (p_doc is null or beneficiario_doc is null or left(beneficiario_doc, 8) = left(p_doc, 8))
   order by abs(vencimento - coalesce(p_venc, vencimento)) limit 1
$$;
revoke execute on function interno.titulo_aguardando(numeric, date, text) from public, anon, authenticated;

do $$
declare d text;
begin
  -- boleto_registrar (e-mail, PDF anexado, robô)
  d := pg_get_functiondef('public.boleto_registrar(jsonb)'::regprocedure);
  if position('  if v_ref is not null and exists (select 1 from public.boletos where beneficiario_doc = v_doc and referencia = v_ref) then v_ref := null; end if;' in d) = 0 then
    raise exception 'boleto_registrar mudou; ajuste a 0282b.';
  end if;
  d := replace(d, '  if v_ref is not null and exists (select 1 from public.boletos where beneficiario_doc = v_doc and referencia = v_ref) then v_ref := null; end if;',
'  if v_ref is null and not exists (select 1 from public.boletos where linha = v->>''linha'') then
    v_id := interno.titulo_aguardando((v->>''valor'')::numeric, v_venc, v_doc);
    if v_id is not null then
      update public.boletos set linha = v->>''linha'', tipo = v->>''tipo'', banco = v->>''banco'', vencimento = coalesce(v_venc, vencimento),
             arquivo = coalesce(nullif(p->>''arquivo'', ''''), arquivo), descricao = null, forma = null where id = v_id;
      return v_id;
    end if;
  end if;
  if v_ref is not null and exists (select 1 from public.boletos where beneficiario_doc = v_doc and referencia = v_ref) then v_ref := null; end if;');
  execute d;

  -- boleto_adicionar (linha digitável colada na tela)
  d := pg_get_functiondef('public.boleto_adicionar(text, text, date, text)'::regprocedure);
  if position('  insert into public.boletos (linha, tipo, banco, valor, vencimento, beneficiario, beneficiario_doc, origem, criado_por)' in d) = 0 then
    raise exception 'boleto_adicionar mudou; ajuste a 0282b.';
  end if;
  d := replace(d, '  insert into public.boletos (linha, tipo, banco, valor, vencimento, beneficiario, beneficiario_doc, origem, criado_por)',
'  v_id := interno.titulo_aguardando((v->>''valor'')::numeric, coalesce((v->>''vencimento'')::date, p_vencimento), v_doc);
  if v_id is not null then
    update public.boletos set linha = v->>''linha'', tipo = v->>''tipo'', banco = v->>''banco'',
           vencimento = coalesce((v->>''vencimento'')::date, p_vencimento, vencimento), descricao = null, forma = null where id = v_id;
    return v_id;
  end if;
  insert into public.boletos (linha, tipo, banco, valor, vencimento, beneficiario, beneficiario_doc, origem, criado_por)');
  execute d;
end $$;
