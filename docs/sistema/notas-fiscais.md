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
2. Depois da aprovação do fornecedor: captura automática das notas de entrada (sem upload).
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
