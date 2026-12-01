-- 0274 — Duas marcações na tela Equipe (pedido da dona, 01/12/2026).
-- 1) atende_central: quem fala com pacientes por telefone/WhatsApp (atendimento e orientação). Sem a marcação, a pessoa
--    usa só a conversa interna. Começa ligada para todos; desligada para Claudia, Luana, Maria Alice, Mayara, Tiago e Viviane.
-- 2) exclui_faturamento: só quem tem (e a administração) cancela uma conta/guia já lançada ou desfaz o faturamento
--    particular. Dona: "só Soraline, Luciano e eu". Cancelamentos automáticos (guia que ficou vazia, agendamento cancelado
--    ou falta com a guia ainda aberta) continuam valendo para todos.
alter table public.profissionais add column if not exists atende_central boolean not null default true;
alter table public.profissionais add column if not exists exclui_faturamento boolean not null default false;
comment on column public.profissionais.atende_central is 'Fala com pacientes por telefone/WhatsApp na Central (0274). Sem isso: só conversa interna.';
comment on column public.profissionais.exclui_faturamento is 'Pode cancelar conta/guia e desfazer faturamento particular (0274). Administração sempre pode.';

update public.profissionais set atende_central = false
where usuario in ('claudia.caldeira', 'luana.silva', 'maria.silva', 'mayara.silverio', 'tiago.silva', 'viviane.estrela');
update public.profissionais set exclui_faturamento = true
where usuario = 'soraline.juliana' or (nome ilike 'Luciano Campino%' and funcao = 'faturamento');

create or replace function interno.pode_excluir_faturamento()
returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce((select p.exclui_faturamento or (p.funcao = 'admin' and interno.mfa_ok())
                   from public.profissionais p where p.email = interno.email_atual() and p.ativo), false)
$$;
revoke execute on function interno.pode_excluir_faturamento() from public, anon;
grant execute on function interno.pode_excluir_faturamento() to authenticated;

create or replace function interno.tg_conta_excluir()
returns trigger language plpgsql security definer set search_path to '' as $$
declare v_ag text;
begin
  if coalesce(current_setting('app.migracao', true), '') = 'on' or auth.uid() is null then return new; end if;
  if new.status::text = 'cancelada' and old.status::text <> 'cancelada' then
    -- automáticos: guia vazia; agendamento cancelado/falta com a guia ainda aberta
    if not exists (select 1 from public.conta_itens i where i.conta_id = new.id) then return new; end if;
    select a.status::text into v_ag from public.agendamentos a where a.id = new.agendamento_id;
    if old.status::text = 'aberta' and v_ag in ('cancelado', 'faltou') then return new; end if;
    if not interno.pode_excluir_faturamento() then
      raise exception 'Só Soraline, Luciano e a administração excluem um faturamento. Peça a autorização a uma delas.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists excluir_faturamento on public.contas;
create trigger excluir_faturamento before update of status on public.contas
  for each row execute function interno.tg_conta_excluir();

-- Desfazer o faturamento particular (tira do caixa) também é excluir
do $$
declare v text;
begin
  select pg_get_functiondef('public.conta_particular_desfazer(uuid, text)'::regprocedure) into v;
  if v not like '%pode_excluir_faturamento%' then
    v := replace(v, 'if coalesce(trim(p_motivo), '''') = ''''',
      'if not interno.pode_excluir_faturamento() then
    raise exception ''Só Soraline, Luciano e a administração desfazem um faturamento. Peça a autorização a uma delas.'';
  end if;
  if coalesce(trim(p_motivo), '''') = ''''');
    execute v;
  end if;
end $$;
