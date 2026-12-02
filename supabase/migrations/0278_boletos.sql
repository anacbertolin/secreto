-- 0278 — Boletos a pagar com o CÓDIGO (linha digitável) dentro do sistema (pedido da dona, 02/12/2026).
-- * O sistema lê os boletos em PDF que chegam na caixa de e-mail Financeiro (função Edge "boletos", a cada 10 min)
--   e guarda a linha digitável, o valor e o vencimento (tirados do próprio código, conferindo os dígitos).
-- * Quem paga (faturamento/admin) também pode colar a linha ou anexar o PDF à mão (ex.: Alcon, que só dá boleto no portal).
-- * Na tela Estoque → Notas de fornecedor · boletos, o boleto aparece ao lado da parcela da nota (mesmo valor e
--   vencimento perto), com 📋 Copiar e 📄 Ver boleto. Boleto sem nota (luz, contrato…) aparece sozinho na lista.
-- * Próximo passo combinado: mandar os boletos para o Itaú (arquivo de pagamentos) para a dona aprovar no app.

-- ---------- dígitos verificadores (FEBRABAN) ----------
create or replace function interno.dv_mod10(p text) returns int language plpgsql immutable set search_path = '' as $$
declare s int := 0; w int := 2; x int;
begin
  for i in reverse length(p)..1 loop
    x := substr(p, i, 1)::int * w;
    s := s + x / 10 + x % 10;
    w := 3 - w;
  end loop;
  return (10 - s % 10) % 10;
end $$;

create or replace function interno.dv_mod11_soma(p text) returns int language plpgsql immutable set search_path = '' as $$
declare s int := 0; w int := 2;
begin
  for i in reverse length(p)..1 loop
    s := s + substr(p, i, 1)::int * w;
    w := case when w = 9 then 2 else w + 1 end;
  end loop;
  return s;
end $$;

-- DV geral do código de barras bancário (posição 5): 0, 10 e 11 viram 1
create or replace function interno.dv_banco(p text) returns int language sql immutable set search_path = '' as $$
  select case when 11 - interno.dv_mod11_soma(p) % 11 in (0, 10, 11) then 1 else 11 - interno.dv_mod11_soma(p) % 11 end
$$;
-- DV de conta de consumo/tributo (arrecadação) em módulo 11
create or replace function interno.dv_arrec11(p text) returns int language sql immutable set search_path = '' as $$
  select case when interno.dv_mod11_soma(p) % 11 in (0, 1) then 0 when interno.dv_mod11_soma(p) % 11 = 10 then 1
              else 11 - interno.dv_mod11_soma(p) % 11 end
$$;

-- Recebe linha digitável (47 ou 48 números) ou código de barras (44), com ou sem pontos/espaços.
-- Devolve {linha, barras, tipo, banco, valor, vencimento} ou dá erro claro se algum dígito não confere.
create or replace function interno.boleto_decodificar(p text) returns jsonb language plpgsql immutable set search_path = '' as $$
declare d text := regexp_replace(coalesce(p, ''), '\D', '', 'g'); bc text; linha text; c1 text; c2 text; c3 text; b text;
  i int; fator int; ref text; dv int;
begin
  if length(d) = 44 and left(d, 1) <> '8' then
    bc := d;
    if interno.dv_banco(left(bc, 4) || substr(bc, 6)) <> substr(bc, 5, 1)::int then raise exception 'Código de barras com dígito errado. Confira os números.'; end if;
    c1 := substr(bc, 1, 4) || substr(bc, 20, 5); c2 := substr(bc, 25, 10); c3 := substr(bc, 35, 10);
    linha := c1 || interno.dv_mod10(c1) || c2 || interno.dv_mod10(c2) || c3 || interno.dv_mod10(c3) || substr(bc, 5, 1) || substr(bc, 6, 14);
  elsif length(d) = 47 then
    linha := d;
    if interno.dv_mod10(substr(d, 1, 9)) <> substr(d, 10, 1)::int or interno.dv_mod10(substr(d, 11, 10)) <> substr(d, 21, 1)::int
       or interno.dv_mod10(substr(d, 22, 10)) <> substr(d, 32, 1)::int then
      raise exception 'Linha digitável com dígito errado. Confira os números (copie de novo do boleto).';
    end if;
    bc := substr(d, 1, 4) || substr(d, 33, 1) || substr(d, 34, 14) || substr(d, 5, 5) || substr(d, 11, 10) || substr(d, 22, 10);
    if interno.dv_banco(left(bc, 4) || substr(bc, 6)) <> substr(bc, 5, 1)::int then raise exception 'Linha digitável com dígito errado. Confira os números.'; end if;
  elsif left(d, 1) = '8' and length(d) in (44, 48) then
    -- conta de consumo / tributo (começa com 8)
    ref := substr(d, 3, 1);
    if length(d) = 44 then
      bc := d; linha := '';
      for i in 0..3 loop
        b := substr(d, i * 11 + 1, 11);
        linha := linha || b || case when ref in ('6', '7') then interno.dv_mod10(b) else interno.dv_arrec11(b) end;
      end loop;
    else
      linha := d; bc := '';
      for i in 0..3 loop
        b := substr(d, i * 12 + 1, 11);
        dv := case when ref in ('6', '7') then interno.dv_mod10(b) else interno.dv_arrec11(b) end;
        if dv <> substr(d, i * 12 + 12, 1)::int then raise exception 'Código da conta com dígito errado. Confira os números.'; end if;
        bc := bc || b;
      end loop;
    end if;
  else
    raise exception 'Isto não parece um código de boleto (precisa ter 47 ou 48 números).';
  end if;

  if left(bc, 1) = '8' then
    return jsonb_build_object('linha', linha, 'barras', bc, 'tipo', 'arrecadacao', 'banco', null,
      'valor', case when substr(bc, 3, 1) in ('6', '8') then nullif(substr(bc, 5, 11)::numeric / 100, 0) end, 'vencimento', null);
  end if;
  fator := substr(bc, 6, 4)::int;
  return jsonb_build_object('linha', linha, 'barras', bc, 'tipo', 'bancario', 'banco', left(bc, 3),
    'valor', nullif(substr(bc, 10, 10)::numeric / 100, 0),
    -- fator de vencimento: recomeçou em 1000 no dia 22/02/2025 (FEBRABAN)
    'vencimento', case when fator >= 1000 then date '2025-02-22' + (fator - 1000) end);
end $$;

-- ---------- tabela ----------
create table public.boletos (
  id            uuid primary key default gen_random_uuid(),
  linha         text not null unique,       -- só números (47 bancário / 48 conta de consumo)
  tipo          text not null check (tipo in ('bancario', 'arrecadacao')),
  banco         text,
  valor         numeric(12,2),
  vencimento    date,
  beneficiario  text,
  origem        text not null check (origem in ('email', 'manual')),
  mensagem_id   uuid references public.email_mensagens(id) on delete set null,
  arquivo       text,                       -- caminho no Storage "boletos" (PDF)
  pago_em       date,
  pago_por      uuid references public.profissionais(id),
  ignorado      boolean not null default false,
  criado_por    uuid references public.profissionais(id),
  criado_em     timestamptz not null default now()
);
create index boletos_aberto_idx on public.boletos (vencimento) where pago_em is null and not ignorado;
create index boletos_mensagem_idx on public.boletos (mensagem_id);
create index boletos_pago_por_idx on public.boletos (pago_por);
create index boletos_criado_por_idx on public.boletos (criado_por);
alter table public.boletos enable row level security;
revoke all on public.boletos from anon;
grant select on public.boletos to authenticated;
create policy le on public.boletos for select to authenticated using ((select interno.tem_funcao('faturamento', 'admin')));

-- e-mails já lidos pela função (para não ler de novo)
create table interno.boletos_emails_lidos (
  mensagem_id uuid primary key references public.email_mensagens(id) on delete cascade,
  lido_em timestamptz not null default now(),
  achados int not null default 0,
  erro text
);
alter table interno.boletos_emails_lidos enable row level security;

-- ---------- arquivos (PDF) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('boletos', 'boletos', false, 10485760, array['application/pdf', 'image/png', 'image/jpeg'])
on conflict (id) do nothing;
create policy boletos_ler on storage.objects for select to authenticated
  using (bucket_id = 'boletos' and (select interno.tem_funcao('faturamento', 'admin')));

-- ---------- funções ----------
create or replace function public.boletos_pode() returns boolean language sql stable security definer set search_path = '' as $$
  select interno.tem_funcao('faturamento', 'admin')
$$;

-- usada pela função Edge (e-mail e PDF enviado na tela). Boleto repetido não entra de novo.
create or replace function public.boleto_registrar(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_id uuid; v_venc date;
begin
  begin
    v := interno.boleto_decodificar(p->>'codigo');
  exception when others then return null;
  end;
  v_venc := coalesce((v->>'vencimento')::date, nullif(p->>'vencimento', '')::date);
  -- do e-mail: não traz boleto vencido há mais de 30 dias (histórico antigo). Vencido recente aparece em vermelho:
  -- pode ser aviso de atraso; se já foi pago, o faturamento marca ✔ Pago ou 🗑.
  if p->>'origem' = 'email' and v_venc is not null and v_venc < current_date - 30 then return null; end if;
  insert into public.boletos (linha, tipo, banco, valor, vencimento, beneficiario, origem, mensagem_id, arquivo, criado_por)
  values (v->>'linha', v->>'tipo', v->>'banco', coalesce((v->>'valor')::numeric, nullif(p->>'valor', '')::numeric), v_venc,
          nullif(trim(coalesce(p->>'beneficiario', '')), ''), coalesce(p->>'origem', 'email'),
          nullif(p->>'mensagem_id', '')::uuid, nullif(p->>'arquivo', ''), nullif(p->>'criado_por', '')::uuid)
  on conflict (linha) do update set arquivo = coalesce(public.boletos.arquivo, excluded.arquivo),
    beneficiario = coalesce(public.boletos.beneficiario, excluded.beneficiario)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.boletos_emails_pendentes(p_limite int default 8)
returns table (id uuid, gmail_id text, de text, assunto text, texto text, html text, anexos jsonb, quando timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.id, m.gmail_id, m.de, m.assunto, m.texto, m.html, m.anexos, m.quando
    from public.email_mensagens m
    join public.email_conversas c on c.id = m.conversa_id
    join public.email_caixas x on x.id = c.caixa_id
   where x.nome = 'Financeiro' and m.direcao = 'recebida' and m.quando > now() - interval '30 days'
     and not exists (select 1 from interno.boletos_emails_lidos l where l.mensagem_id = m.id)
   order by m.quando desc limit p_limite
$$;

create or replace function public.boletos_email_lido(p_mensagem uuid, p_achados int, p_erro text)
returns void language sql security definer set search_path = '' as $$
  insert into interno.boletos_emails_lidos (mensagem_id, achados, erro) values (p_mensagem, p_achados, p_erro)
  on conflict (mensagem_id) do update set lido_em = now(), achados = excluded.achados, erro = excluded.erro
$$;

-- colar a linha digitável na tela
create or replace function public.boleto_adicionar(p_codigo text, p_beneficiario text, p_vencimento date default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_id uuid;
begin
  if not interno.tem_funcao('faturamento', 'admin') then raise exception 'Só o faturamento cadastra boletos.'; end if;
  v := interno.boleto_decodificar(p_codigo);   -- erro claro se o código estiver errado
  if exists (select 1 from public.boletos where linha = v->>'linha') then
    raise exception 'Este boleto já está no sistema.';
  end if;
  insert into public.boletos (linha, tipo, banco, valor, vencimento, beneficiario, origem, criado_por)
  values (v->>'linha', v->>'tipo', v->>'banco', (v->>'valor')::numeric, coalesce((v->>'vencimento')::date, p_vencimento),
          nullif(trim(coalesce(p_beneficiario, '')), ''), 'manual', interno.profissional_atual())
  returning id into v_id;
  return v_id;
end $$;

-- pago / desfazer / não é conta da clínica (ignorar) / voltar
create or replace function public.boleto_marcar(p_id uuid, p_acao text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not interno.tem_funcao('faturamento', 'admin') then raise exception 'Só o faturamento marca boletos.'; end if;
  update public.boletos set
    pago_em  = case p_acao when 'pago' then (now() at time zone 'America/Sao_Paulo')::date when 'desfazer' then null else pago_em end,
    pago_por = case p_acao when 'pago' then interno.profissional_atual() when 'desfazer' then null else pago_por end,
    ignorado = case p_acao when 'ignorar' then true when 'voltar' then false else ignorado end
  where id = p_id and p_acao in ('pago', 'desfazer', 'ignorar', 'voltar');
  if not found then raise exception 'Boleto não encontrado.'; end if;
end $$;

revoke execute on function interno.dv_mod10(text), interno.dv_mod11_soma(text), interno.dv_banco(text), interno.dv_arrec11(text),
  interno.boleto_decodificar(text) from public, anon, authenticated;
revoke execute on function public.boleto_registrar(jsonb), public.boletos_emails_pendentes(int), public.boletos_email_lido(uuid, int, text)
  from public, anon, authenticated;
grant execute on function public.boleto_registrar(jsonb), public.boletos_emails_pendentes(int), public.boletos_email_lido(uuid, int, text) to service_role;
revoke execute on function public.boletos_pode(), public.boleto_adicionar(text, text, date), public.boleto_marcar(uuid, text) from public, anon;
grant execute on function public.boletos_pode(), public.boleto_adicionar(text, text, date), public.boleto_marcar(uuid, text) to authenticated;

-- ---------- agendador: lê os e-mails novos do Financeiro a cada 10 min ----------
create or replace function interno.chamar_boletos()
returns void language sql security definer set search_path = '' as $$
  select null::void from (
    select net.http_post(
      url := 'https://ogflxjolbwrzayjtxvhj.supabase.co/functions/v1/boletos',
      headers := jsonb_build_object('Content-Type', 'application/json',
                                    'x-extrator-chave', (select chave from interno.extrator_chave where id = 1)),
      body := '{"acao":"emails"}'::jsonb,
      timeout_milliseconds := 120000)
  ) x
$$;
revoke execute on function interno.chamar_boletos() from public, anon, authenticated;
select cron.schedule('boletos-emails', '3-59/10 * * * *', $c$
  select interno.chamar_boletos() where exists (select 1 from public.boletos_emails_pendentes(1));
$c$);
