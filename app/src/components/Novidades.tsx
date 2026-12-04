// Avisos curtos de novidade, mostrados UMA vez a quem interessa (some ao clicar em "Entendi").
// Usa a mesma contagem de leituras do guia (tabela guia_leituras, migração 0160). Novidade nova = nova entrada na lista.
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth, type Profissional } from "../lib/auth";

interface Novidade { id: string; para: (eu: Profissional | null) => boolean; texto: (nome: string) => React.ReactNode }

const NOVIDADES: Novidade[] = [
  {
    id: "novidade_nota_previa", // 04/12/2026, pedido do Dr. Gelson: erros de nome e CPF nas notas
    para: (eu) => eu?.funcao === "recepcao" || eu?.funcao === "faturamento" || !!eu?.orientacao_cirurgica || !!eu?.altera_notas,
    texto: (nome) => <>
      <b>👁️ {nome}, agora toda nota passa por uma conferência.</b><br />
      <b>1.</b> Digite o <b>CPF</b> primeiro: se a pessoa já é paciente, o <b>nome aparece sozinho</b>.
      Se aparecer aviso amarelo (“nome diferente” ou “CPF novo”), confira com o documento.<br />
      <b>2.</b> Clique em <b>👁️ Conferir nota</b>: aparece como a nota vai sair.<br />
      <b>3.</b> Confira nome e CPF com o documento, marque a caixinha e clique em <b>✔ Está certo, emitir</b>. Se algo estiver errado, <b>✏️ Corrigir</b>.
    </>,
  },
  {
    id: "novidade_whatsapp_sem_compromisso", // 04/12/2026, Ana Carolina: as atendentes perceberam que "sem compromisso" parecia consulta grátis
    para: (eu) => (eu?.funcao === "recepcao" && eu?.atende_central !== false) || !!eu?.acesso_gestao,
    texto: (nome) => <>
      <b>✅ Vocês tinham razão, {nome}!</b> A sugestão de mensagem para retomar paciente dizia “sem compromisso”, e isso pode parecer
      consulta grátis. Mudou: agora a mensagem diz <b>o dia, o horário e o valor</b> (R$ 250 no PIX / R$ 280 no cartão) e termina com
      “<b>se não puder, é só me avisar que eu troco o horário</b>”. Nunca usem “sem compromisso”, “sem custo” ou “grátis”.<br />
      <b>Atenção às 24 h:</b> se o paciente escreveu há mais de 24 horas, primeiro use <b>“Chamar o paciente de novo”</b>; quando ele
      responder, mande a mensagem com horário e valor.
    </>,
  },
  {
    id: "novidade_nota_data_atendimento", // 04/12/2026, pedido do Dr. Gelson: nota emitida depois do dia do atendimento
    para: (eu) => eu?.funcao === "recepcao" || eu?.funcao === "faturamento" || !!eu?.orientacao_cirurgica || !!eu?.altera_notas,
    texto: (nome) => <>
      <b>📅 {nome}, nota fiscal com a data do atendimento.</b><br />
      Se esqueceu de emitir a nota no dia, emita hoje mesmo: na tela da nota clique em <b>📅 Mudar data</b>, escolha o
      <b> dia do atendimento</b> e escreva o motivo (ex.: “esqueci de emitir ontem”). A nota sai com a data de hoje e o dia do
      atendimento fica registrado nela. Quando a nota vem do caixa ou da cirurgia, o sistema já sugere a data certa.
      Datas antes do mês passado: peça à Soraline ou ao Luciano.
    </>,
  },
  {
    id: "novidade_retomar_cirurgia", // 04/12/2026, pedido do Dr. Gelson: não perder paciente de cirurgia
    para: (eu) => eu?.funcao === "recepcao" && eu?.atende_central !== false && !eu?.orientacao_cirurgica,
    texto: (nome) => <>
      <b>🔁 {nome}, paciente de cirurgia não pode se perder.</b><br />
      <b>1.</b> Abra o menu <b>📣 Pacientes do anúncio</b> algumas vezes por dia.<br />
      <b>2.</b> No quadro vermelho <b>“Retomar hoje”</b> estão os pacientes de <b>catarata/cirurgia</b> que ainda não marcaram.<br />
      <b>3.</b> <b>⏰ Esperando a clínica</b> = responda agora. <b>💤 Parou de responder</b> = clique em “📋 Copiar sugestão”, abra a conversa,
      complete o horário e envie.<br />
      <b>4.</b> Na resposta pronta <b>/catarata</b> (nova), complete os 2 horários antes de enviar.
    </>,
  },
  {
    id: "novidade_anuncio_marquei_v2", // 04/12/2026, pedido do Dr. Gelson, aprovado pela Carol: versão bem simples, passo a passo
    para: (eu) => eu?.funcao === "recepcao" && eu?.atende_central !== false && !eu?.orientacao_cirurgica,
    texto: (nome) => <>
      <b>🆕 {nome}, novidade a partir de hoje: pacientes do WhatsApp da Central</b><br />
      <b>1.</b> Marque o paciente na <b>Micrologos</b>, como sempre.<br />
      <b>2.</b> Volte na conversa dele aqui no sistema e aperte <b>“📅 Marquei (anúncio)”</b>.<br />
      <b>3.</b> Escolha o <b>médico</b>, o <b>dia</b> e a <b>hora</b>. Clique em <b>Salvar</b>. Pronto!<br />
      <b>4.</b> Se aparecer um <b>aviso amarelo</b> na conversa, clique em <b>“✔ Lançar agora”</b> (ou “✖ Não marcou”, se não marcou).<br />
      <b>5.</b> No dia seguinte, abra o menu <b>📣 Pacientes do anúncio</b>. Veja na Micrologos se cada paciente veio e clique
      <b> “✅ Veio”</b> ou <b>“❌ Faltou”</b>.<br />
      <span className="muted">Dúvida? Fale com a Carol ou com o Dr. Gelson.</span>
    </>,
  },
  {
    id: "novidade_whatsapp_urgencia", // 03/12/2026, regra do Dr. Gelson (paciente com fivela no olho recebeu "não atendemos urgência" + vaga para o dia seguinte)
    para: (eu) => (eu?.funcao === "recepcao" && eu?.atende_central !== false) || eu?.orientacao_cirurgica === true,
    texto: (nome) => <>
      <b>⚠️ Regra nova do Dr. Gelson para urgência no WhatsApp, {nome}.</b> Paciente com <b>dor forte, pancada ou algo no olho, olho muito
      vermelho, produto químico, perda de visão de repente</b> ou pós-operatório piorando: não responda só “não atendemos urgência”. Faça nesta ordem:
      <b> 1)</b> tente <b>encaixar HOJE</b>; <b>2)</b> se não der, <b>recomende procurar um pronto-socorro oftalmológico</b>;
      <b> 3)</b> se a pessoa não conseguir ir ao pronto-socorro, marque o <b>primeiro horário do dia seguinte</b>.
    </>,
  },
  {
    id: "novidade_caixa_editar", // 03/12/2026, pedido da dona (Manoel lançado como "Consulta + Iridotomia", mas só fez o procedimento)
    para: (eu) => (eu?.funcao === "recepcao" && !eu?.orientacao_cirurgica) || !!eu?.caixa_conferir || !!eu?.caixa_aprovar,
    texto: (nome) => <>
      <b>🆕 Duas mudanças no caixa, {nome}:</b><br />
      1) No <b>“Receber paciente”</b> a <b>Consulta não vem mais marcada</b>: clique no que o paciente fez de verdade (Consulta, Exame ou
      Procedimento) e confira a frase “Vai aparecer no caixa como…” antes de salvar.<br />
      2) Errou o texto ou o médico? Use o botão <b>“✏️ Editar”</b> na linha do paciente (com o caixa aberto). Ele muda <b>só o que foi feito e
      o médico</b> — <b>valor e pagamento não mudam</b> — e pede o motivo. Fica marcado “✏️ editado” para quem confere.
      Valor errado continua sendo: cancelar e lançar de novo.
    </>,
  },
  {
    id: "novidade_caixa_divisao_medicos", // 02/12/2026, pedido da dona (pagamento de campo visual da Eveline + consulta do Pedro)
    para: (eu) => (eu?.funcao === "recepcao" && !eu?.orientacao_cirurgica) || !!eu?.caixa_conferir || !!eu?.caixa_aprovar,
    texto: (nome) => <>
      <b>🆕 Novidade no caixa, {nome}: dividir o valor entre médicos.</b> Quando um paciente faz coisas com médicos diferentes
      (ex.: consulta com o Dr. Pedro + campo visual com a Eveline), no “Receber paciente” clique em <b>“➗ Dividir o valor entre médicos”</b>
      e diga quanto vai para cada um. Paciente já lançado? Use o botão <b>“➗ Dividir”</b> na linha dele. No <b>“➕ Incluir”</b> agora também
      dá para escolher quem fez o que foi incluído.
    </>,
  },
  {
    id: "novidade_caixa_em_correcao", // 02/12/2026, pedido da dona (paciente Luna lançada em dois dias)
    para: (eu) => (eu?.funcao === "recepcao" && !eu?.orientacao_cirurgica) || !!eu?.caixa_conferir || !!eu?.caixa_aprovar,
    texto: (nome) => <>
      <b>🆕 Novidade no caixa, {nome}: caixa “🛠️ Em correção”.</b> Agora dá para devolver um caixa de outro dia para correção
      <b> mesmo com o caixa de hoje aberto</b>. No caixa em correção só se <b>corrige</b> (cancelar o que foi lançado errado, acertar
      pagamento, incluir item) — paciente novo vai sempre no caixa de hoje. Terminou? <b>“✔️ Concluir correção”</b>: ele volta para a
      conferência e a aprovação.
    </>,
  },
  {
    id: "novidade_caixa_administrativo", // 02/12/2026, pedido da dona
    para: (eu) => !!eu?.caixa_visao_completa,
    texto: (nome) => <>
      <b>🆕 Novidade, {nome}: “💼 Caixa do administrativo”</b> (no menu). O dinheiro em espécie dos caixas da recepção e da Orientação
      entra lá <b>sozinho quando o caixa é aprovado</b>. Os pagamentos feitos com esse dinheiro (segurança, estacionamento, médicos…) e os
      depósitos no banco são lançados <b>lá</b>, não mais no caixa da recepção. Na primeira vez, informe quanto dinheiro está guardado agora.
    </>,
  },
  {
    id: "novidade_caixa_rodape", // 02/12/2026, pedido da recepção
    para: (eu) => eu?.funcao === "recepcao" && !eu?.orientacao_cirurgica,
    texto: (nome) => <>
      <b>🆕 Novidade no caixa, {nome}:</b> agora tem uma <b>barra azul no rodapé</b> da tela do caixa mostrando quanto já entrou em
      Dinheiro, PIX, Débito, Crédito, o total do dia e quanto deve ter na gaveta. Não precisa mais abrir “Fechar o caixa” só para ver.
    </>,
  },
  {
    id: "novidade_caixa_simplificado", // 02/12/2026, pedido da dona: caixa mais simples, cada um vê só a sua parte
    para: (eu) => (eu?.funcao === "recepcao" && !eu?.orientacao_cirurgica) || !!eu?.caixa_conferir || !!eu?.caixa_visao_completa,
    texto: (nome) => <>
      <b>🆕 O caixa ficou mais simples, {nome}.</b> No caixa aberto agora são só três botões: <b>➕ Receber paciente</b> (a cortesia virou a
      opção <b>“🎁 Sem cobrança”</b> lá dentro), <b>💼 Levar dinheiro para cima</b> e <b>🔒 Fechar o caixa</b>. A despesa ficou em
      <b> “⋯ Mais opções”</b>. Quem confere o caixa vê a <b>conferência passo a passo</b> (dinheiro → cartões → PIX → notas). Os valores
      completos e o dinheiro que saiu da gaveta ficam só com a administração.
    </>,
  },
  {
    id: "novidade_ajuste_valores_dia", // 03/12/2026, pedido do Dr. Gelson e da dona
    para: (eu) => eu?.funcao === "faturamento" || !!eu?.acesso_gestao,
    texto: (nome) => <>
      <b>✏️ Ajustar valores no dia da cirurgia, {nome}:</b> em <b>Cirurgias do dia</b>, cada cirurgia tem o botão <b>“✏️ Ajustar valores”</b>
      para desconto, caridade ou sala/anestesista diferentes combinados no dia. O sistema refaz a divisão sozinho. Faça <b>antes</b> do ✔ Realizada
      (depois, só a Ana Carolina). Motivo obrigatório; fica registrado quem mudou.
    </>,
  },
  {
    id: "novidade_lente_nota_servico", // 03/12/2026, decisão da dona
    para: (eu) => !!eu?.orientacao_cirurgica,
    texto: (nome) => <>
      <b>🧾 Nota da lente, {nome}:</b> por enquanto a nota da venda de lente sai como <b>nota de serviço</b> (como as outras), não como nota de produto.
      É só clicar em <b>Emitir nota</b> na venda, como sempre.
    </>,
  },
  {
    id: "novidade_lente_nacional", // 02/12/2026, pedido da dona (a Alessandra notou a falta da lente nacional)
    para: (eu) => !!eu?.orientacao_cirurgica,
    texto: (nome) => <>
      <b>🆕 Lente nacional, {nome}:</b> em <b>Vendas da orientação</b>, a <b>“Lente intraocular nacional (monofocal)”</b> agora aparece na lista,
      com o valor de <b>R$ 700</b>. Obrigado à <b>Alessandra</b> por avisar que ela faltava!
    </>,
  },
  {
    id: "novidade_contas_pagar", // 02/12/2026, pedido da dona: boletos com código e arquivo de pagamentos para o Itaú
    para: (eu) => eu?.funcao === "faturamento",
    texto: (nome) => <>
      <b>🆕 Menu novo “💸 Contas a pagar”, {nome}:</b> os boletos que chegam no e-mail <b>Financeiro</b> e as parcelas das notas de fornecedor
      aparecem lá sozinhos, com o <b>código para pagar</b> (📋 Copiar e 📄 Ver boleto). Boleto da <b>Alcon</b> (fica no portal deles): baixe o PDF e
      clique em <b>➕ Boleto</b> na parcela. Conta sem boleto (aluguel, PIX): <b>➕ Conta sem boleto</b>. Para pagar: marque ☑ as contas, clique em
      <b>“Gerar arquivo para o Itaú”</b> e envie no Itaú Empresas → <b>Transmissão de arquivos</b>. A <b>Ana Carolina aprova</b> no app do Itaú.
      Depois de pago, marque ✔ Pago.
    </>,
  },
  {
    id: "novidade_caixa_filtro_pagamento", // 01/12/2026, pedido da recepção (achar as notas por forma de pagamento)
    para: (eu) => (eu?.funcao === "recepcao" && !eu?.orientacao_cirurgica) || !!eu?.caixa_conferir,
    texto: (nome) => <>
      <b>🆕 Novidade no caixa, {nome}:</b> acima da lista de pacientes agora tem <b>“Mostrar:”</b> com botões <b>Dinheiro, PIX, Débito,
      Crédito à vista, Crédito parcelado, Cortesia e Guia Rosa</b>. Clique em um deles para ver <b>só</b> quem pagou daquele jeito, com o
      total em cima — fica fácil bater com a maquininha, o extrato do PIX e as notas. Para voltar, clique em <b>“Todos”</b>.
    </>,
  },
  {
    id: "novidade_nota_repetida", // 30/11/2026, pedido da dona/Dr. Gelson: notas duplicadas na recepção
    para: (eu) => eu?.funcao === "recepcao" || !!eu?.orientacao_cirurgica,
    texto: (nome) => <>
      <b>🆕 Novidade, {nome}: o sistema agora avisa e não deixa emitir nota repetida.</b> Ao digitar o CPF, aparecem as notas dele dos últimos
      7 dias; se já houver uma com o <b>mesmo valor</b>, a nota não sai. Se for mesmo outro atendimento, fale com a Soraline ou com o Luciano.
      Dica: emita pelo botão <b>🧾 Nota no Caixa</b> (no atendimento pago) e <b>não use mais o portal da prefeitura</b> — nota feita lá o sistema não enxerga.
    </>,
  },
  {
    id: "novidade_foto_equipe", // 03/12/2026, pedido da dona (Central: fotos da equipe, como no Micrologos)
    para: (eu) => eu?.funcao === "recepcao" || eu?.funcao === "admin" || !!eu?.orientacao_cirurgica,
    texto: (nome) => <>
      <b>🆕 Novidade, {nome}: coloque a sua foto na Central!</b> Em <b>Agendamento telefônico e WhatsApp</b>, clique na
      sua bolinha (<b>“Você”</b>) e escolha uma foto do rosto. Agora as bolinhas também mostram quem está <b>Online</b>
      ou <b>Offline</b>, quantas conversas cada uma tem (<b>💬</b>) e, quando o telefone estiver ligado, quem está em ligação (<b>📞</b>).
    </>,
  },
  {
    id: "novidade_pausa_mantem_conversas", // 30/11/2026, pedido da dona (Central: pausa/almoço)
    para: (eu) => eu?.funcao === "recepcao" || !!eu?.orientacao_cirurgica,
    texto: (nome) => <>
      <b>🆕 Novidade, {nome}: na Pausa e no Almoço suas conversas agora ficam com você.</b> Se algum paciente seu
      <b> responder enquanto você está fora</b>, só aquela conversa vai sozinha para a <b>fila</b> e uma colega atende.
      As que estavam esperando resposta quando você saiu também vão para a fila. Ao voltar, clique em <b>🟢 Disponível</b>.
    </>,
  },
  {
    id: "novidade_notas_todas_luciano_soraline", // 30/11/2026, pedido da dona/Dr. Gelson: Luciano e Soraline emitem todas as notas
    para: (eu) => !!eu?.altera_notas && eu?.funcao !== "admin" && eu?.funcao !== "medico",
    texto: (nome) => <>
      <b>🆕 Novidade, {nome}: você pode emitir todas as notas fiscais pelo sistema.</b> Nota de serviço (consulta, exame, cirurgia, empresa/convênio
      com retenção): <b>🧾 Notas fiscais → ➕ Nova nota</b> (ao digitar o CNPJ, a empresa vem sozinha da Receita). Nota da lente: <b>💳 Vendas da orientação</b>
      → venda “só a lente” → <b>🧾 Nota da lente</b> (nº de série e validade da caixa). Você também pode <b>cancelar</b> e <b>🔁 substituir</b> notas
      (abra a nota na lista). Não use mais o Invistto nem o portal da prefeitura.
    </>,
  },
  {
    id: "novidade_nota_lente", // 30/11/2026, dona/Dr. Gelson liberaram a NF-e de lente
    para: (eu) => !!eu?.orientacao_cirurgica,
    texto: (nome) => <>
      <b>🆕 Novidade, {nome}: a nota da lente agora sai pelo sistema!</b> Em <b>Vendas da orientação</b>, na venda “só a lente”, clique em
      <b> 🧾 Nota da lente</b>, digite o <b>nº de série</b> e a <b>validade</b> da caixa (e a fabricação, se tiver), confira o endereço do paciente e emita.
      Não use mais o Invistto. Cirurgia particular (pacote) continua no botão <b>🧾 Nota</b> de sempre.
    </>,
  },
  {
    id: "novidade_nota_fiscal_sistema", // 29/11/2026, pedido da dona/Dr. Gelson: notas pelo sistema a partir de 30/11
    para: (eu) => eu?.funcao === "recepcao" || !!eu?.orientacao_cirurgica,
    texto: (nome) => <>
      <b>🆕 Novidade, {nome}: a nota fiscal agora sai pelo sistema!</b> No <b>💵 Caixa</b> (atendimento pago) ou nas <b>Vendas da orientação</b>,
      clique em <b>🧾 Nota</b>, confira nome, CPF e valor e clique em <b>Emitir nota</b>. Não emita mais pelo portal da prefeitura nem pelo Invistto
      (senão sai nota repetida). Nota para <b>empresa (CNPJ)</b>: fale com a <b>Soraline</b> ou com o <b>Luciano</b>.
    </>,
  },
  {
    id: "novidade_menu_enxuto", // 29/11/2026, pedido da dona: cada um vê só o que usa
    para: (eu) => !!eu && eu.funcao !== "admin",
    texto: (nome) => <>
      <b>🆕 Novidade, {nome}: o menu ficou mais simples.</b> Agora aparece só o que você usa no dia a dia.
      Se sentir falta de alguma tela, é só pedir à administração que ela volta.
    </>,
  },
  {
    id: "novidade_nota_entrada_xml", // 28/11/2026, pedido do Dr. Gelson (notas fiscais — docs/sistema/notas-fiscais.md)
    para: (eu) => eu?.funcao === "faturamento" || eu?.funcao === "admin",
    texto: (nome) => <>
      <b>🆕 Novidade, {nome}: as notas dos fornecedores agora entram pelo sistema.</b> Em <b>📦 Estoque → “📄 Entrada por nota (XML)”</b>,
      escolha o arquivo .xml da nota (o mesmo que vai para o Invistto): lentes e materiais entram no estoque com lote e validade,
      e os boletos aparecem na aba <b>“Notas de fornecedor · boletos”</b> (marque ✔ Pago quando pagar). A nota de saída continua no Invistto por enquanto.
    </>,
  },
  {
    id: "novidade_nota_outra_pessoa", // 28/11/2026, pedido do Dr. Gelson
    para: (eu) => !!eu?.orientacao_cirurgica,
    texto: (nome) => <>
      <b>🆕 Novidade, {nome}:</b> na venda, se quem pagou <b>não é o paciente</b> (ex.: o filho pagou a lente do pai), marque
      <b> “🧾 Nota fiscal em nome de outra pessoa”</b> e coloque o nome e o CPF de quem pagou. A nota fiscal vai sair no nome dessa pessoa.
    </>,
  },
  {
    id: "novidade_whatsapp_responder", // 27/11/2026, pedido da Alessandra
    para: (eu) => !!eu?.orientacao_cirurgica,
    texto: (nome) => <>
      <b>🆕 Novidade, {nome}: agora dá para responder em cima de uma mensagem do paciente!</b> Passe o mouse na mensagem e
      clique em <b>“↩ Responder”</b> (embaixo dela). Escreva e envie: o paciente vê a sua resposta presa àquela pergunta,
      igual ao celular. Bom para quando ele manda várias perguntas seguidas.
    </>,
  },
  {
    id: "novidade_caixa_guia_rosa_fundo", // 27/11/2026, pedido da dona (Luana/Sol: fundo de troco e Guia Rosa)
    para: (eu) => (eu?.funcao === "recepcao" && !eu?.orientacao_cirurgica) || !!eu?.caixa_recebe_entrega,
    texto: (nome) => <>
      <b>🆕 Novidades no caixa, {nome}:</b> (1) no <b>Receber paciente</b>, se o paciente veio com a <b>guia rosa</b>, clique em
      <b> “🩷 Guia Rosa”</b> antes de marcar os exames: os valores da guia entram sozinhos. (2) O <b>fundo de troco</b> agora aparece
      separado do <b>dinheiro do dia</b>. Para levar dinheiro lá em cima, use <b>“💼 Levar dinheiro para cima”</b> e escolha
      <b> dinheiro do dia</b> ou <b>fundo de troco</b> (se levar os dois, faça duas entregas).
    </>,
  },
  {
    id: "novidade_whatsapp_enviei_errado", // 27/11/2026, pedido da dona (Alessandra mandou um arquivo errado)
    para: (eu) => !!eu?.orientacao_cirurgica,
    texto: (nome) => <>
      <b>🆕 Novidade, {nome}: mandou um arquivo errado no WhatsApp?</b> O WhatsApp oficial não deixa apagar, mas agora,
      embaixo da foto/áudio/documento que você enviou, tem o botão <b>“⚠️ Enviei errado”</b>: ele manda um aviso pedindo
      para o paciente desconsiderar, citando o arquivo. Depois é só mandar o certo pelo 📎. Em texto, o botão é
      <b> “✏️ Corrigir”</b>. Dica: confira o arquivo na pré-visualização antes de clicar em Enviar.
    </>,
  },
  {
    id: "novidade_mais_formas_pagamento", // 27/11/2026, pedido do Dr. Gelson
    para: (eu) => !!eu?.orientacao_cirurgica || eu?.funcao === "faturamento",
    texto: (nome) => <>
      <b>🆕 Novidade, {nome}: agora dá para registrar mais de uma forma de pagamento.</b> Se o paciente pagar, por exemplo,
      R$ 1.300 em dinheiro e R$ 900 no PIX, preencha a primeira forma e clique em <b>“➕ Pagou com mais de uma forma”</b> para
      acrescentar as outras — na <b>venda</b> e no <b>repasse</b>. Só a parte em dinheiro entra no caixa.
    </>,
  },
];

export function Novidades() {
  const { eu } = useAuth();
  const [pendentes, setPendentes] = useState<Novidade[]>([]);
  useEffect(() => {
    if (!eu) return;
    const minhas = NOVIDADES.filter((n) => n.para(eu));
    void Promise.all(minhas.map(async (n) => {
      const { data, error } = await supabase.rpc("guia_vezes", { p_guia: n.id, p_versao: 1 });
      return !error && Number(data ?? 0) === 0 ? n : null;
    })).then((r) => setPendentes(r.filter((x): x is Novidade => !!x)));
  }, [eu]);
  async function entendi(n: Novidade) {
    setPendentes((p) => p.filter((x) => x.id !== n.id));
    await supabase.rpc("guia_li", { p_guia: n.id, p_versao: 1 });
  }
  if (!pendentes.length) return null;
  const nome = (eu?.nome ?? "").split(" ")[0];
  return (
    <>
      {pendentes.map((n) => (
        <div key={n.id} className="painel nao-imprimir linha" style={{ background: "#e3f2fd", border: "2px solid #1565c0", marginBottom: 14, alignItems: "center", gap: 12 }}>
          <div style={{ flex: 1, lineHeight: 1.5 }}>{n.texto(nome)}</div>
          <button className="primario" onClick={() => entendi(n)}>Entendi</button>
        </div>
      ))}
    </>
  );
}
