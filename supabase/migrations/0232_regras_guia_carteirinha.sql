-- 0232 — Guias montadas pelas regras de cada convênio + proteção da carteirinha (pedido da dona, 29/11/2026).
-- Regras tiradas do histórico da Micrologos (docs/sistema/regras-faturamento-convenios.md):
--   * convênio "um exame por guia" (Hapvida/NotreDame, Klini); exames que vão SEMPRE sozinhos (OCT, capsulotomia, laser,
--     antiangiogênico, exercício ortóptico, campo visual); consulta em guia SP/SADT (Klini, Amil, Assist);
--   * 2º olho a 70% (Unimed, Hapvida/NotreDame, Saúde Caixa) — guardado como no histórico: quantidade 2 e fator 0,85
--     (valor unitário já multiplicado pelo fator);
--   * senha: Bradesco e Saúde Caixa só para OCT, laser e capsulotomia; consulta sem senha em vários convênios.
-- Carteirinha: número de dígitos de cada convênio; guia não é conferida com carteirinha fora do formato, vencida, ou sem
-- senha quando o convênio exige.

create or replace function interno.sem_acento(t text)
returns text language sql immutable set search_path to '' as $$
  select lower(translate(coalesce(t, ''), 'áàãâäéèêëíìîïóòõôöúùûüçÁÀÃÂÄÉÈÊËÍÌÎÏÓÒÕÔÖÚÙÛÜÇ', 'aaaaaeeeeiiiiooooouuuucaaaaaeeeeiiiiooooouuuuc'))
$$;

create table if not exists public.regras_guia (
  id uuid primary key default gen_random_uuid(),
  convenio_id uuid references public.convenios(id),           -- vazio = todos os convênios
  padrao text,                                                 -- trecho do nome do procedimento, sem acento (vazio = todos)
  regra text not null check (regra in ('um_por_guia', 'sozinho', 'consulta_em_sadt', 'fator_segundo_olho', 'sem_senha', 'com_senha')),
  valor numeric,                                               -- fator_segundo_olho: 0.70
  observacao text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
comment on table public.regras_guia is 'Regras de montagem das guias por convênio (migração 0232). Origem: histórico da Micrologos.';
alter table public.regras_guia enable row level security;
create policy le on public.regras_guia for select to authenticated
  using ((select interno.tem_funcao('recepcao', 'faturamento', 'admin', 'medico', 'enfermagem')));
create policy altera on public.regras_guia for all to authenticated
  using ((select interno.tem_funcao('faturamento', 'admin'))) with check ((select interno.tem_funcao('faturamento', 'admin')));
create index if not exists regras_guia_convenio_idx on public.regras_guia (convenio_id);

create table if not exists public.convenio_carteirinha (
  convenio_id uuid primary key references public.convenios(id),
  digitos int[] not null,
  observacao text
);
comment on table public.convenio_carteirinha is 'Quantidade de dígitos da carteirinha de cada convênio (histórico da Micrologos, migração 0232).';
alter table public.convenio_carteirinha enable row level security;
create policy le on public.convenio_carteirinha for select to authenticated
  using ((select interno.tem_funcao('recepcao', 'faturamento', 'admin', 'medico', 'enfermagem')));
create policy altera on public.convenio_carteirinha for all to authenticated
  using ((select interno.tem_funcao('faturamento', 'admin'))) with check ((select interno.tem_funcao('faturamento', 'admin')));

-- ---------------------------------------------------------------- regras (dados do histórico)
insert into public.regras_guia (convenio_id, padrao, regra, valor, observacao)
select cv.id, null, 'um_por_guia', null, 'Histórico: 100% das guias com 1 procedimento'
from public.convenios cv where cv.nome in ('Hapvida Notredame/intermedica', 'Notre Dame', 'Klini Saude');

insert into public.regras_guia (convenio_id, padrao, regra, observacao) values
  (null, 'tomografia de coer', 'sozinho', 'OCT: sozinha em 100% (todos os convênios)'),
  (null, 'capsulotomia', 'sozinho', 'Capsulotomia: sozinha'),
  (null, 'fotocoagula', 'sozinho', 'Laser: sozinho'),
  (null, 'antiangiog', 'sozinho', 'Antiangiogênico: sozinho'),
  (null, 'exercicio', 'sozinho', 'Exercício ortóptico: sozinho'),
  (null, 'campo visual', 'sozinho', 'Campo visual: sozinho em 79–94%');

insert into public.regras_guia (convenio_id, padrao, regra, observacao)
select cv.id, null, 'consulta_em_sadt', 'Consulta faturada em guia SP/SADT'
from public.convenios cv where cv.nome in ('Klini Saude', 'Amil', 'Assist');
insert into public.regras_guia (convenio_id, padrao, regra, observacao)
select cv.id, 'consulta', 'sozinho', 'Amil: consulta sozinha na SP/SADT'
from public.convenios cv where cv.nome = 'Amil';

insert into public.regras_guia (convenio_id, padrao, regra, valor, observacao)
select cv.id, null, 'fator_segundo_olho', 0.70, '2º olho a 70% (histórico: qtd 2, fator 0,85)'
from public.convenios cv where cv.nome ilike 'Unimed%' or cv.nome in ('Hapvida Notredame/intermedica', 'Notre Dame', 'Saude Caixa');

insert into public.regras_guia (convenio_id, padrao, regra, observacao)
select cv.id, null, 'sem_senha', 'Senha só para OCT, laser e capsulotomia'
from public.convenios cv where cv.nome in ('Bradesco Saúde', 'Bradesco Saude Operadora de Planos', 'Saude Caixa');
insert into public.regras_guia (convenio_id, padrao, regra, observacao)
select cv.id, p.padrao, 'com_senha', 'Precisa de senha'
from public.convenios cv cross join (values ('tomografia de coer'), ('fotocoagula'), ('capsulotomia')) p(padrao)
where cv.nome in ('Bradesco Saúde', 'Bradesco Saude Operadora de Planos', 'Saude Caixa');
insert into public.regras_guia (convenio_id, padrao, regra, observacao)
select cv.id, 'consulta', 'sem_senha', 'Consulta sem senha'
from public.convenios cv where cv.nome in ('Porto Seguro Saude', 'Geap', 'Mediservice', 'Fundacao Saude Itau');
insert into public.regras_guia (convenio_id, padrao, regra, observacao)
select cv.id, null, 'sem_senha', 'Histórico: guias sem senha'
from public.convenios cv where cv.nome in ('Assist', 'Siass-geap', 'Cedae Periodico', 'Cisbaf');

insert into public.convenio_carteirinha (convenio_id, digitos, observacao)
select cv.id, d.digitos, 'Histórico da Micrologos (2 anos)'
from public.convenios cv join (values
  ('Unimed%', array[17]), ('Bradesco%', array[15]), ('Assim', array[18]), ('Mediservice', array[18]),
  ('Porto Seguro Saude', array[16]), ('Geap', array[15, 16]), ('Saude Caixa', array[16]), ('Fundacao Saude Itau', array[16]),
  ('Amil', array[9]), ('Assist', array[6])
) d(nome, digitos) on cv.nome ilike d.nome
on conflict (convenio_id) do nothing;

-- ---------------------------------------------------------------- consultas às regras
create or replace function interno.regra_bate(p_conv uuid, p_proc uuid, p_regra text)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (
    select 1 from public.regras_guia r
    left join public.procedimentos p on p.id = p_proc
    where r.ativo and r.regra = p_regra and (r.convenio_id is null or r.convenio_id = p_conv)
      and (r.padrao is null or interno.sem_acento(p.descricao) like '%' || r.padrao || '%'))
$$;

create or replace function interno.item_sozinho(p_conv uuid, p_proc uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select p_conv is not null and (interno.regra_bate(p_conv, null, 'um_por_guia') or interno.regra_bate(p_conv, p_proc, 'sozinho'))
$$;

create or replace function interno.exige_senha(p_conv uuid, p_proc uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select p_conv is not null and (interno.regra_bate(p_conv, p_proc, 'com_senha') or not interno.regra_bate(p_conv, p_proc, 'sem_senha'))
$$;

create or replace function interno.fator_segundo_olho(p_conv uuid)
returns numeric language sql stable security definer set search_path to '' as $$
  select coalesce((select r.valor from public.regras_guia r where r.ativo and r.regra = 'fator_segundo_olho'
                   and r.convenio_id = p_conv limit 1), 1)
$$;

-- ---------------------------------------------------------------- pendências da guia (o "semáforo")
create or replace function public.guia_pendencias(p_conta uuid)
returns text[]
language plpgsql stable security invoker set search_path to '' as $$
declare c public.contas; v text[] := '{}'; v_dig int[]; v_n int; v_procs int;
begin
  select * into c from public.contas where id = p_conta;
  if not found then return array['guia não encontrada']; end if;
  select count(*) into v_n from public.conta_itens where conta_id = p_conta;
  if v_n = 0 then v := array_append(v, 'sem itens'); end if;
  if exists (select 1 from public.conta_itens where conta_id = p_conta and valor_unitario is null) then v := array_append(v, 'item sem preço'); end if;
  if c.convenio_id is null then return v; end if;
  if coalesce(trim(c.carteirinha), '') = '' then
    v := array_append(v, 'sem carteirinha');
  else
    select digitos into v_dig from public.convenio_carteirinha where convenio_id = c.convenio_id;
    if v_dig is not null and not (length(regexp_replace(c.carteirinha, '\D', '', 'g')) = any (v_dig)) then
      v := array_append(v, ('carteirinha com ' || length(regexp_replace(c.carteirinha, '\D', '', 'g')) || ' números (este convênio usa '
                 || array_to_string(v_dig, ' ou ') || ')'));
    end if;
  end if;
  if c.validade_carteirinha is not null and c.validade_carteirinha < c.data_atendimento then v := array_append(v, 'carteirinha vencida'); end if;
  if coalesce(trim(c.senha_autorizacao), '') = ''
     and exists (select 1 from public.conta_itens i where i.conta_id = p_conta and interno.exige_senha(c.convenio_id, i.procedimento_id)) then
    v := array_append(v, 'sem senha de autorização (o convênio exige para esta guia)');
  end if;
  if c.validade_senha is not null and c.validade_senha < c.data_atendimento then v := array_append(v, 'senha vencida'); end if;
  select count(distinct coalesce(procedimento_id::text, descricao)) into v_procs from public.conta_itens where conta_id = p_conta;
  if v_procs > 1 and exists (select 1 from public.conta_itens i where i.conta_id = p_conta and interno.item_sozinho(c.convenio_id, i.procedimento_id)) then
    v := array_append(v, 'tem exame que este convênio fatura sozinho na guia: separe');
  end if;
  return v;
end $$;
revoke execute on function public.guia_pendencias(uuid) from public, anon;
grant execute on function public.guia_pendencias(uuid) to authenticated;

-- conferir (aberta → pronta) só sem pendências; não vale para cargas da migração nem contas antigas
create or replace function interno.tg_conta_conferir()
returns trigger language plpgsql security definer set search_path to '' as $$
declare v text[];
begin
  if coalesce(current_setting('app.migracao', true), '') = 'on' or coalesce(new.arquivada, false) then return new; end if;
  if old.status::text = 'aberta' and new.status::text = 'pronta' and new.convenio_id is not null then
    v := public.guia_pendencias(new.id);
    if array_length(v, 1) > 0 then
      raise exception 'Falta para conferir: %.', array_to_string(v, '; ');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists conferir on public.contas;
create trigger conferir before update of status on public.contas for each row execute function interno.tg_conta_conferir();
