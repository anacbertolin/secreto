# Notas fiscais — plano aprovado pelo Dr. Gelson (28/11/2026)

> "Quero exatamente assim automatizado." — Dr. Gelson, 28/11/2026. Objetivo: aposentar o **Invistto** e deixar
> entrada e emissão de notas automáticas. Volume: ~500 notas/mês.

## Como vai funcionar (decidido)
| Situação | O que o sistema faz |
|---|---|
| **Entrada** (nota de fornecedor: Alcon, Hoya…) | A nota (XML) entra sozinha no estoque (`estoque_itens`/`estoque_lotes`, migração 0024) com lote, nº de série e validade. Vale para lente E material (ex.: pacote de vitrectomia). Boletos da nota → contas a pagar (opcional). |
| **Venda de lente** (Alessandra, Orientação) | Sistema emite a **NF-e (produto)** sozinho, já com série/lote/validade/ANVISA da lente no campo próprio (grupo `rastro`), sem precisar colar etiqueta. Nota pode ir no nome de quem paga ("nota em nome de" — a confirmar). |
| **Consulta / exame particular** | Sistema emite a **NFS-e (serviço)** sozinho quando o caixa recebe. Tomador = CPF do paciente (ou de quem paga). |
| **Cirurgia particular** | NFS-e sozinha quando a cirurgia ganha o "✔ Realizada" (Cirurgias do dia). |
| **Convênio** | Uma NFS-e por mês por convênio, a partir do lote do Faturamento, com as retenções federais. |

## Fornecedor do emissor (pendente de aprovação — é custo novo)
- Recomendado: **Focus NFe** (NF-e, NFS-e Nacional e captura de notas de entrada/MDe; ~R$ 130–140/mês para ~500 notas,
  pela pesquisa de 27/11 — pedir orçamento por escrito). **Não contratar sem autorização da dona/Dr. Gelson.**
- Alternativa pesquisada: NFE.io (mais cara).
- Certificado digital A1 e senha: **nunca pelo chat nem no repositório**; só em tela segura/área segura do fornecedor.
  (O arquivo .p12 enviado no chat em 27/11 foi apagado da sessão.)

## O que já sabemos das notas atuais
- **NFS-e** (exemplo: nº 2328, 27/11/2026, Notre Dame Intermédica): padrão **nacional** (Nova Iguaçu aderiu),
  série DPS 70000, código de tributação nacional **04.03.03**, NBS 1.2301.22.00, ISS **3%** não retido; convênio retém
  IRRF e PIS/COFINS/CSLL. Diz "Simples Nacional: **Não optante**". Endereço: Rua Cel. Bernardino de Melo, 1679.
- **NF-e de lente** (exemplo: nº 314, série 001, 01/10/2026, Invistto): CFOP 5102, CSOSN 102, NCM 9021.39.20,
  IE 15184531, pagamento em dinheiro. Diz "**optante pelo Simples Nacional**". Endereço: Rua Sebastião Herculano de Matos, 196.
- CNPJ das duas: 05.894.660/0001-87 (Consumed Consultórios Médicos Ltda).

## ⚠️ Divergências para o contador resolver ANTES de automatizar
1. Simples Nacional: NF-e diz optante, NFS-e diz não optante (mesmo CNPJ).
2. Endereço diferente nas duas notas.

## Ordem de trabalho
1. ✅ (28/11, migração 0196) **Importar XML de fornecedor** pelo sistema → estoque com lote/validade + boletos a pagar.
   ✅ "Nota em nome de outra pessoa" na venda da Orientação (`orientacao_vendas.nota_nome`/`nota_documento`).
2. ✅ (28/11, migração 0197 + função Edge `focus-nfe`) **Focus NFe APROVADO pelo Dr. Gelson (28/11).** Captura automática
   das notas de entrada: de hora em hora (cron `focus-nfe-recebidas`, minuto 17) ou "Buscar agora". Falta a conta no Focus
   (passos abaixo) e a admin colar o token na tela. **Primeira busca real ainda não testada** (a doc do Focus não abre daqui;
   endpoints usados: `GET /v2/nfes_recebidas?cnpj=&versao=`, `POST /v2/nfes_recebidas/{chave}/manifesto {tipo:"ciencia"}`,
   `GET /v2/nfes_recebidas/{chave}.xml`; paginação pelo cabeçalho `X-Max-Version`/campo `versao`).
3. Depois da resposta do contador: emissão NFS-e (particular → convênio) e NF-e de lente. Começar em homologação (teste).
4. Aposentar o Invistto.

## Entrada por XML — como funciona (0196)
- Tela: **📦 Estoque → “📄 Entrada por nota (XML)”** (faturamento, enfermagem, admin). Aba **“Notas de fornecedor · boletos”**.
- O **banco** lê o XML (`public.nota_entrada_ler`), não a tela: recusa nota de outro CNPJ (só `05894660000187`), nota repetida
  (chave de 44 dígitos única), arquivo com DTD/ENTITY. A tela só classifica o produto novo (tipo, nome, dioptria) na 1ª vez;
  depois o produto é reconhecido pelo CNPJ do fornecedor + código (`estoque_itens.fornecedor_cnpj/codigo_fornecedor`).
- Lote/validade/fabricação vêm do `<rastro>`; lente com 1 unidade no lote → o lote vira o nº de série. Sem `<rastro>`: lote "NF nº".
  Mesmo lote do mesmo item em outra nota soma no lote existente. Série de lente repetida → erro (nota repetida).
- Custo unitário = `vItem` (com IPI etc.) ÷ quantidade. XML completo guardado em `notas_entrada.xml` (guarda fiscal).
- Boletos (`<dup>`) em `notas_entrada.duplicatas`; **✔ Pago** por faturamento/admin (`nota_entrada_boleto`).
- Observação: o XML da Alcon traz o endereço **Rua Coronel Bernardino de Melo, 1679** — o mesmo da NFS-e.

## Notas que chegam sozinhas — Focus NFe (0197)
- Token: a admin cola em **Estoque → Notas de fornecedor → 🔄 Notas que chegam sozinhas** (`focus_definir_token`);
  fica em `interno.focus_config` (só a função Edge lê). Nunca no chat nem no código.
- Fila `public.notas_recebidas`: `aguardando_xml` (Receita ainda não liberou, tenta de novo na próxima busca) →
  `importada` (todos os produtos já conhecidos: entra sozinha, sem pessoa) ou `conferir` (produto novo: Luciano clica
  "Conferir" uma vez) · `cancelada` (pelo fornecedor) · `erro` (ex.: cancelada DEPOIS de entrar no estoque → ajuste à mão).
- A função dá "ciência da operação" (manifestação) quando a nota ainda não tem manifestação — exigida pela Receita para
  liberar o XML completo. Confirmação/desconhecimento da operação não são feitos pelo sistema.

### O que a clínica precisa fazer no Focus NFe (não dá para o Claude fazer)
1. Criar a conta em focusnfe.com.br no nome da clínica (CNPJ 05.894.660/0001-87) e escolher o plano (pagamento é da clínica).
2. No painel do Focus, cadastrar a empresa e **enviar o certificado A1 (.pfx/.p12) com a senha ali mesmo** (área segura deles).
3. Ligar "NF-e recebidas / Manifestação do destinatário (MDe)" para a empresa (e, mais tarde, NF-e e NFS-e para emitir).
4. Copiar o **token de produção** e a admin colar na tela do sistema. Depois clicar "Buscar agora".

## Emissão de notas — quem emite e quem altera (aprovado pelo Dr. Gelson, 28/11/2026)
A nota sai praticamente sozinha: a pessoa só confere nome/CPF (vêm do cadastro) e clica "Emitir nota". Ninguém escolhe
imposto nem código (configurados uma vez, com a resposta do contador).
| Quem | Quando | Como |
|---|---|---|
| Recepção (consulta/exame particular) | ao registrar o pagamento no caixa | botão "Emitir nota" → imprimir / WhatsApp / e-mail |
| Soraline (convênios) | ao fechar o lote do mês do convênio | "Emitir nota do convênio", com as retenções calculadas |
| Cirurgia (Luciano, Soraline, Alessandra) | ao marcar "✔ Realizada" | já no nome certo ("nota em nome de outra pessoa" quando houver) |
| Lente (Alessandra) | na venda da lente | NF-e de produto com série/validade da lente |
| **Alessandra e Andrea (Orientação)** | lentes **e todas as cirurgias particulares** (Dr. Gelson, 28/11) | botão "Emitir nota" na venda / em "Cirurgias do dia" |
| Andréia e demais | onde já registram pagamento | mesmo botão |

Regras:
- **Emitir:** quase todo mundo, cada um na sua tela.
- **Alterar / cancelar / substituir nota: SOMENTE Soraline e Luciano** (decisão do Dr. Gelson, 28/11/2026 — nem a
  administração, nem a recepção). Implementar como marcação própria em `profissionais` (ex.: "Altera notas fiscais"),
  ligada só para os dois, e conferida no banco.
- Uma nota por pagamento (o sistema bloqueia repetição); tudo registrado (quem, quando, de qual pagamento);
  lista única do dia para o Luciano ver todas as notas de todos os setores.
- Começar com botão (não automático); virar automático depois, se o Dr. Gelson e o contador quiserem.
- Antes de emitir de verdade: resposta do contador (Simples Nacional!), conta/certificado no Focus, teste em homologação.

## Dados fiscais confirmados SEM o contador (29/11/2026, pedido do Dr. Gelson: "resolver tudo direto com o Claude")
Fonte: dados abertos do CNPJ na Receita (BrasilAPI) + a NFS-e nº 2328.
- **Regime: LUCRO PRESUMIDO** (Receita: 2019–2024 "LUCRO PRESUMIDO"; nunca optou pelo Simples). A NFS-e confirma:
  PIS 0,65% e COFINS 3% (cumulativo). ⇒ A NF-e de lente do Invistto ("optante pelo Simples", CSOSN 102) está ERRADA;
  no sistema novo: CRT 3 (regime normal), CST de ICMS (não CSOSN).
- Endereço oficial: **Rua Coronel Bernardino de Melo, 1679, Centro, Nova Iguaçu/RJ, CEP 26255-140** (o do Invistto está velho).
- Porte ME · Sociedade Simples Limitada · CNAE principal 8630-5/01 (ambulatorial com cirurgias); secundários 4774-1/00
  (óptica — cobre a venda de lente), 8630-5/02 (exames), 8690-9/99. IM 129461 · IE 15184531.
- NFS-e: código 04.03.03, NBS 1.2301.22.00, ISS 3% (lei municipal/tabela e nota emitida). Paciente pessoa física: sem
  retenção. Convênio (PJ): retém IRRF 1,5% e PIS/COFINS/CSLL 4,65% (regra federal, igual à nota 2328).
- NF-e de lente (NCM 9021.39.20): ~~provável isenção pelo Convênio ICMS 01/99~~ **CORRIGIDO em 29/11: NÃO há isenção.**
  Conferido o Anexo Único do Conv. 01/99 (texto consolidado, LegisWeb id 15049): nenhum item 9021.39.20 / lente
  intraocular (o item 73 é "prótese de silicone", 9021.39.80). Nenhuma isenção específica no RICMS-RJ achada
  (só o PL 49/2019 da ALERJ, para venda a hospitais públicos, sem notícia de virar lei). O Conv. 01/99 vale no RJ
  até 31/12/2026 (Lei RJ 11.156/2026, efeitos desde 01/08/2025) e foi prorrogado até 31/12/2027 (Conv. 133/2026,
  falta lei do RJ) — mas não cobre a lente. ⇒ Venda de lente como MERCADORIA (NF-e) é tributada pelo ICMS do RJ.
- **Caminho legal para não pagar ICMS na lente:** cobrar a lente DENTRO do serviço da cirurgia (NFS-e, ISS 3%).
  Base: LC 116/2003 art. 1º §2º (serviços da lista não sofrem ICMS, mesmo com fornecimento de mercadoria, salvo
  exceção expressa; o item 4.03 não tem exceção) + entendimento do STJ de que materiais/medicamentos fornecidos por
  hospitais/clínicas no atendimento entram no ISS. Risco: lente vendida separada ("só a lente", cirurgia pelo
  convênio) pode ser vista pelo fisco do RJ como venda de mercadoria. Recomendado: CONSULTA FORMAL à SEFAZ-RJ antes
  de mudar (protege de multa). Decisão pendente do Dr. Gelson.
- Notas de lente antigas (Invistto, marcadas "Simples", sem ICMS destacado): verificar se o ICMS foi recolhido.


## Emissão de NFS-e pelo sistema — construída em 29/11/2026 (migração 0220, função Edge `notas-emitir`)
- Nova Iguaçu é **"aderente"** ao padrão nacional (lista de municípios do Focus) → endpoint `POST /v2/nfsen?ref=`,
  consulta `GET /v2/nfsen/{ref}`, cancelamento `DELETE /v2/nfsen/{ref}` {justificativa}. Campos: doc "emitir_dps_nacional"
  + https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html. No painel do Focus a empresa precisa estar com
  **"Ambiente da NFSe Nacional" habilitado** (cenário C).
- DPS enviada: série 1 (faixa da API 1–49999; a numeração própria do sistema fica em interno.focus_config), cTribNac 040303,
  NBS 123012200, não optante do Simples, ISS tributável não retido (alíquota vem parametrizada do sistema nacional),
  PIS 0,65%/COFINS 3% apuração própria (CST 01), retenção opcional para CNPJ (IRRF 1,5% + PIS/COFINS/CSLL 4,65%, tpRet 3).
- Tabela `public.notas_fiscais` (uma ativa por origem: caixa / venda / avulsa). Emitir: `nota_criar` (recepção, faturamento,
  admin, Orientação) → função Edge emite e acompanha; cron `notas-conferir` (5 em 5 min) confere as "processando".
  Cancelar: só `profissionais.altera_notas` (Luciano, Soraline).
- Telas: menu **🧾 Notas fiscais** (lista do dia/7/90 dias, nota avulsa/convênio, cancelar, ⚙️ Configuração da admin:
  token de homologação + trocar para "valendo"); botão **🧾 Nota** no Caixa (atendimento quitado) e nas Vendas da Orientação.
- Começa em **HOMOLOGAÇÃO** (teste). Falta: admin colar o token de homologação, testar, depois "Passar a emitir VALENDO".
- NF-e de lente: FEITA em 29/11 (migração 0237; ver HISTORICO 29/11). Particular = pacote na NFS-e; convênio = NF-e com ICMS.
- Ainda NÃO feito: nota automática do lote do convênio, envio por WhatsApp.

## Pontos de atenção fiscal (lista viva — Claude atualiza; pedido de 29/11/2026)
| # | Ponto | Risco | O que fazer | Situação |
|---|---|---|---|---|
| 1 | Notas de lente antigas do Invistto saíam como "Simples Nacional", sem ICMS; a clínica é Lucro Presumido / regime normal | ICMS não recolhido + multa | Contador conferir se o ICMS dessas vendas foi pago; se não, regularizar por denúncia espontânea (multa menor) | aberto |
| 2 | Lente de paciente de CONVÊNIO cobrada do paciente (ex.: Rayner monofocal R$ 2.900) | ANS/Procon: o plano que cobre a catarata tem que cobrir uma lente (monofocal); cobrar do paciente pode ser "cobrança indevida" | Ler contratos dos convênios: lente comum → cobrar do convênio como material (OPME) na guia; paciente paga só lente premium escolhida | **descartado pela dona (29/11): não tratar** |
| 3 | Lente vendida separada = produto → ICMS 20% + FECP 2% | correto como está (NF-e) | Opcional: consulta formal à SEFAZ-RJ se quiserem tratar como serviço | ok (NF-e) |
| 4 | Cirurgia particular com lente no pacote → NFS-e (ISS) | baixo, se a nota descrever UM serviço sem preço da lente separado | manter descrição única | ok |
| 5 | PIS/COFINS da lente (0,65% + 3%) — possível alíquota zero (Lei 10.865) não confirmada | pagar a mais (sem multa) | contador confirmar; se zero, trocar em focus_config.nfe_impostos (CST 06) | aberto |
| 6 | Simples Nacional × Lucro Presumido | pode haver economia legal | Claude simula com faturamento e folha de 12 meses; troca só em janeiro | aberto |
| 7 | Série da NF-e: Invistto usou série 1 | número repetido = nota recusada | painel do Focus: NF-e produção série 2 a partir do nº 1 | aberto (Ana Carolina) |
| 8 | IRPJ/CSLL com presunção de 32% sobre serviços (a clínica é Sociedade SIMPLES) | pagar a mais (oportunidade legal) | Virar sociedade EMPRESÁRIA + cumprir normas da ANVISA dá direito a 8% (IRPJ) / 12% (CSLL) sobre a receita de cirurgias e exames ("serviços hospitalares", Lei 9.249 art. 15 §1º III "a"; consulta simples não entra). Estudar com contador/advogado | aberto |
| 9 | Com venda de lente com ICMS, a clínica precisa entregar todo mês o SPED Fiscal (EFD ICMS/IPI) no RJ | multa mensal por falta de entrega | perguntar ao contador se já entrega | aberto |
| 10 | LC 224/2025 (+10% na presunção acima de R$ 5 mi/ano) — há decisões do TRF-3 suspendendo | pagar a mais ou a menos | saber o faturamento anual e se a clínica tem ação judicial | aberto |
| 11 | Porte "Microempresa" no CNPJ (até R$ 360 mil/ano) | cadastro desatualizado | corrigir junto com a alteração do contrato | perguntado ao Júnior (29/11) |
| 12 | Nota emitida depois do atendimento (data de competência, 04/12) | ISS do mês errado; guia já paga fica a menor | Sistema usa a data do atendimento como competência e avisa quando cai em mês anterior; contador complementa a guia desse mês | ok (migração 0385) |
| 13 | Cada convênio calcula a retenção de um jeito (GEAP arredonda; CEDAE/portal cortam) | centavos diferentes → glosa e divergência no EFD-Reinf do convênio × nota | Regra por convênio em notas_tomadores.arredondamento + ajuste ao demonstrativo (até 1 centavo) | ok (migração 0387) |
| 14 | Caixa (empresa pública federal) retém IR 4,8% + 4,65% (IN 1.234/2012, cód. 6190) e o ISS | ISS pago em dobro se a guia da clínica incluir o retido; IR 4,8% só é o certo enquanto a clínica usa presunção de 32% (se um dia passar a "serviços hospitalares", 8%, o código vira 6147, IR 1,2%) | Sistema tira o ISS retido do resumo; contador conferir o código de retenção se o regime mudar | ok (migração 0388) |

## Prazos de cancelamento e substituição (levantado em 30/11/2026)
- **NFS-e (Nova Iguaçu, sistema nacional):** cancelar até **60 dias** depois da emissão (Diário Oficial de Nova Iguaçu,
  28/08/2026, 2ª edição — trecho achado na busca; texto completo não lido porque o site da prefeitura não abre daqui → confirmar
  com o Júnior). Substituir: prazo também definido pela prefeitura (o sistema nacional permite no máximo 2 anos); tratar como
  o mesmo da cancelamento até confirmar. Fora do prazo: pedido de "análise fiscal" à prefeitura (erro E0822 avisa).
  Se o tomador (convênio/empresa) já tiver confirmado a nota no sistema nacional, não dá mais para cancelar nem substituir.
  Na substituição NÃO pode mudar a pessoa (CPF/CNPJ) nem a data de competência (fica a da nota original — erro E0059).
- **NF-e (lente):** cancelar até **24 horas**; depois, carta de correção (até 30 dias, só dados que não mexem em valor,
  imposto, quantidade ou CPF/CNPJ); erro de valor/pessoa → nota de devolução + nota nova.
- **Botão "🔁 Substituir nota"** (migração 0242, notas-emitir v10): só Ana Carolina, Luciano, Soraline e Dr. Gelson; só NFS-e
  autorizada. Testado em homologação em 30/11 (nota 8 substituiu a 5).

## Respostas do contador (Júnior, 30/11/2026) e análise do Claude
1–2. Presunção usada: **8%** (IRPJ, serviço hospitalar). ⚠️ A clínica é Sociedade SIMPLES Ltda; a Lei 9.249/95 art. 15 §1º III "a"
     (redação da Lei 11.727/2008) exige sociedade EMPRESÁRIA + normas ANVISA para 8%/12%. Risco de autuação (diferença p/ 32%
     + multa 75% + juros, 5 anos). Recomendação: transformar em sociedade empresária já; confirmar que consultas ficam em 32%;
     avaliar o passado com tributarista. O Resumo fiscal do sistema continua calculando 32% (o lado seguro) até a transformação.
3. Respondeu sobre o regime (Lucro Presumido), não sobre o porte "Microempresa" no CNPJ → perguntar de novo.
4. ICMS das notas antigas de lente: lançado por ajuste no SPED Fiscal (pago). Daqui para frente destacado na NF-e (já está). ✔
5. SPED Fiscal: entregue. ✔
6. Configuração da NF-e de lente (ICMS 20% + FECP 2%, CST 00, CFOP 5102, NCM 9021.39.20, série 2): confirmada. ✔
7–10. (Júnior, 30/11, complemento ICMS) Gerar ICMS já nas próximas notas; destacar o ICMS na nota de comércio; total de 22%.
     ✔ É o que o sistema faz: ICMS 20% + FECP 2% (o RJ exige o fundo de pobreza em campo separado), CST 00, regime normal.
