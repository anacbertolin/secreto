-- 0433 — agenda do paciente com o dia da semana em português (usa interno.extrator_quando).
create or replace function interno.robo_agenda_paciente(p_conversa uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'quando', interno.extrator_quando(a.inicio),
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
