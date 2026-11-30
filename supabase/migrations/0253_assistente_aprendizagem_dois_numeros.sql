-- =====================================================================
-- 0253 — Assistente do WhatsApp em "modo aprendizagem", nos DOIS números
-- =====================================================================
-- Pedido da dona (30/11/2026, via aba Dúvidas): ligar a IA para LER e APRENDER com as conversas da Orientação
-- Cirúrgica e da Central (clínica), para no futuro um robô responder "quase igual ao humano".
--  * Fase 1 = só aprendizagem: a IA lê em segundo plano. NÃO marca agenda, NÃO cria paciente, NÃO responde e NÃO
--    aparece na tela das atendentes. (modo_aprendizagem = true faz o gravar ignorar os pedidos de agendamento;
--    agendar_automatico e criar_paciente_automatico também ficam desligados.)
--  * A base do robô (bot_conhecimento) passa a ser separada por número (setor), guarda as respostas REAIS da equipe
--    (até 10, como foram escritas, com dados pessoais mascarados) para aprender o jeito de responder, e marca
--    "alerta" (sinais de alerta pós-operatório: sempre humano, nunca automático).
--  * Médicos passam a ver e aprovar as respostas da Orientação (conteúdo clínico só com aprovação médica).
--    A aprovação é da BASE do futuro robô; não trava nada no atendimento.
-- As funções grandes (preparar, gravar, instruções, pegar) são ajustadas por troca de trechos sobre a versão em uso,
-- conferindo que cada trecho existe.
-- =====================================================================

-- ---------- Configuração ----------
alter table public.whatsapp_extrator_config add column modo_aprendizagem boolean not null default true;
comment on column public.whatsapp_extrator_config.modo_aprendizagem is
  'true = a IA só lê e aprende (não marca agenda nem cria paciente). Fase 1 pedida pela dona em 30/11/2026.';
update public.whatsapp_extrator_config
   set modo_aprendizagem = true, agendar_automatico = false, criar_paciente_automatico = false
 where id = 1;

-- ---------- Base do robô por número ----------
alter table public.bot_conhecimento
  add column setor text not null default 'clinica' check (setor in ('clinica', 'orientacao')),
  add column alerta boolean not null default false,
  add column respostas_equipe text[] not null default '{}';
comment on column public.bot_conhecimento.setor is 'De qual número veio a pergunta: clinica (Central) ou orientacao (Orientação Cirúrgica).';
comment on column public.bot_conhecimento.alerta is 'Sinal de alerta (ex.: pós-operatório com dor forte, piora da visão): o robô NUNCA responde; sempre uma pessoa.';
comment on column public.bot_conhecimento.respostas_equipe is 'Últimas respostas reais da equipe (até 10, mascaradas), para o robô aprender o jeito de responder.';
create index bot_conhecimento_setor_idx on public.bot_conhecimento (setor, vezes desc);
grant update (alerta) on public.bot_conhecimento to authenticated;

-- Médicos veem e aprovam as respostas da Orientação Cirúrgica
create policy medico_le_orientacao on public.bot_conhecimento for select to authenticated
  using (setor = 'orientacao' and (select interno.tem_funcao('medico')));
create policy medico_aprova_orientacao on public.bot_conhecimento for update to authenticated
  using (setor = 'orientacao' and (select interno.tem_funcao('medico')))
  with check (setor = 'orientacao' and (select interno.tem_funcao('medico')));

-- Registrar/somar uma pergunta: agora por número, com respostas reais e alerta
drop function public.bot_conhecimento_registrar(uuid, text, text, text, text, boolean, boolean, timestamptz);
create function public.bot_conhecimento_registrar(
  p_id uuid, p_categoria text, p_pergunta text, p_exemplo text, p_resposta text, p_precisa_humano boolean,
  p_lacuna boolean, p_quando timestamptz, p_setor text default 'clinica', p_alerta boolean default false)
returns uuid language plpgsql set search_path = '' as $$
declare
  v_id uuid;
  v_setor text := case when p_setor = 'orientacao' then 'orientacao' else 'clinica' end;
  v_resp text := nullif(trim(coalesce(p_resposta, '')), '');
begin
  if p_id is not null then
    update public.bot_conhecimento
       set vezes = vezes + 1,
           ultima_vez = greatest(ultima_vez, p_quando),
           lacunas = lacunas + case when p_lacuna then 1 else 0 end,
           alerta = alerta or coalesce(p_alerta, false),
           precisa_humano = precisa_humano or coalesce(p_precisa_humano, false) or coalesce(p_alerta, false),
           resposta_equipe = coalesce(v_resp, resposta_equipe),
           respostas_equipe = (case when v_resp is null or v_resp = any(respostas_equipe) then respostas_equipe
                                    else (array_append(respostas_equipe, v_resp))[greatest(1, cardinality(respostas_equipe) - 8):] end),
           exemplos = (case when p_exemplo is null or p_exemplo = '' or p_exemplo = any(exemplos) then exemplos
                            else (array_append(exemplos, p_exemplo))[greatest(1, cardinality(exemplos) - 8):] end)
     where id = p_id and setor = v_setor
     returning id into v_id;
    if v_id is not null then return v_id; end if;
  end if;
  insert into public.bot_conhecimento (setor, categoria, pergunta, exemplos, resposta_equipe, respostas_equipe,
                                       precisa_humano, alerta, lacunas, ultima_vez)
  values (v_setor, p_categoria, p_pergunta,
          case when coalesce(p_exemplo, '') = '' then '{}' else array[p_exemplo] end,
          v_resp, case when v_resp is null then '{}' else array[v_resp] end,
          coalesce(p_precisa_humano, false) or coalesce(p_alerta, false), coalesce(p_alerta, false),
          case when p_lacuna then 1 else 0 end, p_quando)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.bot_conhecimento_registrar(uuid, text, text, text, text, boolean, boolean, timestamptz, text, boolean)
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

-- Os dois números entram na fila do assistente
select interno.tmp_trocar('public.whatsapp_extrator_pegar(integer, integer, uuid)'::regprocedure,
  array[array[$a$c.setor = 'clinica'$a$, $b$c.setor in ('clinica', 'orientacao')$b$]]);
select interno.tmp_trocar('interno.extrator_tem_trabalho()'::regprocedure,
  array[array[$a$c.setor = 'clinica'$a$, $b$c.setor in ('clinica', 'orientacao')$b$]]);

-- Preparar: diz de qual número é a conversa; perguntas conhecidas com o setor
select interno.tmp_trocar('public.whatsapp_extrator_preparar(integer)'::regprocedure, array[
  array[$a$format('- id %s | %s | %s', id, categoria, pergunta)$a$,
        $b$format('- id %s | %s | %s | %s', id, setor, categoria, pergunta)$b$],
  array[$a$'Agora: ' || interno.extrator_quando(now()) || ' (horário de Brasília).',$a$,
        $b$'Agora: ' || interno.extrator_quando(now()) || ' (horário de Brasília).',
      'Número do WhatsApp (setor): ' || case cv.setor when 'orientacao' then 'orientacao (Orientação Cirúrgica: orçamento, documentos, preparo e pós-operatório de cirurgias)' else 'clinica (Central: marcação de consultas e exames)' end,$b$]]);

-- Gravar: em modo aprendizagem não trata agendamentos; registra setor e alerta na base do robô
select interno.tmp_trocar('public.whatsapp_extrator_gravar(uuid, timestamptz, jsonb, text)'::regprocedure, array[
  array[$a$not coalesce((p->>'resposta_adequada')::boolean, false), p_ate);$a$,
        $b$not coalesce((p->>'resposta_adequada')::boolean, false), p_ate,
      cv.setor, coalesce((p->>'sinal_alerta')::boolean, false));$b$],
  array[$a$for a in select * from jsonb_array_elements(p_resultado->'agendamentos') loop$a$,
        $b$for a in select * from jsonb_array_elements(case when coalesce(cfg.modo_aprendizagem, true) then '[]'::jsonb
                                                    else p_resultado->'agendamentos' end) loop$b$]]);

-- Instruções: os dois números, copiar o jeito da equipe e marcar sinais de alerta
select interno.tmp_trocar('public.whatsapp_extrator_instrucoes()'::regprocedure, array[
  array[$a$## Formato da resposta$a$,
        $b$## 5. Aprender a responder como a equipe (os dois números)
As conversas vêm de dois números do WhatsApp; o setor aparece no começo de cada conversa:
- "clinica": a Central (recepção), que marca consultas e exames.
- "orientacao": a Orientação Cirúrgica, que cuida de orçamento, documentos, exames pré-operatórios, preparo, marcação e pós-operatório de cirurgias.
O objetivo é que, no futuro, um robô responda quase igual às atendentes. Por isso:
- Em "resposta_equipe", copie a resposta da equipe DO JEITO QUE FOI ESCRITA: mesmas palavras, mesmo tom, cumprimentos, emojis e formatação (negrito com *asteriscos*, listas). Se a equipe respondeu em várias mensagens seguidas, junte-as na ordem. Se respondeu por áudio, use a transcrição. Troque apenas dados pessoais por [nome], [número], [data], [valor do paciente].
- Use "conhecimento_id" somente de perguntas conhecidas do MESMO setor desta conversa (a lista mostra o setor de cada uma).
- "sinal_alerta": true quando o paciente relata, principalmente depois de cirurgia ou procedimento, dor forte, piora da visão, olho muito vermelho, secreção, inchaço importante, sangramento, pancada no olho, febre ou qualquer sinal de urgência. Nesses casos também "precisa_humano": true e categoria "sintomas_urgencia" ou "pos_operatorio". Um robô NUNCA deve responder esses casos sozinho.
- Nesta fase você só aprende: não escreva nada para o paciente.

## Formato da resposta$b$],
  array[$a$"resposta_adequada": true, "precisa_humano": false}]}$a$,
        $b$"resposta_adequada": true, "precisa_humano": false, "sinal_alerta": false}]}$b$]]);

drop function interno.tmp_trocar(regprocedure, text[][]);
