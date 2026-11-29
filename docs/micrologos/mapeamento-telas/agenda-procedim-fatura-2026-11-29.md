# Agenda do ML Clinic Master: Procedim., Fatura, TISS e demais botões (prints de 29/11/2026)

Fonte: 14 prints tirados pela dona no ML Clinic Master (versão 13.13.30.00), agenda do Dr. Gelson de 27/11/2026, paciente
Bradesco Empresa atendido. Só leitura. Os prints têm dados de pacientes e **não** foram guardados no repositório.
Marcadores: ✅ visto no print · 🔶 inferido · ❓ a confirmar com a dona.

## 1. A lista da agenda
- Colunas ✅: HORA · Paciente|Ficha · 1ª · Rev · (ícones) · Nº At · Plano de Saúde · $ · Status / Chegada · Local/Obs.Loc. ·
  Ações · Status Autorização · Notas · Unidade · Tipo Anestesia · Motivo (Ausência, Canc, …).
- **Exame extra = linha própria no minuto seguinte** ✅ (08:01, 08:02, 09:01, 10:31…): cada procedimento marcado à parte
  vira um agendamento do mesmo paciente, em **itálico**. 🔶 itálico = agendamento "extra/encaixe" do mesmo horário.
- **Sublinhado = faturado** ✅ (confirmado pela dona: "depois que o paciente está faturado, ele fica com um risquinho embaixo").
- **Notas começam com as abreviaturas dos procedimentos** entre chaves ✅: "{Consulta 1 }", "{Mapeamento de Retina 2 AO, …}",
  "{Tomografia de Coerencia Opt…}". Vem da opção "Coloca Abreviaturas na Obs" da janela Procedim.
- Coluna **$** ✅: ✓ verde ou × vermelho só em particular. 🔶 ✓ = pago no caixa; × = ainda não pago. ❓
- **Status / Chegada** ✅: fundo verde "Atendido 10:11"; "Faltou 26/11/2026-15:18"; antes do dia, "Whats Conf. 27/11 – usuário".
- Coluna **Ações** ✅: botão "Retorno" em cada linha.
- Painel da direita ✅: telefones, nascimento + idade, Sessão, Ag (nº do agendamento), Tp.Atend, Guia; Notas; Obs do Dia do
  Médico; Inclusão / Alteração / Última alteração de status / Status de chegada / Status atendido (usuário + data).
- Barra de botões ✅: Incluir, Alterar, Listar, Excluir, Opções, Marcado, Ag.Intelig., Ordem, Sair / Encaixar, Chegada,
  Atendido, Procedim., Fatura, Status, Retorno, Conta, Mapa.
- Abas embaixo ✅: Centro Cirúrgico, Gelson, Gisele, Luiza, Max, Orientação Cirúrgica, Pedro.

## 2. Procedim. (janela "Paciente (data hora)")
- Classif. Atend. (ex.: "Todos os Procedimentos") e **Classif. Guia** (ex.: "Consulta") ✅.
- "Filtra proc. c/ preço" (marcado), "Proced. Áreas #", "Ex. Solic." ✅. Botões "Proced. todas Agendas-NFC" e
  "Ver Proced. Marcado nesse agendamento" ✅.
- Busca + lista de procedimentos com caixinha e **Qt** ✅; rodapé "Exames agendados: 1" ✅.
- "Desmarca todos exames", **"Coloca Abreviaturas na Obs"** (marcado) ✅.
- Botões **Autoriza**, **Gravar**, Entrega de Laudo, **Cancela** ✅.

## 3. Fatura (menu, não janela) ✅
Incluir Faturamento (Ctrl+F) · Incluir Faturamento do dia do paciente · Faturar todas as agendas · Requisição Mat./Med. ·
Devolução Mat./Med. · **Contas de Paciente – da agenda** (Ctrl+D) · Contas de Paciente – do dia · Gastos Material/Medicamento ·
Incluir nova Conta de Paciente · **Informações p/TISS da Conta** (Ctrl+T) · Lista Guias de Convênio · Pagamento de Particular ·
Quita Títulos Cash Master · Nota Fiscal · Boleta de Atendimento · Recibo de Atendimento · Recibo de Pagamento Dmed ·
Cancela Recibo Dmed · Recibo Títulos Cash Master · Solicita Elegibilidade · Solicita/Cancela Autorização ·
Visualiza Pendências de Autorizações.

## 4. Contas de Paciente (da agenda) ✅
- Cabeçalho: paciente + ficha, **Conta nº**, Ambulatório, **TOTAL R$**, Início, Agenda nº, Internação, Parcela, Total/Parcial,
  Médico, **"TISS Conferido"**, Desconto (informativo), Observação, Procedimentos áreas diferentes, Urgência/Emergência.
- Itens: Data · Hora · Tp · Categoria · Tipo Local · Item · T · Qtd · Vl.Total · Turno/Taxa. Incluir / Alterar / Excluir item.
- Legenda: R-Requis., D-devol., G-glosa; Produto, Medicamento, Serviço, Procedimento.
- Botões laterais: Buscar, Alterar, Listar, Excluir, **TISS**, **Liberar**, Opções. Rodapé "Incluído: usuário data hora".

## 5. Informações TISS da Conta (guia de Consulta) ✅
- Topo: Tipo da Guia, Nome do Beneficiário, botão "2º Plano".
- **Bloco Padrão:** Nº Guia (prestador) e Nº Guia Operadora; Emissão; Nº carteira; Plano; Validade da carteira; Nº Guia OPME;
  Indicação do Acidente; Tipo de doença (aguda/crônica/nenhuma); Tempo da doença; Observação (até 1.000 caracteres).
- **Executante:** contratado (código na operadora / CNPJ / CPF), Reg. ANS, código na operadora, CNES, nome, endereço completo,
  código IBGE; profissional executante (nome, CPF, conselho CRM, nº, UF, **CBO 225265**, grau de participação),
  "Somente esse médico sairá na guia como executante".
- **Atendimento:** CID-10, data, **código da tabela 22**, **procedimento 10101012**, regime de atendimento (Ambulatorial),
  saúde ocupacional, cobertura especial, ausência de código de validação, **Tipo Consulta** (ex.: Seguimento),
  **Tipo Saída** (ex.: Alta).
- Botões: OK, Refaz, PDF, **Imprime Guia**, **Des-Confere TISS** (mostra usuário e data/hora da conferência), Cancela.
  Só dá para alterar depois de des-conferir (relato da dona).

## 6. Demais botões
- **Opções** (menu) ✅: Agendamentos Especiais · Fila de Espera da Agenda · Alterações · Etapas Preparação do Atendimento ·
  Marcar Sessão (F8) · Chamar na TV · Outras Opções · Estatísticas · Visualizações · Horários · Configurações · Capturar.
- **Marcado** ✅: pergunta se busca; lista as marcações em aberto do paciente a partir de hoje (data, hora, sessão, status, 1ª,
  Rev, unidade, local, médico, plano, notas); duplo clique leva à agenda; Lista / Excel.
- **Ordem** ✅: agendamento por ordem de chegada, com hora atual, "Ordem Chegada" marcado, Encaixe, Urgência/Emerg.,
  Preferência, Teleatendimento, Interconsulta, 1ª vez, Revisão, Prioridade, unidade, plano, local, atendimento, especialidade,
  notas e dados do convênio (matrícula, validade, titular, CPF).
- **Mapa** ✅: "Mapa de Horário – Ocupação / Possibilidade": por médico/setor × 7 dias, "ocupados / vagas", cores até 25%,
  até 50%, até 75%, até 100%, 100%, extra, não atende; filtro unidade e atendimento.
- **Ag.Intelig.** ✅: agendamento inteligente. Paciente, plano, sub-plano, atendimento, procedimento, duração, notas; filtros
  especialidade, médicos, tipos de atendimento, unidade, categoria do local, faixa de horário, "só médicos que aceitam o plano";
  busca por data, "+1", "Próximo dia vago (90 dias)"; lista os vagos (hora, especialidade, médico, local, unidade).

## 7. O que o sistema novo já tem × o que falta (29/11/2026)
| Micrologos | Sistema novo |
| --- | --- |
| Lista da agenda, calendário de 3 meses com cores, abas por agenda | Já existe (Agenda: Grade/Lista, `AgendaTopo`, colunas por médico e setor) |
| Incluir, Encaixar, Chegada, Atendido, Status, Retorno, Remarcar, Nota | Já existe (barra de botões rápidos, 23/11) |
| Marcado | Parcial: busca de paciente acima da agenda (90 dias + futuros) |
| Conta aberta na chegada, guia, "Conferida", imprimir guia | Já existe no Faturamento (`contas`, `ImprimirFaturamento`), **fora da agenda** |
| Cadastro TISS do convênio e do prestador | Já existe (migração 0150, sessão de migração) |
| **Procedim.** pela agenda (itens + abreviaturas nas notas) | **Falta** |
| **Fatura** pela agenda (contas da agenda / do dia, informações TISS em 3 abas, conferir / des-conferir) | **Falta** (as telas existem só dentro de Faturamento) |
| **Sublinhado de faturado**, coluna **$** pago / não pago, colunas 1ª, Rev, Nº At, Ações, Status Autorização, Motivo | **Falta** |
| Mapa de ocupação (7 dias) | **Falta** |
| Ag. Inteligente (busca de vagos por filtros, próximo dia vago) | **Falta** |
| Ordem de chegada | **Falta** (há "Paciente sem hora" na Recepção) |
| Elegibilidade e autorização online, recibo Dmed | Fora deste trabalho (dependem das operadoras / Receita) |
| Nota fiscal | Em outra frente (plano de notas fiscais, 28/11) |
