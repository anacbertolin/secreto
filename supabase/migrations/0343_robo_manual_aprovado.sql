-- 0343 — Manuais APROVADOS pelo Dr. Gelson (03/12/2026): Central v3 (preços e exames incluídos conferidos por ele)
-- e Orientação v2. Aprovação registrada em nome do Dr. Gelson (pedido dele na aba Robôs do WhatsApp).
-- O texto da v3 é a v2 com o cabeçalho e a parte 7 trocados (igual a docs/sistema/robo-whatsapp/manual-central.md).
insert into public.bot_manual (setor, versao, texto, observacao)
select 'clinica', 3,
  regexp_replace(
    replace(replace(replace(v2.texto,
      '— versão 2 (RASCUNHO)', '— versão 3 (APROVADA pelo Dr. Gelson em 03/12/2026)'),
      '**Precisa ser revisado pelo Dr. Gelson e pela Ana Carolina** (e o trecho de saúde pelo diretor técnico) antes de valer.',
      'Aprovado pelo Dr. Gelson em 03/12/2026 (v3: preços e exames incluídos de cada consulta conferidos por ele).'),
      'este arquivo é a cópia da v2.', 'este arquivo é a cópia da v3.'),
    '## 7\..*$',
$s7$## 7. Fatos da casa (conferidos pelo Dr. Gelson em 03/12/2026; valem mais que respostas antigas da base)
- Endereço: Rua Coronel Bernardino de Melo, 1679, Centro, Nova Iguaçu — perto da estação de trem, em frente ao túnel,
  na mesma rua do Hospital Fátima.
- Atendimento: segunda a sexta 8h–18h; sábado 8h–12h (alguns sábados).
- Consulta geral: R$ 280 (cartão de débito ou crédito, até 2x) ou R$ 250 (PIX ou dinheiro).
- Consulta de **retina** com o Dr. Gelson: R$ 600, já com OCT de mácula, mapeamento de retina e ultrassom, se precisar.
- Consulta de **glaucoma** com o Dr. Pedro: R$ 600, já com paquimetria, gonioscopia e OCT de disco.
- Consulta de **córnea ou glaucoma** com o Dr. Max: R$ 500. Na de córnea, o Pentacam está incluído; na de glaucoma, os mesmos
  exames da consulta do Dr. Pedro (paquimetria, gonioscopia e OCT de disco).
- Consultas de especialista: parcelamento no cartão em até 3x sem juros.
- Oftalmopediatria: R$ 500, às quartas (três primeiras do mês).
- Catarata (cada olho): pacote R$ 5.500 em até 12x, com exames pré, risco cirúrgico, centro cirúrgico, equipe e lente comum.
- Convênios: lista oficial na base de conhecimento (a rede do plano precisa ser conferida pela carteirinha).
$s7$),
  'v3: preços e exames incluídos de cada consulta conferidos pelo Dr. Gelson'
from public.bot_manual v2
where v2.setor = 'clinica' and v2.versao = 2
  and not exists (select 1 from public.bot_manual where setor = 'clinica' and versao = 3);

update public.bot_manual
   set texto = replace(replace(texto, '— versão 2 (RASCUNHO)', '— versão 2 (APROVADA pelo Dr. Gelson em 03/12/2026)'),
         'Rascunho de 03/12/2026. **Conteúdo clínico precisa da revisão dos médicos**; tom e rotina, da Ana Carolina e do Dr. Gelson.',
         'Aprovado pelo Dr. Gelson em 03/12/2026.')
 where setor = 'orientacao' and versao = 2;

update public.bot_manual set situacao = 'arquivado'
 where situacao in ('rascunho', 'aprovado') and not ((setor = 'clinica' and versao = 3) or (setor = 'orientacao' and versao = 2));
update public.bot_manual
   set situacao = 'aprovado', aprovado_em = now(),
       aprovado_por = (select id from public.profissionais where nome ilike 'Gelson%' and funcao = 'medico' and ativo limit 1)
 where (setor = 'clinica' and versao = 3) or (setor = 'orientacao' and versao = 2);
