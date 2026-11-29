# Regras de faturamento por convênio: levantamento do histórico (29/11/2026)

Fonte: contas e itens importados da Micrologos (333.188 contas de 03/2016 a 11/2026; análise dos **últimos 12 meses**,
guias não canceladas). Só números agregados, sem dados de pacientes. Pedido da dona: descobrir "como cada plano é faturado
hoje" para o sistema montar as guias sozinho e conferir antes de enviar.

**Limite importante:** as **glosas não foram importadas** (itens com glosa = 0). Sem elas não dá para saber o que cada
convênio recusa. Pedido aberto para a sessão de migração: trazer glosas e motivos (cobranças/pagamentos/demonstrativos).

## 1. Volume (12 meses)
| Convênio | Guias | Valor (R$) | % guias de consulta |
| --- | --- | --- | --- |
| Unimed Gelson | 4.892 | 1.117.039 | 46% |
| Unimed Gisele | 4.969 | 549.228 | 73% |
| Hapvida / NotreDame Intermédica | 4.564 | 240.105 | 33% |
| Bradesco Saúde (+ Operadora de Planos) | 3.900 + 908 | 608.265 + 146.121 | 43% |
| Klini Saúde | 3.518 | 459.010 | 0% (consulta vai em SP/SADT) |
| Unimed Consumed Cirurgia | 1.010 | 1.774.820 | 0% |
| Porto Seguro Saúde | 922 | 124.574 | 45% |
| Assist | 710 | 35.048 | 0% (consulta vai em SP/SADT) |
| Amil | 703 | 74.422 | 0% (consulta vai em SP/SADT) |
| Geap | 601 | 64.953 | 41% |
| Siass-Geap, Saúde Caixa, Cedae, Mediservice, Fundação Itaú | 112 a 341 cada | — | — |

## 2. Um exame por guia ou vários juntos
- **Hapvida/NotreDame e Klini: sempre UM procedimento por guia** (100% das SP/SADT com 1 item).
- **Assist:** consulta + tonometria juntas na mesma SP/SADT (95%).
- **Bradesco, Porto, Geap, Unimed, Amil:** exames juntos na mesma guia (tonometria + paquimetria + ceratoscopia +
  microscopia…), com exceções que vão SEMPRE sozinhas:
  - **OCT (Tomografia de Coerência Óptica): sozinha em 100%** em todos os convênios;
  - Capsulotomia YAG (Geap 100%), Fotocoagulação a laser e Antiangiogênico (Unimed 100%), Exercícios de ortóptica (Bradesco 100%);
  - Campo visual: quase sempre sozinho (79–94%);
  - **Consulta: sempre na sua própria guia.**
- Consulta em guia **SP/SADT** (não guia de consulta): Klini, Amil e Assist.

## 3. Mesmo exame nos dois olhos (2º olho)
- **Unimed (Gelson, Gisele), Hapvida/NotreDame e Saúde Caixa: 2º olho a 70%.** No histórico aparece como quantidade 2
  com fator 0,85 (média de 100% + 70%). Na guia impressa da Unimed sai em duas linhas: 1,00% e 0,70% (print da dona).
- **Bradesco, Klini, Porto, Amil, Geap, Mediservice, Fundação Itaú: 2 olhos a 100%** (quantidade 2, fator 1,00).

## 4. Senha de autorização
- **Unimed, Hapvida, Klini, Amil, Porto, Geap, Mediservice, Fundação Itaú: senha em ~100% das guias.**
- **Bradesco (as duas operadoras) e Saúde Caixa: senha SÓ para OCT, fotocoagulação e capsulotomia**; tonometria,
  paquimetria, ceratoscopia, microscopia, mapeamento, retinografia, campo visual, PAM, gonioscopia, biometria e consulta
  vão sem senha.
- Consulta sem senha: Bradesco, Porto, Geap, Saúde Caixa, Mediservice, Fundação Itaú.

## 5. Ainda falta saber (com a dona ou com o histórico de glosas)
- Que **documentos anexar** em cada convênio (laudo, identidade, autorização do portal, pedido médico): só a dona/equipe sabe.
- Quais convênios **exigem a guia física assinada**.
- Prazos de envio e datas de fechamento de cada convênio.
- Motivos de glosa por convênio (depende de importar as glosas).

## 6. O que dizem os documentos dos convênios (portais, contratos e comunicados — lidos em 29/11/2026)

Material juntado pelo Claude do computador (pasta "regras-convenios", 3 zips, ~150 documentos; resumo dele em
`_PARA-O-CODE`). Os documentos ficam com a dona (não vão para o repositório). Abaixo, só as regras que importam para oftalmologia.
Legenda: ✅ confirma o histórico · ⚠️ muda/acrescenta · ❓ precisa de decisão ou confirmação.

### Regras que valem para vários
- ⚠️ **Exames binoculares vão com quantidade 1** (Bradesco e Mediservice, checklist Orizon): tonometria 41301323, curva tensional
  41301129, motilidade/ortóptico 41301200, US globo ocular bilateral, adaptação de lente 20101198, visão subnormal, exoftalmometria.
  O histórico já faz assim (quantidade média 1,00) — falta só o sistema **bloquear** quantidade 2 nesses códigos.
- ⚠️ **2º olho a 70%** também aparece nos manuais de auditoria da **GEAP** (8.7.12.2, 07/11/2025) e da **Select** (custo operacional:
  100% 1º olho, 70% 2º). Procedimentos diferentes no mesmo olho na mesma cirurgia: 100% o principal, 50% os outros. No histórico a GEAP
  já cobra OCT com fator 0,85; os demais exames da GEAP vão a 100%. ❓ confirmar com o faturamento.
- Retorno sem cobrança: GEAP 30 dias; Saúde Caixa 15 dias (mesmo motivo, mesmo médico); Blue 30 dias; Select 15–30 dias; Klini não
  cobra retorno de consulta de emergência.

### Por convênio
- **Bradesco Saúde** (Orizon): TISS 4.01.00; envio em até **120 dias** (paga em 45); recurso de glosa em **90 dias**, um recurso só por
  guia; anexos (imagens) em até **12 dias corridos** após o protocolo; tudo digital desde 2025 (guardar papel 5 anos); envio só dias
  úteis 8h–21h; senha da SP/SADT tem 7 caracteres; ⚠️ toda consulta e SP/SADT precisa ser **executada no Orizon Autorize no dia**
  (mesmo sem senha). Carteirinha 15 dígitos ✅. **Pacotes oftalmológicos** (planilha 16/11/2026): 84500743 consulta+exames R$ 180 com
  retorno em 30 dias (OCT fica fora, cobrada à parte); faco+LIO 84500026 R$ 2.714,40 (honorário e lente à parte); antiangiogênico
  84501642 R$ 3.168,66; Ozurdex, cross-linking, ptose, etc. ❓ a clínica está no modelo de pacote? O histórico mostra consulta 10101012
  + tonometria separadas.
- **Mediservice** (Orizon): TISS 4.01.00; carteirinha 18 dígitos ✅; GRD impressa e papel na mesma ordem do XML; mesmos pacotes do Bradesco.
- **Porto / Portomed / Fundação Itaú**: mesmo portal; SP/SADT de exame no XML com **tipo de atendimento 23**; consulta R$ 146,00 desde
  01/08/2026; XML de dezembro até **15/12/2026**; nota fiscal vinculada a cada protocolo, no valor exato; anexos até 10 MB.
- **Klini**: consulta = **pacote 98901012, R$ 100**, já inclui tonometria, mapeamento, microscopia, paquimetria, biometria, campo visual,
  ceratoscopia, retinografia, gonioscopia, CTD, motilidade (ambos os olhos) ✅ (histórico igual). À parte: OCT, laser, angiografia.
  TISS **4.02.00** obrigatório (03/03/2026); prazo de **60 dias** do atendimento; janela de entrega do dia 25 ao dia 24; pedido médico
  vale 60 dias (externo) / 180 (Klini); sem guia física desde 11/2026 (ambulatorial); recurso em 90 dias.
- **GEAP**: lote até 100 guias do mesmo tipo; XML do dia 1 ao 10; ⚠️ **PDF de cada guia em até 3 dias úteis** depois do XML
  (exame: pedido + guia assinada + laudo; consulta: nada); a consulta já inclui refração, fundoscopia e biomicroscopia.
- **Saúde Caixa**: cobrar em até **60 dias**; recurso em 60 dias após o pagamento; ⚠️ autorização prévia pela tabela TUSS do portal:
  **SIM** para OCT, biometria, faco, intravítreo, implante, PRK/LASIK, cross-linking, pálpebra; **NÃO** para consulta, tonometria,
  mapeamento, retinografia, microscopia, topografia, paquimetria, campo visual, **YAG e laser**. ❓ a tabela do contrato da clínica diz
  NÃO para OCT e biometria (conflito com o portal) — confirmar com a Centralizadora. Nenhum documento fala de 2º olho a 70%
  (histórico usa 0,85).
- **Unimed Regional Fluminense** (novo nome da Unimed Nova Iguaçu, mesmo CNPJ): VOXIS aceita só TISS **3.05.00 e 4.01.00**; um tipo de
  guia por .zip; intercâmbio suspenso com Unimed Cruzeiro (010) e Manaus (079); pagamentos atrasando (ofícios 2026).
- **Hapvida / NotreDame**: todo atendimento eletivo precisa de **senha própria** ✅; sem faturamento físico para quem tem biometria;
  NF para NotreDame Intermédica Saúde S/A (CNPJ 44.649.812/0001-38), valor igual ao XML; retenção IRRF 1,5% + PIS/COFINS/CSLL 4,65%
  (regime normal). Nenhum documento diz "um procedimento por guia" (vem só do histórico).
- **Cedae Saúde**: contrato **ocupacional**, consulta com tonometria 68000210 **R$ 130**, guia de papel da Cedae + protocolo + Excel por
  e-mail, entrega dia 25 a 30. Não é TISS.
- **Marque Fácil = CISBAF** (consórcio SUS, contrato 014/2026): só com encaminhamento do município; relatório sintético + laudo; tabela
  própria (consulta R$ 100; consulta+tonometria+fundo R$ 120; faco+LIO R$ 771,60; YAG R$ 260; OCT R$ 400…). Não é TISS; proibido cobrar do paciente.
- **Blue (Integra)**: autorização para tudo (vale 30 dias); consulta pacote 98901120 R$ 100; envio dia 1 a 10 por SFTP; cobrar em 90 dias;
  contestar glosa em 30 dias. Não tem OCT nem cirurgia de catarata no contrato.
- **Select**: pedido médico vale 30 dias, guia autorizada 120 dias; XML dia 1 a 10 com documentos digitalizados; cobrar em 90 dias; recurso em 60.
- **IPALERJ**: contrato 68/2026 (CBHPM 5ª ed. −20%, consulta R$ 137); falta o anexo de exames. ❓ a clínica atende?

### Faltam (segunda rodada do Claude do computador)
Amil, Siass-Geap, Medprev, Dort Prev, manual atual da Hapvida, manual do intercâmbio Unimed, texto dos comunicados da GEAP.
