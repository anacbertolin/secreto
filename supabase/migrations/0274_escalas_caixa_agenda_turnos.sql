-- 0274 · Escalas extras (pedido da dona, 04/12/2026), além da escala de folgas 5x2:
--   Recepção principal (monta Luana): CAIXA (1 pessoa por dia, sábado incluso) e AGENDA DOS MÉDICOS (1 funcionária por médico por dia).
--   Atendimento ao telefone (monta Isabelle): TURNOS (8h–17h / 9h–18h, mín. 2 às 9h) e CONFERÊNCIA DO CAIXA (1 por dia, sábado incluso).
-- Coordenadoras entram nos rodízios. Aprovação: administração ou Luciano. Não entram no ponto.

alter table public.escalas add column if not exists tipo text not null default 'folgas'
  check (tipo in ('folgas', 'caixa', 'agenda', 'turnos', 'conferencia'));
alter table public.escalas drop constraint if exists escalas_setor_id_mes_key;
alter table public.escalas add constraint escalas_setor_mes_tipo unique (setor_id, mes, tipo);

-- quais escalas extras cada setor tem
create table public.escala_setor_tipos (
  id        uuid primary key default gen_random_uuid(),
  setor_id  uuid not null references public.escala_setores(id) on delete cascade,
  tipo      text not null check (tipo in ('caixa', 'agenda', 'turnos', 'conferencia')),
  ordem     int not null default 0,
  unique (setor_id, tipo)
);
alter table public.escala_setor_tipos enable row level security;
create policy le on public.escala_setor_tipos for select to authenticated using (true);
create policy gestor_inclui on public.escala_setor_tipos for insert to authenticated with check ((select interno.escala_gestor()));
create policy gestor_altera on public.escala_setor_tipos for update to authenticated using ((select interno.escala_gestor())) with check ((select interno.escala_gestor()));
create policy gestor_apaga on public.escala_setor_tipos for delete to authenticated using ((select interno.escala_gestor()));
insert into public.escala_setor_tipos (setor_id, tipo, ordem)
select s.id, v.tipo, v.ordem from (values
  ('Recepção principal', 'caixa', 1), ('Recepção principal', 'agenda', 2),
  ('Atendimento ao telefone', 'turnos', 1), ('Atendimento ao telefone', 'conferencia', 2)
) v(setor, tipo, ordem) join public.escala_setores s on s.nome = v.setor;

-- tarefas do dia: caixa, conferência, turno das 9h (turno2) e agenda (com o médico)
create table public.escala_tarefas (
  id               uuid primary key default gen_random_uuid(),
  escala_id        uuid not null references public.escalas(id) on delete cascade,
  data             date not null,
  tarefa           text not null check (tarefa in ('caixa', 'conferencia', 'agenda', 'turno2')),
  profissional_id  uuid not null references public.profissionais(id),
  medico_id        uuid references public.profissionais(id),
  check ((tarefa = 'agenda') = (medico_id is not null))
);
create index escala_tarefas_escala on public.escala_tarefas(escala_id, data);
create index escala_tarefas_prof on public.escala_tarefas(profissional_id, data);
create index escala_tarefas_medico on public.escala_tarefas(medico_id);
alter table public.escala_tarefas enable row level security;
create policy le on public.escala_tarefas for select to authenticated using (
  (select interno.escala_gestor())
  or exists (select 1 from public.escalas e where e.id = escala_tarefas.escala_id and interno.escala_coordena(e.setor_id))
  or (profissional_id = (select interno.profissional_atual())
      and exists (select 1 from public.escalas e where e.id = escala_tarefas.escala_id and e.status = 'aprovada')));
create trigger auditoria after insert or update or delete on public.escala_tarefas for each row execute function interno.tg_auditoria();
create trigger auditoria after insert or update or delete on public.escala_setor_tipos for each row execute function interno.tg_auditoria();

-- escala de folgas: agora filtra pelo tipo
create or replace function public.escala_salvar(p_setor uuid, p_mes date, p_dias jsonb, p_avisos jsonb default '[]')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid; v_status text; v_eu uuid := interno.profissional_atual(); v_gestor boolean := interno.escala_gestor();
  v_mes date := date_trunc('month', p_mes)::date;
begin
  if not (v_gestor or interno.escala_coordena(p_setor)) then
    raise exception 'Só a coordenadora do setor ou quem aprova a escala pode montar esta escala.';
  end if;
  select id, status into v_id, v_status from public.escalas where setor_id = p_setor and mes = v_mes and tipo = 'folgas' for update;
  if v_status = 'aprovada' then raise exception 'Esta escala já foi aprovada. Peça para reabrir antes de mudar.'; end if;
  if v_status = 'enviada' and not v_gestor then raise exception 'Esta escala está aguardando aprovação. Peça para devolver antes de mudar.'; end if;
  if exists (select 1 from jsonb_array_elements(p_dias) d
             where not exists (select 1 from public.escala_membros m where m.setor_id = p_setor and m.profissional_id = (d->>'profissional_id')::uuid)
                or date_trunc('month', (d->>'data')::date)::date <> v_mes) then
    raise exception 'A escala tem pessoa fora do setor ou dia fora do mês.';
  end if;
  if v_id is null then
    insert into public.escalas (setor_id, mes, tipo, avisos, montado_por) values (p_setor, v_mes, 'folgas', coalesce(p_avisos, '[]'), v_eu) returning id into v_id;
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

-- escalas extras: salva o rascunho (substitui as tarefas do mês)
create or replace function public.escala_tarefas_salvar(p_setor uuid, p_mes date, p_tipo text, p_tarefas jsonb, p_avisos jsonb default '[]')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid; v_status text; v_eu uuid := interno.profissional_atual(); v_gestor boolean := interno.escala_gestor();
  v_mes date := date_trunc('month', p_mes)::date;
begin
  if not (v_gestor or interno.escala_coordena(p_setor)) then
    raise exception 'Só a coordenadora do setor ou quem aprova a escala pode montar esta escala.';
  end if;
  if not exists (select 1 from public.escala_setor_tipos t where t.setor_id = p_setor and t.tipo = p_tipo) then
    raise exception 'Este setor não tem essa escala.';
  end if;
  select id, status into v_id, v_status from public.escalas where setor_id = p_setor and mes = v_mes and tipo = p_tipo for update;
  if v_status = 'aprovada' then raise exception 'Esta escala já foi aprovada. Peça para reabrir antes de mudar.'; end if;
  if v_status = 'enviada' and not v_gestor then raise exception 'Esta escala está aguardando aprovação. Peça para devolver antes de mudar.'; end if;
  if exists (select 1 from jsonb_array_elements(p_tarefas) d
             where not exists (select 1 from public.escala_membros m where m.setor_id = p_setor and m.profissional_id = (d->>'profissional_id')::uuid)
                or date_trunc('month', (d->>'data')::date)::date <> v_mes
                or (d->>'tarefa') not in ('caixa', 'conferencia', 'agenda', 'turno2')
                or ((d->>'tarefa') = 'agenda' and not exists (select 1 from public.profissionais p where p.id = (d->>'medico_id')::uuid and p.funcao = 'medico'))) then
    raise exception 'A escala tem pessoa fora do setor, dia fora do mês ou médico inválido.';
  end if;
  if v_id is null then
    insert into public.escalas (setor_id, mes, tipo, avisos, montado_por) values (p_setor, v_mes, p_tipo, coalesce(p_avisos, '[]'), v_eu) returning id into v_id;
  else
    update public.escalas set avisos = coalesce(p_avisos, '[]'), montado_por = v_eu, atualizado_em = now(), status = 'rascunho' where id = v_id;
    delete from public.escala_tarefas where escala_id = v_id;
  end if;
  insert into public.escala_tarefas (escala_id, data, tarefa, profissional_id, medico_id)
  select v_id, (d->>'data')::date, d->>'tarefa', (d->>'profissional_id')::uuid, nullif(d->>'medico_id', '')::uuid
  from jsonb_array_elements(p_tarefas) d;
  return v_id;
end $$;

-- médicos que atendem em cada dia (pela agenda), para a escala da agenda. Só quem monta/aprova escala.
create or replace function public.escala_medicos_dia(p_de date, p_ate date)
returns table (data date, medico_id uuid) language plpgsql stable security definer set search_path = '' as $$
begin
  if not (interno.escala_gestor() or exists (select 1 from public.escala_membros m where m.papel = 'coordenadora' and m.profissional_id = interno.profissional_atual())) then
    raise exception 'Sem permissão.';
  end if;
  return query
  select distinct (a.inicio at time zone 'America/Sao_Paulo')::date, a.profissional_id
  from public.agendamentos a join public.profissionais p on p.id = a.profissional_id
  where p.funcao = 'medico' and not coalesce(p.agenda_recurso, false)
    and a.status not in ('cancelado')
    and a.inicio >= (p_de::timestamp at time zone 'America/Sao_Paulo') and a.inicio < ((p_ate + 1)::timestamp at time zone 'America/Sao_Paulo');
end $$;

revoke execute on function public.escala_tarefas_salvar(uuid, date, text, jsonb, jsonb), public.escala_medicos_dia(date, date) from public, anon;
grant execute on function public.escala_tarefas_salvar(uuid, date, text, jsonb, jsonb), public.escala_medicos_dia(date, date) to authenticated;
