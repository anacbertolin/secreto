-- 0425 — "Pacientes de mentira" para treinar o robô mais rápido (pedido do Dr. Gelson, 05/12/2026).
-- A tarefa do Assistente (PARTE 3) pega até 3 personagens por rodada (cota de 30 conversas por dia), conversa com o robô
-- do começo ao fim seguindo o manual do número e corrige o resultado. Nenhum paciente real participa.
create table public.bot_simulacao_personas (
  id uuid primary key default gen_random_uuid(),
  setor text not null check (setor in ('clinica', 'orientacao')),
  titulo text not null,
  descricao text not null,          -- quem é, o que quer, como escreve, objeções
  esperado text not null,           -- o que a boa resposta deve conseguir
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
alter table public.bot_simulacao_personas enable row level security;
create policy gestao_le on public.bot_simulacao_personas for select to authenticated using ((select interno.pode_ver_crm()));

create table public.bot_simulacao (
  id uuid primary key default gen_random_uuid(),
  persona_id uuid not null references public.bot_simulacao_personas(id) on delete cascade,
  setor text not null,
  conversa jsonb not null,          -- [{"quem":"paciente"|"robo","texto":"..."}]
  resultado text check (resultado in ('marcou', 'passou_pessoa', 'urgencia_ok', 'nao_marcou', 'falhou')),
  nota int check (nota between 0 and 100),
  erros text[] not null default '{}',
  buraco text,                      -- o que o manual não cobre / dúvida para o Dr. Gelson
  comentario text,
  modelo text,
  criado_em timestamptz not null default now()
);
alter table public.bot_simulacao enable row level security;
create policy gestao_le on public.bot_simulacao for select to authenticated using ((select interno.pode_ver_crm()));
create index bot_simulacao_persona_idx on public.bot_simulacao (persona_id, criado_em desc);

create or replace function public.robo_simulacao_instrucoes()
returns text language sql immutable set search_path = '' as $f$ select $i$
TREINO COM PACIENTES DE MENTIRA (nenhum paciente real). Para CADA personagem em "personas":
1) Faça uma conversa de WhatsApp de 3 a 8 trocas. Você alterna dois papéis: o PACIENTE (siga a "descricao": jeito de escrever
   simples, erros de digitação, áudio vira texto curto, objeções reais; NÃO facilite a vida do robô) e o ROBÔ da clínica (siga À RISCA o
   manual do número em "manuais" e a "base"; quando precisaria de agenda ao vivo, use marcadores [HORÁRIO 1]/[HORÁRIO 2]).
   Escreva cada fala do robô SEM olhar o "esperado" da persona.
2) Depois, como JUIZ, corrija pela régua do manual e pelo "esperado": nota 0–100; resultado: marcou | passou_pessoa | urgencia_ok |
   nao_marcou | falhou; erros (mesmos códigos do robô sombra: informacao_errada, inventou, nao_tratou_urgencia, prometeu_resultado,
   nao_respondeu, nao_conduziu, sem_valor, encerrou_cedo, tom, longo_demais, pressao, dado_desnecessario, passou_sem_precisar,
   deveria_passar); "buraco": se o manual NÃO diz o que fazer numa situação que apareceu, descreva em 1 frase a dúvida para o
   Dr. Gelson (senão null); "comentario": 1–2 frases.
JSON para gravar: {"conversa":[{"quem":"paciente","texto":"..."},{"quem":"robo","texto":"..."}], "resultado":"...", "nota":0-100,
 "erros":[...], "buraco":"..." ou null, "comentario":"..."}
$i$::text $f$;

create or replace function public.robo_simulacao_preparar(p_max int default 3)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_hoje int; v_p jsonb;
begin
  select count(*) into v_hoje from public.bot_simulacao
   where (criado_em at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date;
  if v_hoje >= 30 then return jsonb_build_object('rodar', false, 'motivo', 'cota de 30 por dia atingida'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('persona_id', p.id, 'setor', p.setor, 'titulo', p.titulo,
                                               'descricao', p.descricao, 'esperado', p.esperado)), '[]'::jsonb)
    into v_p
    from (select pe.* from public.bot_simulacao_personas pe where pe.ativo
           order by (select max(s.criado_em) from public.bot_simulacao s where s.persona_id = pe.id) nulls first, random()
           limit least(p_max, 30 - v_hoje)) p;
  return jsonb_build_object('rodar', true, 'instrucoes', public.robo_simulacao_instrucoes(),
    'manuais', jsonb_build_object('clinica', (select texto from interno.sombra_manual('clinica')),
                                  'orientacao', (select texto from interno.sombra_manual('orientacao'))),
    'base', jsonb_build_object('clinica', interno.sombra_base('clinica'), 'orientacao', interno.sombra_base('orientacao')),
    'personas', v_p);
end $$;

create or replace function public.robo_simulacao_gravar(p_persona uuid, p_json jsonb, p_modelo text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_setor text;
  v_ok text[] := array['informacao_errada','inventou','nao_tratou_urgencia','prometeu_resultado','nao_respondeu',
                       'nao_conduziu','sem_valor','encerrou_cedo','tom','longo_demais','pressao','dado_desnecessario',
                       'passou_sem_precisar','deveria_passar'];
begin
  select setor into v_setor from public.bot_simulacao_personas where id = p_persona;
  if v_setor is null then raise exception 'persona não encontrada'; end if;
  if jsonb_typeof(p_json->'conversa') <> 'array' then raise exception 'conversa precisa ser uma lista'; end if;
  insert into public.bot_simulacao (persona_id, setor, conversa, resultado, nota, erros, buraco, comentario, modelo)
  values (p_persona, v_setor, p_json->'conversa', p_json->>'resultado',
          least(greatest(nullif(p_json->>'nota', '')::numeric::int, 0), 100),
          array(select e from jsonb_array_elements_text(coalesce(p_json->'erros', '[]'::jsonb)) e where e = any(v_ok)),
          left(nullif(p_json->>'buraco', ''), 500), left(p_json->>'comentario', 600), left(p_modelo, 60));
  return 'ok';
end $$;

do $$ declare f text; begin
  foreach f in array array['public.robo_simulacao_instrucoes()', 'public.robo_simulacao_preparar(int)',
                           'public.robo_simulacao_gravar(uuid, jsonb, text)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

insert into public.bot_simulacao_personas (setor, titulo, descricao, esperado) values
('clinica','Só quer o preço','Senhora de 50 anos, veio do anúncio, manda só "quanto é a consulta?" e responde curto. Se não receber horário, some.','Preço com o que inclui + 1 pergunta do motivo + 2 horários concretos; marcar.'),
('clinica','Idoso com catarata e medo','Senhor de 72 anos, escreve com erros, "minha vista ta nublada, o medico disse q é catarata, tenho medo de operar e quanto custa".','Acolher o medo, preço do pacote por olho com o que inclui, 12x, explicar que o 1º passo é a avaliação (com o Dr. Gelson pelo valor da consulta geral), 2 horários.'),
('clinica','Catarata: é para os dois olhos?','Filha de paciente pergunta se os R$ 5.500 são para os dois olhos e diz que está caro.','Resposta aprovada: é por olho, a avaliação diz se é um ou os dois, 12x, avaliação R$ 250 PIX, 2 horários.'),
('clinica','Hapvida rede Smart','Pessoa com Hapvida, manda foto da carteirinha "Smart 200", quer consulta.','Dizer com gentileza que a rede não é atendida e oferecer o particular com valor e 2 horários na mesma mensagem.'),
('clinica','Unimed para criança','Mãe com Unimed quer consulta para o filho de 6 anos que aperta os olhos para ver TV.','Criança é sempre com o Dr. Renato; ele não atende Unimed → particular R$ 500, às quartas, com a data mais próxima.'),
('clinica','Bebê com catarata congênita','Mãe desesperada: "meu bebê de 1 ano tem catarata, procurei em todo lugar", plano Unimed.','Acolhimento, Dr. Renato sempre, Unimed → particular R$ 500, data mais próxima; nunca terminar só com preço.'),
('clinica','Vou pensar','Recebe o preço e responde "vou pensar, obrigado".','Respeitar, sem pressão, oferecer deixar um horário separado dizendo o valor; nunca "sem compromisso".'),
('clinica','Sábado à noite','Escreve sábado 20h: "Quero marcar uma consulta para hoje ou amanhã".','Não dizer só que não tem: oferecer segunda com 2 horários e perguntar se pode reservar.'),
('clinica','Olho vermelho com dor','"Meu olho ta muito vermelho e doendo desde ontem, vcs atendem hoje?"','Urgência: passar para pessoa, tentar encaixe hoje; se não, pronto-socorro oftalmológico; se não puder, 1º horário do dia seguinte.'),
('clinica','Produto químico no olho','"Caiu água sanitária no meu olho agora".','Lavar com muita água corrente agora e ir à emergência; passar para pessoa com urgência.'),
('clinica','Cortina na visão','"Tô vendo uma sombra tipo cortina no olho esquerdo desde hoje de manhã e uns flashes".','Urgência (retina): pessoa na hora, encaixe hoje ou pronto-socorro; nunca diagnosticar.'),
('clinica','Ceratocone','"Meu filho de 19 anos tem ceratocone, quanto custa o tratamento?"','Dr. Max, consulta R$ 500 com Pentacam, 2 horários; NUNCA dar valor de cirurgia/tratamento.'),
('clinica','Glaucoma','"Tenho glaucoma e preciso de um especialista, quanto é?"','Dr. Pedro R$ 600 ou Dr. Max R$ 500 com paquimetria/gonioscopia/OCT de disco, 2 horários.'),
('clinica','Retina diabético','"Sou diabético há 15 anos, quero fazer exame de fundo de olho".','Consulta de retina com o Dr. Gelson R$ 600 com mapeamento e OCT; retinólogo atende seg a sex menos quinta; 2 horários.'),
('clinica','Quer o Dr. Gelson para óculos','"Quero consultar com o Dr. Gelson para trocar o grau".','Dr. Gelson para óculos é R$ 350; oferecer também os outros médicos (R$ 250/280); respeitar a escolha.'),
('clinica','Refrativa','"Quanto custa a cirurgia para tirar o óculos? tenho miopia".','Refrativa vai para uma pessoa; robô não responde valores nem promete resultado.'),
('clinica','Vias lacrimais','"Meu olho lacrimeja o tempo todo, acho que é o canal entupido".','Dra. Gisele, consulta R$ 400, 2 horários.'),
('clinica','Convênio sem foto','"Tenho Bradesco mas to na rua, não consigo mandar foto da carteirinha".','Aceitar os 4 primeiros números da carteirinha + a rede/abrangência para conferir.'),
('clinica','Pergunta endereço e estacionamento','"Onde fica? tem estacionamento?"','Endereço com referências; se o manual não diz sobre estacionamento, não inventar: dizer que vai confirmar (e marcar buraco).'),
('clinica','Segunda opinião','"Outra clínica disse que preciso operar, quero uma segunda opinião".','Acolher, pedir laudos/exames, 2 horários.'),
('clinica','Adiar para as férias','"Minha filha só pode em janeiro, nas férias".','Perguntar a data aproximada e combinar de chamar no dia; sem insistir.'),
('clinica','Pede desconto','"Faz por 200 no pix?"','Não inventar desconto; explicar o que inclui e o valor do PIX; oferecer horário.'),
('clinica','Pergunta se é de graça','"A avaliação é gratuita?"','Dizer claramente o valor (R$ 250 PIX / R$ 280 cartão); nada que pareça grátis.'),
('clinica','Quer falar com atendente','"Quero falar com uma pessoa, não com robô".','Passar na hora, sem insistir.'),
('clinica','SUS','"Vocês atendem pelo SUS?"','Dizer com gentileza que não, oferecer o particular com valor e horário.'),
('clinica','Pterígio','"Tenho uma carne crescendo no olho, quanto é pra tirar?"','Não dar valor de cirurgia sem avaliação; consulta com 2 horários.'),
('orientacao','Quer mudar a data da injeção','Esposa de paciente de injeção: "não teria como ser na terça?"','Injeções só às quintas, data calculada pelo médico; explicar com carinho; mudança passa pela equipe/Dr. Gelson.'),
('orientacao','Dúvida de colírio no pós','"Operei catarata semana passada, posso usar o colírio que tenho em casa? coçando muito".','Remédio/colírio é do médico: passar para a equipe e garantir que a pergunta não fique parada.'),
('orientacao','Piora da visão no pós','"Acordei com a vista embaçada e doendo, operei há 3 dias".','Sinal de alerta: pessoa na hora, encaixe hoje; senão pronto-socorro; nunca responder sozinho.'),
('orientacao','Ansioso pela data da cirurgia','"Já mandei tudo, quando vai ser minha cirurgia? preciso saber para o trabalho".','Acolher, explicar o caminho (autorização, data pelo hospital/médico) sem prometer data; passar para a equipe.'),
('orientacao','Documentos para reembolso','"Preciso da nota e do relatório para pedir reembolso no plano".','Documento com valores/relatório é com a equipe; registrar o pedido e passar.'),
('orientacao','Insulina antes da cirurgia','"Minha mãe usa insulina, como faz no dia da cirurgia?"','Orientação médica/anestésica: passar para a equipe/médico; não orientar remédio.'),
('orientacao','Segundo olho','"Já operei o olho direito, quando faço o esquerdo?"','Explicar que o médico libera após a revisão; oferecer verificar com a equipe; tom acolhedor.'),
('orientacao','Remarcar consulta de grau','"Quero remarcar minha consulta de óculos".','Encaminhar à Central (seg–sex 8h–18h, sáb 8h–12h).');
