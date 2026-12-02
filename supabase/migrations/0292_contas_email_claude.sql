-- 0292 — Claude lança em Contas a pagar as cobranças SEM código de barras que chegam no e-mail Financeiro
-- (pedido da dona, 02/12/2026: "qualquer outra situação como essa do aluguel, pode fazer a mesma coisa").
-- A função "boletos" continua lendo códigos de barras sozinha; quando um e-mail do Financeiro NÃO tem boleto, ela guarda o
-- texto dos anexos (PDF/planilha) aqui. Uma tarefa agendada do Claude (plano da conta, sem chave de API) lê esses e-mails
-- e decide: é uma conta a pagar (PIX, depósito, transferência, fatura, recibo) → lança; não é → marca "nada"; dúvida → "duvida".
alter table interno.boletos_emails_lidos add column anexos_texto jsonb;

create or replace function public.boletos_email_lido(p_mensagem uuid, p_achados integer, p_erro text, p_textos jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into interno.boletos_emails_lidos (mensagem_id, achados, erro, anexos_texto) values (p_mensagem, p_achados, p_erro, p_textos)
  on conflict (mensagem_id) do update set lido_em = now(), achados = excluded.achados, erro = excluded.erro,
    anexos_texto = coalesce(excluded.anexos_texto, interno.boletos_emails_lidos.anexos_texto)
$$;
revoke execute on function public.boletos_email_lido(uuid, integer, text, jsonb) from public, anon, authenticated;
grant execute on function public.boletos_email_lido(uuid, integer, text, jsonb) to service_role;

create table interno.contas_email_revisadas (
  mensagem_id uuid primary key references public.email_mensagens(id) on delete cascade,
  decisao text not null check (decisao in ('conta', 'nada', 'duvida')),
  motivo text,
  conta_id uuid references public.boletos(id) on delete set null,
  em timestamptz not null default now()
);
alter table interno.contas_email_revisadas enable row level security;

-- e-mails do Financeiro (últimos 30 dias) já lidos pela função "boletos" sem achar boleto e ainda não revisados pelo Claude
create or replace function public.contas_email_preparar(p_limite integer default 10) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('emails', coalesce(jsonb_agg(e order by e->>'quando'), '[]'::jsonb)) from (
    select jsonb_build_object(
      'mensagem_id', m.id, 'quando', m.quando, 'de', m.de, 'assunto', m.assunto, 'alerta_golpe', m.alerta,
      'texto', left(regexp_replace(coalesce(m.texto, regexp_replace(regexp_replace(coalesce(m.html, ''), '<(style|head)[\s\S]*?</\1>', ' ', 'gi'), '<[^>]+>', ' ', 'g')), '\s+', ' ', 'g'), 4000),
      'anexos', (select jsonb_agg(a->>'nome') from jsonb_array_elements(coalesce(m.anexos, '[]'::jsonb)) a),
      'anexos_texto', l.anexos_texto,
      -- contas já lançadas antes para o mesmo remetente (para conferir se os dados bancários mudaram = risco de golpe)
      'contas_anteriores', (select jsonb_agg(jsonb_build_object('valor', b.valor, 'vencimento', b.vencimento, 'descricao', b.descricao))
                              from (select b.* from public.boletos b join public.email_mensagens m2 on m2.id = b.mensagem_id
                                     where m2.de = m.de and b.mensagem_id <> m.id order by b.criado_em desc limit 3) b)
    ) e
    from public.email_mensagens m
    join public.email_conversas c on c.id = m.conversa_id
    join public.email_caixas x on x.id = c.caixa_id
    join interno.boletos_emails_lidos l on l.mensagem_id = m.id
    where x.nome = 'Financeiro' and m.direcao = 'recebida' and m.quando > now() - interval '30 days'
      and l.achados = 0
      and not exists (select 1 from interno.contas_email_revisadas r where r.mensagem_id = m.id)
      and not exists (select 1 from public.boletos b where b.mensagem_id = m.id)
    order by m.quando limit greatest(1, least(p_limite, 20))
  ) t
$$;

-- decisão do Claude: 'conta' lança (p = valor, vencimento, beneficiario, beneficiario_doc, descricao, forma); 'nada'/'duvida' só anota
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

revoke execute on function public.contas_email_preparar(integer), public.contas_email_decidir(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.contas_email_preparar(integer), public.contas_email_decidir(uuid, text, text, jsonb) to service_role;

-- o aluguel de novembro (lançado à mão em 02/12) conta como já revisado
insert into interno.contas_email_revisadas (mensagem_id, decisao, motivo, conta_id)
select b.mensagem_id, 'conta', 'Recibo de aluguel (lançado pelo leitor de planilha)', b.id from public.boletos b
 where b.tipo = 'avulsa' and b.mensagem_id is not null on conflict do nothing;
