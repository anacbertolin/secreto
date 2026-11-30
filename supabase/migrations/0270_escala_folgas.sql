-- 0270 · Escala de folgas 5x2 (pedido da dona, 30/11–01/12/2026)
-- Controle interno de escala: diz QUANDO cada pessoa deve trabalhar. NÃO é ponto eletrônico (não registra quando trabalhou).
-- Regras combinadas com a dona (ver docs/sistema/HISTORICO.md, 01/12/2026):
--   5x2 (EC 141/2026 e Portaria MTE 2.041/2026: 42 h/semana de 16/12/2026 a 15/12/2027, depois 40 h); domingo folga de todos;
--   seg–sex 8h–17h (1 h de almoço), sábado 8h–12h; coordenadoras com folga fixa sáb/dom; rodízio igual de sábados dentro do setor;
--   quem trabalha no sábado folga num dia da semana definido por setor; feriado = clínica fechada, não muda folga de ninguém;
--   telefone: 2 pessoas das 9h às 18h todos os dias (rodízio que inclui a coordenadora), as demais das 8h às 17h.
-- Quem monta: a coordenadora do setor. Quem aprova: administração ou quem tem "Aprova a escala" (Luciano).
-- Cada funcionário vê só a própria escala, e só depois de aprovada. Toda mudança fica na auditoria.

-- ---------- Quem aprova ----------
alter table public.profissionais add column if not exists escala_aprovar boolean not null default false;
update public.profissionais set escala_aprovar = true where nome = 'Luciano Campino Pinto' and ativo;

create or replace function interno.escala_gestor()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select pr.funcao = 'admin' or pr.escala_aprovar
                   from public.profissionais pr where pr.email = interno.email_atual() and pr.ativo), false)
$$;
revoke execute on function interno.escala_gestor() from public, anon;
grant execute on function interno.escala_gestor() to authenticated, service_role;

-- ---------- Setores da escala ----------
create table public.escala_setores (
  id               uuid primary key default gen_random_uuid(),
  nome             text not null unique,
  ordem            int not null default 0,
  ativo            boolean not null default true,
  trabalha_sabado  boolean not null default true,
  min_sabado       int not null default 2 check (min_sabado >= 0),
  min_semana       int not null default 2 check (min_semana >= 0),
  -- dias da semana (1 = segunda … 5 = sexta) em que folga quem trabalhou no sábado; revezam entre as pessoas
  folga_dias       int[] not null default '{4,5}' check (folga_dias <@ array[1,2,3,4,5]),
  inicio_semana    time not null default '08:00',
  fim_semana       time not null default '17:00',
  inicio_sabado    time not null default '08:00',
  fim_sabado       time not null default '12:00',
  almoco_min       int not null default 60 check (almoco_min >= 0),
  -- segundo turno de segunda a sexta (telefone: 9h às 18h, mínimo 2 pessoas por dia); nulo = setor de um turno só
  turno2_inicio    time,
  turno2_fim       time,
  turno2_min       int not null default 0 check (turno2_min >= 0),
  obs              text,
  atualizado_em    timestamptz not null default now()
);

create table public.escala_membros (
  id               uuid primary key default gen_random_uuid(),
  setor_id         uuid not null references public.escala_setores(id) on delete cascade,
  profissional_id  uuid not null unique references public.profissionais(id),
  -- coordenadora: folga fixa sáb/dom, monta a escala do setor · rodizio: entra no rodízio de sábados · fixo: folga fixa sáb/dom
  papel            text not null check (papel in ('coordenadora', 'rodizio', 'fixo')),
  ordem            int not null default 0,
  criado_em        timestamptz not null default now()
);
create index escala_membros_setor on public.escala_membros(setor_id);

-- é coordenadora do setor?
create or replace function interno.escala_coordena(p_setor uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.escala_membros m
                 where m.setor_id = p_setor and m.papel = 'coordenadora' and m.profissional_id = interno.profissional_atual())
$$;
revoke execute on function interno.escala_coordena(uuid) from public, anon;
grant execute on function interno.escala_coordena(uuid) to authenticated, service_role;

-- ---------- Regras gerais (uma linha só) ----------
create table public.escala_regras (
  id                   uuid primary key default gen_random_uuid(),
  unica                boolean not null default true unique check (unica),
  horas_semana         numeric(4,1) not null default 42,   -- limite da transição (16/12/2026 a 15/12/2027)
  horas_semana_depois  numeric(4,1) not null default 40,   -- limite definitivo
  data_limite_depois   date not null default '2027-12-16',
  atualizado_em        timestamptz not null default now()
);
insert into public.escala_regras default values;

-- ---------- Feriados (clínica fechada) ----------
create table public.feriados (
  id           uuid primary key default gen_random_uuid(),
  data         date not null unique,
  nome         text not null,
  abrangencia  text not null default 'nacional' check (abrangencia in ('nacional', 'estadual', 'municipal', 'clinica'))
);
insert into public.feriados (data, nome, abrangencia) values
  ('2026-12-25', 'Natal', 'nacional'),
  ('2027-01-01', 'Confraternização Universal', 'nacional'),
  ('2027-03-26', 'Sexta-feira Santa', 'nacional'),
  ('2027-04-21', 'Tiradentes', 'nacional'),
  ('2027-04-23', 'São Jorge', 'estadual'),
  ('2027-05-01', 'Dia do Trabalho', 'nacional'),
  ('2027-09-07', 'Independência', 'nacional'),
  ('2027-10-12', 'Nossa Senhora Aparecida', 'nacional'),
  ('2027-11-02', 'Finados', 'nacional'),
  ('2027-11-15', 'Proclamação da República', 'nacional'),
  ('2027-11-20', 'Dia Nacional de Zumbi e da Consciência Negra', 'nacional'),
  ('2027-12-25', 'Natal', 'nacional');

-- ---------- Escala do mês por setor ----------
create table public.escalas (
  id                uuid primary key default gen_random_uuid(),
  setor_id          uuid not null references public.escala_setores(id),
  mes               date not null check (extract(day from mes) = 1),
  status            text not null default 'rascunho' check (status in ('rascunho', 'enviada', 'aprovada')),
  avisos            jsonb not null default '[]',
  montado_por       uuid references public.profissionais(id),
  atualizado_em     timestamptz not null default now(),
  enviado_por       uuid references public.profissionais(id),
  enviado_em        timestamptz,
  aprovado_por      uuid references public.profissionais(id),
  aprovado_em       timestamptz,
  devolvido_motivo  text,
  unique (setor_id, mes)
);

create table public.escala_dias (
  id               uuid primary key default gen_random_uuid(),
  escala_id        uuid not null references public.escalas(id) on delete cascade,
  profissional_id  uuid not null references public.profissionais(id),
  data             date not null,
  tipo             text not null check (tipo in ('trabalho', 'folga', 'feriado')),
  inicio           time,
  fim              time,
  check ((tipo = 'trabalho') = (inicio is not null and fim is not null)),
  unique (escala_id, profissional_id, data)
);
create index escala_dias_prof on public.escala_dias(profissional_id, data);

-- ---------- RLS ----------
alter table public.escala_setores enable row level security;
alter table public.escala_membros enable row level security;
alter table public.escala_regras  enable row level security;
alter table public.feriados       enable row level security;
alter table public.escalas        enable row level security;
alter table public.escala_dias    enable row level security;

-- cadastros da escala: a equipe lê; só gestor (administração / aprova a escala) altera
create policy le on public.escala_setores for select to authenticated using (true);
create policy gestor on public.escala_setores for all to authenticated using ((select interno.escala_gestor())) with check ((select interno.escala_gestor()));
create policy le on public.escala_membros for select to authenticated using (true);
create policy gestor on public.escala_membros for all to authenticated using ((select interno.escala_gestor())) with check ((select interno.escala_gestor()));
create policy le on public.escala_regras for select to authenticated using (true);
create policy gestor on public.escala_regras for update to authenticated using ((select interno.escala_gestor())) with check ((select interno.escala_gestor()));
create policy le on public.feriados for select to authenticated using (true);
create policy gestor on public.feriados for all to authenticated using ((select interno.escala_gestor())) with check ((select interno.escala_gestor()));

-- escala do mês: gestor vê todas; coordenadora vê a do setor; funcionário vê a do seu setor só depois de aprovada.
-- Gravação só pelas funções abaixo (sem política de escrita direta).
create policy le on public.escalas for select to authenticated using (
  (select interno.escala_gestor()) or interno.escala_coordena(setor_id)
  or (status = 'aprovada' and exists (select 1 from public.escala_membros m
        where m.setor_id = escalas.setor_id and m.profissional_id = (select interno.profissional_atual()))));
-- dias: cada um vê só os próprios (aprovados); coordenadora vê os do setor; gestor vê todos
create policy le on public.escala_dias for select to authenticated using (
  (select interno.escala_gestor())
  or exists (select 1 from public.escalas e where e.id = escala_dias.escala_id and interno.escala_coordena(e.setor_id))
  or (profissional_id = (select interno.profissional_atual())
      and exists (select 1 from public.escalas e where e.id = escala_dias.escala_id and e.status = 'aprovada')));

-- ---------- Auditoria (quem mudou o quê e quando) ----------
do $$
declare t text;
begin
  foreach t in array array['escala_setores', 'escala_membros', 'escala_regras', 'feriados', 'escalas', 'escala_dias'] loop
    execute format('create trigger auditoria after insert or update or delete on public.%I for each row execute function interno.tg_auditoria()', t);
  end loop;
end $$;

-- ---------- Funções ----------
-- Salva o rascunho do mês (substitui os dias). Coordenadora do setor ou gestor. Escala aprovada precisa ser reaberta antes.
create or replace function public.escala_salvar(p_setor uuid, p_mes date, p_dias jsonb, p_avisos jsonb default '[]')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid; v_status text; v_eu uuid := interno.profissional_atual(); v_gestor boolean := interno.escala_gestor();
  v_mes date := date_trunc('month', p_mes)::date;
begin
  if not (v_gestor or interno.escala_coordena(p_setor)) then
    raise exception 'Só a coordenadora do setor ou quem aprova a escala pode montar esta escala.';
  end if;
  select id, status into v_id, v_status from public.escalas where setor_id = p_setor and mes = v_mes for update;
  if v_status = 'aprovada' then raise exception 'Esta escala já foi aprovada. Peça para reabrir antes de mudar.'; end if;
  if v_status = 'enviada' and not v_gestor then raise exception 'Esta escala está aguardando aprovação. Peça para devolver antes de mudar.'; end if;
  -- só pessoas do setor e dias do mês
  if exists (select 1 from jsonb_array_elements(p_dias) d
             where not exists (select 1 from public.escala_membros m where m.setor_id = p_setor and m.profissional_id = (d->>'profissional_id')::uuid)
                or date_trunc('month', (d->>'data')::date)::date <> v_mes) then
    raise exception 'A escala tem pessoa fora do setor ou dia fora do mês.';
  end if;

  if v_id is null then
    insert into public.escalas (setor_id, mes, avisos, montado_por) values (p_setor, v_mes, coalesce(p_avisos, '[]'), v_eu) returning id into v_id;
  else
    update public.escalas set avisos = coalesce(p_avisos, '[]'), montado_por = v_eu, atualizado_em = now(), status = 'rascunho' where id = v_id;
    delete from public.escala_dias where escala_id = v_id;
  end if;
  insert into public.escala_dias (escala_id, profissional_id, data, tipo, inicio, fim)
  select v_id, (d->>'profissional_id')::uuid, (d->>'data')::date, d->>'tipo',
         nullif(d->>'inicio', '')::time, nullif(d->>'fim', '')::time
  from jsonb_array_elements(p_dias) d;
  return v_id;
end $$;

-- Coordenadora envia para aprovação
create or replace function public.escala_enviar(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare e public.escalas;
begin
  select * into e from public.escalas where id = p_id for update;
  if e.id is null then raise exception 'Escala não encontrada.'; end if;
  if not (interno.escala_gestor() or interno.escala_coordena(e.setor_id)) then raise exception 'Sem permissão.'; end if;
  if e.status <> 'rascunho' then raise exception 'Só um rascunho pode ser enviado.'; end if;
  update public.escalas set status = 'enviada', enviado_por = interno.profissional_atual(), enviado_em = now(), devolvido_motivo = null where id = p_id;
end $$;

-- Gestor aprova: a escala passa a aparecer para cada funcionário
create or replace function public.escala_aprovar(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare e public.escalas;
begin
  if not interno.escala_gestor() then raise exception 'Só a administração ou quem aprova a escala pode aprovar.'; end if;
  select * into e from public.escalas where id = p_id for update;
  if e.id is null then raise exception 'Escala não encontrada.'; end if;
  if e.status = 'aprovada' then return; end if;
  update public.escalas set status = 'aprovada', aprovado_por = interno.profissional_atual(), aprovado_em = now(),
         enviado_por = coalesce(enviado_por, interno.profissional_atual()), enviado_em = coalesce(enviado_em, now())
  where id = p_id;
end $$;

-- Gestor devolve (ou reabre uma aprovada) com motivo: volta a rascunho
create or replace function public.escala_devolver(p_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not interno.escala_gestor() then raise exception 'Só a administração ou quem aprova a escala pode devolver.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escreva o motivo.'; end if;
  update public.escalas set status = 'rascunho', devolvido_motivo = trim(p_motivo), aprovado_por = null, aprovado_em = null where id = p_id;
  if not found then raise exception 'Escala não encontrada.'; end if;
end $$;

revoke execute on function public.escala_salvar(uuid, date, jsonb, jsonb), public.escala_enviar(uuid),
  public.escala_aprovar(uuid), public.escala_devolver(uuid, text) from public, anon;
grant execute on function public.escala_salvar(uuid, date, jsonb, jsonb), public.escala_enviar(uuid),
  public.escala_aprovar(uuid), public.escala_devolver(uuid, text) to authenticated;

-- ---------- Cadastro inicial (combinado com a dona em 01/12/2026) ----------
insert into public.escala_setores (nome, ordem, trabalha_sabado, min_sabado, min_semana, folga_dias, turno2_inicio, turno2_fim, turno2_min) values
  ('Recepção principal', 1, true, 2, 2, '{4,5}', null, null, 0),
  ('Atendimento ao telefone', 2, true, 2, 2, '{5}', '09:00', '18:00', 2),
  ('Exames (atendentes)', 3, true, 1, 2, '{4,5}', null, null, 0),
  ('Folga fixa sábado e domingo', 4, false, 0, 0, '{4,5}', null, null, 0);

insert into public.escala_membros (setor_id, profissional_id, papel, ordem)
select s.id, p.id, v.papel, v.ordem
from (values
  ('Recepção principal', 'Luana Silva', 'coordenadora', 0),
  ('Recepção principal', 'Viviane Leite Estrela', 'rodizio', 1),
  ('Recepção principal', 'Tiago Oliveira da Silva', 'rodizio', 2),
  ('Recepção principal', 'Mayara Aparecida Felicia dos Santos Silverio', 'rodizio', 3),
  ('Recepção principal', 'Claudia Loraine Lunz Caldeira', 'rodizio', 4),
  ('Atendimento ao telefone', 'Isabelle Cristina', 'coordenadora', 0),
  ('Atendimento ao telefone', 'Ingrid Raiol', 'rodizio', 1),
  ('Atendimento ao telefone', 'Patricia Ribeiro Lacerda', 'rodizio', 2),
  ('Atendimento ao telefone', 'Glayce Kelly Barbosa Mendes da Silva', 'rodizio', 3),
  ('Atendimento ao telefone', 'Sara de Araújo', 'rodizio', 4),
  ('Exames (atendentes)', 'Juliany de Carvalho Camilo Crespo', 'coordenadora', 0),
  ('Exames (atendentes)', 'Darlene Cardoso Marreiro', 'rodizio', 1),
  ('Exames (atendentes)', 'Gabrielle Morais de Oliveira', 'rodizio', 2),
  ('Exames (atendentes)', 'Priscila de Azevedo Oliveira', 'rodizio', 3),
  ('Folga fixa sábado e domingo', 'Alessandra Galter', 'fixo', 1),
  ('Folga fixa sábado e domingo', 'Andrea Camilo', 'fixo', 2),
  ('Folga fixa sábado e domingo', 'Guilherme Pontes Campino', 'fixo', 3),
  ('Folga fixa sábado e domingo', 'Luana Rocha', 'fixo', 4),
  ('Folga fixa sábado e domingo', 'Luciano Campino Pinto', 'fixo', 5),
  ('Folga fixa sábado e domingo', 'Maria Alice dos Santos Ferreira Silva', 'fixo', 6),
  ('Folga fixa sábado e domingo', 'Soraline Juliana', 'fixo', 7),
  ('Folga fixa sábado e domingo', 'Victoria Barreto da Silva Cavalcanti', 'fixo', 8)
) as v(setor, nome, papel, ordem)
join public.escala_setores s on s.nome = v.setor
join public.profissionais p on p.nome = v.nome and p.ativo;
