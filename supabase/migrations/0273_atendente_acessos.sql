-- 0273 — Acessos da função "atendente" (ver 0272).
-- Leitura: tudo o que a enfermagem lê da parte clínica e da agenda (prontuário, exames, arquivos, cadastros),
--   menos WhatsApp, telefone, notas fiscais, estoque e configurações.
-- Escrita: só agenda (agendar, encaixar, observação do dia), cadastro do paciente e o registro de "quem abriu o prontuário".
do $$
declare r record; v_q text; v_w text; v_sql text;
  rep constant text := '''enfermagem''::funcao_profissional';
  novo constant text := '''enfermagem''::funcao_profissional, ''atendente''::funcao_profissional';
begin
  for r in
    select schemaname, tablename, policyname, cmd, qual, with_check from pg_policies
    where schemaname in ('public', 'storage')
      and (coalesce(qual, '') || coalesce(with_check, '')) like '%' || rep || '%'
      and (coalesce(qual, '') || coalesce(with_check, '')) not like '%''atendente''%'
      and (
        (cmd = 'SELECT' and tablename not in ('whatsapp_conversas', 'whatsapp_ausencia', 'whatsapp_modelos', 'whatsapp_respostas_rapidas',
           'ligacoes', 'telefonia_config', 'telefonia_ramais', 'central_status', 'notas_entrada', 'notas_recebidas', 'memed_config',
           'ia_prontuario_config', 'busca_ativa_contatos', 'estoque_itens', 'estoque_lotes', 'estoque_movimentos', 'ia_resumos', 'ia_resumos_pedidos'))
        or (tablename in ('agendamentos', 'agenda_obs_dia', 'pacientes') and cmd in ('INSERT', 'UPDATE', 'DELETE'))
        or (tablename = 'log_auditoria' and policyname = 'equipe_registra_leitura')
      )
  loop
    v_sql := format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    if r.qual is not null then v_sql := v_sql || ' using (' || replace(r.qual, rep, novo) || ')'; end if;
    if r.with_check is not null then v_sql := v_sql || ' with check (' || replace(r.with_check, rep, novo) || ')'; end if;
    execute v_sql;
  end loop;
end $$;

-- Excluir agendamento: toda a equipe (0084) — inclui atendente
do $$
declare v text;
begin
  select pg_get_functiondef('public.agendamento_excluir'::regproc) into v;
  if v not like '%''atendente''%' then
    v := replace(v, '''enfermagem''', '''enfermagem'', ''atendente''');
    execute v;
  end if;
end $$;
