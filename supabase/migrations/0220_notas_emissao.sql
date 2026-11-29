-- =====================================================================
-- 0220 — Emissão de NFS-e pelo sistema (Focus NFe, padrão nacional — Nova Iguaçu é "aderente")
--        Pedido do Dr. Gelson (29/11/2026). Plano: docs/sistema/notas-fiscais.md
-- =====================================================================
-- * public.notas_fiscais: cada nota de serviço emitida (consulta, exame, cirurgia, convênio, avulsa).
--   Nasce "processando" pela função nota_criar (confere quem pode e valida os dados) e a função Edge
--   `notas-emitir` envia ao Focus, consulta o resultado e cancela.
-- * Quem EMITE: recepção, faturamento, administração e quem atende a Orientação (Alessandra, Andrea).
-- * Quem ALTERA/CANCELA: SOMENTE quem tem profissionais.altera_notas (Luciano e Soraline — decisão do Dr. Gelson, 28/11).
-- * Uma nota ativa por origem (o mesmo pagamento/venda não gera duas notas).
-- * Ambiente: começa em HOMOLOGAÇÃO (teste, sem valor fiscal). Só a administração muda para produção.
-- * Dados fiscais (confirmados em 29/11): Lucro Presumido (não optante do Simples), código 04.03.03,
--   NBS 1.2301.22.00, ISS 3% (parametrizado no sistema nacional), PIS 0,65% e COFINS 3% (cumulativo).
--   Convênio (empresa) pode reter IRRF 1,5% e PIS/COFINS/CSLL 4,65% — marcado na emissão.
-- =====================================================================

alter table interno.focus_config
  add column token_homologacao text,
  add column ambiente_emissao text not null default 'homologacao' check (ambiente_emissao in ('homologacao', 'producao')),
  add column proximo_dps_homologacao bigint not null default 1,
  add column proximo_dps_producao bigint not null default 1;

alter table public.profissionais add column altera_notas boolean not null default false;
comment on column public.profissionais.altera_notas is 'Pode cancelar/substituir notas fiscais emitidas (decisão do Dr. Gelson, 28/11/2026: só Luciano e Soraline).';
update public.profissionais set altera_notas = true
 where id in ('40a40945-06b0-4342-a84d-51d33992e49f', 'df28a927-e20d-4a70-8a51-40932f10de76'); -- Luciano, Soraline

create table public.notas_fiscais (
  id                   uuid primary key default gen_random_uuid(),
  tipo                 text not null default 'nfse' check (tipo in ('nfse')),
  ambiente             text not null check (ambiente in ('homologacao', 'producao')),
  ref                  text not null unique,
  serie_dps            int not null default 1,
  numero_dps           bigint not null,
  origem               text not null check (origem in ('caixa', 'venda', 'avulsa')),
  origem_id            uuid,
  paciente_id          uuid references public.pacientes(id),
  tomador_documento    text not null check (tomador_documento ~ '^\d{11}(\d{3})?$'),
  tomador_nome         text not null check (length(trim(tomador_nome)) >= 2),
  tomador_email        text,
  descricao            text not null check (length(trim(descricao)) >= 3),
  valor                numeric(12,2) not null check (valor > 0),
  retem_federais       boolean not null default false,  -- convênio/empresa: IRRF 1,5% + PIS/COFINS/CSLL 4,65%
  valor_irrf           numeric(12,2) not null default 0,
  valor_csrf           numeric(12,2) not null default 0,
  valor_iss            numeric(12,2) not null default 0,
  status               text not null default 'processando'
                       check (status in ('processando', 'autorizada', 'erro', 'cancelada')),
  numero_nfse          text,
  codigo_verificacao   text,
  url                  text,
  url_pdf              text,
  caminho_xml          text,
  mensagem             text,
  emitida_por          uuid references public.profissionais(id) default interno.profissional_atual(),
  criado_em            timestamptz not null default now(),
  atualizado_em        timestamptz not null default now(),
  cancelada_por        uuid references public.profissionais(id),
  cancelada_em         timestamptz,
  motivo_cancelamento  text,
  unique (ambiente, serie_dps, numero_dps)
);
comment on table public.notas_fiscais is 'Notas fiscais de serviço (NFS-e) emitidas pela clínica pelo Focus NFe.';
create unique index notas_fiscais_uma_por_origem on public.notas_fiscais (origem, origem_id, ambiente)
  where origem_id is not null and status in ('processando', 'autorizada');
create index notas_fiscais_criado_idx on public.notas_fiscais (criado_em desc);
create index notas_fiscais_paciente_idx on public.notas_fiscais (paciente_id);
create index notas_fiscais_emitida_por_idx on public.notas_fiscais (emitida_por);
create index notas_fiscais_cancelada_por_idx on public.notas_fiscais (cancelada_por);
create index notas_fiscais_status_idx on public.notas_fiscais (status) where status = 'processando';
create trigger atualizado_em before update on public.notas_fiscais for each row execute function interno.tg_atualizado_em();
create trigger auditoria after insert or update or delete on public.notas_fiscais for each row execute function interno.tg_auditoria();

create or replace function interno.pode_emitir_nota() returns boolean language sql stable security definer set search_path = '' as $$
  select interno.tem_funcao('recepcao', 'faturamento', 'admin') or interno.atende_orientacao()
$$;
create or replace function interno.pode_alterar_nota() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profissionais where id = interno.profissional_atual() and ativo and altera_notas)
$$;

alter table public.notas_fiscais enable row level security;
revoke all on public.notas_fiscais from anon;
grant select on public.notas_fiscais to authenticated;
create policy le on public.notas_fiscais for select to authenticated using ((select interno.pode_emitir_nota()));
-- inclui/altera só pelas funções abaixo

-- ---------- Pessoa da equipe: criar a nota (vai para o Focus pela função Edge) ----------
-- p: {origem, origem_id?, paciente_id?, tomador_documento, tomador_nome, tomador_email?, descricao, valor, retem_federais?}
create or replace function public.nota_criar(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_amb text; v_num bigint; v_id uuid := gen_random_uuid(); v_doc text := regexp_replace(coalesce(p->>'tomador_documento', ''), '\D', '', 'g');
  v_valor numeric := round(nullif(p->>'valor', '')::numeric, 2); v_ret boolean := coalesce((p->>'retem_federais')::boolean, false);
  v_origem text := coalesce(p->>'origem', 'avulsa'); v_origem_id uuid := nullif(p->>'origem_id', '')::uuid;
begin
  if not interno.pode_emitir_nota() then
    raise exception 'Você não tem permissão para emitir nota fiscal.' using errcode = '42501';
  end if;
  if not interno.cpf_cnpj_valido(v_doc) then
    raise exception 'CPF/CNPJ de quem recebe a nota não é válido. Confira os números.';
  end if;
  if v_valor is null or v_valor <= 0 then raise exception 'Informe o valor da nota.'; end if;
  if coalesce(trim(p->>'tomador_nome'), '') = '' then raise exception 'Informe o nome de quem recebe a nota.'; end if;
  if coalesce(trim(p->>'descricao'), '') = '' then raise exception 'Informe a descrição do serviço.'; end if;
  if v_ret and length(v_doc) <> 14 then raise exception 'Retenção de impostos só existe quando quem recebe a nota é uma empresa (CNPJ).'; end if;
  if v_origem not in ('caixa', 'venda', 'avulsa') then raise exception 'Origem inválida.'; end if;
  if v_origem <> 'avulsa' and v_origem_id is null then raise exception 'Falta o pagamento de origem da nota.'; end if;

  select ambiente_emissao into v_amb from interno.focus_config where id = 1 for update;
  if not exists (select 1 from interno.focus_config where id = 1 and coalesce(case when v_amb = 'producao' then token else token_homologacao end, '') <> '') then
    raise exception 'A emissão de notas ainda não está configurada (falta o token do Focus NFe). Avise a administração.';
  end if;
  if exists (select 1 from public.notas_fiscais where origem = v_origem and origem_id = v_origem_id and ambiente = v_amb
             and status in ('processando', 'autorizada') and v_origem_id is not null) then
    raise exception 'Este pagamento já tem nota fiscal. Veja na tela Notas fiscais.';
  end if;
  if v_amb = 'producao' then
    update interno.focus_config set proximo_dps_producao = proximo_dps_producao + 1 where id = 1 returning proximo_dps_producao - 1 into v_num;
  else
    update interno.focus_config set proximo_dps_homologacao = proximo_dps_homologacao + 1 where id = 1 returning proximo_dps_homologacao - 1 into v_num;
  end if;

  insert into public.notas_fiscais (id, ambiente, ref, numero_dps, origem, origem_id, paciente_id, tomador_documento, tomador_nome,
    tomador_email, descricao, valor, retem_federais, valor_irrf, valor_csrf, valor_iss)
  values (v_id, v_amb, 'nf' || replace(v_id::text, '-', ''), v_num, v_origem, v_origem_id, nullif(p->>'paciente_id', '')::uuid,
    v_doc, trim(p->>'tomador_nome'), nullif(trim(coalesce(p->>'tomador_email', '')), ''), trim(p->>'descricao'), v_valor, v_ret,
    case when v_ret then round(v_valor * 0.015, 2) else 0 end, case when v_ret then round(v_valor * 0.0465, 2) else 0 end,
    round(v_valor * 0.03, 2));
  return v_id;
end $$;

-- ---------- Usadas só pela função Edge (service_role) ----------
create or replace function public.notas_config_ler()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('token_producao', token, 'token_homologacao', token_homologacao, 'ambiente', ambiente_emissao)
    from interno.focus_config where id = 1
$$;
create or replace function public.nota_atualizar(p_id uuid, p jsonb)
returns void language sql security definer set search_path = '' as $$
  update public.notas_fiscais set
    status             = coalesce(p->>'status', status),
    numero_nfse        = coalesce(p->>'numero_nfse', numero_nfse),
    codigo_verificacao = coalesce(p->>'codigo_verificacao', codigo_verificacao),
    url                = coalesce(p->>'url', url),
    url_pdf            = coalesce(p->>'url_pdf', url_pdf),
    caminho_xml        = coalesce(p->>'caminho_xml', caminho_xml),
    mensagem           = case when p ? 'mensagem' then p->>'mensagem' else mensagem end,
    cancelada_por      = coalesce((p->>'cancelada_por')::uuid, cancelada_por),
    cancelada_em       = coalesce((p->>'cancelada_em')::timestamptz, cancelada_em),
    motivo_cancelamento = coalesce(p->>'motivo_cancelamento', motivo_cancelamento)
  where id = p_id
$$;
create or replace function public.nota_pode_alterar(p_email text)
returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.profissionais where lower(email) = lower(p_email) and ativo and altera_notas
$$;
create or replace function public.nota_pode_emitir(p_email text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profissionais where lower(email) = lower(p_email) and ativo
                 and (funcao in ('recepcao', 'faturamento', 'admin') or orientacao_cirurgica))
$$;

-- ---------- Configuração (administração; tokens nunca voltam para a tela) ----------
create or replace function public.notas_situacao()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ambiente', c.ambiente_emissao, 'token_producao', coalesce(c.token, '') <> '',
    'token_homologacao', coalesce(c.token_homologacao, '') <> '', 'altera', interno.pode_alterar_nota(),
    'processando', (select count(*) from public.notas_fiscais where status = 'processando'))
  from interno.focus_config c where c.id = 1 and interno.pode_emitir_nota()
$$;
create or replace function public.notas_configurar(p_token_homologacao text, p_ambiente text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not interno.tem_funcao('admin') then
    raise exception 'Só a administração configura a emissão de notas.' using errcode = '42501';
  end if;
  if coalesce(trim(p_token_homologacao), '') <> '' then
    if trim(p_token_homologacao) !~ '^[A-Za-z0-9_-]{16,128}$' then
      raise exception 'Esse não parece o token do Focus NFe. Copie o "Token de homologação" no painel do Focus.';
    end if;
    update interno.focus_config set token_homologacao = trim(p_token_homologacao) where id = 1;
  end if;
  if p_ambiente is not null then
    if p_ambiente not in ('homologacao', 'producao') then raise exception 'Ambiente inválido.'; end if;
    update interno.focus_config set ambiente_emissao = p_ambiente where id = 1;
  end if;
end $$;

-- ---------- Conferir de 5 em 5 minutos as notas que ficaram "processando" ----------
create or replace function interno.chamar_notas()
returns void language sql security definer set search_path = '' as $$
  select null::void from (
    select net.http_post(
      url := 'https://ogflxjolbwrzayjtxvhj.supabase.co/functions/v1/notas-emitir',
      headers := jsonb_build_object('Content-Type', 'application/json',
                                    'x-extrator-chave', (select chave from interno.extrator_chave where id = 1)),
      body := '{"acao":"conferir_pendentes"}'::jsonb,
      timeout_milliseconds := 60000)
  ) x
$$;
select cron.schedule('notas-conferir', '*/5 * * * *', $cron$
  select interno.chamar_notas() where exists (select 1 from public.notas_fiscais where status = 'processando');
$cron$);

revoke execute on function interno.pode_emitir_nota(), interno.pode_alterar_nota() from public, anon;
grant execute on function interno.pode_emitir_nota(), interno.pode_alterar_nota() to authenticated;
revoke execute on function interno.chamar_notas() from public, anon, authenticated;
revoke execute on function public.notas_config_ler(), public.nota_atualizar(uuid, jsonb), public.nota_pode_alterar(text),
  public.nota_pode_emitir(text) from public, anon, authenticated;
grant execute on function public.notas_config_ler(), public.nota_atualizar(uuid, jsonb), public.nota_pode_alterar(text),
  public.nota_pode_emitir(text) to service_role;
revoke execute on function public.nota_criar(jsonb), public.notas_situacao(), public.notas_configurar(text, text) from public, anon;
grant execute on function public.nota_criar(jsonb), public.notas_situacao(), public.notas_configurar(text, text) to authenticated;
