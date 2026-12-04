-- 0373 — Manual da Central v5 APROVADO pelo Dr. Gelson (04/12/2026), com: Unimed só Dr. Gelson e Dra. Gisele.
update public.bot_manual set texto = replace(replace(texto,
  '(Tabela completa médico × convênios: a completar com o Dr. Gelson.)',
  '**Unimed: só o Dr. Gelson e a Dra. Gisele atendem** (Dr. Gelson, 04/12/2026) — para Unimed, oferecer direto um deles. Os outros
  casos de médico × convênio o robô aprende pelas conversas da equipe e confirma com o Dr. Gelson.'),
  '— versão 5 (RASCUNHO, 04/12/2026)', '— versão 5 (APROVADA pelo Dr. Gelson em 04/12/2026)')
 where setor = 'clinica' and versao = 5;
update public.bot_manual set situacao = 'arquivado' where setor = 'clinica' and versao <> 5 and situacao in ('aprovado', 'rascunho');
update public.bot_manual
   set situacao = 'aprovado', aprovado_em = now(),
       aprovado_por = (select id from public.profissionais where nome ilike 'Gelson%' and funcao = 'medico' and ativo limit 1)
 where setor = 'clinica' and versao = 5;
