-- 0295 — Contas suspeitas entram em Contas a pagar com aviso (pedido da dona, 02/12/2026):
-- "esses e-mails suspeitos não têm como sempre serem lançados, mas aparecer no sistema que pode ser golpe?"
-- Antes a cobrança suspeita ficava só como 'duvida' (não aparecia). Agora o Claude lança e marca `suspeita` (o porquê);
-- a tela mostra "⚠️ possível golpe" em vermelho até alguém do faturamento/admin confirmar que é verdadeira.
alter table public.boletos add column if not exists suspeita text;
comment on column public.boletos.suspeita is 'Por que pode ser golpe (0295). Nulo = sem suspeita ou já confirmada como verdadeira.';

create or replace function public.conta_email_registrar(p jsonb)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_id uuid;
begin
  if (p->>'mensagem_id') is null or coalesce((p->>'valor')::numeric, 0) <= 0 or (p->>'vencimento') is null then return null; end if;
  if exists (select 1 from public.boletos where mensagem_id = (p->>'mensagem_id')::uuid and tipo = 'avulsa') then return null; end if;
  insert into public.boletos (linha, tipo, valor, vencimento, beneficiario, beneficiario_doc, descricao, forma, origem, mensagem_id, suspeita)
  values (null, 'avulsa', round((p->>'valor')::numeric, 2), (p->>'vencimento')::date, nullif(p->>'beneficiario', ''),
          nullif(regexp_replace(coalesce(p->>'beneficiario_doc', ''), '\D', '', 'g'), ''), p->>'descricao',
          coalesce(nullif(p->>'forma', ''), 'pix'), 'email', (p->>'mensagem_id')::uuid, nullif(left(p->>'suspeita', 300), ''))
  returning id into v_id;
  return v_id;
end $function$;

-- 'conta' aceita "suspeita" no json (lança com o aviso)
create or replace function public.contas_email_decidir(p_mensagem uuid, p_decisao text, p_motivo text, p jsonb default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_decisao not in ('conta', 'nada', 'duvida') then raise exception 'decisão inválida'; end if;
  if p_decisao = 'conta' then
    if coalesce((p->>'valor')::numeric, 0) <= 0 or (p->>'vencimento') is null then raise exception 'falta valor ou vencimento'; end if;
    if coalesce(p->>'forma', 'pix') not in ('pix', 'transferencia', 'debito_automatico', 'dinheiro', 'cartao', 'outro') then
      raise exception 'forma inválida';
    end if;
    v_id := public.conta_email_registrar(p || jsonb_build_object('mensagem_id', p_mensagem,
              'descricao', '🤖 ' || coalesce(p->>'descricao', p_motivo)));
  end if;
  insert into interno.contas_email_revisadas (mensagem_id, decisao, motivo, conta_id) values (p_mensagem, p_decisao, left(p_motivo, 300), v_id)
  on conflict (mensagem_id) do update set decisao = excluded.decisao, motivo = excluded.motivo, conta_id = coalesce(excluded.conta_id, interno.contas_email_revisadas.conta_id), em = now();
  return v_id;
end $$;
revoke execute on function public.contas_email_decidir(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.contas_email_decidir(uuid, text, text, jsonb) to service_role;
revoke execute on function public.conta_email_registrar(jsonb) from public, anon, authenticated;
grant execute on function public.conta_email_registrar(jsonb) to service_role;

-- "É verdadeira": tira o aviso (só faturamento/admin, como marcar pago)
create or replace function public.boleto_confirmar_verdadeira(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not interno.tem_funcao('faturamento', 'admin') then raise exception 'Só o faturamento confirma contas.'; end if;
  update public.boletos set suspeita = null where id = p_id;
  if not found then raise exception 'Conta não encontrada.'; end if;
end $$;
revoke execute on function public.boleto_confirmar_verdadeira(uuid) from public, anon;
grant execute on function public.boleto_confirmar_verdadeira(uuid) to authenticated;
