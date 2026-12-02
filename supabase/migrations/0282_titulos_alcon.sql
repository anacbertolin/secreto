-- 0282 — Títulos da Alcon lidos do e-mail "Demonstrativo de títulos" (pedido da dona, 02/12/2026).
-- A Alcon manda por e-mail a lista dos títulos em aberto (seu número, vencimento, valor), mas o boleto com código só
-- fica no site dela. O sistema lança cada título em Contas a pagar como "aguardando o código" (tipo 'avulsa' com
-- referencia). Quando o robô do site da Alcon (ou alguém em ➕ Boleto) trouxer o código do mesmo título, a MESMA linha
-- vira boleto com código (não duplica).
alter table public.boletos add column referencia text;
comment on column public.boletos.referencia is 'Nº do título no fornecedor (ex.: "Seu número" da Alcon). Liga o aviso do e-mail ao boleto com código.';
create unique index boletos_referencia_uq on public.boletos (beneficiario_doc, referencia) where referencia is not null;

-- título sem código (do e-mail): cria uma vez; se já existe e ainda não tem código, atualiza valor/vencimento
create or replace function public.titulo_registrar(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_doc text := regexp_replace(coalesce(p->>'beneficiario_doc', ''), '\D', '', 'g'); v_ref text := trim(p->>'referencia');
  v_valor numeric := nullif(p->>'valor', '')::numeric; v_venc date := nullif(p->>'vencimento', '')::date;
begin
  if v_doc = '' or coalesce(v_ref, '') = '' or coalesce(v_valor, 0) <= 0 or v_venc is null then return null; end if;
  select id into v_id from public.boletos where beneficiario_doc = v_doc and referencia = v_ref;
  if v_id is not null then
    update public.boletos set valor = v_valor, vencimento = v_venc where id = v_id and linha is null and pago_em is null;
    return v_id;
  end if;
  insert into public.boletos (linha, tipo, valor, vencimento, beneficiario, beneficiario_doc, referencia, descricao, origem, mensagem_id)
  values (null, 'avulsa', round(v_valor, 2), v_venc, coalesce(nullif(trim(p->>'beneficiario'), ''), 'Alcon'), v_doc, v_ref,
          coalesce(nullif(trim(p->>'descricao'), ''), 'Título ' || v_ref), 'email', nullif(p->>'mensagem_id', '')::uuid)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.titulo_registrar(jsonb) from public, anon, authenticated;
grant execute on function public.titulo_registrar(jsonb) to service_role;

-- boleto com código: se vier com referencia de um título que já estava esperando o código, completa a MESMA linha
create or replace function public.boleto_registrar(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_id uuid; v_venc date; v_doc text := nullif(regexp_replace(coalesce(p->>'beneficiario_doc', ''), '\D', '', 'g'), '');
  v_ref text := nullif(trim(coalesce(p->>'referencia', '')), '');
begin
  begin
    v := interno.boleto_decodificar(p->>'codigo');
  exception when others then return null;
  end;
  v_venc := coalesce((v->>'vencimento')::date, nullif(p->>'vencimento', '')::date);
  -- do e-mail: não traz boleto vencido há mais de 30 dias (histórico antigo)
  if p->>'origem' = 'email' and v_venc is not null and v_venc < current_date - 30 then return null; end if;
  if v_ref is not null and v_doc is not null and not exists (select 1 from public.boletos where linha = v->>'linha') then
    update public.boletos set linha = v->>'linha', tipo = v->>'tipo', banco = v->>'banco',
           valor = coalesce((v->>'valor')::numeric, valor), vencimento = coalesce(v_venc, vencimento),
           arquivo = coalesce(nullif(p->>'arquivo', ''), arquivo), descricao = null, forma = null
     where beneficiario_doc = v_doc and referencia = v_ref and linha is null
    returning id into v_id;
    if v_id is not null then return v_id; end if;
  end if;
  if v_ref is not null and exists (select 1 from public.boletos where beneficiario_doc = v_doc and referencia = v_ref) then v_ref := null; end if;
  insert into public.boletos (linha, tipo, banco, valor, vencimento, beneficiario, beneficiario_doc, referencia, origem, mensagem_id, arquivo, criado_por)
  values (v->>'linha', v->>'tipo', v->>'banco', coalesce((v->>'valor')::numeric, nullif(p->>'valor', '')::numeric), v_venc,
          nullif(trim(coalesce(p->>'beneficiario', '')), ''), v_doc, v_ref, coalesce(p->>'origem', 'email'),
          nullif(p->>'mensagem_id', '')::uuid, nullif(p->>'arquivo', ''), nullif(p->>'criado_por', '')::uuid)
  on conflict (linha) do update set arquivo = coalesce(public.boletos.arquivo, excluded.arquivo),
    beneficiario = coalesce(public.boletos.beneficiario, excluded.beneficiario),
    beneficiario_doc = coalesce(public.boletos.beneficiario_doc, excluded.beneficiario_doc),
    referencia = coalesce(public.boletos.referencia, excluded.referencia)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.boleto_registrar(jsonb) from public, anon, authenticated;
grant execute on function public.boleto_registrar(jsonb) to service_role;
