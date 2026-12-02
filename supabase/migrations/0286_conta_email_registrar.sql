-- 0286 — Contas sem código de barras que chegam por e-mail (pedido da dona, 02/12/2026): ex. o recibo do aluguel
-- (planilha .xls da Doher e Feital, pagamento por PIX/depósito). A função "boletos" lê a planilha e lança aqui como
-- conta 'avulsa'. Um e-mail vira no máximo uma conta (não duplica se o e-mail for lido de novo).
create or replace function public.conta_email_registrar(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if (p->>'mensagem_id') is null or coalesce((p->>'valor')::numeric, 0) <= 0 or (p->>'vencimento') is null then return null; end if;
  if exists (select 1 from public.boletos where mensagem_id = (p->>'mensagem_id')::uuid and tipo = 'avulsa') then return null; end if;
  insert into public.boletos (linha, tipo, valor, vencimento, beneficiario, beneficiario_doc, descricao, forma, origem, mensagem_id)
  values (null, 'avulsa', round((p->>'valor')::numeric, 2), (p->>'vencimento')::date, nullif(p->>'beneficiario', ''),
          nullif(regexp_replace(coalesce(p->>'beneficiario_doc', ''), '\D', '', 'g'), ''), p->>'descricao',
          coalesce(nullif(p->>'forma', ''), 'pix'), 'email', (p->>'mensagem_id')::uuid)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.conta_email_registrar(jsonb) from public, anon, authenticated;
grant execute on function public.conta_email_registrar(jsonb) to service_role;
