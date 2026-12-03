-- 0348 — "Vigia" de mudanças da clínica para o manual do robô (pedido do Dr. Gelson, 03/12/2026).
-- Em cada conversa de acompanhamento (2x por semana, nesta aba), o Claude chama public.robo_vigia_mudancas(): ela tira uma
-- "foto" do que importa para o robô (preços particulares, convênios e planos ativos, médicos ativos, respostas rápidas do
-- WhatsApp, mensagens fora do horário) e devolve o que mudou desde a foto anterior. Só service_role (tarefa/sessão).
create table interno.robo_vigia_fotos (
  id bigint generated always as identity primary key,
  tirada_em timestamptz not null default now(),
  foto jsonb not null
);
alter table interno.robo_vigia_fotos enable row level security;

create or replace function interno.robo_vigia_foto()
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from (
    -- preços particulares (sem convênio)
    select 'preco|' || pr.descricao || coalesce(' (' || p.tabela_preco || ')', '') k, to_jsonb(p.valor) v
      from public.precos p join public.procedimentos pr on pr.id = p.procedimento_id
     where p.convenio_id is null and p.ativo and pr.ativo
    union all
    select 'convenio|' || c.nome, to_jsonb(true) from public.convenios c where c.ativo
    union all
    select 'plano|' || c.nome || ' / ' || pl.nome, to_jsonb(true)
      from public.convenio_planos pl join public.convenios c on c.id = pl.convenio_id where pl.ativo and c.ativo
    union all
    select 'medico|' || p.nome, to_jsonb(coalesce(p.especialidade, '')) from public.profissionais p
     where p.ativo and p.funcao = 'medico'
    union all
    select 'resposta_rapida|' || r.setor || '/' || r.atalho, to_jsonb(r.texto) from public.whatsapp_respostas_rapidas r
    union all
    select 'fora_do_horario|' || a.setor, to_jsonb(a.texto || case when a.ligado then '' else ' [desligada]' end)
      from public.whatsapp_ausencia a
  ) x
$$;

create or replace function public.robo_vigia_mudancas()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_nova jsonb := interno.robo_vigia_foto();
  v_ant interno.robo_vigia_fotos;
  v_mud jsonb;
begin
  select * into v_ant from interno.robo_vigia_fotos order by id desc limit 1;
  insert into interno.robo_vigia_fotos (foto) values (v_nova);
  delete from interno.robo_vigia_fotos where tirada_em < now() - interval '120 days';
  if v_ant.id is null then
    return jsonb_build_object('primeira_foto', true, 'itens', (select count(*) from jsonb_object_keys(v_nova)));
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('item', k, 'antes', a, 'agora', n) order by k), '[]'::jsonb) into v_mud
    from (select coalesce(o.key, nw.key) k, o.value a, nw.value n
            from jsonb_each(v_ant.foto) o full join jsonb_each(v_nova) nw on nw.key = o.key
           where o.value is distinct from nw.value) d;
  return jsonb_build_object('desde', v_ant.tirada_em, 'mudancas', v_mud);
end $$;
revoke execute on function public.robo_vigia_mudancas() from public, anon, authenticated;
grant execute on function public.robo_vigia_mudancas() to service_role;
