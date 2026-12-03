-- =====================================================================
-- 0314 — Caixa: botão "✏️ Editar" (só o texto do que foi feito e o médico) com histórico (pedido da dona, 03/12/2026)
-- Caso: paciente Manoel lançado como "Consulta + Procedimento (Iridotomia)", mas fez só o procedimento.
-- Regras (o banco confere, não só a tela):
--  * Edita só "o que foi feito" (descricao) e o médico. VALOR e PAGAMENTO não mudam por aqui.
--  * Só com o caixa aberto ou em correção, só quem lança no caixa, motivo obrigatório.
--  * Não vale para lançamentos da Fatura da agenda (conta_id) nem da venda da Orientação (venda_id): corrige na origem.
--  * Paciente dividido entre médicos: o médico se acerta no "➗ Dividir".
--  * Toda edição fica em caixa_edicoes (antes/depois, quem, quando, motivo) e aparece como "✏️ editado" na conferência.
--  * Trava: ninguém muda descricao/médico/nome do paciente por fora (só Editar, Incluir — que só ACRESCENTA com valor maior —,
--    Dividir, e as rotinas da agenda/venda).
-- =====================================================================
create table public.caixa_edicoes (
  id               uuid primary key default gen_random_uuid(),
  atendimento_id   uuid not null references public.caixa_atendimentos(id),
  caixa_id         uuid not null references public.caixas(id),
  descricao_antes  text,
  descricao_depois text,
  medico_antes     uuid references public.profissionais(id),
  medico_depois    uuid references public.profissionais(id),
  motivo           text not null check (length(trim(motivo)) > 2),
  editado_por      uuid references public.profissionais(id),
  editado_em       timestamptz not null default now()
);
create index caixa_edicoes_atendimento_idx on public.caixa_edicoes (atendimento_id);
create index caixa_edicoes_caixa_idx on public.caixa_edicoes (caixa_id);
create index caixa_edicoes_medico_antes_idx on public.caixa_edicoes (medico_antes);
create index caixa_edicoes_medico_depois_idx on public.caixa_edicoes (medico_depois);
create index caixa_edicoes_editado_por_idx on public.caixa_edicoes (editado_por);
alter table public.caixa_edicoes enable row level security;
-- só leitura (quem vê o caixa); gravação só pela função caixa_editar_atendimento
create policy le on public.caixa_edicoes for select to authenticated using (interno.caixa_pode_caixa('ver', caixa_id));
revoke all on public.caixa_edicoes from anon;
revoke insert, update, delete, truncate on public.caixa_edicoes from authenticated;
comment on table public.caixa_edicoes is 'Histórico das edições de texto/médico de lançamentos do caixa (migração 0314, 03/12/2026). Só leitura.';

create or replace function public.caixa_editar_atendimento(p_id uuid, p_descricao text, p_medico uuid, p_motivo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.caixa_atendimentos; v_status text; v_nota boolean;
begin
  select * into a from public.caixa_atendimentos where id = p_id for update;
  if not found then raise exception 'Lançamento não encontrado.'; end if;
  if not interno.caixa_pode_caixa('lancar', a.caixa_id) then raise exception 'Você não pode editar lançamentos deste caixa.'; end if;
  select status into v_status from public.caixas where id = a.caixa_id;
  if v_status not in ('aberto', 'em_correcao') then
    raise exception 'Este caixa já foi fechado: para editar, peça para devolverem o caixa para correção.';
  end if;
  if a.cancelado then raise exception 'Este lançamento está cancelado.'; end if;
  if a.conta_id is not null then raise exception 'Este lançamento veio da Fatura da agenda: corrija pela Conta do paciente.'; end if;
  if a.venda_id is not null then raise exception 'Este lançamento veio da venda da Orientação Cirúrgica: corrija pela tela de vendas.'; end if;
  if coalesce(trim(p_motivo), '') = '' or length(trim(p_motivo)) < 3 then raise exception 'Escreva o motivo da edição.'; end if;
  if coalesce(trim(p_descricao), '') = '' or length(trim(p_descricao)) < 2 then raise exception 'Escreva o que foi feito.'; end if;
  if p_medico is not null and not exists (select 1 from public.profissionais where id = p_medico and ativo) then
    raise exception 'Médico/profissional inválido.';
  end if;
  if a.divisao is not null and p_medico is distinct from a.medico_id then
    raise exception 'Este paciente está dividido entre médicos: acerte os médicos pelo botão “➗ Dividir”.';
  end if;
  if trim(p_descricao) = coalesce(a.descricao, '') and p_medico is not distinct from a.medico_id then
    raise exception 'Nada foi alterado.';
  end if;
  perform set_config('app.caixa_edicao', 'on', true);
  update public.caixa_atendimentos set descricao = trim(p_descricao), medico_id = p_medico where id = p_id;
  perform set_config('app.caixa_edicao', '', true);
  insert into public.caixa_edicoes (atendimento_id, caixa_id, descricao_antes, descricao_depois, medico_antes, medico_depois, motivo, editado_por)
  values (a.id, a.caixa_id, a.descricao, trim(p_descricao), a.medico_id, p_medico, trim(p_motivo), interno.profissional_atual());
  v_nota := exists (select 1 from public.notas_fiscais n where n.origem = 'caixa' and n.origem_id = a.id and n.status in ('processando', 'autorizada'));
  return jsonb_build_object('nota_emitida', v_nota);
end $$;
revoke execute on function public.caixa_editar_atendimento(uuid, text, uuid, text) from public, anon;
grant execute on function public.caixa_editar_atendimento(uuid, text, uuid, text) to authenticated;

-- trava: texto/médico/paciente só mudam pelos caminhos permitidos
create or replace function interno.tg_caixa_atendimento_edicao()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('app.caixa_edicao', true), '') = 'on'
     or coalesce(current_setting('app.venda_caixa', true), '') = 'on'
     or coalesce(current_setting('app.conta_caixa', true), '') = 'on' then
    return new;
  end if;
  if new.paciente_nome is distinct from old.paciente_nome or new.paciente_id is distinct from old.paciente_id then
    raise exception 'O paciente de um lançamento não pode ser trocado. Cancele e lance de novo.';
  end if;
  if new.descricao is distinct from old.descricao then
    -- "➕ Incluir": só acrescenta ao texto e aumenta o valor
    if not (new.valor > old.valor and (old.descricao is null or left(new.descricao, length(old.descricao) + 3) = old.descricao || ' + ')) then
      raise exception 'Para mudar o que foi feito, use o botão “✏️ Editar” (fica registrado).';
    end if;
  end if;
  if new.medico_id is distinct from old.medico_id and new.divisao is not distinct from old.divisao then
    raise exception 'Para trocar o médico, use o botão “✏️ Editar” (fica registrado).';
  end if;
  return new;
end $$;
revoke execute on function interno.tg_caixa_atendimento_edicao() from public, anon, authenticated;
create trigger edicao before update on public.caixa_atendimentos for each row execute function interno.tg_caixa_atendimento_edicao();
