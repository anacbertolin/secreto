-- 0280 — Tela "💸 Contas a pagar" (pedido da dona, 02/12/2026): os boletos saem do Estoque e ganham menu próprio.
-- Além dos boletos (com código), agora também "conta avulsa" sem código de barras (aluguel, PIX, transferência…),
-- na mesma tabela public.boletos com tipo = 'avulsa' (não vai no arquivo do Itaú; paga-se pelo app e marca ✔ Pago).
alter table public.boletos alter column linha drop not null;
alter table public.boletos drop constraint boletos_tipo_check;
alter table public.boletos add constraint boletos_tipo_check check (tipo in ('bancario', 'arrecadacao', 'avulsa'));
alter table public.boletos add constraint boletos_linha_tipo check ((tipo = 'avulsa') = (linha is null));
alter table public.boletos
  add column descricao text,
  add column forma text check (forma in ('pix', 'transferencia', 'debito_automatico', 'dinheiro', 'cartao', 'outro'));
comment on column public.boletos.descricao is 'Conta avulsa (sem código): o que é (ex.: aluguel de dezembro).';

create or replace function public.conta_avulsa_adicionar(p_descricao text, p_beneficiario text, p_valor numeric, p_vencimento date, p_forma text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not interno.tem_funcao('faturamento', 'admin') then raise exception 'Só o faturamento cadastra contas a pagar.'; end if;
  if coalesce(trim(p_descricao), '') = '' then raise exception 'Diga o que é a conta (ex.: aluguel de dezembro).'; end if;
  if coalesce(p_valor, 0) <= 0 then raise exception 'Informe o valor.'; end if;
  if p_vencimento is null then raise exception 'Informe o vencimento.'; end if;
  if p_forma is not null and p_forma not in ('pix', 'transferencia', 'debito_automatico', 'dinheiro', 'cartao', 'outro') then
    raise exception 'Forma de pagamento inválida.';
  end if;
  insert into public.boletos (linha, tipo, valor, vencimento, beneficiario, descricao, forma, origem, criado_por)
  values (null, 'avulsa', round(p_valor, 2), p_vencimento, nullif(trim(coalesce(p_beneficiario, '')), ''), trim(p_descricao),
          p_forma, 'manual', interno.profissional_atual())
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.conta_avulsa_adicionar(text, text, numeric, date, text) from public, anon;
grant execute on function public.conta_avulsa_adicionar(text, text, numeric, date, text) to authenticated;

-- arquivo do Itaú: conta avulsa não tem código de barras
do $$
declare d text := pg_get_functiondef('public.itau_gerar_remessa(jsonb)'::regprocedure);
begin
  if position('if coalesce(b.valor, 0) <= 0 then' in d) = 0 then raise exception 'itau_gerar_remessa mudou; ajuste a 0280.'; end if;
  d := replace(d, 'if coalesce(b.valor, 0) <= 0 then',
    'if b.tipo = ''avulsa'' then raise exception ''"%" não tem código de barras — pague pelo app do banco e marque ✔ Pago.'', coalesce(b.descricao, b.beneficiario, ''?''); end if;
    if coalesce(b.valor, 0) <= 0 then');
  execute d;
end $$;
