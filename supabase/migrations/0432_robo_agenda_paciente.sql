-- 0432 — "Olhos" do robô: a agenda do próprio paciente (pedido do Dr. Gelson, 05/12/2026).
-- Para cada caso do robô sombra, junta o que está marcado na agenda do sistema para o paciente ligado à conversa
-- (consultas, exames, injeções/procedimentos da Orientação), dos últimos 60 dias aos próximos 120. Só leitura.
-- Consultas marcadas no Micrologos depois da última cópia ainda não aparecem (cópia noturna a partir de 07/12).
create or replace function interno.robo_agenda_paciente(p_conversa uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'quando', to_char(a.inicio at time zone 'America/Sao_Paulo', 'Dy DD/MM/YYYY HH24:MI'),
           'agenda', p.nome, 'tipo', a.tipo::text, 'situacao', a.status::text,
           'obs', left(regexp_replace(coalesce(a.observacoes, ''), '\s+', ' ', 'g'), 120))
         order by a.inicio), '[]'::jsonb)
    from public.whatsapp_conversas c
    join public.agendamentos a on a.paciente_id = c.paciente_id
    left join public.profissionais p on p.id = a.profissional_id
   where c.id = p_conversa and c.paciente_id is not null
     and a.inicio between now() - interval '60 days' and now() + interval '120 days'
$$;
revoke execute on function interno.robo_agenda_paciente(uuid) from public, anon;

-- robo_sombra_preparar passa a mandar a agenda junto de cada caso (o texto da 0340 continua em _v1)
alter function public.robo_sombra_preparar(int, int) rename to robo_sombra_preparar_v1;
revoke execute on function public.robo_sombra_preparar_v1(int, int) from public, anon, authenticated;
create or replace function public.robo_sombra_preparar(p_escrever int default 8, p_avaliar int default 8)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb := public.robo_sombra_preparar_v1(p_escrever, p_avaliar);
begin
  if not coalesce((r->>'ligado')::boolean, false) then return r; end if;
  r := jsonb_set(r, '{casos}', coalesce((
    select jsonb_agg(c || jsonb_build_object('agenda_do_paciente',
             (select interno.robo_agenda_paciente(m.conversa_id) from public.whatsapp_mensagens m
               where m.id = (c->>'mensagem_id')::uuid)))
      from jsonb_array_elements(r->'casos') c), '[]'::jsonb));
  r := jsonb_set(r, '{avaliar}', coalesce((
    select jsonb_agg(c || jsonb_build_object('agenda_do_paciente',
             (select interno.robo_agenda_paciente(s.conversa_id) from public.bot_sombra s where s.id = (c->>'id')::uuid)))
      from jsonb_array_elements(r->'avaliar') c), '[]'::jsonb));
  return r;
end $$;
revoke execute on function public.robo_sombra_preparar(int, int) from public, anon, authenticated;
grant execute on function public.robo_sombra_preparar(int, int) to service_role;

-- instruções: usar a agenda
create or replace function public.robo_sombra_instrucoes()
returns text language sql immutable set search_path = '' as $f$
  select replace(replace(public.robo_sombra_instrucoes_v1(), 'Erros possíveis (use só estes códigos):', $j$ANTES DE MARCAR "inventou" ou "informacao_errada": releia TODO o contexto (inclusive mensagens de dias anteriores). Se a informação está
na conversa, NÃO é invenção. Se o robô errou porque não tinha como ver algo ao vivo (agenda, data já remarcada, situação da guia ou
autorização do convênio), NÃO é "informacao_errada": não use erro grave, desconte pouco e deixe claro no comentário "faltou ver ao vivo
(agenda/autorização)". (Correção pedida pelo Dr. Gelson na conferência de 04/12.)
Erros possíveis (use só estes códigos):$j$),
  'ETAPA B — AVALIAR', $k$AGENDA DO PACIENTE (desde 05/12): cada caso traz "agenda_do_paciente" (o que está marcado no sistema para esse paciente:
data, agenda/médico, tipo, situação). USE-A: se a injeção, cirurgia ou consulta já está marcada, diga a data certa em vez de
"aguardando data". Lista vazia = paciente não ligado ou nada marcado no sistema (consultas da Central podem estar só no
Micrologos até a cópia noturna); aí não invente data.

ETAPA B — AVALIAR$k$)
$f$;
revoke execute on function public.robo_sombra_instrucoes() from public, anon, authenticated;
grant execute on function public.robo_sombra_instrucoes() to service_role;
