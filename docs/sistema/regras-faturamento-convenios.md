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
