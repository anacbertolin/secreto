-- 0275 — Aba CRM (pedido da dona, 01/12/2026): origem dos contatos (Google Ads, cidade) e desempenho da equipe no mês.
-- Gestão (administração e médico sócio) vê tudo; cada funcionária vê só a própria linha (Início).
-- Indicadores da v1 vêm do que o sistema já registra; pontos/pesos da premiação entram quando a dona definir.

alter table public.whatsapp_conversas add column if not exists origem text;    -- ex.: 'Google Ads', 'Instagram', 'Indicação'
alter table public.whatsapp_conversas add column if not exists campanha text;  -- nome/ID da campanha
alter table public.whatsapp_conversas add column if not exists cidade text;    -- cidade de quem escreveu
comment on column public.whatsapp_conversas.origem is 'De onde veio o contato (CRM, 0275).';

create or replace function interno.pode_ver_crm()
returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce((select (p.funcao = 'admin' and interno.mfa_ok()) or (p.funcao = 'medico' and p.acesso_gestao)
                   from public.profissionais p where p.email = interno.email_atual() and p.ativo), false)
$$;
revoke execute on function interno.pode_ver_crm() from public, anon;
grant execute on function interno.pode_ver_crm() to authenticated;

-- Cálculo do mês (p_prof nulo = todos que têm login e não são médicos)
create or replace function interno.crm_calculo(p_mes date, p_prof uuid)
returns table (
  profissional_id uuid, nome text, funcao text,
  conversas int, mensagens int, nota_media numeric, resposta_media_min numeric,
  marcacoes int, marcacoes_vieram int, marcacoes_faltaram int,
  chegadas int, caixa_lancamentos int, guias_conferidas int, particulares_faturados int)
language sql stable security definer set search_path to '' as $$
  with per as (
    select (date_trunc('month', p_mes)::date)::timestamp at time zone 'America/Sao_Paulo' as ini,
           ((date_trunc('month', p_mes) + interval '1 month')::date)::timestamp at time zone 'America/Sao_Paulo' as fim
  ), gente as (
    select p.id, p.nome, p.funcao::text as funcao from public.profissionais p
    where p.ativo and not coalesce(p.sem_acesso, false) and not coalesce(p.agenda_recurso, false)
      and p.funcao::text <> 'medico' and (p_prof is null or p.id = p_prof)
  ), wa as (
    select m.enviado_por as pid, count(distinct m.conversa_id)::int as conversas, count(*)::int as mensagens
    from public.whatsapp_mensagens m, per where m.direcao = 'enviada' and m.enviado_por is not null
      and m.quando >= per.ini and m.quando < per.fim and not coalesce(m.importada, false)
    group by 1
  ), av as (
    select a.pid, round(avg(v.nota_geral)::numeric, 1) as nota, round(avg(v.primeira_resposta_seg)::numeric / 60, 1) as resp
    from public.whatsapp_avaliacoes v cross join lateral unnest(v.atendentes) a(pid), per
    where v.criado_em >= per.ini and v.criado_em < per.fim group by 1
  ), ag as (
    select a.criado_por as pid, count(*)::int as marc,
           count(*) filter (where a.status::text in ('chegou', 'em_atendimento', 'atendido'))::int as vieram,
           count(*) filter (where a.status::text = 'faltou')::int as faltaram
    from public.agendamentos a, per where a.criado_em >= per.ini and a.criado_em < per.fim and a.criado_por is not null
      and a.status::text <> 'cancelado'
    group by 1
  ), ch as (
    select l.profissional_id as pid, count(distinct l.registro_id)::int as n
    from public.log_auditoria l, per where l.tabela = 'agendamentos' and l.acao = 'UPDATE'
      and l.dados_depois ->> 'status' = 'chegou' and coalesce(l.dados_antes ->> 'status', '') <> 'chegou'
      and l.ocorrido_em >= per.ini and l.ocorrido_em < per.fim
    group by 1
  ), cx as (
    select c.criado_por as pid, count(*)::int as n from public.caixa_atendimentos c, per
    where not c.cancelado and c.criado_em >= per.ini and c.criado_em < per.fim group by 1
  ), fat as (
    select l.profissional_id as pid,
           count(distinct l.registro_id) filter (where l.dados_depois ->> 'status' = 'pronta')::int as conf,
           count(distinct l.registro_id) filter (where l.dados_depois ->> 'status' = 'paga')::int as part
    from public.log_auditoria l, per where l.tabela = 'contas' and l.acao = 'UPDATE'
      and l.dados_antes ->> 'status' = 'aberta' and l.ocorrido_em >= per.ini and l.ocorrido_em < per.fim
    group by 1
  )
  select g.id, g.nome, g.funcao,
         coalesce(wa.conversas, 0), coalesce(wa.mensagens, 0), av.nota, av.resp,
         coalesce(ag.marc, 0), coalesce(ag.vieram, 0), coalesce(ag.faltaram, 0),
         coalesce(ch.n, 0), coalesce(cx.n, 0), coalesce(fat.conf, 0), coalesce(fat.part, 0)
  from gente g
  left join wa on wa.pid = g.id left join av on av.pid = g.id left join ag on ag.pid = g.id
  left join ch on ch.pid = g.id left join cx on cx.pid = g.id left join fat on fat.pid = g.id
  order by g.funcao, g.nome
$$;
revoke execute on function interno.crm_calculo(date, uuid) from public, anon, authenticated;

-- Gestão: todos
create or replace function public.crm_desempenho(p_mes date)
returns table (
  profissional_id uuid, nome text, funcao text,
  conversas int, mensagens int, nota_media numeric, resposta_media_min numeric,
  marcacoes int, marcacoes_vieram int, marcacoes_faltaram int,
  chegadas int, caixa_lancamentos int, guias_conferidas int, particulares_faturados int)
language plpgsql stable security definer set search_path to '' as $$
begin
  if not interno.pode_ver_crm() then raise exception 'Só a administração e os sócios veem o CRM.'; end if;
  return query select * from interno.crm_calculo(p_mes, null);
end $$;
revoke execute on function public.crm_desempenho(date) from public, anon;
grant execute on function public.crm_desempenho(date) to authenticated;

-- Cada pessoa: só a própria linha
create or replace function public.crm_meu_mes(p_mes date)
returns table (
  profissional_id uuid, nome text, funcao text,
  conversas int, mensagens int, nota_media numeric, resposta_media_min numeric,
  marcacoes int, marcacoes_vieram int, marcacoes_faltaram int,
  chegadas int, caixa_lancamentos int, guias_conferidas int, particulares_faturados int)
language plpgsql stable security definer set search_path to '' as $$
declare v uuid := interno.profissional_atual();
begin
  if v is null then return; end if;
  return query select * from interno.crm_calculo(p_mes, v);
end $$;
revoke execute on function public.crm_meu_mes(date) from public, anon;
grant execute on function public.crm_meu_mes(date) to authenticated;

-- Origem dos contatos do WhatsApp no mês e quantos viraram consulta (paciente com agendamento criado até 30 dias depois)
create or replace function public.crm_origem(p_mes date)
returns table (setor text, origem text, campanha text, cidade text, contatos int, marcaram int, vieram int)
language plpgsql stable security definer set search_path to '' as $$
declare v_ini timestamptz := (date_trunc('month', p_mes)::date)::timestamp at time zone 'America/Sao_Paulo';
        v_fim timestamptz := ((date_trunc('month', p_mes) + interval '1 month')::date)::timestamp at time zone 'America/Sao_Paulo';
begin
  if not interno.pode_ver_crm() then raise exception 'Só a administração e os sócios veem o CRM.'; end if;
  return query
  select c.setor, coalesce(nullif(trim(c.origem), ''), 'Não identificada'), coalesce(nullif(trim(c.campanha), ''), '—'),
         coalesce(nullif(trim(c.cidade), ''), 'Não informada'),
         count(*)::int,
         count(*) filter (where x.marcou)::int,
         count(*) filter (where x.veio)::int
  from public.whatsapp_conversas c
  cross join lateral (
    select bool_or(true) as marcou, bool_or(a.status::text in ('chegou', 'em_atendimento', 'atendido')) as veio
    from public.agendamentos a
    where a.paciente_id = c.paciente_id and a.status::text <> 'cancelado'
      and a.criado_em >= c.criado_em and a.criado_em < c.criado_em + interval '30 days'
  ) x
  where c.criado_em >= v_ini and c.criado_em < v_fim
  group by 1, 2, 3, 4
  order by 5 desc;
end $$;
revoke execute on function public.crm_origem(date) from public, anon;
grant execute on function public.crm_origem(date) to authenticated;
