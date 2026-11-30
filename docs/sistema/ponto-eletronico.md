# Ponto eletrônico — decisão e cotação (aba "Ponto eletrônico", 25/11–01/12/2026)

## Decisões da dona
- Clínica com **22 funcionários CLT** (com a Sara de Araújo), um endereço, sem acordo/convenção coletiva conhecida
  (pela lei toda categoria tem sindicato; vale conferir no sistema Mediador do MTE se há convenção para Nova Iguaçu).
  Acima de 20 no mesmo endereço → **ponto obrigatório** (CLT art. 74 §2º).
- Hoje: **Ponto Secullum** (versão antiga instalada), revenda **SC Brasil**. A dona acha desatualizado.
- Caminho escolhido: **contratar um ponto já certificado (REP-P)** e ligar ao nosso sistema por API — não construir o nosso
  (o nosso exigiria registro no INPI, certificado ICP-Brasil, atestado técnico assinado por responsável técnico, AFD/AEJ,
  comprovante; a responsabilidade legal ficaria com a clínica). A dona pediu **cotação** (01/12).
- Escala ≠ ponto: a escala de folgas (migração 0270, menu 📆) diz quando trabalhar; o ponto registra quando trabalhou.
  Futuro: comparar escala × ponto (faltas/atrasos) e "quem está trabalhando agora".

## Pesquisa de fornecedores (01/12/2026) — [C] confirmado em fonte, [I] inferência, [?] não achado
| | Secullum Ponto Web | Pontomais (VR) | Tangerino (Sólides) | Ahgora (TOTVS) | Pontotel |
|---|---|---|---|---|---|
| Preço | revendas ~R$ 60–78/mês até 10 pessoas (plano Pro) [I]; 22 pessoas sob consulta | até 10: R$ 59,90 a R$ 147/mês conforme plano [C]; 22 sob consulta | sob consulta | sob consulta | sob consulta |
| REP-P / atestado | atestado emitido no sistema [C] | diz seguir a 671 [C] | [?] | diz ser aderente à 671 [C] | diz ser REP-P auditado [C] |
| API pública | **sim**, lê batidas, incluída no plano **Pro** [C] | sim (Postman), **paga à parte** [C] | sim, lista batidas por data [C] | só portal interno [?] | sim (OpenAPI v4); leitura de marcações [?] |
| Webhook | não achado | **sim** [C] | não achado | [?] | não achado |

Documentação: Secullum https://pontowebintegracaoexterna.secullum.com.br/docs/index.html ·
Pontomais https://documenter.getpostman.com/view/4785048/RWMCvVxN · https://materiais.vr.com.br/central-de-ajuda/extensao-api/ ·
Tangerino https://docs.tangerino.com.br/ · Pontotel https://docs-api.pontotel.com.br/en/ · Preços VR https://www.vr.com.br/controle-de-ponto

**Recomendação:** 1º Secullum Ponto Web (plano Pro) pela SC Brasil — mesma marca, API incluída, migração do antigo mais simples
(sem webhook: o sistema consultaria as batidas a cada 5–10 min). 2º Tangerino; Pontomais se quiser aviso instantâneo (webhook, pago à parte).
Ahgora não indicada para 22 pessoas.

## Texto do pedido de cotação (a dona envia)
> Olá, tudo bem?
>
> Sou [nome], responsável pela [empresa], uma clínica com **22 funcionários CLT em um único endereço** (escala 5x2, turnos de
> 8h–17h e 9h–18h, sábado 8h–12h). Hoje usamos o Ponto Secullum (versão instalada, antiga) e queremos migrar para um ponto por
> aplicativo/nuvem. Gostaria de receber uma proposta com:
> 1. Preço mensal para 22 funcionários (e por funcionário adicional), plano indicado e desconto no plano anual.
> 2. Taxa de implantação/treinamento, se houver.
> 3. O sistema é **REP-P conforme a Portaria MTP 671/2021**? Qual o registro no INPI? Fornecem o **Atestado Técnico e Termo de Responsabilidade**?
> 4. Exporta **AFD e AEJ** e emite o comprovante de registro ao trabalhador?
> 5. Permite bater ponto pelo **celular e pelo computador**? Tem reconhecimento facial e localização? Há custo extra?
> 6. **API para integrar ao nosso sistema próprio:** há API documentada (enviem o link)? Permite ler as marcações, os colaboradores
>    e o espelho de ponto? Está incluída no plano ou tem custo à parte (qual)? Existe **webhook** (aviso automático a cada batida)?
> 7. Fazem a **migração dos dados do Ponto Secullum antigo** (cadastros, horários e histórico)? Há custo?
> 8. Prazo de implantação.
> 9. Fidelidade mínima e multa em caso de cancelamento ou redução do número de funcionários.
>
> Obrigada!
> [Nome] · [Telefone] · [E-mail]
