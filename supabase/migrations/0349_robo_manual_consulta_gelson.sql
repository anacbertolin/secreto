-- 0349 — Manual da Central (v3, aprovado): consulta do Dr. Gelson e outras da tabela de preços (Dr. Gelson, 03/12/2026).
update public.bot_manual set texto = replace(replace(texto,
'- Consulta de **retina** com o Dr. Gelson: R$ 600, já com OCT de mácula, mapeamento de retina e ultrassom, se precisar.',
'- Consulta de **retina** com o Dr. Gelson: R$ 600, já com OCT de mácula, mapeamento de retina e ultrassom, se precisar.
- Consulta **geral / para óculos com o Dr. Gelson**: R$ 350 (ele é o médico mais procurado e hoje quase não faz consulta para
  óculos; atende principalmente retina). Para óculos ou rotina, ofereça primeiro os outros médicos (R$ 280 / R$ 250); o Dr. Gelson
  só se a pessoa pedir por ele.
- **Exceção — avaliação de catarata com o Dr. Gelson:** se a pessoa ainda não operou e quer avaliar a cirurgia de catarata, a consulta
  com ele sai pelo valor da consulta geral: R$ 280 no cartão ou R$ 250 no PIX/dinheiro. Só nesse caso.'),
'- Consulta de **córnea ou glaucoma** com o Dr. Max: R$ 500.',
'- Consulta de **córnea** com o Dr. Pedro: R$ 600 (tabela de preços do sistema).
- Consulta de **córnea ou glaucoma** com o Dr. Max: R$ 500.')
where setor = 'clinica' and versao = 3 and position('Exceção — avaliação de catarata' in texto) = 0;
update public.bot_manual set texto = replace(texto,
'- Oftalmopediatria: R$ 500, às quartas (três primeiras do mês).',
'- Oftalmopediatria e estrabismo (Dr. Renato): R$ 500, às quartas (três primeiras do mês).')
where setor = 'clinica' and versao = 3;
