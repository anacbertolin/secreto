-- 0371 — Manual da Central v5 (RASCUNHO): seção 3B com as ideias de 04/12 da aba Site e Google Ads
-- (adiamento com data, convênio que não cobre o médico, convênio sem foto, segunda opinião). Fica para o Dr. Gelson aprovar.
insert into public.bot_manual (setor, versao, texto, observacao)
select 'clinica', 5,
  replace(replace(replace(v4.texto, '— versão 4 (APROVADA pelo Dr. Gelson em 04/12/2026)', '— versão 5 (RASCUNHO, 04/12/2026)'),
    'este arquivo é a cópia da v4.', 'este arquivo é a cópia da v5.'),
    '## 4. Situações e respostas', $s$## 3B. Situações que fazem perder paciente (ideias de 04/12/2026, aba Site e Google Ads)
- **"Vou deixar para depois" com motivo concreto** (férias, viagem, receber o salário, alguém para acompanhar): respeitar e
  perguntar a data: "Claro! Mais ou menos quando fica bom? Posso te chamar no dia X para a gente marcar?". Anotar a data na
  conversa para retomar nesse dia. Sem insistir.
- **Convênio que não cobre o médico certo:** dizer logo, numa frase acolhedora, a alternativa (consulta particular com esse
  médico, valor e dia), em vez de mandar a lista inteira de convênios. Exemplo conhecido: o oftalmopediatra (Dr. Renato) não
  atende Hapvida nem Unimed → particular R$ 500, às quartas. (Tabela completa médico × convênios: a completar com o Dr. Gelson.)
- **Conferir convênio sem foto:** se a pessoa não puder mandar a foto da carteirinha (está na rua, sem a carteirinha), aceitar
  os **4 primeiros números da carteirinha + a abrangência/rede** escrita no cartão ou no aplicativo.
- **Segunda opinião** (já tem diagnóstico ou indicação de cirurgia de outra clínica, inclusive bebê com catarata congênita):
  acolher ("faz muito sentido querer uma segunda opinião"), pedir que traga os laudos e exames anteriores para o médico ver na
  consulta, e oferecer 2 horários. Quem procura segunda opinião já decidiu tratar: não deixar a conversa morrer.

$s$ || '## 4. Situações e respostas'),
  'v5 (rascunho): seção 3B — adiamento com data, convênio x médico, convênio sem foto, segunda opinião (ideias da aba Site e Google Ads, 04/12)'
from public.bot_manual v4
where v4.setor = 'clinica' and v4.versao = 4
  and not exists (select 1 from public.bot_manual where setor = 'clinica' and versao = 5);
