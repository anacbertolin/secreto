-- =====================================================================
-- 0314 — CRM: resultado de cada atendimento do WhatsApp (conversões)
-- =====================================================================
-- Pedido da dona (03/12/2026, aba CRM): saber o que cada conversa virou (marcou consulta/exame/cirurgia, não marcou e por
-- quê, só dúvida, já era paciente), quem atendeu e de onde a pessoa veio — SEM a atendente digitar nada e SEM mexer na
-- agenda (as meninas ainda marcam na Micrologos).
--  * A IA do assistente (tarefa agendada de hora em hora, plano do Claude) já lê cada conversa; agora ela também devolve
--    o "desfecho". O gravar guarda o desfecho na análise e anota quem atendeu (última pessoa da equipe que respondeu).
--  * Origem: a Central (setor 'clinica') recebe os anúncios do Google Ads (dona, 03/12) → padrão "Google Ads" quando a
--    conversa não diz outra coisa. Se a pessoa disser "vim pelo site", "fulano indicou" etc., a IA corrige.
--    origem_auto = true marca o que foi preenchido assim (o código do anúncio, quando existir, grava com false e vence).
--  * Relatório public.crm_conversoes(de, ate): uma linha por conversa no período, com o melhor resultado
--    (marcou > não marcou > só dúvida > remarcou > já paciente > em andamento > outro). Só administração e sócios.
--  * Conversas analisadas antes desta migração recebem um resultado ESTIMADO pelo que a IA já tinha anotado
--    (desfecho_estimado = true).
-- =====================================================================

alter table public.whatsapp_analises
  add column if not exists desfecho text check (desfecho in ('marcou','remarcou','nao_marcou','so_duvida','ja_paciente','em_andamento','outro')),
  add column if not exists desfecho_tipo text check (desfecho_tipo in ('consulta','retorno','exame','procedimento','cirurgia')),
  add column if not exists desfecho_data date,
  add column if not exists desfecho_profissional_id uuid references public.profissionais(id) on delete set null,
  add column if not exists desfecho_motivo text check (desfecho_motivo in ('preco','convenio_nao_atendido','sem_horario','vai_pensar',
                                                                             'parou_de_responder','clinica_nao_respondeu','nao_fazemos','outro')),
  add column if not exists desfecho_detalhe text,
  add column if not exists desfecho_evidencia text,
  add column if not exists desfecho_estimado boolean not null default false,
  add column if not exists origem_detectada text,
  add column if not exists atendente_id uuid references public.profissionais(id) on delete set null;
comment on column public.whatsapp_analises.desfecho is 'Como terminou o atendimento (CRM, 0314). Preenchido pela IA do assistente.';
comment on column public.whatsapp_analises.atendente_id is 'Última pessoa da equipe que respondeu no trecho analisado (crédito da conversão).';
create index if not exists whatsapp_analises_ate_idx on public.whatsapp_analises (ate);
create index if not exists whatsapp_analises_atendente_idx on public.whatsapp_analises (atendente_id);
create index if not exists whatsapp_analises_desf_prof_idx on public.whatsapp_analises (desfecho_profissional_id);

alter table public.whatsapp_conversas add column if not exists origem_auto boolean not null default false;
comment on column public.whatsapp_conversas.origem_auto is
  'true = origem preenchida pelo sistema/IA (padrão Google Ads na Central); a IA pode corrigir. false = veio do anúncio ou de uma pessoa.';

-- ---------- Guardar o desfecho que a IA devolveu ----------
create or replace function interno.crm_gravar_desfecho(p_analise uuid, p_cv public.whatsapp_conversas,
                                                       p_desde timestamptz, p_ate timestamptz, p_resultado jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  d jsonb := p_resultado->'desfecho';
  v_atendente uuid;
  v_origem text;
begin
  select m.enviado_por into v_atendente from public.whatsapp_mensagens m
   where m.conversa_id = p_cv.id and m.quando > p_desde and m.quando <= p_ate and m.enviado_por is not null
   order by m.quando desc limit 1;

  if jsonb_typeof(d) = 'object' then
    update public.whatsapp_analises set
      desfecho = case when d->>'resultado' in ('marcou','remarcou','nao_marcou','so_duvida','ja_paciente','em_andamento','outro')
                      then d->>'resultado' end,
      desfecho_tipo = case when d->>'resultado' in ('marcou','remarcou') and d->>'tipo' in ('consulta','retorno','exame','procedimento','cirurgia')
                           then d->>'tipo' end,
      desfecho_data = case when d->>'resultado' in ('marcou','remarcou') then interno.data_ou_nula(d->>'data_marcada') end,
      desfecho_profissional_id = (select p.id from public.profissionais p where p.id = interno.uuid_ou_nulo(d->>'profissional_id')),
      desfecho_motivo = case when d->>'resultado' = 'nao_marcou' and d->>'motivo' in ('preco','convenio_nao_atendido','sem_horario','vai_pensar',
                               'parou_de_responder','clinica_nao_respondeu','nao_fazemos','outro') then d->>'motivo' end,
      desfecho_detalhe = left(interno.mascarar(nullif(d->>'motivo_detalhe', '')), 300),
      desfecho_evidencia = left(interno.mascarar(nullif(d->>'evidencia', '')), 300),
      origem_detectada = case when d->>'origem' in ('google_ads','site','instagram','facebook','google_maps','indicacao','paciente_antigo')
                              then d->>'origem' end,
      atendente_id = v_atendente
    where id = p_analise;
    v_origem := case d->>'origem' when 'google_ads' then 'Google Ads' when 'site' then 'Site' when 'instagram' then 'Instagram'
                  when 'facebook' then 'Facebook' when 'google_maps' then 'Google (busca/Maps)' when 'indicacao' then 'Indicação'
                  when 'paciente_antigo' then 'Paciente da clínica' end;
  else
    update public.whatsapp_analises set atendente_id = v_atendente where id = p_analise;
  end if;

  -- Origem da conversa: o que a pessoa disse vence o padrão; nunca passa por cima do anúncio nem de uma pessoa
  if p_cv.origem is null or p_cv.origem_auto then
    if v_origem is null and p_cv.origem is null and p_cv.setor = 'clinica' then v_origem := 'Google Ads'; end if;
    if v_origem is not null and v_origem is distinct from p_cv.origem then
      update public.whatsapp_conversas set origem = v_origem, origem_auto = true
       where id = p_cv.id and (origem is null or origem_auto);
    end if;
  end if;
end $$;
revoke execute on function interno.crm_gravar_desfecho(uuid, public.whatsapp_conversas, timestamptz, timestamptz, jsonb)
  from public, anon, authenticated;

-- ---------- Ajustes nas funções do assistente (troca de trechos sobre a versão em uso) ----------
create or replace function interno.tmp_trocar(p_funcao regprocedure, p_trocas text[][]) returns void
language plpgsql set search_path = '' as $$
declare v_def text := pg_get_functiondef(p_funcao); i int;
begin
  for i in 1 .. array_length(p_trocas, 1) loop
    if position(p_trocas[i][1] in v_def) = 0 then
      raise exception 'Trecho não encontrado em %: %', p_funcao, left(p_trocas[i][1], 80);
    end if;
    v_def := replace(v_def, p_trocas[i][1], p_trocas[i][2]);
  end loop;
  execute v_def;
end $$;

select interno.tmp_trocar('public.whatsapp_extrator_gravar(uuid, timestamptz, jsonb, text)'::regprocedure, array[
  array[$a$  q := p_resultado->'qualidade';$a$,
        $b$  perform interno.crm_gravar_desfecho(v_analise, cv, v_desde, p_ate, p_resultado);
  q := p_resultado->'qualidade';$b$]]);

select interno.tmp_trocar('public.whatsapp_extrator_instrucoes()'::regprocedure, array[
  array[$a$## Formato da resposta$a$,
        $b$## 6. Resultado do atendimento (campo "desfecho")
Diga como TERMINOU o atendimento até agora, olhando o contexto e as mensagens novas juntos. As atendentes ainda marcam em outro sistema (Micrologos), então a agenda recebida pode não mostrar a marcação: conte como "marcou" quando a conversa mostra que ficou combinado e confirmado um dia (com ou sem hora) para consulta, exame, procedimento ou cirurgia (ex.: "agendado para dia 10 às 14h", "está marcado", "confirmado para segunda").
- "resultado":
  - "marcou": ficou marcada consulta, retorno, exame, procedimento ou cirurgia (marcação nova).
  - "remarcou": só mudou o dia de algo que já estava marcado.
  - "nao_marcou": a pessoa queria marcar ou perguntou de valor, convênio ou horário, mas a conversa terminou sem marcação.
  - "so_duvida": só pediu uma informação, sem sinal de querer marcar agora.
  - "ja_paciente": assunto de quem já é paciente e não envolve marcação nova (confirmar presença, receita, documento, resultado, pós-operatório, cancelar).
  - "em_andamento": a conversa ainda está aberta (alguém ficou de responder e faz pouco tempo).
  - "outro": engano, fornecedor, propaganda ou assunto que não é de paciente.
- "tipo": quando "marcou" ou "remarcou": consulta, retorno, exame, procedimento ou cirurgia; senão null.
- "data_marcada": AAAA-MM-DD do que foi marcado, se foi dito; senão null.
- "profissional_id": id do médico da lista, só se ficou claro; senão null.
- "motivo": só quando "nao_marcou": "preco" (achou caro), "convenio_nao_atendido", "sem_horario" (não teve vaga que servisse), "vai_pensar" (vai ver, pensar ou falar depois), "parou_de_responder" (o paciente sumiu há mais de um dia), "clinica_nao_respondeu" (a clínica não respondeu ou demorou e a pessoa desistiu), "nao_fazemos" (a clínica não faz o que foi pedido), "outro". Senão null.
- "motivo_detalhe": frase curta explicando o resultado, sem nomes nem números; ou null.
- "origem": de onde a pessoa conheceu a clínica, SÓ se a conversa disser: "google_ads" (anúncio, "vi no Google"), "site", "instagram", "facebook", "google_maps" (Maps ou avaliações do Google), "indicacao" (alguém ou outro médico indicou), "paciente_antigo" (já se consultou na clínica). Na dúvida, "nao_sei".
- "evidencia": a frase curta da conversa que comprova o resultado.

## Formato da resposta$b$],
  array[$a$"resposta_adequada": true, "precisa_humano": false, "sinal_alerta": false}]}$a$,
        $b$"resposta_adequada": true, "precisa_humano": false, "sinal_alerta": false}]},
  "desfecho": {"resultado": "marcou|remarcou|nao_marcou|so_duvida|ja_paciente|em_andamento|outro",
               "tipo": "consulta|retorno|exame|procedimento|cirurgia ou null", "data_marcada": "AAAA-MM-DD ou null",
               "profissional_id": "id da lista ou null",
               "motivo": "preco|convenio_nao_atendido|sem_horario|vai_pensar|parou_de_responder|clinica_nao_respondeu|nao_fazemos|outro ou null",
               "motivo_detalhe": "texto ou null",
               "origem": "google_ads|site|instagram|facebook|google_maps|indicacao|paciente_antigo|nao_sei", "evidencia": "frase curta"}$b$]]);

drop function interno.tmp_trocar(regprocedure, text[][]);

-- ---------- Conversas já analisadas: resultado estimado pelo que a IA tinha anotado ----------
with ac as (
  select a.id,
         (select e from jsonb_array_elements(case when jsonb_typeof(a.resultado->'agendamentos') = 'array'
                                                  then a.resultado->'agendamentos' else '[]' end) e
           where coalesce((e->>'acordo_fechado')::boolean, false) and e->>'acao' in ('agendar', 'remarcar')
           order by (e->>'acao' = 'agendar') desc limit 1) as e
    from public.whatsapp_analises a
   where a.desfecho is null
)
update public.whatsapp_analises a set
  desfecho = case when ac.e->>'acao' = 'agendar' then 'marcou'
                  when ac.e->>'acao' = 'remarcar' then 'remarcou'
                  when a.intencao_principal in ('confirmar_presenca','receita_documento','pos_operatorio','resultado_exame','remarcar','cancelar')
                    then 'ja_paciente' end,
  desfecho_tipo = case when ac.e->>'tipo' in ('consulta','retorno','exame','procedimento','cirurgia') then ac.e->>'tipo' end,
  desfecho_data = interno.data_ou_nula(left(ac.e->>'data_hora', 10)),
  desfecho_profissional_id = (select p.id from public.profissionais p where p.id = interno.uuid_ou_nulo(ac.e->>'profissional_id')),
  desfecho_estimado = true,
  atendente_id = (select m.enviado_por from public.whatsapp_mensagens m
                   where m.conversa_id = a.conversa_id and m.quando >= a.de and m.quando <= a.ate and m.enviado_por is not null
                   order by m.quando desc limit 1)
from ac where ac.id = a.id;

-- Central sem origem: padrão Google Ads (dona, 03/12/2026)
update public.whatsapp_conversas set origem = 'Google Ads', origem_auto = true
 where setor = 'clinica' and origem is null;

-- ---------- Relatório de conversões ----------
create or replace function public.crm_conversoes(p_de date, p_ate date)
returns table (
  conversa_id uuid, setor text, contato text, paciente_id uuid, origem text, campanha text, cidade text,
  inicio timestamptz, atendente_id uuid, atendente text, desfecho text, tipo text, data_marcada date, medico text,
  motivo text, detalhe text, resumo text, nota numeric, estimado boolean, veio boolean)
language plpgsql stable security definer set search_path to '' as $$
#variable_conflict use_column
declare
  v_ini timestamptz := p_de::timestamp at time zone 'America/Sao_Paulo';
  v_fim timestamptz := (p_ate + 1)::timestamp at time zone 'America/Sao_Paulo';
begin
  if not interno.pode_ver_crm() then raise exception 'Só a administração e os sócios veem o CRM.'; end if;
  if p_de is null or p_ate is null or p_ate < p_de or p_ate - p_de > 400 then raise exception 'Período inválido.'; end if;
  return query
  with an as (
    select a.*,
           row_number() over (partition by a.conversa_id order by
             case a.desfecho when 'marcou' then 1 when 'nao_marcou' then 2 when 'so_duvida' then 3 when 'remarcou' then 4
                             when 'ja_paciente' then 5 when 'em_andamento' then 6 when 'outro' then 7 else 8 end, a.ate desc) as rn,
           min(a.de) over (partition by a.conversa_id) as ini,
           (array_agg(a.atendente_id) filter (where a.atendente_id is not null) over (partition by a.conversa_id order by a.ate desc
              rows between unbounded preceding and unbounded following))[1] as ultimo_atendente
      from public.whatsapp_analises a
     where a.ate >= v_ini and a.ate < v_fim
  )
  select c.id, c.setor,
         coalesce(nullif(trim(c.nome_salvo), ''), (select coalesce(p.nome_social, p.nome) from public.pacientes p where p.id = c.paciente_id),
                  nullif(trim(c.nome_contato), ''), 'Sem nome'),
         c.paciente_id, coalesce(nullif(trim(c.origem), ''), 'Não identificada'), c.campanha, c.cidade,
         an.ini, coalesce(an.atendente_id, an.ultimo_atendente), pr.nome,
         coalesce(an.desfecho, 'sem_classificacao'), an.desfecho_tipo, an.desfecho_data, md.nome,
         an.desfecho_motivo, an.desfecho_detalhe, an.resumo,
         (select round(avg(v.nota_geral), 1) from public.whatsapp_avaliacoes v join public.whatsapp_analises a2 on a2.id = v.analise_id
           where v.conversa_id = c.id and a2.ate >= v_ini and a2.ate < v_fim),
         an.desfecho_estimado,
         case when c.paciente_id is null then null
              else exists (select 1 from public.agendamentos g where g.paciente_id = c.paciente_id
                             and g.status::text in ('chegou', 'em_atendimento', 'atendido') and g.inicio >= an.ini) end
    from an
    join public.whatsapp_conversas c on c.id = an.conversa_id
    left join public.profissionais pr on pr.id = coalesce(an.atendente_id, an.ultimo_atendente)
    left join public.profissionais md on md.id = an.desfecho_profissional_id
   where an.rn = 1
   order by an.ini desc;
end $$;
revoke execute on function public.crm_conversoes(date, date) from public, anon;
grant execute on function public.crm_conversoes(date, date) to authenticated;
