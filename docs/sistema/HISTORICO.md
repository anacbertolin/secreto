# Histórico do sistema (memória do projeto)

Registro do que foi construído, decidido e combinado. **Leia antes de mexer no sistema.**
Mantenha atualizado: acrescente uma seção por dia de trabalho, no fim do arquivo.

---

## 14/11/2026 — Sistema v1 (substituto do Micrologos)

### Pedido da dona
Refazer internamente o Micrologos, com todas as telas e bases, de forma mais amigável e simples.
Primeira fase: **agenda, recepção, prontuário e exames**. A dona não tinha prints das telas; usamos o
levantamento público do Micrologos (branch `claude/stoic-johnson-8ky6di`, pasta `docs/micrologos/`).

### Onde está tudo
| O quê | Onde |
|---|---|
| Sistema no ar | https://sistema-production-addc59db.up.railway.app |
| Código das telas | `app/` (React + Vite + TypeScript) |
| Ramo do GitHub que vai ao ar | **`main`** (a partir do PR que junta o sistema; antes era `claude/trusting-tesla-e5u50x`) |
| Hospedagem | Railway, projeto `generous-smile`, serviço **`sistema`** (id `d327757c-981f-4f82-ae0e-7179625a7ea9`), pasta raiz `/app` |
| Banco | Supabase `secreto` (`ogflxjolbwrzayjtxvhj`, São Paulo) |
| Migrações | `supabase/migrations/0001`–`0008` (todas aplicadas) |
| Função de senhas | Edge Function `equipe-acesso` (código em `supabase/functions/equipe-acesso/`) |
| Página explicativa para a dona | https://claude.ai/artifact/HU3UqfDoG8kTyctA2vD137 |

Outros serviços do mesmo projeto Railway, que **não são do sistema** e em que não se deve mexer:
- `site`: site público, feito por outra sessão (ramo `claude/loving-clarke-acyn66`).
- `secreto`: só um rascunho ("staged"), nunca publicado. Não usar.

### Identidade visual
Consumed · Clínica de Olhos (site consumedolhos.com.br). Logo preto e branco com o "O" em forma de olho.
Cores do sistema: grafite `#1f2124` e azul `#0277bd`; fonte Roboto.
Logos em `app/public/` (`logo-branco.png`, `logo-escuro.png`, `icone.png`, `favicon.png`).
Dados da clínica em `app/src/lib/marca.ts`: Rua Coronel Bernardino de Melo, 1679, Centro, Nova Iguaçu/RJ,
CEP 26255-140, tel. (21) 2667-0532. **O CNPJ ainda falta**: a dona precisa informar.

### Módulos prontos (v1)
- **Agenda:** grade do dia por médico, montada por `horarios_profissional`; bloqueios; encaixe; confirmação
  com canal; remarcar; falta; cancelamento com motivo.
- **Recepção:** quadro do dia (a chegar / sala de espera com tempo / em atendimento / finalizados). Na chegada,
  confere convênio, plano, carteirinha e cadastro incompleto. Atualiza a cada 30 s.
- **Pacientes:** busca por nome, nome social, nome da mãe, CPF, telefone, nº do prontuário (e `prontuario_anterior`);
  cadastro completo com endereço pelo CEP (ViaCEP); ficha com abas Prontuário, Exames, Documentos,
  Agendamentos e Dados.
- **Consultório / PEP oftalmológico:** fila do médico; enfermagem faz a pré-consulta (AV, PIO, sinais vitais)
  e a refração; o médico faz anamnese, refração, exame (botão "exame normal"), CID-10 (≈100 códigos de
  oftalmologia em `app/src/lib/cid10.ts`), conduta, receita de óculos (copia da refração), receita de
  medicamentos, pedidos de exame, atestados e documentos. Finalizar trava; depois só adendo.
- **Exames e laudos:** fila de exames (pedidos + agenda tipo "exame") → execução com anexos (bucket `exames`,
  até 50 MB) → fila de laudos → laudo assinado (imutável) → impressão.
- **Impressão** (`/imprimir/:tipo/:id`): óculos, receita, pedidos, documento, laudo, com logo, dados da
  clínica e CRM do médico.
- **Cadastros:** Equipe (admin; botão 🔑 cria senha temporária), Horários e bloqueios, Convênios (com planos),
  Salas, Tipos de exame (15 já cadastrados), Modelos de texto.

### Perfis (funcao em `profissionais`)
| | Recepção | Enfermagem/técnico | Médico | Admin |
|---|---|---|---|---|
| Cadastro e agenda | sim | sim | sim | sim |
| Ler prontuário | não | sim | sim | não |
| Pré-consulta e refração | não | sim | sim | não |
| Consulta, CID, receitas, atestados | não | não | só o médico responsável | não |
| Executar exames | não | sim | sim | não |
| Laudar e assinar | não | não | sim | não |
| Horários, convênios, salas | sim | não | não | sim |
| Equipe e senhas | não | não | não | sim |

### Login
- E-mail + senha (Supabase Auth). O gatilho `somente_equipe` em `auth.users` só deixa criar conta para quem
  está ativo em `profissionais`. Sem cadastro público.
- O admin cria a senha temporária na tela Equipe, pela função `equipe-acesso`. No primeiro acesso a pessoa é
  obrigada a trocar a senha (`user_metadata.trocar_senha`).
- Conta da dona: `anacbertolin@yahoo.com.br`, função **admin** (por regra, admin não vê prontuário).
  A senha temporária foi entregue no chat; ela troca no primeiro acesso.
- O e-mail padrão do Supabase só envia para membros da organização. Para recuperar senha por e-mail para a
  equipe, seria preciso configurar SMTP próprio. Hoje a recuperação é feita pelo admin (🔑).

### Banco: o que cada migração fez
- **0001–0004** (sessão anterior): cadastros, agenda, prontuário estruturado, RLS por função, auditoria, índices.
- **0005:** `locais`, `horarios_profissional`, `bloqueios_agenda`; colunas da recepção em `agendamentos`
  (`chegada_em`, `chamado_em`…, preenchidas pelo gatilho `horarios_status`); um atendimento por agendamento;
  RPC `abrir_atendimento` (SECURITY DEFINER **de propósito**: a enfermagem abre em nome do médico);
  `exames_catalogo`, `exames_realizados` (laudo só por médico, imutável depois de assinado), `exame_arquivos`,
  bucket `exames`; `modelos_texto`; gatilho `somente_equipe`.
- **0006:** médico pode remover itens de um atendimento **ainda em andamento** (rascunho). Depois de
  finalizado, a trava impede.
- **0007:** o pedido de exame muda de situação (para "realizado") mesmo com o atendimento finalizado; o
  conteúdo do pedido continua travado.
- **0008 (importação do Micrologos):** `pacientes.prontuario_anterior`; `tg_auditoria` não grava durante
  `app.migracao = 'on'`; e-mail opcional para profissional inativo (check `profissionais_email_se_ativo`);
  `prontuario_legado` (só leitura, na linha do tempo, HTML mostrado como texto); `paciente_documentos` +
  bucket `documentos` (SHA-256; não se apaga); `convenio_planos` + `plano_id` em pacientes e agendamentos.

### Testes feitos
- Regras do banco testadas numa cópia local (Postgres 16 com o Supabase simulado) antes de cada migração.
- Teste completo no navegador (Playwright) com usuários de teste: recepção → enfermagem → médico →
  exame → laudo → impressão. Também foram testados celular, acesso anônimo bloqueado, cadastro externo
  bloqueado e usuário desativado sem acesso.
- Bugs achados e corrigidos: pedido de exame não virava "realizado" (0007); números de exemplo em cinza na
  refração, que confundiam (removidos); a agenda mostrava "fora do horário" enquanto carregava (agora mostra
  "Carregando…").

### Limpeza
- Dados de teste **apagados de vez** com autorização da dona: 3 usuários `teste.*@example.com`, o paciente
  fictício, a sala e a imagem de teste. Ficou uma linha "LIMPEZA" na auditoria.
- A função Edge `limpeza-teste` foi usada uma vez e está **desativada** (responde 410).
- O paciente **nº 3** ("Ana Carolina Bertolin…") foi criado pela conta da dona e **não é dado de teste nosso**.
  Pode colidir com a numeração do Micrologos; a sessão de migração trata com a dona antes da carga final.

### Combinado com a sessão de migração (session_01RxZddnh22LgcbmfJHGEQFc)
- Ela cuida da carga (ramo `claude/beautiful-meitner-8eu6jk`, pasta `migracao/`, schema privado
  `legacy_micrologos`, migração `0100_migracao_staging.sql`, bucket `migracao-micrologos`).
- **Decisão da dona:** o paciente mantém o **mesmo nº de prontuário** do Micrologos (carga com
  `OVERRIDING SYSTEM VALUE` + `setval`). `numero_prontuario` continua `generated always`.
- Cuidados na carga: `set local app.migracao = 'on'`; `atendimentos.agendamento_id` é único;
  `tg_bloquear_se_finalizado` impede itens em atendimento finalizado (inserir antes de finalizar ou usar
  `prontuario_legado`); `horarios_status` (inserir já com os horários); arquivos no bucket `documentos`
  com `origem = 'micrologos'`.
- **Avisar essa sessão** sempre que mudar a estrutura de pacientes, agenda ou atendimentos.

### Pendências
- [ ] Dona: informar o CNPJ (rodapé dos documentos).
- [ ] Dona: ligar "Leaked password protection" no painel do Supabase (Authentication → Policies).
- [ ] Opcional: domínio próprio (ex.: sistema.consumedolhos.com.br).
- [ ] Importação do histórico (sessão de migração).
- [ ] Próximos módulos sugeridos, nesta ordem: faturamento de convênios (TISS), assinatura digital
      ICP-Brasil, confirmação por WhatsApp, financeiro, centro cirúrgico/estoque, relatórios, portal do
      paciente, lista completa de CID-10 e de medicamentos.
- [x] Juntar o sistema ao `main` por PR e apontar o serviço `sistema` do Railway para o `main` (14/11).

### Avisos do Supabase que são esperados
- `abrir_atendimento` SECURITY DEFINER executável por usuários logados: é intencional.
- Tabelas de `legacy_micrologos` com RLS e sem políticas: são da sessão de migração, fechadas de propósito.
- "Índice não usado": normal enquanto o banco está vazio.

---

## 14/11/2026 (fim do dia): `main` como versão oficial
- A sessão do site criou o `main` (PR #1, aprovado pela dona) com o site e as migrações 0001–0004.
- A dona decidiu: o `main` é a versão oficial e toda mudança entra por PR.
- O sistema (telas + migrações 0005–0008 + histórico) foi mandado ao `main` por PR, sem conflitos.
  Depois da aprovação, o serviço `sistema` do Railway passa a publicar a partir do `main`.
- Atenção à **marca**: o sistema usa "Consumed · Clínica de Olhos" (como o site atual). Outra sessão
  (ramo `claude/youthful-cori-erycnr`) trocou a marca do site para "Hospital de Olhos da Baixada". Se a dona
  confirmar a troca de nome, ajustar também `app/src/lib/marca.ts` e os logos de `app/public/`.
- PR #2 juntou o sistema ao `main` (merge em 14/11). O serviço `sistema` do Railway passou a publicar a partir do `main`.
- **Autorização permanente da dona:** Claude aprova e faz o merge dos PRs e o deploy sozinho, sem pedir
  (detalhes do fluxo no CLAUDE.md, seção "Como as mudanças entram").

---

## 14/11/2026 (noite) — Faturamento de convênios v1
### O que entrou
- **Migrações 0009 e 0010** (aplicadas): nova função de equipe `faturamento` (vê contas, guias, lotes e o cadastro
  dos pacientes, **não** vê prontuário); `procedimentos` (código TUSS, tabela 22/19/20/18/00/98), `precos` (por
  convênio e plano, com data de vigência; convênio vazio = particular), `contas` (cada conta = uma guia: consulta,
  SP/SADT ou particular), `conta_itens` (com glosa e recurso por item) e `lotes`.
  Convênios ganharam código do prestador, "exige senha", prazo de retorno e regras de faturamento.
  Profissionais ganharam `cbo` (padrão 225265 para médico).
- **Contas automáticas:** na chegada do paciente (consulta → item padrão "Consulta em consultório" TUSS 10101012 com
  o preço da tabela); exame realizado → item numa guia SP/SADT separada (mesmo dia/paciente/convênio).
  Retorno não gera conta. Falta/cancelamento cancela a conta ainda aberta.
- **Travas:** conta faturada/paga/cancelada não muda itens (só glosa e recurso); cancelar exige motivo; conta
  cancelada não reabre.
- **Telas:** Faturamento (Contas com pendências, Lotes, Glosas e recursos, Produção por convênio e por médico),
  detalhe da conta (dados da guia, itens, receber particular), detalhe do lote (enviar com protocolo, registrar
  pagamento, planilha CSV), Procedimentos e preços (com vínculo tipo de exame → procedimento), impressão de guia
  de consulta / SP-SADT (espelho para conferência e assinatura), recibo particular e relação de guias do lote.
  Recepção pede a senha de autorização na chegada quando o convênio exige.
### Testes
- Regras do banco testadas na cópia local (Postgres 16): conta automática com preço, SP/SADT separada para exame,
  enfermagem e médico sem acesso às contas, faturamento sem acesso ao prontuário, trava após faturar, glosa
  permitida depois de faturar, cancelamento exige motivo, falta cancela conta aberta. Corrigido um erro na trava
  (a glosa era bloqueada por causa do campo calculado `valor_total`).
- **Telas não testadas no navegador com login real.** Criar usuários de teste exigia publicar a função de senhas
  com uma "chave mestra" temporária; o sistema de segurança bloqueou (com razão). Os 3 usuários TESTE criados para
  isso ficaram **desativados**, sem senha (não foram apagados para não mexer na auditoria).
  Próximo teste de tela: a dona cria um acesso de teste pela tela Equipe (🔑) ou testa ela mesma.
### Ainda não feito no faturamento (precisa de informação da clínica ou dos convênios)
- Arquivo XML TISS para envio eletrônico (cada operadora tem versão e regras próprias; validar com o convênio).
- Repasse médico (faltam as regras por médico).
- Integração com portal/Orizon, SUS (BPA/APAC), DMED, NFS-e.
- Tabela TUSS completa e preços: virão da importação do Micrologos (avisar a sessão de migração).

---

## 14/11/2026 (noite) — Relatórios e listas oficiais
### Listas
- **CID-10 completo** (DATASUS, 12.451 códigos) e **medicamentos com registro ativo na ANVISA** (8.805, dos quais
  200 de uso oftalmológico), gerados por `app/scripts/gerar_listas.py` a partir dos arquivos oficiais e servidos como
  `app/public/dados/cid10.json` e `medicamentos.json` (dados públicos, sem dados de paciente; carregados só quando
  alguém busca). Para atualizar: baixar os arquivos (links no topo do script) e rodar o script.
- Diagnóstico agora busca no CID-10 completo (os CIDs de oftalmologia mais usados aparecem primeiro).
- Receita de medicamentos busca na lista da ANVISA (oftálmicos primeiro, ⭐ favoritos da clínica) e faz a
  **conferência alergia × medicamento** (avisa se o nome ou o princípio ativo bate com uma alergia registrada).
- Detalhe: a ANVISA classifica latanoprosta/bimatoprosta como "PROSTAGLANDINAS"; o script trata como oftálmico.
### Relatórios (migração 0011 + tela Relatórios)
- Funções `rel_*` (SECURITY INVOKER: cada função de equipe só vê o que o RLS permite): agenda por médico/convênio/tipo
  (com % de falta), tempo de espera (média, 90% e atraso), pacientes que mais faltaram, pacientes novos por
  convênio/cidade, exames (realizados, laudados, horas até o laudo), produção por médico e diagnósticos mais
  frequentes. Anônimos não executam. Cada tabela exporta planilha e a página imprime.
- Testado na cópia local (cálculos de espera/atraso conferidos; recepção não vê diagnósticos; anônimo bloqueado).

---

## 15/11/2026 — WhatsApp oficial (API da Meta) v1
### Pedido da dona
Enviar e receber WhatsApp pelo sistema. Recomendação aceita: **API oficial da Meta (WhatsApp Cloud API), direto,
sem intermediário**, com um número brasileiro da clínica (chip novo ou fixo). Nada de Z-API/Evolution (não oficiais,
risco de banimento e de LGPD). A parte da conta na Meta (Business Manager com o CNPJ, verificação da empresa, número,
cartão) é feita pela dona.
### O que entrou
- **Migração 0012 `whatsapp`** (aplicada): `pacientes.whatsapp_autorizado` (null = não perguntado / true / false) +
  `whatsapp_autorizado_em` (gatilho); `whatsapp_conversas` (uma por número; liga sozinha ao paciente quando o número
  bate com UM paciente só — família com o mesmo celular fica para a recepção ligar); `whatsapp_mensagens`
  (`wa_id` único: a Meta reenvia avisos e não duplica); `whatsapp_modelos` (lembrete_consulta, retomar_conversa;
  nascem **desligados**); funções `whatsapp_receber`, `whatsapp_situacao`, `whatsapp_conversa`,
  `whatsapp_paciente_do_numero` (só a chave de serviço executa) e `telefone_whatsapp` (celular → 55DDD9XXXXXXXX).
- **RLS:** médico, enfermagem, recepção e admin LEEM conversas e mensagens; a equipe só pode mudar `nao_lidas`,
  `paciente_id` e `arquivada` (permissão por coluna). Ninguém da equipe cria/apaga mensagens: só as funções Edge.
  **Faturamento não vê** (pode haver conteúdo de saúde). Modelos: só admin altera (auditado).
- **Funções Edge:** `whatsapp-webhook` (verify_jwt **false**, quem chama é a Meta; confere a assinatura
  `X-Hub-Signature-256` com `WHATSAPP_APP_SECRET` e recusa tudo se o segredo não existir) e `whatsapp-enviar`
  (verify_jwt true; ações `estado`, `texto` (só dentro das 24 h), `retomar` (modelo), `lembretes` (só recepção/admin;
  `simular` conta antes), `midia` (baixa foto/áudio da Meta, ~30 dias)). Código em `supabase/functions/whatsapp-*`.
- **Lembrete com botões:** payload `CONFIRMAR:<agendamento>` / `REMARCAR:<agendamento>`. "Confirmar" muda o
  agendamento de `agendado` para `confirmado` (canal whatsapp) — só se o lembrete daquele agendamento foi mandado
  para aquele mesmo número. Lembrete só vai para quem tem `whatsapp_autorizado = true` e celular válido; não repete.
  Paciente que escreve SAIR/PARAR/STOP fica com `whatsapp_autorizado = false`.
- **Telas:** menu **WhatsApp** (lista de conversas, conversa estilo WhatsApp, atualiza a cada 10 s, ver fotos/áudios,
  ligar a paciente, arquivar, aviso da janela de 24 h + "Chamar o paciente de novo", botão **Lembretes de consulta**
  com prévia dos números, **Modelos** com os textos para cadastrar na Meta). Cadastro do paciente ganhou
  "Aceita receber mensagens pelo WhatsApp?". Ficha do paciente ganhou o botão 💬 WhatsApp.
### Testes
- Banco testado na cópia local (Postgres 16 + Supabase simulado): ligação do número com e sem o 9, família com o
  mesmo número sem ligação automática, botão Confirmar, reenvio duplicado da Meta, botão de agendamento que não foi
  mandado àquele número (ignorado), SAIR, situação não regride (lida → entregue), recepção não grava mensagem nem
  muda telefone nem chama as funções internas, faturamento não vê, anônimo bloqueado, só admin liga modelos.
- Webhook testado com avisos simulados da Meta (Deno): validação do endereço, assinatura falsa/ausente recusada,
  texto, botão, foto com legenda, situações lida/falhou, recusa tudo sem a chave secreta.
- Tela conferida no navegador com dados simulados (computador e celular). **Ainda sem teste com a Meta de verdade**
  (falta a conta da dona).
### Para ligar (falta a dona terminar a conta na Meta)
1. Segredos no Supabase (Edge Functions → Secrets): `WHATSAPP_TOKEN` (token permanente de usuário do sistema),
   `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` (frase combinada, 16+ letras).
   Use a ferramenta `create_edge_function_secret` (a dona digita o valor no painel; o valor nunca passa pelo chat).
2. Na Meta (app → WhatsApp → Configuração): URL de retorno
   `https://ogflxjolbwrzayjtxvhj.supabase.co/functions/v1/whatsapp-webhook`, token de verificação = o mesmo
   `WHATSAPP_VERIFY_TOKEN`; assinar o campo **messages**.
3. Cadastrar os 2 modelos (texto em WhatsApp → Modelos, categoria Utilidade, pt_BR, nomes `lembrete_consulta` e
   `retomar_conversa`; o lembrete tem 2 botões de resposta rápida: "Confirmar presença" e "Preciso remarcar").
   Depois da aprovação, a admin liga cada modelo na tela.
4. Testar: mandar "oi" do celular para o número da clínica → aparece na tela; responder; lembrete para um
   agendamento de teste e tocar "Confirmar".
### Pendências / ideias
- Os textos dos modelos citam "Consumed Clínica de Olhos": ajustar se a marca mudar para "Hospital de Olhos da Baixada".
- Envio automático diário dos lembretes (hoje é um botão, de propósito: cada lembrete custa e a recepção confere antes).
- Guardar fotos/documentos recebidos no Storage (hoje ficam na Meta por ~30 dias) e anexar à ficha do paciente.
- Avisar a sessão de migração: `pacientes` ganhou `whatsapp_autorizado` e `whatsapp_autorizado_em` (opcionais).

---

## 15/11/2026 — WhatsApp: acréscimos na tela (sessão "Interface de comunicação WhatsApp")
Feito por cima da tela da sessão do WhatsApp (PR anacbertolin/secreto#6), combinado entre as duas sessões.
- **Migração 0013 `whatsapp_tela`** (aplicada): `whatsapp_conversas.responsavel_id` (quem da equipe está cuidando,
  a equipe pode alterar só essa coluna a mais) e as tabelas `whatsapp_conversas` / `whatsapp_mensagens` na publicação
  `supabase_realtime` (o Realtime respeita o RLS). Advisors: nada novo.
- **Quem cuida da conversa:** botão Assumir / Soltar no topo da conversa. Quem responde uma conversa sem dono a assume
  sozinho. Filtros Todas / Minhas / Sem responsável na lista.
- **Ao vivo:** lista e conversa atualizam pelo Realtime na hora (a checagem a cada 10 s continua como reserva).
- **Aviso de mensagem nova:** contador de não lidas no menu e no título da aba, com som e aviso do computador
  (botão "🔔 Avisar quando chegar mensagem"). Fica em `useNaoLidas` (`app/src/lib/whatsapp.ts`).
- **Ficha ao lado da conversa** (telas largas): dados do paciente, se aceita WhatsApp e os próximos agendamentos.
- **Quem usa:** decisão da dona (15/11): **todos da equipe veem as conversas; só a recepção e a administração
  respondem.** Médico e enfermagem abrem a tela só para ler: não escrevem, não assumem, não arquivam, não ligam a
  paciente e, ao abrir, a conversa NÃO é marcada como lida (para não sumir o aviso da recepção). O contador e o som
  de mensagem nova aparecem só para recepção e administração. Fechar o envio também na função/banco: sessão do WhatsApp.
- Testado com dados simulados no navegador (sem login real): lista, filtros, assumir, janela de 24 h, ficha.

### 15/11/2026 (mais tarde) — quem vê e quem atende (migração 0014)
- **Decisão da dona:** "Quem usa para atender o cliente é a recepção, mas todos devem poder ver as conversas, até
  para ajudar a gerir o negócio."
- **Migração 0014 `whatsapp_todos_veem`** (aplicada): conversas, mensagens e modelos são lidos por médico,
  enfermagem, recepção, admin **e faturamento**. Mexer na conversa (marcar lida, ligar paciente, arquivar,
  responsável) só recepção e admin, para quem só olha não zerar as não lidas da recepção. Testado no banco real dentro
  de uma transação desfeita: faturamento e médico veem e não alteram; recepção altera.
- **whatsapp-enviar (versão 2):** `estado` e `midia` para toda a equipe ativa; `texto`, `retomar` e `lembretes` só
  recepção e admin.
- Botão 💬 WhatsApp da ficha aparece para todos. A tela `/whatsapp` está com a sessão "Interface de comunicação
  WhatsApp" (session_01RxZddpBY3PXj2AGWj8jLji): ela acrescenta responsável, Realtime (migração 0013_whatsapp_tela),
  contador de não lidas e ficha ao lado; combinado que o menu fica para todos e os botões de enviar só para recepção/admin.
- **Migração 0015 `whatsapp_arquivada_sem_responsavel`** (aplicada, combinada com a sessão da tela): quando uma
  conversa ARQUIVADA recebe mensagem nova, ela volta sem responsável (`responsavel_id = null`). Fora isso, a conversa
  continua com quem assumiu. Testado no banco real numa transação desfeita.
- **Decisão confirmada pela dona (15/11, pela sessão da tela):** o **faturamento continua vendo** as conversas do
  WhatsApp, mesmo sabendo que podem ter conteúdo de saúde. Não restringir sem falar com ela.
- Ligar a conta da Meta (segredos, webhook, modelos) fica com a sessão do WhatsApp/Meta
  (session_01RxZddmtjCEn8oxqqbwNeAm). Passo a passo para a dona: https://claude.ai/artifact/6JGfvWQ9aQ2jtNmr1T7zew

---

## 15/11/2026 — Melhorias para o médico e o fluxo da clínica (sessão "melhorias", ramo `claude/eloquent-newton-c7128m`)
### Pedido da dona
Implantar, por ordem de prioridade e sem pedir licença a cada passo, as melhorias levantadas no brainstorm (fluxo do dia,
evolução do paciente, busca ativa, cirurgias/injeções, protocolos). **Cuidado pedido por ela: nada pode impedir a
migração do Micrologos.** Regra seguida em todas as fases: só tabelas novas e colunas opcionais; nenhuma coluna
existente muda; todo gatilho novo em tabela existente ignora `app.migracao = 'on'`.
Numeração: as migrações desta sessão começam em **0020** (a 0016 em diante fica livre para a sessão do WhatsApp, que
aplicou `whatsapp_extrator` no banco e ainda não mandou o arquivo para o `main`).

### Fase 1 — Etapas do paciente, cronômetro de dilatação e TV de chamada (migração 0020, aplicada)
- `agendamentos` ganhou colunas opcionais: `etapa` (pre_consulta / dilatando / pronto_medico / exames), `etapa_em`,
  `dilatacao_inicio_em`, `dilatacao_minutos` (padrão 30), `dilatacao_colirio`, `dilatacao_olho`, `chamada_em`,
  `chamada_local`. Gatilho `etapa_fluxo` grava as horas com o relógio do servidor. Sem regra nova de acesso (a equipe
  já podia alterar agendamentos).
- **Telas:** Recepção (sala de espera mostra a etapa, o cronômetro e botões 💧 Dilatar / ✅ Pronto / 📢 Chamar; botão
  "📺 TV de chamada"), Consultório (fila põe primeiro quem está pronto ou já dilatou), barra de etapas dentro do
  atendimento, e **`/painel-tv`** (tela cheia para a TV: nome grande, sala, últimas chamadas, aviso sonoro e voz em
  português; mostra só primeiro + último nome). Código: `app/src/lib/fluxo.ts`, `app/src/components/Fluxo.tsx`,
  `app/src/pages/PainelTV.tsx`.
- **Para a sessão de migração:** nada a fazer. As colunas novas ficam vazias nos agendamentos antigos.
- Testes: banco de teste local (Postgres 16) com as 16 migrações; gatilho conferido (hora do servidor, padrão 30 min,
  modo migração intacto). Telas conferidas no navegador com dados simulados (recepção, consultório, TV).
- Para usar a TV: num computador ligado à TV, entrar com um login da recepção e abrir `/painel-tv`; tocar uma vez na
  tela para liberar o som.

---

## 15/11/2026 — Assistente (extrator) do WhatsApp
### Pedido da dona
"Um extrator das conversas de WhatsApp para quando elas estiverem conectadas: ler as conversas e agendar os pacientes
automaticamente, depois analisar a qualidade do atendimento e, por fim, preparar para automatizarmos com um robô
(entender que conteúdo precisamos ter para um robô fazer o trabalho)."
### Como funciona
- A cada 10 min o banco (pg_cron + pg_net) chama a função Edge **`whatsapp-extrator`** — só se o assistente estiver
  ligado e houver conversa com mensagem nova parada há N minutos (padrão 20). A função lê o trecho novo (+12 mensagens
  de contexto) e manda para a IA (Claude, `claude-opus-5-5`, esforço médio, resposta em JSON validado) uma única vez,
  que devolve: pedidos de agendamento, notas de qualidade, perguntas para a base do robô, resumo e intenções.
- **Agendamento automático** (regras no código, não na IA): só marca quando a conversa tem dia + hora + médico
  combinados (`acordo_fechado`), certeza ≥ 85%, horário futuro, dentro de `horarios_profissional`, sem bloqueio e livre
  (a trava `agenda_sem_conflito` confere). Paciente: acha pelo número/nome; homônimo com outro telefone → pendência;
  paciente novo com nome completo → cadastro simples (nome, telefone, observação "conferir na chegada").
  Se a recepção já marcou o mesmo paciente/médico/dia → "resolvido". Remarcar e cancelar sempre ficam para a recepção.
- **Qualidade:** tempo de resposta medido pelo sistema (mensagens automáticas não contam) + notas da IA
  (cordialidade, clareza, resolução, informação correta), pontos positivos/a melhorar e sugestão.
- **Robô:** `bot_conhecimento` junta perguntas iguais (a IA recebe a lista e reaproveita o id), conta vezes e
  "lacunas" (a equipe não soube responder). A admin escreve e **aprova** a resposta que o robô dará; marca o que
  precisa de pessoa. Exemplos guardados sem nomes/números.
- **Privacidade:** antes de ir para a IA, CPF/telefones/e-mails/números longos viram marcadores, atendentes viram
  "Atendente 1", do paciente vai só o primeiro nome. O texto das conversas é processado pela Anthropic (EUA); os
  resultados ficam só no Supabase (São Paulo). A dona precisa estar de acordo antes de ligar (ver pendências).
### O que entrou
- **Migração 0016 `whatsapp_extrator`** (aplicada): `whatsapp_extrator_config` (1 linha; nasce **desligado**),
  `whatsapp_extrator_estado` (até onde cada conversa foi lida; erros e tentativas), `whatsapp_analises`,
  `whatsapp_pedidos_agendamento`, `whatsapp_avaliacoes`, `bot_conhecimento`, visão `bot_prontidao`; funções
  `whatsapp_extrator_pegar` (fila com `skip locked`), `whatsapp_extrator_pacientes_do_numero`,
  `bot_conhecimento_registrar`, `whatsapp_extrator_chave_ok` (só chave de serviço); `interno.extrator_chave`
  (chave aleatória gerada no banco, usada pelo pg_cron — nunca passou pelo chat); tarefa pg_cron `whatsapp-extrator`.
  **0017**: índice + quem mudou a configuração.
- **RLS:** pedidos e análises → recepção e admin (recepção resolve/descarta); avaliações → **só admin**;
  base do robô → recepção e admin leem, só admin edita/aprova; configuração → admin altera.
- **Função Edge `whatsapp-extrator`** (verify_jwt false, autenticação própria: chave do agendador ou login de
  recepção/admin). Ações: `estado`, `rodar` (admin), `analisar` {conversa_id}. Código em
  `supabase/functions/whatsapp-extrator/` (`logica.ts` tem as regras puras; testes em `logica_test.ts`).
- **Tela `/whatsapp/assistente`** (menu "🤖 Assistente do WhatsApp", recepção e admin): abas Pedidos de agendamento
  (botão Agendar abre o formulário já preenchido), Qualidade (admin), Preparação do robô, Configuração (admin).
### Testes
- Banco real em transação desfeita: fila (pega uma vez, não pega de novo enquanto em processo), "tem trabalho" só
  ligado, soma de perguntas repetidas, chave certa/errada, admin vê/aprova, pessoa de fora não vê nada.
- Regras puras (Deno): máscara de CPF/telefone/e-mail sem estragar datas, tempos de resposta, fuso de Brasília,
  encaixe no horário do médico (vigência, fim da faixa), nomes, telefone.
- Função publicada: chave falsa → 401; sem login → 401; chave certa sem a chave da IA → 503 "falta a chave".
- Tela conferida no navegador com dados simulados (computador). **Ainda sem teste com a IA de verdade** (falta a
  chave) nem com conversas reais (falta a Meta).
### Pendências
- [ ] Dona: decidir se aceita que o texto das conversas seja processado pela Anthropic (EUA). Se sim, criar a chave
      em console.anthropic.com e cadastrar no Supabase como segredo `ANTHROPIC_API_KEY` (pelo painel; nunca no chat).
- [ ] Depois da chave: rodar "analisar" numa conversa de teste e conferir o resultado; então ligar na tela.
- [ ] Cadastrar médicos ativos e **horários** (Cadastros → Horários): sem isso o agendamento automático vira pendência.
- [ ] Ideia: importar conversas antigas exportadas do WhatsApp do celular (.txt) para já montar a base do robô.
- [ ] Ideia (próxima fase): o robô em si — responder sozinho com as respostas aprovadas e marcar horários livres.

### Fase 2 — Evolução do paciente em gráficos (sem mudança no banco)
- Aba **📈 Evolução** na ficha do paciente e dentro do atendimento: gráficos de **PIO** (aplanação quando houver, senão a
  da pré-consulta; linha de referência 21 mmHg), **acuidade visual** melhor corrigida (Snellen "20/40" e decimal
  "0,5" viram decimal; conta dedos/vultos aparecem só na tabela) e **grau** (equivalente esférico; prioridade
  dinâmica → estática → autorrefração → lensometria). Resumo da PIO (última, primeira, maior) e botão "Ver em tabela".
- Cores OD azul `#2a78d6` / OE laranja `#eb6834` (validadas para daltonismo) + formas diferentes (círculo/quadrado).
- Código: `app/src/components/Grafico.tsx` (gráfico SVG reutilizável) e `app/src/components/Evolucao.tsx`.
- O prontuário antigo do Micrologos (texto livre) não entra nos gráficos; se a carga trouxer PIO/AV em campos
  estruturados, dá para incluir depois.

### Fase 3 — Acompanhamento de doenças crônicas e busca ativa (migração 0021, aplicada)
- **`seguimentos`**: o médico marca que o paciente deve voltar a cada X dias (glaucoma 4 meses, DMRI 3, retinopatia
  diabética 4, diabetes sem retinopatia 1 ano…) e a **PIO alvo** (aparece como linha tracejada no gráfico de PIO).
  Médico e enfermagem leem; só médico cria/edita; ninguém apaga (encerra com motivo). Um ativo por condição.
- **`busca_ativa_contatos`**: cada tentativa de contato (ligação/WhatsApp; resultado: agendou, não atendeu, número
  errado, mudou de cidade, faleceu…). Equipe (menos faturamento) lê e registra em nome próprio.
- **`busca_ativa(tolerância)`**: lista quem passou do prazo e **não tem consulta marcada**. A "última consulta" é
  calculada na hora com atendimentos, agendamentos atendidos **e o prontuário antigo do Micrologos**. SECURITY DEFINER
  **de propósito** (aviso do Supabase esperado): a recepção precisa saber quem ligar sem ler o prontuário; a doença
  só vem para médico/enfermagem (para os outros vem "acompanhamento"). Resultados "recusou / acompanha em outro
  lugar / mudou de cidade / faleceu" tiram o paciente da lista.
- **`busca_ativa_sugestoes()`** (INVOKER): pacientes com CID crônico (H40/H42, H36.0/E1x.3, E10–E14, H35.3, H18.6,
  H20/H30) que ainda não estão em acompanhamento.
- **Telas:** menu **📞 Busca ativa** (atrasados com ligar/WhatsApp/registrar contato/📅 agendar — agendar já registra o
  contato "agendou"; aba Sugestões para médico/enfermagem) e caixa **🔔 Acompanhamento** no topo da aba Evolução.
- **Para a sessão de migração:** nada a fazer. Se a carga trouxer diagnósticos estruturados (CID), eles alimentam as
  sugestões; se trouxer "retorno em X meses", dá para criar `seguimentos` em lote depois (combinar com a dona).
- Testes no banco local: atrasado aparece; em dia e com consulta marcada não; paciente só com prontuário antigo
  aparece com a data antiga; recepção vê sem a doença e não lê `seguimentos`; faturamento e anônimo bloqueados;
  contato em nome de outra pessoa bloqueado. Telas conferidas com dados simulados (médico e recepção).

---

## 15/11/2026 — Regra de idioma
- A dona pediu: **sempre falar em português** (respostas, resumos, PRs e textos para ela). Registrado no topo do CLAUDE.md.

### Fase 4 — Centro cirúrgico, LIO e injeções intravítreas (migração 0022, aplicada)
- **`cirurgias`**: indicação → aguardando autorização → autorizada → agendada → realizada (ou cancelada com motivo).
  Data/sala/equipe/anestesia, convênio e senha, **biometria** (comprimento axial, K1/K2, ACD, fórmula, refração alvo) e
  **LIO com fabricante/modelo/dioptria/lote/série/validade/registro ANVISA** (rastreabilidade), **checklist de cirurgia
  segura (OMS)** em 3 momentos (guardado em `checklist` jsonb com a hora de cada item), ato cirúrgico (início/fim,
  descrição, intercorrências). Gatilho `regras`: só médico finaliza, exige descrição, hora do servidor; **finalizada
  não muda** (como o laudo). Ignora `app.migracao = 'on'` (permite carregar cirurgias antigas já finalizadas).
- **`injecoes_intravitreas`**: olho, medicamento (aflibercepte, ranibizumabe, bevacizumabe, faricimabe…), lote
  (obrigatório na tela), validade (tela bloqueia vencido), protocolo, próxima em X semanas, CID/indicação, senha.
  View `injecoes_resumo` (nº na série por olho e próxima prevista) e função `injecoes_pendentes()` (atrasadas/próximas,
  com consulta marcada ou não). Ambas SECURITY INVOKER.
- Acesso: médico e enfermagem leem e registram; só médico finaliza; ninguém apaga. Recepção e faturamento não veem.
- **Telas:** menu **🏥 Centro cirúrgico** (Mapa do dia, Fila de indicações, 💉 Injeções atrasadas/próximas, Realizadas),
  ficha da cirurgia `/cirurgias/:id` (com impressão e, ao finalizar, sugestão de retornos de 1, 7 e 30 dias que abrem
  o agendamento já preenchido) e aba **Cirurgias e injeções** na ficha do paciente.
- **Para a sessão de migração:** nada obrigatório. Se o Micrologos tiver cirurgias/LIO estruturadas, dá para carregar
  em `cirurgias` com `status = 'realizada'` e `finalizada_em` dentro de `app.migracao = 'on'`.
- Testes no banco local: enfermagem não finaliza; finalizar sem descrição bloqueado; alterar depois de finalizada
  bloqueado; série e próxima injeção calculadas; recepção não vê; carga antiga finalizada aceita.
- Ainda não feito: faturamento automático da cirurgia (guia SP/SADT) e estoque de lentes/medicamentos — combinar com
  a dona e com a sessão do faturamento.

---

## 15/11/2026 — Assistente do WhatsApp: parâmetros pedidos pela dona (migração 0018)
- Dona **de acordo** com o envio do texto das conversas (mascarado) à Anthropic para análise.
- **Modelo da IA** virou opção na tela (Configuração): padrão **Claude Sonnet 5.5**; também Opus 5.5 e Haiku 5.5.
- **Horário padrão da clínica** (Configuração): dias, abre/fecha e duração da consulta (padrão seg–sex, 8h–18h, 20 min).
  Vale para o médico sem horário próprio em `horarios_profissional`; quem tem horário próprio segue o dele.
- Migração **0018 `whatsapp_extrator_parametros`** (aplicada): colunas novas na configuração + trava dos modelos aceitos.
  Função `whatsapp-extrator` versão 2 publicada.
- Créditos: a assinatura do Claude (chat) não paga uso pela API; a extração usa créditos pré-pagos do Console da
  Anthropic (console.anthropic.com), com o segredo `ANTHROPIC_API_KEY` no Supabase.

### Fase 5 — Protocolos de consulta e folha de colírios em letra grande (migração 0023, aplicada)
- Botão **📋 Protocolo** no atendimento (só o médico responsável, com o atendimento aberto). Oito protocolos prontos no
  código (`app/src/components/Protocolos.tsx`): rotina/refração, retorno de glaucoma, pré-operatório de catarata,
  pós-operatório de 1º dia, rastreio de retinopatia diabética, DMRI/injeção, olho seco, primeira consulta infantil.
  Preenche **só campos vazios** (anamnese, conduta, orientações, retorno, exame), cria os pedidos de exame que faltam e,
  se marcado, o acompanhamento (busca ativa). "💾 Salvar esta consulta como protocolo" grava em **`protocolos_consulta`**
  (nova; médico e enfermagem veem os compartilhados e os próprios; só o dono altera; aviso para não salvar dado pessoal).
- **Folha "Meus colírios"** (`/imprimir/colirios/:atendimento`, botão "👁️ Horários (letra grande)" na receita): só os
  itens de uso ocular, nome e olho em letra grande, horários calculados da posologia (8/8h, 12/12h, "4x ao dia",
  "ao deitar"…; intervalos curtos só das 6h às 22h; o que não entender fica com horário em branco) e quadradinhos
  para marcar 7 dias, mais as dicas de como pingar e o telefone da clínica.
- Testes: regras da tabela no banco local (outro médico não vê o privado nem altera; enfermagem não cria);
  leitor de posologia conferido com 9 exemplos; telas conferidas com dados simulados.

### Resumo do dia (15/11, sessão "melhorias") e próximos passos sugeridos
- Entraram no ar: PR anacbertolin/secreto#12 (fluxo/dilatação/TV), #14 (evolução), #15 (busca ativa), #17 (centro
  cirúrgico/injeções) e o PR desta fase. Migrações 0020–0023, todas aditivas (sem risco para a carga do Micrologos).
- Nenhuma tela nova foi testada com login real (regra do projeto: precisa de acesso de teste criado pela dona).
- Ideias da lista que ficam para depois (dependem de decisão/contrato da dona ou de terceiros):
  receita digital com certificado ICP-Brasil (Memed ou prescrição do CFM), ligação dos aparelhos (autorrefrator,
  tonômetro, OCT, biômetro — depende das marcas/modelos), IA de ditado/resumo do prontuário (LGPD + aval), portal do
  paciente, faturamento automático da cirurgia (falar com a sessão do faturamento), estoque de lentes/medicamentos,
  desenho do fundo de olho, comparação lado a lado de imagens de exames, RNDS.

---

## 15/11/2026 (tarde) — Rodada 2 da sessão "melhorias" (dona pediu: "segue com todas as frentes")

### Estoque e faturamento automático de cirurgias e injeções (migração 0024, aplicada)
- **`estoque_itens`** (lente por modelo+dioptria, medicamento, material; código para faturar; estoque mínimo),
  **`estoque_lotes`** (lote, nº de série da lente — único por item —, validade, NF, custo, consignado) e
  **`estoque_movimentos`** (entrada/saída/ajuste/perda/devolução; não se altera nem apaga; ajuste e perda exigem
  motivo). View **`estoque_saldos`** (INVOKER). Leem: médico, enfermagem, admin, faturamento. Cadastram: enfermagem,
  admin (faturamento só liga o código de faturamento). Movimentos em nome próprio.
- **Saída automática:** cirurgia finalizada baixa a lente pelo lote/série; injeção registrada baixa o medicamento pelo
  lote. Lote que não está no estoque não bloqueia nada (só não baixa).
- **Faturamento automático:** `cirurgias.procedimento_id` e `injecoes_intravitreas.procedimento_id`/`convenio_id`
  (novas, opcionais). Ao finalizar/registrar, `interno.conta_do_dia` abre (ou reaproveita, mesmo dia + convênio +
  **mesma senha**) uma conta SP/SADT ou particular e lança o procedimento e a lente/medicamento (se o item do estoque
  tiver código). Preço pela tabela de preços (gatilho da 0010). Mesmo modelo de `tg_exame_conta`.
  **Avisar a sessão do faturamento** (contas criadas por cirurgia/injeção não têm `agendamento_id`).
- Gatilhos ignoram `app.migracao = 'on'`: cirurgias antigas carregadas não geram conta nem baixa.
- **Telas:** menu **📦 Estoque** (saldos por lote com alertas de vencimento e de mínimo, itens, movimentos, entrada de
  lote com série por lente, ajuste/perda); na cirurgia, **"📦 Escolher lente do estoque"** (as mais próximas da dioptria
  primeiro) e "Código para faturar"; na injeção, lote sugerido do estoque e código para faturar.
- Testes no banco local: baixa de lente e medicamento; conta com preços certos; injeção e cirurgia em guias
  separadas (senhas diferentes); movimento não se apaga; ajuste sem motivo bloqueado; recepção não vê; carga antiga
  não gera conta.

### Código de autenticidade (QR) nos documentos (migração 0025, aplicada)
- **`documentos_verificacao`** (código de 12 caracteres aleatórios, tipo, documento, resumo). Toda impressão de receita de
  óculos, receita, documento/atestado, laudo e pedido de exames chama **`documento_codigo(tipo, id)`** (SECURITY DEFINER,
  só médico/enfermagem; o mesmo documento devolve sempre o mesmo código) e mostra um **QR** no rodapé
  (`app/src/components/Autenticidade.tsx`, biblioteca `qrcode` 1.5.4). Se der erro, imprime sem o selo.
- Página pública **`/verificar/<código>`** (sem login; `app/src/pages/Verificar.tsx`) chama
  **`verificar_documento(código)`** (SECURITY DEFINER **executável por anônimo, de propósito**: é para ótica, farmácia e
  empresas). Mostra só: tipo, data, médico e CRM, **nome do paciente abreviado**, graus (óculos), medicamentos (receita),
  dias de afastamento (atestado, **sem CID nem texto**), nome do exame (laudo), lista de exames (pedidos). Médico pode
  marcar um código como cancelado (`cancelado`, `motivo_cancelamento`). Avisos do Supabase esperados:
  `verificar_documento` (anon) e `documento_codigo` (authenticated).
- Isto **não substitui a assinatura digital ICP-Brasil** (que dá validade jurídica à receita eletrônica); é uma conferência
  de autenticidade do papel. A assinatura ICP depende do certificado dos médicos e de escolher o serviço (pendente da dona).

### Desenho do olho e comparação de exames (migração 0026, aplicada)
- **`desenhos_oculares`** (atendimento, olho, tipo fundo/segmento anterior, traços em JSON 0–100, legenda). Usa a mesma trava
  `tg_bloquear_se_finalizado` (finalizado não muda). Médico desenha/edita/remove rascunho; enfermagem vê.
- Aba **Desenho** no atendimento (`app/src/components/pep/Desenho.tsx`): diagrama do fundo de olho com o disco óptico do lado
  certo (OD à direita, OE à esquerda), equador e ora serrata pontilhados, horas do relógio; cores padrão (vermelho, azul,
  verde, preto, amarelo, roxo), espessuras, desfazer, limpar; mouse, dedo e caneta.
- **Comparar exames** (sem mudança no banco): na ficha do paciente → aba Exames, marcar 2 e "🔀 Comparar" mostra imagens/PDF e
  laudo lado a lado (`app/src/components/CompararExames.tsx`).

## 15/11/2026 — Assistente do WhatsApp pelo plano do Claude (migração 0019)
- **Decisão da dona:** não usar chave de API; usar o **plano do Claude** da conta, por **tarefa agendada** (como ela já
  faz em outro sistema). Modelo: **Sonnet 5.5**. A dona está de acordo com o envio do texto mascarado.
- **Migração 0019 `whatsapp_extrator_plano_claude`** (aplicada): a lógica saiu da função Edge e foi para o banco.
  `whatsapp_extrator_preparar(n)` separa até n conversas paradas e devolve instruções + referências + texto já mascarado
  (`interno.mascarar`); `whatsapp_extrator_gravar(conversa, ate, json, modelo)` confere o formato e aplica as mesmas
  regras (`interno.extrator_decidir`: paciente, horário próprio ou padrão, bloqueio, já marcado, cria cadastro e marca
  juntos — se a marcação falhar, o cadastro é desfeito); `whatsapp_extrator_falhou`, `whatsapp_extrator_concluir_rodada`
  (resumo na tela). Só a chave de serviço / dono do banco executa. O agendador pg_cron antigo foi **desligado**.
  A função Edge `whatsapp-extrator` ficou parada (serve se um dia usarem chave de API).
- **Tela:** Configuração mostra "última passagem" e o resumo da rodada; não pede mais chave.
  Privacidade: orientar a deixar desligado "Ajudar a melhorar o Claude" na conta usada.
- **Testes** (banco local com todas as migrações + Supabase simulado): preparar/gravar ponta a ponta e 12 casos de
  agenda (novo paciente, horário ocupado sem deixar cadastro, sábado fora do padrão, família no mesmo número, nome da
  filha, homônimo com/sem nascimento, já marcado, bloqueio, remarcar, horário próprio fora/dentro). Banco real: funções
  criadas, agendador antigo removido, equipe sem permissão de chamar as funções, advisors sem aviso novo desta parte.
- **Tarefa agendada:** texto em `docs/sistema/assistente-tarefa-agendada.md`. Criada com o "pode criar" da dona
  (id `trig_01LZifj2S2htrZMt1RXH5Hkc`, Sonnet 5.5, 7h–20h de hora em hora). A organização não deixa a sessão anexar
  conectores: a dona ligou o Supabase na tarefa pelo claude.ai (também ficou marcado o Railway, que a tarefa não usa).
  Teste em 15/11 12:04 UTC: entrou no banco, viu "desligado" e gravou o resumo.
- **Teste completo no banco real (15/11, autorizado pela dona):** médico, conversa e mensagens "TESTE". A tarefa (Sonnet)
  analisou: marcou qua 18/11 10:00–10:20 (horário padrão, 20 min), criou o cadastro com o telefone da conversa (CPF não
  foi para a IA), nota 6 com pontos a melhorar coerentes, e registrou 2 perguntas sem resposta da equipe (Unimed e preço
  particular). Tudo apagado depois (linha "LIMPEZA" na auditoria) e o assistente ficou **desligado**.
- **Tarefa PAUSADA** a pedido da dona até o WhatsApp da Meta estar conectado. Para usar: reativar a tarefa
  (`update_trigger enabled=true`) e apertar "Ligar o assistente" na tela. Pendência da dona: desmarcar o conector
  Railway da tarefa (só dá pelo claude.ai).

### Resumo do prontuário por IA — NASCE DESLIGADO (migração 0027 + função Edge `prontuario-resumo`, aplicadas)
- **`ia_prontuario_config`** (linha única, `ligado = false`). Só admin liga, na tela **Cadastros → ✨ Inteligência artificial**
  (`app/src/pages/ConfigIA.tsx`, com confirmação explicando o envio à Anthropic/EUA). **Pendente: aval da dona.**
- Função **`prontuario-resumo`** (verify_jwt true; código em `supabase/functions/prontuario-resumo/`): só médico/enfermagem;
  lê o histórico **com o token de quem pediu** (chave publicável → o RLS vale; não usa a chave de serviço); manda à IA
  idade, sexo e dados clínicos das 30 consultas mais recentes + 15 registros do Micrologos + alergias, medicamentos,
  antecedentes, acompanhamentos, cirurgias, injeções e exames. **Não manda** nome, CPF, telefone, endereço, nome da mãe;
  e-mails, números ≥ 7 dígitos (cartão SUS antes do CPF), CPF, telefone e nomes do paciente/mãe nos textos viram
  marcadores. Modelo `claude-opus-5-5`, effort medium, saída estruturada (JSON schema), fallback de recusa
  (`server-side-fallback-2026-07-01`, `fallbacks: "default"`). Nada é guardado; `registrar_leitura` grava o pedido.
- Botão **✨ Resumo (IA)** na ficha e no atendimento (`app/src/components/ResumoIA.tsx`) só aparece com a IA ligada.
- Usa o mesmo segredo `ANTHROPIC_API_KEY` do assistente do WhatsApp.
- **Não testado com a IA de verdade** (desligada; sem acesso ao Supabase/Anthropic a partir da sessão). Testado: mascaramento
  com exemplos, build das telas, sintaxe da função; a publicação no Supabase compilou (versão 1, ACTIVE).

### Portal do paciente por link seguro (migração 0028, aplicada)
- **`portal_links`** (token aleatório de 32 caracteres, vale 7 dias, revogável, conta acessos e tentativas). Botão
  **🔗 Portal do paciente** na ficha (`app/src/components/PortalLink.tsx`; médico, enfermagem, recepção, admin): gera o link
  (`portal_criar_link`, SECURITY DEFINER; exige data de nascimento cadastrada), copia a mensagem pronta para colar no
  WhatsApp, lista e cancela links.
- Página pública **`/portal/<token>`** (`app/src/pages/Portal.tsx`, letra grande, celular): o paciente digita a **data de
  nascimento**; `portal_abrir` (SECURITY DEFINER **executável por anônimo, de propósito**; 5 erros bloqueiam o link) devolve
  primeiro nome, próximas consultas e, dos últimos 180 dias e **só de atendimentos finalizados**: receitas de óculos, receitas
  **simples** (controle especial/antimicrobiano só em papel), atestados/declarações (sem termo de consentimento), pedidos
  ainda não feitos e laudos assinados — cada um com o código de autenticidade, se já foi impresso. Cada abertura vai para
  `log_auditoria` ("Paciente abriu o portal").
- Avisos do Supabase esperados: `portal_abrir` (anon) e `portal_criar_link` (authenticated).
- Envio automático do link por modelo do WhatsApp: não feito (depende de modelo aprovado na Meta; sessão do WhatsApp).
- Testes no banco local: sem data de nascimento não gera; faturamento não gera; atendimento aberto não aparece; só receita
  simples; data errada conta tentativa; 5 erros bloqueiam; anônimo não lê a tabela; aberturas auditadas. Tela conferida no
  celular (simulado).

### Pendências desta sessão (precisam da dona)
- **Aval para ligar o resumo por IA** (Cadastros → Inteligência artificial) e a chave `ANTHROPIC_API_KEY` no Supabase.
- **Receita digital com assinatura ICP-Brasil:** escolher o serviço (Memed, prescrição eletrônica do CFM ou outro) e os
  médicos terem certificado digital (e-CPF/e-CRM, A1 ou em nuvem).
- **Integração com os aparelhos:** lista de marca/modelo (autorrefrator, tonômetro, lensômetro, OCT, retinógrafo, campo visual,
  biômetro) e como cada um exporta (rede, pasta, DICOM, XML).
- **RNDS:** só se a clínica atender SUS; exige credenciamento no DATASUS e certificado digital da clínica.
- Acesso de teste (tela Equipe) para conferir tudo com login real.

---

## 15/11/2026 — Transcrição dos áudios do WhatsApp (Whisper / OpenAI) — migração 0040
- **Pedido da dona:** transcrever os áudios dos pacientes; escolheu o **Whisper da OpenAI** (ela já tem conta paga).
  Ciente de que o áudio é processado nos EUA (alternativa com dados no Brasil seria Amazon Transcribe).
- **Numeração 0040** (para não chocar com a sequência 0020+ de outra sessão).
- **Migração 0040 `whatsapp_transcricao_audio`** (aplicada): colunas `transcricao`, `transcricao_situacao`
  (pendente/feita/falhou), `transcricao_tentativas`, `transcricao_erro` em `whatsapp_mensagens`; liga/desliga
  `whatsapp_extrator_config.transcrever_audios` (tela do assistente). Gatilho `transcrever_audio`: áudio recebido →
  "pendente" + chamada (pg_net) à função Edge. Tarefa pg_cron `whatsapp-transcricao-reprocessar` (10 min) tenta de novo
  os pendentes (até 3 vezes). O extrator lê "[áudio transcrito] …" (mascarado) e espera até 45 min por áudio pendente.
- **Função Edge `whatsapp-transcrever`** (verify_jwt false; aceita a chave interna do banco ou login de recepção/admin):
  baixa da Meta e manda para `whisper-1` (pt, com vocabulário da clínica). Segredo: **`OPENAI_API_KEY`**.
- **Tela WhatsApp:** texto do áudio embaixo do balão (📝) e botão "Transcrever" para áudios antigos (recepção/admin).
- Testes: banco local (gatilho marca pendente, extrator espera e depois lê o texto mascarado); função publicada
  (chave errada → 401, sem chave da OpenAI → 503). **Falta o teste com áudio de verdade** (depende da Meta).

---

## 15/11/2026 — Regra da dona: nada de Claude pela API
- A dona decidiu: **todo uso do Claude sai do plano da conta** (sessões/tarefas agendadas), nunca pela API com chave.
  Registrado no topo do CLAUDE.md.
- A função Edge `whatsapp-extrator` (que usava `ANTHROPIC_API_KEY`) virou um aviso "desativada" (410); o código antigo
  está no histórico do git. O assistente continua pela tarefa agendada.
- Pendente para a sessão do prontuário: `prontuario-resumo` (migração 0027) também usa a API — está desligado; refazer
  pelo plano ou remover. Nenhuma chave da Anthropic foi cadastrada, então nada foi cobrado.
- A transcrição de áudios continua com o **Whisper da OpenAI** (pedido explícito da dona; não é Claude).

---

## 15/11/2026 (tarde) — Respostas da dona e rodada 3 (sessão "melhorias")
Respostas: (1) IA do prontuário **aprovada**; (2) receita digital pela **Memed** (alguns médicos têm certificado, outros não);
(3) integração com aparelhos fica para a **fase 2** — por ora, **tela de envio dos arquivos dos aparelhos**; (4) clínica
**não atende SUS** (RNDS fora); (5) autorizou a sessão a fazer o teste com login.

### IA do prontuário pelo plano do Claude (migração 0029, aplicada) — LIGADA em 15/11
- Por decisão anterior da dona (sem chave de API), o resumo deixou de ser "na hora" (função Edge) e passou a ser preparado
  por **tarefa agendada** (mesmo modelo do assistente do WhatsApp): `ia_resumo_preparar(n)` devolve instruções + histórico
  **mascarado no banco** (`interno.ia_historico`, `interno.ia_mascarar` = `interno.mascarar` da 0019 + nome do paciente/mãe)
  dos pacientes com consulta nas próximas ~36 h ou pedido do médico, cujo resumo falta/envelheceu (`interno.ia_ultima_mudanca`)
  ou tem mais de 30 dias; `ia_resumo_gravar` confere o formato e grava em **`ia_resumos`** (só médico/enfermagem leem) e audita;
  `ia_resumo_falhou`; `ia_resumo_concluir_rodada`. Só o dono do banco/chave de serviço executa (a tarefa usa o conector).
- **`ia_resumos_pedidos`**: médico/enfermagem pedem pelo botão (pedido próprio). A tela mostra o resumo guardado, a data e o
  botão "Pedir resumo atualizado". **Mudança em relação à 0027: o resumo agora fica guardado** (para estar pronto na consulta).
- **Correção da 0027:** a auditoria genérica quebrava o UPDATE de `ia_prontuario_config` (id = 1, não uuid) — o botão "Ligar"
  dava erro. Trocada por `auditoria_ligado` (registra liga/desliga). Ligada pela sessão com o aval da dona; auditoria conferida.
- A função Edge `prontuario-resumo` ficou publicada mas **não é usada** (serve se um dia houver chave de API).
- **Tarefa agendada:** texto em `docs/sistema/ia-resumo-tarefa-agendada.md`. **NÃO criada**: o sistema de segurança da sessão
  bloqueou `create_trigger`. Pendente da dona: criar a tarefa no claude.ai (ou autorizar a sessão) e ligar o conector Supabase.
- Testes no banco local: desligado não devolve nada; texto sem nome/CPF/telefone/cartão SUS; formato errado recusado; gravado
  sai da fila; pedido do médico volta para a fila; recepção não vê; equipe não chama as funções da tarefa; "Ligar" audita.

### Arquivos dos aparelhos — fase 1 (sem mudança no banco)
- Tela **📥 Arquivos dos aparelhos** (`/exames/importar`, médico e enfermagem; `app/src/pages/ImportarExames.tsx`): arrastar
  vários arquivos (PDF, imagem, DICOM, XML, até 50 MB); o sistema tenta adivinhar **paciente** pelo nº do prontuário no nome do
  arquivo (ex.: `1001_OCT_OD.pdf`) ou "mesmo paciente para todos", **exame** por palavras (OCT, campo, retino, topo, biometria,
  paqui, especular, angio…) e **olho** (OD/OE/RE/LE). A pessoa confere e envia.
- Arquivos do mesmo paciente + exame + olho viram **um** exame; se já houver exame aberto (aguardando/em execução) igual,
  completa esse. Ao final o exame vai para **aguardando laudo** (e para a conta, pela regra 0010).
- Integração direta com os aparelhos (pasta de rede/DICOM/XML automático) fica para a **fase 2** (decisão da dona).
- Teste no navegador (dados simulados): 4 arquivos → bloqueia o que falta paciente/exame; 3 enviados viram 2 exames de OCT
  (OD e OE) + 1 de campo visual, todos "aguardando laudo", com os 3 anexos.

### Receita digital Memed (migração 0030 + função Edge `memed-token`, aplicadas) — DESLIGADA até o teste real
- Seguindo a documentação pública da Memed (doc.memed.com.br; `docs.memed.com.br` é bloqueado pela rede da sessão):
  - **`profissionais_dados_pessoais`** (CPF, nascimento, sexo — exigidos pela Memed/RDC 1000/25). Fora de `profissionais` porque a
    equipe toda lê aquela tabela; aqui só admin e o próprio. Auditoria sem o CPF no texto. Campos na tela Equipe (só médicos).
  - **`memed_config`** (ligado, ambiente homologação/produção, CNES, nome do local) — tela **Cadastros → 💊 Receita digital
    (Memed)** (`app/src/pages/ConfigMemed.tsx`), com a lista de médicos e o que falta no cadastro de cada um.
  - **`memed_prescricoes`**: cópia de cada receita emitida (evento `prescricaoImpressa`) e marcação de excluída
    (`prescricaoExcluida`) — exigência da Memed para liberar a produção. Médico registra em nome próprio; só muda `excluida`.
  - Função **`memed-token`** (verify_jwt; código em `supabase/functions/memed-token/`): com o login do médico, consulta/cadastra o
    prescritor na Memed (`external_id = consumed-<id do profissional>`) e devolve o token + endereço do script. Chaves: segredos
    `MEMED_API_KEY`/`MEMED_SECRET_KEY`; em homologação usa o par **público** de testes que a Memed publica.
  - Tela: aba **Receitas** do atendimento → **"Prescrever na Memed"** (`app/src/components/pep/Memed.tsx`): script carregado uma vez
    (id fixo), eventos registrados uma vez em `core:moduleInit`, `setWorkplace` (nome/CNES/endereço), `setPaciente` (dados do
    paciente; `idExterno` = id do paciente) e `module.show`. A receita interna do sistema continua (médicos sem certificado).
- **Não testado com a Memed de verdade:** o ambiente de homologação da Memed fica fora do ar à noite e nos fins de semana (15/11 foi
  domingo — respondeu 503). Testado com uma Memed simulada no navegador (comandos enviados e receita guardada).
- **Para usar:** (1) admin preenche CPF/nascimento dos médicos na Equipe; (2) liga em Receita digital (ambiente de teste) e testa
  num dia útil; (3) dona pede as chaves de produção à Memed (formulário "Autorização para Credenciais de Produção"), cadastra
  `MEMED_API_KEY`/`MEMED_SECRET_KEY` no Supabase, informa o CNES e troca para Produção.

### Teste com login real no sistema publicado (15/11/2026, autorizado pela dona: "pode fazer")
- Contas de teste: os perfis TESTE (médico, recepção) já existentes foram reativados e foi criado "TESTE Enfermagem (apagar)";
  logins criados direto em `auth.users`/`auth.identities` com senha aleatória guardada só na sessão (o banco recebeu só o hash).
  Roteiro Playwright contra https://sistema-production-addc59db.up.railway.app com o Supabase real:
  recepção (paciente, agenda, chegada, 💧 dilatação pela tela, 📢 chamada + TV, link do portal) → enfermagem (abriu pela fila,
  pré-consulta) → médico (protocolo de glaucoma, desenho, evolução + acompanhamento, diagnóstico, receita, óculos, impressão com
  QR, folha de colírios, pedido de resumo IA, finalizar, páginas novas) → anônimo (conferência do QR "autêntico", portal com
  data de nascimento). **Nenhum erro de página nem de permissão (4xx) nas telas.** As 2 falhas do roteiro eram do próprio
  roteiro (nome esperado na TV e leitura antecipada da janela do protocolo).
- Achado e corrigido: nomes longos passavam da borda do cartão na Recepção.
- **Limpeza pendente:** a limpeza (apagar os 3 pacientes "TESTE Paciente Silva (apagar)" e o que eles geraram, apagar os logins
  de teste e desativar os perfis TESTE) ficou esperando uma confirmação do Supabase que não foi respondida — **não foi feita**.
  Enquanto isso, os 3 logins de teste (`teste.*@example.com`) continuam ativos. Fazer a limpeza assim que a dona confirmar.

---

## 15/11/2026 — Telefone dentro do sistema (ramais pelo navegador) — migrações 0050 e 0051
### Pedido da dona
Hoje as atendentes usam o Talk Logos (Micrologos) com linhas da Telecall: na mesma tela falam pelo WhatsApp e atendem o
telefone, e transferem para outro ramal. São **5 atendentes**. Ela quer isso no sistema novo. Depois de comparar
Api4Com, Nvoip e Twilio, escolheu **testar com a Api4Com** (PABX em nuvem brasileiro, com ramal pelo navegador — WebRTC).
**Sem portabilidade por enquanto**: teste com número novo; a Telecall continua funcionando.
### Como funciona
- O navegador da atendente vira um **ramal SIP** (biblioteca **JsSIP 3.10.1**, conexão WSS com a central). Serve para
  qualquer central que aceite ramal pelo navegador (Api4Com, Nvoip, Telecall se oferecer) — nada é preso à Api4Com.
- **Migração 0050 `telefonia`** (aplicada): `telefonia_config` (liga/desliga, empresa, endereço WSS, domínio SIP; só admin
  altera; auditado), `telefonia_ramais` (ramal, nome, quem usa — 1 ramal por pessoa; equipe lê para transferir; só admin
  cria/altera; auditado), **`interno.telefonia_senhas`** (senha SIP fora da API; a admin grava por
  `telefonia_definir_senha` e nunca vê de volta; **só a própria pessoa recebe a sua** por `telefonia_minhas_credenciais`),
  `ligacoes` (histórico; toda a equipe lê — mesma decisão do WhatsApp; ninguém grava direto, só pelas funções).
  Funções: `telefonia_inicio` (a mesma chamada tocando em vários ramais vira UMA linha), `telefonia_atendida` (só a
  primeira que atende fica com a ligação), `telefonia_fim` (entrada que ninguém atendeu → **perdida**), `telefonia_anotar`,
  `telefonia_marcar_retornada`, `telefonia_quem_ligou` (pacientes do número + próxima consulta; inclui telefone do
  responsável). Ligar para um número que tinha perdida nos últimos 30 dias marca a perdida como **retornada**.
  pg_cron `telefonia-limpar-presas` (10 min) fecha ligações que ficaram "tocando" porque o navegador fechou.
- **Migração 0051 `telefonia_mesmo_numero`** (aplicada): compara pela chave do telefone (com/sem 55) para não duplicar.
- Advisors: só os avisos esperados de SECURITY DEFINER nas funções `telefonia_*` (cada uma confere ramal/admin).
### Telas
- **Telefone flutuante** no canto de todas as telas (só para quem tem ramal): Disponível / Pausa (não recebe ligações) /
  discador. Chamada chegando: cartão com **nome do paciente, prontuário, idade e próxima consulta**, botões Atender /
  Recusar, Abrir ficha, 💬 WhatsApp; toque e aviso do computador. Em ligação: cronômetro, Mudo, Espera, **Transferir**
  (lista de ramais dos colegas ou número digitado; transferência "cega" — sai da ligação quando a central aceita),
  Teclado (para URA). Depois: anotação rápida. Se já está em ligação, nova chamada recebe "ocupado" (a fila passa adiante).
- **☎️ Ligações** (menu): hoje / perdidas sem retorno / 7 / 30 dias, ao vivo; "Ligar de volta" e "Resolvida".
- **Cadastros → ☎️ Telefone** (admin): liga/desliga, endereço WSS, domínio SIP, ramais e senhas, passo a passo.
- Botão **📞 Ligar** na conversa do WhatsApp, na ficha do paciente e na Busca ativa (só aparece com o telefone conectado).
- Código: `app/src/lib/telefone.tsx` (conexão e chamadas), `app/src/components/Telefone.tsx`, `app/src/pages/Ligacoes.tsx`,
  `app/src/pages/ConfigTelefone.tsx`.
### Testes
- Banco real, dentro de transação desfeita: admin configura e grava senha; recepção recebe a própria senha mas não lê a
  tabela de senhas nem grava senha de outro; ninguém insere em `ligacoes` direto; mesma chamada em 2 ramais = 1 linha;
  segunda atendente não "rouba" a ligação; transferência e anotação gravadas; perdida → retornada; médico sem ramal não
  liga e não altera a configuração; anônimo bloqueado.
- Navegador (Playwright) com **central SIP simulada** + Supabase simulado: registro, chamada chegando com o nome da
  paciente, atender com **áudio conectado de verdade (WebRTC)**, espera, mudo, transferir (REFER para 1002), anotação,
  paciente desiste (perdida), ligação feita pelo discador, desligar, pausa; telas de configuração e histórico; celular.
  16/16 ok, sem erros de página.
- **Ainda sem teste com a Api4Com de verdade** (falta a conta). Pontos a conferir no teste real: endereço WSS/domínio,
  formato do número para discar (hoje: só dígitos, sem 55 — ex.: 21999998888), transferência pela central da Api4Com,
  fila tocando para as 5 atendentes.
### Para ligar (falta a dona)
1. Criar a conta de teste na Api4Com e os ramais (um por atendente).
2. Pedir à Api4Com o endereço **WSS** e o **domínio SIP** para ramal pelo navegador.
3. Admin: Cadastros → Telefone → preencher, cadastrar ramais (quem usa + senha) → **Ligar**.
4. Cada atendente usa fone com microfone; na primeira ligação o navegador pede o microfone → Permitir.

## 15/11/2026 (noite) — Telefone: primeiro teste real com a Api4Com
- **Conta Api4Com:** domínio SIP `consumed0303.api4com.com`, WSS `wss://consumed0303.api4com.com:6443` (porta 6443,
  conforme developers.api4com.com). 1 ramal (**1000**), ligado à admin (Ana Bertolin). Configuração e senha gravadas no
  banco (`telefonia_config`, `telefonia_ramais`, `interno.telefonia_senhas`). Saldo de teste: R$ 5.
- **Número que aparece para quem recebe (BINA da conta): (21) 96476-0292.**
- **Correção (PR #37):** a central (plataforma Kazoo) recusava toda ligação discada como `21999998888`. Agora o sistema
  disca `+55 + DDD + número` (`destinoNaCentral` em `app/src/lib/telefone.tsx`); ramais e 0800 vão como estão. Quando a
  central recusa, a tela mostra o motivo.
- **Resultado:** ligação pelo sistema para um celular completou, com áudio nos dois sentidos. ✅ Para um número
  específico (celular do Gelson) a central responde "Unavailable" — provável bloqueio da operadora/aparelho de destino,
  não do sistema. Ainda a testar: ligação **chegando** no sistema (ligar para 21 96476-0292) e transferência.
- **Acesso da sessão à Api4Com:** o token fica salvo no ambiente de nuvem "secreto" (enviado no cabeçalho
  `X-Access-Token`, que a API aceita). A listagem de chamadas (`GET /calls`) não aceitou esse acesso.
- Pendente: um ramal por atendente (5) — aumenta a mensalidade da Api4Com, decidir com a dona; linhas "não atendeu"
  dos testes em `ligacoes` (apagar só com ok da dona).

## 16/11/2026 — Telefone: trava contra rajadas de ligações
- **Por quê:** no teste de 15/11 vários cliques seguidos em "Ligar" (12 tentativas em 6 s para o mesmo número) e a BINA
  variável da Api4Com fizeram as operadoras barrarem as ligações ("número indisponível").
- **O que mudou** (`app/src/lib/telefone.tsx`): no mínimo **3 s** entre uma tentativa e outra (era 10 s; a dona pediu 3 s em 16/11), e no máximo **3 tentativas
  para o mesmo número em 10 minutos**. A tela explica o motivo e quanto falta; o aviso aparece mesmo com o telefone
  fechado (quando se liga pelo botão do WhatsApp/ficha). Vale por aba do navegador (não é trava no banco).
- Testado no navegador com a central simulada: o segundo clique logo em seguida é barrado e só 1 ligação sai.
- Continua pendente (depende da Api4Com/dona): **número fixo próprio (DDD 21)** para sair sempre com o mesmo número e
  receber ligações no ramal (hoje o 21 96476-0292 não está apontado para o ramal 1000, por isso a entrada não chega);
  trocar a senha do ramal 1000 (apareceu no registro de outra sessão) e atualizar em Cadastros → Telefone.

---

## 16/11/2026 — Repasse médico v1 (área do Luciano) — migração 0060
### Pedido da dona
O Luciano (administrador da clínica) calcula à mão quanto cada médico recebe por cirurgia. A dona levantou as regras
na aba "financeiro do Luciano" e pediu a 1ª versão no sistema ("versão mais simples", cirurgia particular — ex.: Dra. Gisele).
Convênios, lente/material e regras por médico ficam para depois.
### Regras (confirmadas pela dona em 16/11)
1. **Imposto** = 15% do **valor total** da cirurgia.
2. **Centro cirúrgico** = 20% do que sobra (total − imposto).
3. **Taxa interna** = só no **crédito parcelado (2x a 12x)**: taxa do cartão + antecipação (tabela abaixo) sobre o valor
   que **entrou** em cada parcela, **cortando os centavos**. É regra interna escolhida (a clínica não antecipa; a taxa forma
   caixa) — **não questionar de novo**. Dinheiro, PIX, débito e crédito 1x: sem taxa interna.
4. **Médico** = o que realmente entrou − imposto − centro cirúrgico − taxa interna. No débito/crédito a taxa da maquininha
   fica com o médico (dona: "opção B").
- Imposto e centro cirúrgico divididos igualmente entre as parcelas (sobra de centavos na **última** — sugestão, a confirmar).
  O médico recebe **conforme cada parcela entra**. "2 dias úteis" da tabela da maquininha: desconsiderar.
- Tabela (cartão + antecipação = total): 2x 2,34+1,61=3,95 · 3x 4,50 · 4x 5,05 · 5x 5,60 · 6x 2,34+3,81=6,15 ·
  7x 2,61+4,36=6,97 · 8x 7,52 · 9x 8,07 · 10x 8,62 · 11x 9,17 · 12x 2,61+7,11=9,72.
### O que entrou
- **Migração 0060 `repasse_medico`** (aplicada; numerada 0060 porque a 0052 é de outra sessão): `repasse_config` (15%, 20%,
  cortar/arredondar centavos), `repasse_taxas_cartao` (2x–12x, editável), `repasses` (um por cirurgia; guarda **cópia** das
  porcentagens usadas — mudar a tabela não altera repasse já lançado; ligação opcional a uma conta **particular**) e
  `repasse_parcelas` (criadas pelo banco; o Luciano só digita o valor que entrou e marca "pago ao médico").
  Todo o cálculo é feito no banco (gatilhos); a tela só mostra prévia. Travas: valor/forma/parcelas/médico não mudam depois de
  lançados (cancelar com motivo e lançar de novo); parcela paga ao médico não muda o valor; repasse com parcela paga não
  cancela; cancelado não reabre; médico negativo é recusado; ninguém apaga. Acesso: só **faturamento e admin** (médico,
  recepção, enfermagem e anônimo não veem). Auditoria em tudo.
- **Telas:** menu **💰 Repasse médico** (`app/src/pages/Repasse.tsx`, cálculo da prévia em `app/src/lib/repasse.ts`):
  Lançamentos (lista + "Novo repasse" com prévia do cálculo), detalhe com parcelas (digitar o que entrou, previsão das
  próximas, "Marcar pago hoje"), **Relatório por médico** (período por data de entrada; já pago / a pagar; planilha e
  impressão) e **Regras e taxas** (porcentagens e tabela editáveis). Na conta particular paga do Faturamento, botão
  **"💰 Calcular repasse ao médico"** (puxa médico, paciente, valor, forma e parcelas).
### Testes
- Banco local (Postgres 16 + Supabase simulado): PIX R$ 4.820 → 723,00 / 819,40 / **3.277,60** ✔; débito entrou 4.770 →
  **3.227,60** ✔; 12x R$ 5.220 → 65,25 / 73,95 por parcela, parcelas 2–12 (entrou 423,74) → taxa 41,18 → **243,36** ✔
  (igual ao Luciano); 7x divide com sobra na última; todas as travas e acessos acima.
- Banco real: mesmo exemplo de 12x dentro de transação desfeita (nada gravado) — mesmo resultado. Advisors: nada novo
  (só "índice não usado" das tabelas novas, vazias).
- Telas no navegador com dados simulados (sem login real): lançamento, prévia, parcelas, relatório, regras, celular; sem erros.
### Pendências (perguntar à dona/Luciano)
- **1ª parcela do exemplo:** entrou 423,66 → 9,72% = 41,1797 → cortando dá **41,17** → médica **243,29**. A aba DÚVIDAS
  esperava 243,28 (taxa 41,18). Nenhuma regra única dá 41,18 nas duas parcelas (arredondando, a 1ª dá 41,18 mas as outras
  dariam 41,19 → 243,35). Confirmar com o Luciano quanto ele pagou na 1ª parcela.
- Sobra de centavos na última parcela? Cortar sempre os centavos da taxa? (a tela já permite trocar para arredondar)
- 15%/20% mudam por médico ou procedimento? Lente/material na catarata? Refrativa AO = 1 ou 2 cirurgias? Convênios.
- O Luciano precisa de login com a função **Faturamento** (tela Equipe). Rodar em **paralelo** com o cálculo à mão por
  2–3 meses; mostrar as regras de imposto ao contador.

### 16/11 (noite) — Repasse: taxa interna no débito e no crédito 1x (migração 0061)
- **Decisão da dona:** débito e crédito à vista (1x) passam a descontar **2,34%** (só a taxa do cartão, sem antecipação).
  Mesma forma do parcelado: sobre o valor que **entrou**, centavos cortados. Dinheiro e PIX continuam sem taxa interna.
- `repasse_taxas_cartao` ganhou a coluna `forma` (crédito/débito), aceita 1 parcela (débito só 1x); linhas novas
  crédito 1x e débito 1x = 2,34 + 0. `interno.tg_repasse_regras` busca a taxa por forma + parcelas.
- Exemplo: débito R$ 4.820,00, entrou R$ 4.770,00 → imposto 723,00, centro 819,40, taxa 2,34% de 4.770 = 111,618 → 111,61
  → médico **3.115,99** (antes da mudança: 3.227,60). Testado no banco local e no real (transação desfeita).
- O repasse nº 2 já lançado (12x, 9,72%) não muda. Tela "Regras e taxas" mostra Débito e Crédito 1x na tabela.

### 16/11 (noite) — Repasse: decisões e próximos passos combinados com a dona
- **A regra atual vale só para cirurgia REFRATIVA**, que não é feita na clínica (o paciente paga a taxa de sala direto ao
  centro cirúrgico de fora). Os "20%" não são de centro cirúrgico: são a parte da **clínica (empresa) sobre os honorários**;
  os 80% restantes são os **honorários do médico**.
- **Demais cirurgias (feitas na clínica):** vão precisar de **taxa de sala por procedimento** e de **insumos** (ex.: lente
  intraocular). A dona vai juntar esses dados. Ainda não implementar.
- **Regra alternativa avaliada e aprovada na lógica, mas NÃO aplicar por enquanto (decisão da dona):** imposto (15%) e taxa do
  cartão (cartão + antecipação; 1x/débito só cartão) ambos sobre o **valor total**; o que sobra: 20% clínica, 80% médico.
  Evita cobrar a taxa da maquininha duas vezes do médico. Exemplo 12x R$ 5.220: imposto 783,00, taxa 507,38, sobra 3.929,62,
  clínica 785,92, médico 3.143,70 (≈ R$ 261,97/mês) — hoje 2.920,24. Débito/1x R$ 4.820: médico 3.187,38 (hoje 3.115,99).
- Confirmado: no parcelado o médico recebe **conforme cada parcela cai**; continuar **cortando os centavos**. O que importa no
  fim é **quanto se transfere ao médico a cada mês**.
- O repasse nº 2 (12x de R$ 5.220) no banco é **de teste**.

### 16/11 (noite) — Repasse: REGRA NOVA aplicada (migração 0062) + nome "Clínica"
- **Dona autorizou a regra alternativa.** Vale para a **refrativa**: imposto (15%) e taxa do cartão (tabela; débito/1x 2,34%;
  parcelado cartão + antecipação) **sobre o valor total da venda**, centavos da taxa cortados. Sobra = **honorários**:
  **clínica 20%** (arredondado), **médico o restante**. Cada parte é dividida igualmente pelas parcelas (sobra de centavos
  na última); o médico recebe quando a parcela **entra** ("Entrou hoje"); o valor depositado pela maquininha não entra mais
  no cálculo (coluna `valor_recebido` só informativa).
- Banco: `repasses.taxa_interna_total`, `repasses.medico_total`, `repasse_parcelas.valor`; gatilhos refeitos; todas as partes
  da parcela são fixas desde o lançamento; "pago ao médico" exige "entrou". As colunas `centro_cirurgico_*` continuam com esse
  nome, mas significam **parte da clínica sobre os honorários**; na tela aparecem como **"Clínica (20% dos honorários)"**.
- Conferido (local e real, transação desfeita): PIX 4.820 → médico 3.277,60; débito 4.820 → taxa 112,78, clínica 796,84,
  médico 3.187,38; 12x 5.220 → imposto 783,00, taxa 507,38, clínica 785,92, médico 3.143,70 (261,97/mês; última 262,03).
- Repasse de teste nº 2 **cancelado** a pedido da dona (motivo registrado).

### 16/11 (noite) — Repasse: correção e próximos assuntos
- **Correção (PR #45):** a lista do Repasse dava erro "more than one relationship… 'repasses' and 'profissionais'"
  (`profissional_id` e `criado_por` apontam para `profissionais`). As consultas usam
  `profissionais!repasses_profissional_id_fkey(nome)`. Confirmado pela dona: a tela abriu sem erro.
  Lição: o teste com dados simulados não pega esse tipo de erro; ao embutir `profissionais`, sempre indicar a ligação.
- **Lentes intraoculares (futuro):** vendidas como particular (PIX ou cartão até 12x), com repasse ao médico que operou.
  A dona vai mandar o cadastro de tipos e valores. A clínica já emite NF-e de mercadoria; hoje o Luciano emite a nota e
  lança no **Invistto** (sistema de gestão de ótica) para o estoque. Ideia: botão "Emitir nota" integrado, pela API do
  Invistto (se existir; perguntar ao suporte) ou por um serviço de NF-e próprio. A dona vai levantar como o Luciano faz hoje.
- Melhoria oferecida e ainda sem resposta: no relatório por médico, mostrar o **previsto para o mês** (parcelas que vão cair).

### 16/11 (noite) — Médicos da clínica cadastrados na Equipe (pedido da dona)
- Os 7 médicos da página **Equipe** do site (conferida também no site original no ar) foram cadastrados em `profissionais`
  (função médico, CRM-RJ, especialidade resumida, CBO 225265): Gelson Moura Brasil (52.86360-2), Gisele Moura Brasil
  (52.87379-9), Max Oliveira Guimarães (52.86386-6), Luiza Morone Pereira (52.91775-3), Matheus de Souza Cerveira Pereira
  (52.0127737-5), Renato Sztern Queiroz (52.92743-0), Pedro Boni Gonçalves (52.86698-9). Nome sem "Dr./Dra." (padrão da tabela).
- Ficaram **inativos** porque o site não tem e-mail e a regra do banco exige e-mail para quem está ativo (é o login).
  Para ligar cada um: tela Equipe → editar → pôr o e-mail → marcar "Ativo". Só então aparece na Agenda.
- Faltam (não estão no site): e-mails, RQE e demais documentos. Funcionários não médicos não aparecem no site.

### 16/11 (noite) — Login por nome de usuário (migração 0063, decisão da dona)
- **Médicos e funcionários entram com USUÁRIO e senha; a administração (dona) continua com e-mail.**
- Como funciona: coluna `profissionais.usuario` (minúsculas, sem acento, 3–40 caracteres; letras, números, `.`, `-`, `_`).
  O gatilho `profissional_usuario` grava em `email` o e-mail interno `<usuario>@equipe.consumedolhos.com.br`
  (subdomínio sem caixa de correio; nada é enviado — a função `equipe-acesso` cria a conta já confirmada).
  Por isso RLS, `somente_equipe`, `equipe-acesso` e `auth.tsx` continuam sem mudança.
- Tela de entrada: campo "Usuário (ou e-mail da administração)"; sem "@" o sistema completa o e-mail interno.
- Tela Equipe: "Entra no sistema com: Usuário e senha / E-mail e senha"; sugere o usuário (primeiro nome + último
  sobrenome); coluna "Login" mostra 👤 usuário. Trocar o usuário de quem já tem acesso exige criar a senha de novo (🔑).
- Sem e-mail não há "esqueci minha senha" sozinho: a admin gera nova senha temporária (já era o fluxo).
- Os 7 médicos foram **ativados** com usuário: gelson.brasil, gisele.brasil, max.guimaraes, luiza.pereira,
  matheus.pereira, renato.queiroz, pedro.goncalves. As senhas ainda não foram criadas (a dona cria pelo botão 🔑).

### 16/11 (noite) — Cadastros de teste apagados (pedido da dona)
- Apagados os 4 perfis "TESTE … (apagar)" da Equipe (médico, enfermagem, recepção, faturamento) e seus 3 logins,
  os 3 pacientes "TESTE Paciente Silva (apagar)" e tudo ligado a eles: 2 agendamentos, 1 atendimento (com triagem,
  receitas, exame, diagnóstico, óculos, desenho, 3 pedidos de exame), 2 contas, seguimento, link do portal, documento
  verificável e os repasses de teste nº 2 e nº 7 (22 parcelas). Feito numa só transação, com conferência de que não
  sobrou ligação quebrada. Mantidos: o exame "Teste ortóptico" (exame real) e o "Ramal 1000 (Ana – teste)" (ramal real da Api4Com).

### 17/11 — Dados oficiais dos médicos e CNPJ (planilha "Corpo clínico atualizado" enviada pela dona)
- Os 7 médicos receberam **RQE**, **CPF** e **data de nascimento** (CPF e nascimento em `profissionais_dados_pessoais`,
  que só a administração e o próprio médico veem). Nomes completos corrigidos: **Gelson Ribeiro Moura Brasil** e
  **Gisele Ribeiro Moura Brasil**. Um CPF veio na planilha sem o zero inicial (10 dígitos); gravado com o zero
  (dígitos verificadores conferem). Todos os CPFs validados. Sexo (usado pela Memed) não veio na planilha: ficou em branco.
- Clínica: **CNPJ 05.894.660/0001-87**, razão social **CONSUMED CONSULTÓRIOS MÉDICOS LTDA** em `app/src/lib/marca.ts`
  (o CNPJ passa a sair nos documentos impressos e nas guias de faturamento).

---

## 16/11/2026 — WhatsApp da Orientação Cirúrgica (segundo número oficial)
### Pedido da dona
A orientação cirúrgica (Alessandra) usa há anos um número próprio de WhatsApp, fora da API oficial, para pacientes
com complicação ou dúvida depois da cirurgia. Pedido: atender esse número pelo sistema, numa aba própria, no login dela.
### Decisões da dona (16/11)
- **Só pelo sistema:** o número entra na mesma conta oficial da Meta da clínica, direto (sem intermediário). Ele sai do
  aplicativo do celular. (Usar celular + sistema ao mesmo tempo — "coexistência" — só existe via parceiro pago da Meta.)
- **Quem vê:** quem atende a orientação, médicos e administração. Recepção, enfermagem (sem a marcação) e faturamento
  NÃO veem. **Quem responde:** só quem atende a orientação.
### O que entrou
- **Migração 0052 `whatsapp_orientacao_cirurgica`** (aplicada): `profissionais.orientacao_cirurgica` (marcação no
  cadastro da equipe; só admin altera) e `interno.atende_orientacao()`; `whatsapp_conversas.setor`
  ('clinica' | 'orientacao'), único agora por (setor, telefone) — o mesmo paciente pode ter conversa nos dois números;
  RLS de conversas/mensagens por setor; modelo novo `retomar_orientacao` (nasce desligado); `whatsapp_conversa` e
  `whatsapp_receber` ganharam `p_setor` (padrão 'clinica'); botões do lembrete e "SAIR" só valem no número da clínica;
  assistente de IA (extrator) só analisa conversas da clínica.
- **Funções Edge:** `whatsapp-webhook` v3 (separa pelo `phone_number_id`: `WHATSAPP_PHONE_NUMBER_ID` → clínica,
  `WHATSAPP_ORIENTACAO_PHONE_NUMBER_ID` → orientação; número desconhecido é ignorado), `whatsapp-enviar` v4 (envia pelo
  número do setor da conversa; confere quem vê/responde; `estado` devolve `orientacao_configurado`; na orientação o
  "SAIR" da clínica não bloqueia o "chamar de novo"), `whatsapp-transcrever` v3 (quem atende a orientação pede
  transcrição dos áudios dela).
- **Telas:** menu **🩹 Orientação cirúrgica** (`/orientacao-cirurgica`, mesma tela do WhatsApp com `setor="orientacao"`:
  sem lembretes; Modelos mostra só o da orientação); contador/som de não lidas só para quem atende a orientação;
  Equipe ganhou a caixa "Atende a Orientação cirúrgica"; ficha do paciente ganhou o botão 🩹 para quem atende.
### Testes
- Banco real, numa transação desfeita: mesmo telefone vira 2 conversas (uma por número); admin e médico veem e não
  alteram a orientação; quem tem a marcação vê e altera; recepção e faturamento não veem (nem as mensagens);
  "SAIR" no número da orientação não muda a autorização. Advisors: nada novo.
- `deno check` nas 3 funções; `npm run build`; tela conferida no navegador com dados simulados (computador e celular).
- **Ainda sem teste com a Meta de verdade** (falta a conta e o número).
### Para ligar (dona)
1. Fazer backup das conversas do celular da Alessandra (Exportar conversa, se quiser guardar alguma).
2. Na Meta (WhatsApp Manager da mesma conta da clínica) → **Adicionar número de telefone** → número da Alessandra
   (nome de exibição, ex.: "Orientação Cirúrgica Consumed"). A Meta pede para **apagar a conta do WhatsApp desse número
   no celular** antes; depois confirma por SMS/ligação.
3. Copiar a "Identificação do número de telefone" e cadastrar no Supabase como segredo
   `WHATSAPP_ORIENTACAO_PHONE_NUMBER_ID` (o token, o webhook e a chave secreta são os mesmos da clínica).
4. Cadastrar na Meta o modelo `retomar_orientacao` (Utilidade, pt_BR, texto na tela Modelos da aba) e, aprovado, ligar.
5. Cadastrar a Alessandra em Cadastros → Equipe (com e-mail), marcar "Atende a Orientação cirúrgica" e gerar a senha.
### Pendências / ideias
- Mostrar na ficha ao lado da conversa a última cirurgia do paciente (data, olho, procedimento).
- Respostas prontas para as dúvidas mais comuns do pós-operatório.

---

## 17/11/2026 — WhatsApp: arquivos guardados, pesquisa nas mensagens e resposta fora do horário
### Pedido da dona
Decisão: número da Alessandra pela **opção 1 (direto com a Meta, sem parceira, só pelo sistema)**. Foram descartadas a
ligação não oficial (QR Code / Evolution API) e a parceira paga (ex.: 360dialog, ~€ 49/mês). Exigências: tudo guardado,
áudios para ouvir, e **pesquisar o que foi dito** ("o paciente fala uma coisa com a Alessandra e outra na sala do
médico"). Horário da Alessandra: seg–sex 8h–17h, sáb 8h–12h.
### O que entrou
- **Migração 0053 `whatsapp_arquivo_busca_ausencia`** (aplicada) + **0054** (correção: resposta automática uma vez só):
  - `whatsapp_mensagens.midia_caminho` + bucket privado **`whatsapp-midia`** (100 MB/arquivo, sem acesso direto da equipe).
  - `whatsapp_buscar(setor, termo, de, ate, limite)`: procura no texto e na transcrição dos áudios, sem acento/maiúscula
    (extensão `unaccent`), respeitando o RLS das conversas (security invoker).
  - `whatsapp_ausencia` (uma linha por número; **desligada**; texto e horários editáveis; auditada) +
    `whatsapp_conversas.ausencia_enviada_em` + `whatsapp_ausencia_texto(conversa)` (só chave de serviço; no máximo 1 a cada 8 h).
- **whatsapp-webhook v4:** depois de gravar, em segundo plano (`EdgeRuntime.waitUntil`), copia foto/áudio/vídeo/documento
  para o Storage e manda a resposta automática fora do horário (gravada como enviada, `enviado_por` nulo).
- **whatsapp-enviar v5:** ação `midia` entrega a cópia guardada; se não houver, busca na Meta e guarda.
- **Tela (clínica e orientação):** botões **🔎 Pesquisar mensagens** (resultado com trecho marcado; clicar abre a conversa
  e destaca a mensagem) e **🌙 Fora do horário** (quem atende o número ou admin). Balão "Resposta automática".
### Testes
- Banco real, transação desfeita: pesquisa acha texto e transcrição sem acento ("tampao" → "tampão"); médicos e admin
  acham, faturamento não; resposta fora do horário sai 1 vez e não repete; número da clínica (desligado) não responde.
- `deno check`, `npm run build`, telas no navegador com dados simulados. Ainda sem Meta de verdade.
### Observações
- Mensagens e arquivos **não são apagados** pelo sistema (prontuário/LGPD: guarda longa).
- A transcrição automática dos áudios depende da chave da OpenAI (`OPENAI_API_KEY`) já prevista em 15/11.
- "Ouvir a ligação" (telefone): pergunta em aberto para a dona — ligação pelo ramal do sistema (Api4Com) pode ser gravada
  pela central; ligação de voz pelo WhatsApp oficial não é gravada pela Meta.
- Texto da resposta automática nasce como sugestão; a dona/Alessandra aprovam e ligam na tela.

---

## 18/11/2026 — Importar conversas antigas do WhatsApp do celular
### Por quê
Para levar o número atual da clínica para a API oficial da Meta, a conta do WhatsApp do celular precisa ser
apagada, e as conversas somem do aparelho. A dona pediu para salvar esse histórico no sistema.
### O que entrou
- **Migração 0064 `whatsapp_importar_conversas`** (aplicada): `whatsapp_mensagens.importada`; função
  `whatsapp_importar(setor, telefone, nome, paciente, mensagens jsonb)` (SECURITY DEFINER, confere a permissão logo
  no início: admin; recepção no número da clínica; quem atende a Orientação Cirúrgica no dela); até 2.000 mensagens
  por chamada; não duplica (`wa_id = 'importado:' + código`); não mexe em não lidas nem na janela de 24 h; avança o
  "lido até" do **Assistente** (ele não marca consultas de conversas antigas, só usa como contexto); anexos marcados
  `midia_id = 'importado'` depois da gravação (a transcrição automática não dispara); uma linha `IMPORTACAO` na
  auditoria. Política de Storage: envio só para `whatsapp-midia/<setor>/importado/` de quem pode importar.
- **Tela `/whatsapp/importar`** (botão "📥 Importar conversas antigas" no WhatsApp): lê o .zip (iPhone, ou Android
  com mídia) ou o .txt + anexos soltos (Android), em português ou inglês (`app/src/lib/whatsappExport.ts`); descobre
  sozinha qual nome é a clínica (aparece em todas as conversas); pede o número do paciente (ou pega da ficha ao
  ligar a conversa a um paciente); envia os anexos e grava em lotes de 1.000.
- **Conversa:** passa a carregar as **500 mensagens mais recentes** (antes eram as 500 mais antigas; com histórico
  importado, as novas ficariam escondidas). Mensagem importada aparece com "📥 Do celular" e data completa.
- Passo a passo da Meta (doc da dona) ganhou a seção "Antes de apagar o WhatsApp do celular: salve as conversas".
### Testes
- Banco real numa transação desfeita: 3 de 4 mensagens entram (a 4ª, com anexo apontando para o outro número, é
  recusada), reimportar não duplica, áudio sem transcrição, não lidas 0, Assistente com "lido até" atualizado, auditoria.
- Leitor de arquivos com exemplos Android e iPhone (várias linhas, anexos, mídia oculta, avisos de criptografia).
- Tela no navegador com o banco simulado: 2 conversas (zip do iPhone + txt e áudio do Android), escolha da clínica,
  ligação a paciente, envio dos anexos e gravação conferidos. Sem teste com login real.

---

## 18/11/2026 — WhatsApp da Orientação Cirúrgica: conta nova na Meta e Política de Privacidade
- **Meta (feito pela dona com o Claude no Chrome):** Facebook novo da dona; portfólio NOVO "Consumed Clínica de Olhos"
  (separado do da Micrologos/Talklogos); app "Orientação Cirúrgica Consumed" (ID 1112162168353372, ainda NÃO publicado);
  usuário do sistema "sistema-consumed" com token permanente; webhook verificado e campo `messages` assinado.
  A Meta criou uma "Test WhatsApp Account" com número de teste (ignorado pelo sistema — webhook v5).
- **Segredos no Supabase (dona):** `WHATSAPP_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` (conferido: a função
  recusa aviso sem assinatura e a Meta validou o endereço). Falta `WHATSAPP_ORIENTACAO_PHONE_NUMBER_ID` (depois do número).
  Obs.: a ferramenta `create_edge_function_secret` está pausada pelo Supabase; segredos só pelo painel.
- **Login da Alessandra:** `profissionais` Alessandra Galter, usuário `alessandra.galter`, função recepção, marcada
  "atende a orientação". A senha temporária é gerada pela dona em Cadastros → Equipe.
- **Política de Privacidade** pública em `/privacidade` (sem login; `app/src/pages/Privacidade.tsx`), exigida pela Meta
  para publicar o app. Texto preparado pelo Claude, **aguardando revisão da dona**. Falta definir o e-mail do canal de dados
  (constante `CANAL.email`).
- Pendente: número da Claro (apagar WhatsApp Business do celular da Alessandra → adicionar na Meta → ID no Supabase),
  publicar o app (política + ícone + categoria), modelo `retomar_orientacao` na Meta.

### 19/11/2026 — Política de Privacidade aprovada; chip novo da Orientação Cirúrgica
- Dona **aprovou** o texto de `/privacidade` sem mudanças (sem e-mail de contato e sem encarregado nomeado por ora;
  canal = telefone e recepção).
- Número da Orientação Cirúrgica: **chip novo da Vivo** (plano Easy Lite mensal, ~R$ 30/mês a partir do 2º mês — manter
  ativo enquanto o número for usado) num iPhone antigo da dona, apagado, sem ID Apple, sem WhatsApp instalado, com senha
  de tela; serve só para receber o SMS/ligação de verificação da Meta. (O número antigo da Alessandra fica de fora.)
- Pendente: adicionar o número na Meta → `WHATSAPP_ORIENTACAO_PHONE_NUMBER_ID` no Supabase → publicar o app
  (URL da política: https://sistema-production-addc59db.up.railway.app/privacidade) → teste real.
- **19/11 (tarde) — LIGADO:** conta do WhatsApp nova "Consumed Orientação Cirúrgica" (WABA 1459910998987910, separada da
  "Test Messaging Account", que não deixa trocar o número de teste), número **+55 21 96724-7984** (phone number ID
  1545263548660010, nome de exibição "Consumed Clínica de Olhos", status Conectado), `sistema-consumed` com controle total,
  app inscrito nos webhooks da conta, app **Publicado** (categoria "Negócio e Páginas", ícone transparente, política em
  /privacidade). Segredo `WHATSAPP_ORIENTACAO_PHONE_NUMBER_ID` salvo pela dona. Detalhes da empresa preenchidos no
  portfólio (exigência da Meta, erro #2655102).
- **Teste real OK:** chegou a mensagem automática da Meta e o "Oi" da dona, na aba Orientação cirúrgica (ligada sozinha
  ao paciente pelo telefone).
- Pendentes da dona: PIN de verificação em duas etapas do número; forma de pagamento (só para modelos fora das 24 h);
  confirmar o e-mail do portfólio; testar a resposta pelo login da Alessandra; cadastrar o modelo `retomar_orientacao`.
- **20/11:** resposta pela Alessandra testada e OK. PIN de verificação em duas etapas definido pela dona (via Graph API
  Explorer, `POST /1545263548660010 {pin}` → success; a opção sumiu do Gerenciador). E-mail do portfólio confirmado.
  Forma de pagamento cadastrada (cartão, BRL, CNPJ). Modelo `retomar_orientacao` (Utilidade, pt_BR) enviado à Meta,
  **em análise** — ao aprovar, ligar `whatsapp_modelos.ativo` (finalidade retomar_orientacao).

## 20/11/2026 — WhatsApp: enviar áudio, fotos e documentos (qualidade original)
Pedido da dona: a Alessandra manda muitos áudios, fotos e documentos, e tudo precisa chegar e sair legível.
- **Tela (os dois números):** botões 📎 (foto/PDF/Word/Excel/áudio/vídeo; também colar imagem com Ctrl+V) e 🎤 (gravar
  áudio no navegador → convertido para **MP3** com `@breezystack/lamejs`, `app/src/lib/gravador.ts`; a Meta aceita
  audio/mpeg). Foto pode ir **"como documento"** (qualidade original); foto > 5 MB ou HEIC/WEBP vai sempre como documento.
  Legenda = texto da caixa. Arquivos recebidos/enviados: **"🔍 Abrir em tamanho real"** e **"⬇ Baixar"** (nome original).
- **whatsapp-enviar v12:** ação `arquivo` (multipart): guarda o original no Storage (`<setor>/<mês>/enviado-<id>`), sobe
  para a Meta (`/{phone_id}/media`, sem compressão) e envia `image|audio|video|document` (limites da Meta: foto 5 MB,
  áudio/vídeo 16 MB, documento 100 MB). Só dentro das 24 h.
- **whatsapp-transcrever v10:** usa a cópia do Storage quando existe. **Migração 0065:** áudios ENVIADOS pela equipe
  também são transcritos (entram na pesquisa: "o que a Alessandra orientou").
- Testado no navegador com microfone simulado (MP3 gerado e enviado em multipart) e `deno check`. Falta teste real com a Meta.
- Obs.: os números de versão das funções sobem sozinhos quando se salvam segredos (não é publicação de outra sessão).

---

## 21/11/2026 — Repasse: REGRA GERAL com custos da cirurgia (migração 0070)
### Decisão da dona (vale para TODOS os médicos e cirurgias)
- **Valor bruto − imposto (15% do bruto) − taxa do cartão (% do bruto) − custos (sala, instrumentação, auxiliar,
  insumos…) = honorários → 20% clínica, 80% médico.** A divisão vem SEMPRE depois de tudo descontado; se algum
  documento mostrar outra ordem, corrigir para esta.
- **Taxa de sala:** fica para a própria clínica, mas entra como **custo** (não nos 20%).
- **Auxiliar (Dr. Matheus) e instrumentação:** o Luciano transfere para eles (custos "a pagar").
- **Débito:** 2,34% (a taxa de 0,72% do PDF do Calázio não vale).
### Fonte: 5 PDFs da Dra. Gisele (Sondagem, Calázio, Entrópio, Ectrópio, Blefaroplastia)
- Entrópio e Blefaroplastia já seguiam a regra geral; Ectrópio, Sondagem e Calázio descontavam o cartão depois dos 20%
  (só da médica) e foram refeitos. Resultados (médica): Blefaroplastia 12x 6.500 → 2.394,56; Entrópio 10x 8.500 →
  3.833,84; Ectrópio 12x 8.500 → 3.759,04 (PDF dizia 3.593,80); Sondagem 3x 1.100 → 588,40 (PDF 578,50);
  Calázio débito 1.750 → 917,24 (PDF 937,40, com 0,72%).
### O que entrou
- **Migração 0070 `repasse_custos_procedimentos`** (aplicada; o número 0063 já era de outra sessão): `repasse_procedimentos`
  (tabela de procedimentos com valor sugerido e médico) + `repasse_procedimento_custos` (custos padrão: sala, instrumentação,
  auxiliar, insumo, outro; quem recebe), `repasse_custos` (cópia dos custos de cada repasse, com `pago_em` para auxiliar e
  instrumentação), `repasses.custos_total`, `repasses.procedimento_id`, `repasse_parcelas.custos`.
  Lançamento agora só pela função **`repasse_lancar(p jsonb)`** (SECURITY DEFINER, confere faturamento/admin; aviso do
  Supabase esperado); a inclusão direta em `repasses` foi fechada. Sala e insumo não têm favorecido.
- Procedimentos iniciais: Refrativa (qualquer médico, sem custos); da Dra. Gisele: Sondagem (sala 100, instr. 50),
  Calázio (200/100), Entrópio 1 olho e Ectrópio 1 olho (auxiliar Dr. Matheus 1.000, sala 500, instr. 200),
  Blefaroplastia (auxiliar 1.000, sala 700, instr. 200). Instrumentação está com o nome genérico "Instrumentação"
  (perguntar o nome de quem recebe).
- **Telas:** no lançamento, escolher o procedimento preenche valor e custos (editáveis); prévia mostra cada custo.
  Detalhe do repasse: custos e "A pagar: auxiliar e instrumentação" (Marcar pago hoje). Relatório por médico ganhou
  "Auxiliares e instrumentação (cirurgias do período)". Regras e taxas ganhou "Procedimentos e custos padrão".
### Testes
- Banco local: os 5 PDFs + refrativa; lançamento direto bloqueado; custos maiores que o valor recusados; custo não muda
  depois de lançado; sala não tem pagamento; repasse com custo pago não cancela; recepção não lança nem vê.
- Banco real (transação desfeita): Blefaroplastia → médica 2.394,56. Tela com dados simulados: prévia igual ao PDF.
### Em aberto
- Quando o Luciano paga o auxiliar/instrumentação (de uma vez, no mês da cirurgia?); nome de quem faz a instrumentação.
- Próximos médicos: Gelson, Max, Pedro e Luísa.

## 22/11/2026: Gerador de XML TISS (sessão "Dados para migração")
- A dona escolheu que a sessão de migração construa o gerador de XML TISS, começando por cirurgias e injeções.
- Entrou `app/src/lib/tiss/` (biblioteca, ainda sem tela e sem banco) e `app/scripts/tiss/` (testes com XSD oficial 4.03.00).
- Detalhes, pendências e próximos passos em `docs/sistema/tiss-gerador.md`.
- Mapeamento das telas do Micrologos: `docs/micrologos/mapeamento-telas/` (comece pelo RESUMÃO). Lacunas do sistema em
  `docs/micrologos/mapeamento-telas/LACUNAS-sistema-novo.md`.

## 19–23/11/2026 — Caixa da Recepção (menu 💵 Caixa) — migração 0066
### Pedido da dona (aba "Caixa da Recepção", aberta da aba DÚVIDAS em 18/11)
Acabar com a folha de papel do caixa. **Separado do Repasse médico** (pedido explícito: não misturar).
Análise das fotos de 17/11: no Micrologos o PIX entra como "Dinheiro"; lançamentos de R$ 0,01 = **cortesia** (confirmado pela dona em 18/11).
### Decisões da dona (18–19/11)
- Começar com o caixa **funcionando sozinho** (nome do paciente digitado), sem depender de agenda/prontuário; o Micrologos segue oficial.
- **Um caixa só** para a clínica. Caminho: recepção do 1º andar abre/lança/fecha → leva ao administrativo → as meninas do
  **telefone/WhatsApp** conferem → **Luciano ou Soraline (Sol)** aprovam.
- Equipe (19/11): recepção 1º andar Luana, Tiago, Viviane, Maiara, Cláudia; telefone/WhatsApp Isabelle, Ingrid, Patrícia, Gleice (+1 nova);
  administrativo Sol, Luciano, André, Vitória; pré-exame Juliane, Gabriela, Priscila; técnico de enfermagem Guilherme;
  marcação presencial (1º andar) Alice. Nenhuma delas está cadastrada no sistema ainda (só Alessandra, Ana, Luciano e médicos).
### O que entrou
- Tabelas `caixas`, `caixa_atendimentos`, `caixa_pagamentos` (vários por atendimento, podem cair em outro dia = saldo pendente),
  `caixa_saidas`. Formas: dinheiro, PIX, débito, crédito à vista, crédito parcelado (nº de parcelas). Cortesia com motivo e quem autorizou.
- Nada é apagado: cancelar exige motivo. Só mexe em caixa **aberto**; fechado/conferido/aprovado só muda pelas funções
  `caixa_abrir/fechar/conferir/devolver/aprovar` (a tabela `caixas` não aceita alteração direta). No máximo 1 caixa aberto.
- Fechamento guarda esperado em dinheiro (fundo + dinheiro − saídas), contado e diferença. Quem fechou não confere o próprio caixa.
  Conferente/aprovador pode **devolver para correção** (volta a aberto, com motivo).
- Permissões: lançar/fechar = recepção e admin; conferir = marcação **"Confere o caixa"** (tela Equipe) ou admin;
  aprovar = marcação **"Aprova o caixa"** ou admin; ver = todos esses. Colunas `profissionais.caixa_conferir/caixa_aprovar`.
- Tela `/caixa` (aberto, pendências de conferência/aprovação, histórico) e `/caixa/:id` (totais por forma, atendimentos, saldos de
  outros dias, saídas, caminho do caixa, impressão).
### Testes
- Banco (transação desfeita no fim): abrir; 2º caixa bloqueado; pagamento acima do valor bloqueado; pagamento em cortesia bloqueado;
  esperado 200 + 100 − 50 = 250; fechar com 245 → diferença −5; lançar em caixa fechado bloqueado; alteração direta bloqueada;
  aprovador não confere; admin confere; aprovador aprova. Build OK. Tela não testada com login (sem acesso de teste).
### Pendências
- Cadastrar a equipe na tela Equipe e marcar "Confere o caixa" (telefone/WhatsApp) e "Aprova o caixa" (Luciano, Sol).
- Etapa 2 (opcional): comparar com o relatório do dia do Micrologos (precisa de um exemplo do arquivo); depois, botão "Receber" na agenda
  quando a agenda do nosso sistema for usada; integração maquininha/PIX; conferência de notas fiscais.

## 23/11/2026 — Central de atendimento, passo 2: status da atendente e fila do WhatsApp (migração 0080)
- **Pedido da dona** (via aba DÚVIDAS + levantamento do Talklogos em `docs/micrologos/modulos/talklogos-central-atendimento.md`):
  central parecida com o Talklogos; **5 atendentes** na Central (telefone + WhatsApp) e **1 na Orientação Cirúrgica**
  (fila separada). Tudo muito fácil: a dona escolheu **só 3 status** — 🟢 Disponível / ⏸️ Pausa / 🍽️ Almoço.
- **Migração 0080 `central_fila_status`** (aplicada): `whatsapp_conversas.fila_desde` (desde quando espera; entra ao chegar
  mensagem do paciente sem responsável, sai ao assumir/arquivar, volta ao ser devolvida se a última mensagem é do paciente);
  `central_status` (status por pessoa; equipe lê; só a função grava); `central_mudar_status` (fora de Disponível devolve as
  conversas da pessoa); `central_pegar_proximo` (o que espera há mais tempo no setor da pessoa, `for update skip locked`;
  só Disponível). Setor: quem tem "Atende a Orientação cirúrgica" fica na fila da orientação; recepção/admin na Central.
  Conversas que já esperavam foram colocadas na fila. Advisors: só os avisos esperados de SECURITY DEFINER.
- **Telas:** WhatsApp/Orientação ganharam a barra **Meu status** (3 botões grandes) + quem da equipe está disponível/pausa/
  almoço; aba **Na fila** (primeira, em ordem de chegada, "⏳ Esperando há X min"); botão grande **👉 Pegar o próximo**.
  O **telefone acompanha o status** (fora de Disponível não toca); o "Pausa" do telefone usa o mesmo status.
  Código: `app/src/lib/central.tsx`, `app/src/pages/WhatsApp.tsx`, `app/src/components/Telefone.tsx`.
- **Testes:** banco real em transação desfeita (ordem da fila, pegar o próximo, almoço devolve e volta à fila na mesma ordem,
  em almoço não pega, respondida e solta fica fora da fila, orientação separada, médico sem status, sem gravação direta);
  navegador com dados simulados.
- **Próximos passos combinados:** 3) etiqueta de origem/campanha (Google Ads) e vários números na mesma fila; 4) resultado ao
  encerrar + protocolo + relatório de conversões; 5) painel de supervisão; 6) respostas rápidas.

---

## 23/11/2026 — Ícone do sistema (atalho na área de trabalho)
- Pedido da dona: o atalho do Chrome na área de trabalho aparecia só com um "C" (o sistema não tinha ícone de verdade;
  o `index.html` ainda usava a bolinha verde antiga).
- Novo ícone: o "olho" do logo da Consumed (anel + listras) em branco sobre quadrado azul (#0277bd → #00468a),
  redesenhado em alta resolução. Arquivos em `app/public/`: `icone-192.png`, `icone-512.png`,
  `icone-maskable-512.png`, `icone.png` (180, apple-touch-icon), `favicon.png`, `favicon.ico` e
  `consumed-sistema.ico` (Windows, vários tamanhos, para trocar o ícone de um atalho à mão).
- `app/public/manifest.webmanifest` (nome "Consumed Sistema", abre em janela própria) + links no `index.html`.
  Conferido no Chrome: manifesto sem erros. Com isso o Chrome oferece "Instalar" o sistema como aplicativo.

## 23/11/2026 — WhatsApp da Orientação Cirúrgica: Meta parou de entregar (corrigido)
- Sintoma: mensagens para +55 21 96724-7984 não apareciam no sistema. Logs: última entrega da Meta em 20/11 ~00:43 UTC;
  às 07:01 UTC de 20/11 houve um `GET` de verificação do webhook com token diferente do `WHATSAPP_VERIFY_TOKEN` (403) e,
  depois disso, nenhum `POST`. Ou seja, a configuração do webhook na Meta foi mexida/ficou inválida.
- Correção: a dona reconfigurou o webhook no app da Meta (com o Claude no Chrome). Confirmado no banco: mensagem recebida,
  texto enviado e **áudio MP3 enviado, entregue, guardado e transcrito** (primeiro teste real do envio de áudio).
- Para diagnosticar de novo: `function_edge_logs` com `event_message like '%whatsapp-webhook%'` (POST 200 = entregas da
  Meta; GET 403 = tentativa de verificação com token errado).
## 23/11/2026 — Link de primeiro acesso para a equipe
- Pedido da dona: sem e-mail cadastrado, não havia como mandar o acesso ao funcionário.
- Tela Equipe → 🔑: depois de "Criar / redefinir acesso", aparece uma mensagem pronta (link + usuário + senha temporária)
  com os botões "Enviar pelo WhatsApp" (wa.me; celular opcional, não é gravado) e "Copiar mensagem".
- O link é `<endereço do sistema>/?u=<usuário>`: a tela de login já vem com o usuário preenchido (a senha NÃO vai no link).
- Aviso de versão nova (`app/src/components/AvisoVersao.tsx`): a dona não viu a novidade porque a página estava aberta
  desde antes da publicação. Agora, a cada 3 min e ao voltar para a janela, o sistema compara o script publicado com o
  carregado e mostra "Saiu uma versão nova — Atualizar agora" (não recarrega sozinho para não perder o que se digita).
- Atualização automática (pedido da dona): ao detectar versão nova (confere a cada 1 min), o sistema recarrega sozinho
  quando a pessoa troca de tela ou depois de 10 min sem ninguém mexer no computador; até lá mostra o aviso com
  "Atualizar agora". A TV da sala de espera ficou de fora de propósito (recarregar desliga o som das chamadas,
  que o navegador só libera com um clique).

## 23/11/2026 — Toda a equipe marca e encaixa na agenda
- Pedido da dona: todos que acessam o sistema podem incluir e encaixar paciente na agenda.
- Só o faturamento não podia. Migração `0081_agenda_toda_equipe`: faturamento ganha INSERT em `agendamentos`
  (marcar/encaixar) e em `pacientes` (cadastrar paciente novo na hora de marcar). Remarcar, cancelar e check-in
  (UPDATE) continuam com médico, enfermagem, recepção e admin. Advisors sem novidade.
- Migração `0082_agenda_faturamento_corrige`: faturamento também ALTERA agendamentos (remarcar, cancelar, corrigir),
  porque é quem corrige erros da agenda na hora de faturar/importar o XML (decisão da dona). Com isso todas as
  funções têm o mesmo acesso à agenda. Advisors sem novidade.

## 23/11/2026 — Faturamento abre e fecha o caixa
- Pedido da dona: o faturamento fiscaliza, abre e fecha o caixa da recepção.
- Migração `0083_caixa_faturamento`: `interno.caixa_papel` passa a dar 'lancar' (abrir, lançar, fechar) e 'ver' também à
  função faturamento; `papelCaixa` em `Caixa.tsx` igual. Conferir/aprovar continuam pelas marcações da tela Equipe.
  Regra mantida: quem fechou o caixa não confere o próprio caixa.
- Caixa → Novo recebimento (pedido da dona): o campo "O que foi feito" vinha escrito "Consulta" e a lista de sugestões só
  mostrava o que combinava com o texto (parecia que só existia consulta). Agora são 3 botões — **Consulta · Exame ·
  Procedimento** — mais "Qual?" opcional com sugestões por tipo (terapias entram em Procedimento). Grava em
  `descricao` como "Exame — OCT" (ou só "Exame"). Sem mudança no banco.
- Caixa → Novo recebimento (pedido da dona): um paciente pode fazer vários exames na mesma visita. Agora os tipos
  (Consulta/Exame/Procedimento) e os itens de cada tipo são botões que se marcam juntos, + campo "Outro".
  `descricao` fica, por ex., "Consulta + Exame (Mapeamento de retina, Tonometria, Microscopia especular)". Valor é um só.

## 23/11/2026 — Excluir agendamento lançado por engano
- Pedido da dona: o faturamento não conseguia "excluir" paciente da agenda (só havia "Cancelar", que deixa riscado).
- Migração `0084_agendamento_excluir`: função `public.agendamento_excluir(id, motivo)` para toda a equipe (inclusive
  faturamento). Travas: não exclui depois da chegada, nem com atendimento/exame/cirurgia ligado, nem com conta em lote,
  recebida ou com repasse. Conta aberta/cancelada automática sai junto; vínculos do WhatsApp viram nulos. O motivo vai
  para a auditoria ("EXCLUÍDO: …"). Testado no banco como usuário do faturamento (com rollback).
- Tela: botão "🗑️ Excluir" no agendamento (também para cancelados/faltas), com motivo obrigatório.
- Faturamento já podia incluir/excluir contas (políticas de `contas`) e, desde 0081–0083, marca/altera agenda e caixa.
- Cancelar conta (pedido da dona): o botão só aparecia para conta aberta/conferida; ela tentou cancelar uma particular
  já **paga**. Agora particular paga (fora de lote) também pode ser cancelada, com aviso de que o dinheiro não volta
  sozinho (lançar saída no Caixa). Migração `0085_conta_cancelar_paga`: `tg_conta_regras` (agora security definer)
  barra cancelar conta com repasse ativo. Conta em lote: aviso para "Desfazer lote" antes (convênio enviado = glosa).

## 23/11/2026 — Tabela de preços particular (Micrologos)
- A dona extraiu da Micrologos (ML Clinic Master → Cadastros → Tabelas → Produtos/Serviços → Preços, tabela
  "Particular", cód. 1) a planilha `procedimentos-particulares.xlsx`: 93 procedimentos (consulta 11, exame 29,
  procedimento 12 + taxa 1, cirurgia 38, terapia 2). "Appai Particular" e "Assist Particular" ficaram de fora (não usadas).
- Migração `0086_procedimentos_particulares_micrologos`: tipo novo `terapia`, coluna `procedimentos.observacao`;
  procedimentos na tabela '00' (tabela própria) com `codigo` = código interno da Micrologos (NÃO é TUSS); preço em
  `precos` sem convênio, vigente desde 23/11/2026. Taxa de Sala ficou com tipo `taxa`.
- Regras da dona: preços de cartão e de dinheiro/Pix são itens separados (Blefaroplastias, Consulta, Cirurgia Refrativa);
  Taxa de Sala = 0,00 (não usada); Revisão = 0,01 e Fotocoagulação continuação = 0,10 são valores simbólicos.
- Conta particular no Faturamento já pega esses preços sozinha (`interno.preco` com convênio nulo).
- Caixa → Novo recebimento: os botões de itens agora vêm dessa tabela, com o preço; marcar soma o valor sozinho
  (pode digitar outro valor; aparece "usar este valor" para voltar à soma). Busca por nome. Cirurgia e terapia
  aparecem em "Procedimento". Tela Procedimentos mostra Terapia e a observação.
- Migração `0087_consulta_particular_e_sem_cobranca` (decisões da dona):
  - Revisão (renomeada de "Revisão 0,01") e Fotocoagulação continuação agora valem R$ 0,00: os 0,01/0,10 só existiam
    porque a Micrologos não aceitava zero. Revisão = cortesia; sessão seguinte de pacote já foi paga. No Caixa, se só
    houver itens de R$ 0,00, o sistema orienta usar "🎁 Cortesia".
  - Chegada de paciente PARTICULAR para consulta: a recepção escolhe "💳 Cartão" (cód. ML 184) ou "💵 Dinheiro/Pix"
    (cód. 63), ou outra consulta da tabela (`components/ConsultaParticular.tsx`, na Recepção e no "Paciente chegou" da
    Agenda). Fica em `agendamentos.consulta_procedimento_id`; `tg_agendamento_conta` lança essa consulta na conta
    (sem escolha = consulta padrão). Testado no banco com rollback: conta saiu com "Consulta Dinheiro/pix = 250,00".

## 23/11/2026 (noite) — Central de atendimento: tela única no jeito do Talklogos (migração 0081)
- **Pedido da dona:** "fazendo tudo parecido, a dificuldade do funcionário diminui muito". Referência: fotos e levantamento
  em `docs/micrologos/modulos/talklogos-central-atendimento.md`. Telefone entra depois (aguardando a Telecall); a aba
  **Telefone** já fica criada.
- **Tela `/central`** (menu 🎧 Central de atendimento; recepção/admin e quem atende a Orientação, cada um na sua fila;
  tela cheia sem o menu do sistema, como o Talklogos; `app/src/pages/Central.tsx`):
  menu da esquerda (Conversas · Atendimentos encerrados · voltar ao Sistema); coluna do meio com **status ▾** (Disponível /
  Pausa / Almoço, com o aviso de quantas conversas voltaram para a fila), Buscar, **equipe com iniciais e status**
  (Todos / Livres / Em pausa), abas **Canais** e **Telefone**, botão **Pegar o próximo**, **Fila de espera** (⏳ há X min) e
  **Meus atendimentos** (Todos / Não respondidos); cartões com iniciais, origem ("WhatsApp oficial · Central"), começo da
  última mensagem e etiqueta **Atendendo / Não respondido**; conversa no centro; ficha do paciente à direita.
- **Cabeçalho da conversa no jeito do Talklogos** (`Chat` com `central`, em `app/src/pages/WhatsApp.tsx`): "Em conversa
  desde dd/mm hh:mm com <atendente>", linha do paciente com prontuário, botões **Encerrar conversa** (arquiva; se o paciente
  escrever de novo volta para a fila — regra 0015) / **Iniciar atendimento** (assume e reabre) e **Opções ▾**: Associar
  paciente, Agendar (abre o agendamento já com o paciente), Agendamentos e ficha, **Transferir para colega** (lista com o
  status de cada uma), Devolver para a fila. A tela antiga `/whatsapp` continua igual para quem só consulta.
- **Migração 0081 `central_atendido_desde`** (aplicada): `whatsapp_conversas.atendido_desde`, preenchido pelo gatilho da
  fila quando alguém assume/recebe transferência. Testado no banco real (transação desfeita): iniciar, transferir, encerrar
  mantendo quem atendeu e saindo da fila. Advisors sem novidade.
- Testes de tela com dados simulados (computador e celular). Falta o teste com o número da Central ligado na Meta.

### 21/11 — Confirmações da dona sobre o repasse
- Auxiliar (Dr. Matheus) e instrumentação recebem **de uma vez** (pagamento único); só o médico que operou recebe parcelado.
- Instrumentação fica com o nome genérico "Instrumentação" (sem nome de pessoa).

---

## 23/11/2026 — Repasse: parceiro, cobrança ao médico, anestesista e 10 procedimentos (migração 0071)
### Fonte: 10 PDFs (Dra. Gisele e Dr. Pedro) + explicações da dona
- PDFs mostravam só custos (sem imposto nem 20/80); aplicada a **regra geral** (dinheiro/PIX nos exemplos).
- **Anestesista:** o Luciano transfere (como o auxiliar) → novo tipo de custo `anestesista`.
- **Lente Hoya** (PDF dizia "Roya"): comprada pela clínica → custo `insumo` antes da divisão.
- **Cisto com biópsia:** da Dra. Gisele; biópsia sem custo de laboratório.
- **Campo Grande:** o Dr. Pedro (sócio) atende no consultório dele em Campo Grande; o paciente paga a ele e ele **deve à
  clínica** a taxa de sala, a lente etc. → lançamento do tipo **cobrança** (médico deve; nada vai para ele).
- **Clínica Vital:** traz pacientes de catarata e paga **R$ 1.500 por cirurgia: R$ 1.000 centro cirúrgico + R$ 500
  cirurgião, sem imposto e sem os 20%** ("se não me engano" — a dona pode ajustar; o PDF dizia sala 1.100) → tipo **direto**.
### O que entrou
- **Migração 0071 `repasse_regras_parceiro_cobranca`** (aplicada): `repasses.regra` e `repasse_procedimentos.regra`
  ('geral' | 'direto' | 'cobranca'); tipo de custo `anestesista`; `repasse_lancar` recebe `regra` (na cobrança o valor =
  soma dos custos, 1 parcela, sem favorecidos); cálculo por tipo; na cobrança a "parcela" é o pagamento do médico à clínica
  (status "concluído" quando ele paga; não se marca "pago ao médico"); gatilho `situacao` olha `recebido_em` também.
- Procedimentos novos: Gisele — Blefaroplastia com castanhares (9.900; Matheus 2.000, sala 900, instr. 250), Ptose
  palpebral (8.000; 1.500/500/200), Tumor de carúncula (3.000; 750/200/100), Cisto (1.600; sala 200, instr. 100), Cisto com
  biópsia (2.600; 200/100); Pedro — Fascectomia (5.500; sala 1.100, lente 320, anestesista 350, instr. 100), Fascectomia +
  TREC (10.500; 1.800/320/800/200); cobranças Campo Grande (sala 1.100 + lente 320) e Ciclofoto Campo Grande (1.500);
  Catarata — Clínica Vital (direto; 1.500, centro cirúrgico 1.000).
- **Telas:** "Novo lançamento" com **Tipo de lançamento** (escolher o procedimento ajusta); cobrança sem valor/forma (o valor
  é o que o médico deve) e botão **"Médico pagou hoje"**; prévia do parceiro sem imposto/20%; etiquetas "parceiro" e
  "médico deve" na lista; relatório ganhou **"A receber dos médicos (cobranças em aberto)"** e o relatório por médico deixou
  de contar cobranças; editor de procedimentos com o tipo.
### Resultados (médico)
Blefaro c/ castanhares 4.212,00 · Ptose 3.680,00 · Tumor de carúncula 1.200,00 · Cisto 848,00 · Cisto c/ biópsia 1.528,00 ·
Fascectomia 2.244,00 · Fascectomia + TREC 4.644,00 · Vital 500,00 · Campo Grande: Pedro deve 1.420,00 · Ciclofoto CG: deve 1.500,00.
Conferido no banco local e no real (transação desfeita); tela com dados simulados.
### Ideias oferecidas à dona (sem resposta)
- Ligar a lente ao Estoque (custo real e baixa automática); relatório "o que fica para a clínica no mês".
- **Correção da dona (23/11, mesmo dia):** Clínica Vital = **taxa de sala R$ 1.100** (fica para a clínica) + **R$ 500 para o
  médico que operou** → valor sugerido **R$ 1.600**. Ajustado direto na tabela de procedimentos (dado, não estrutura);
  nenhum lançamento da Vital existia ainda. Pergunta em aberto: na cobrança de Campo Grande incide imposto? (hoje: não).

### 23/11 (noite) — Repasse: confirmações e catálogo de lentes (migração 0072)
- Cobrança de Campo Grande **sem imposto** (confirmado pela dona).
- "Lente Hoya" é a **lente simples (monofocal)**: nos custos dos procedimentos virou "Lente intraocular monofocal (Hoya)"
  (ajuste de dado). Monofocal = um foco (em geral longe; óculos para perto).
- **Migração 0072 `lentes_catalogo`** (aplicada): catálogo por MODELO (código do fornecedor, descrição, fabricante, linha,
  tipo óptico monofocal/foco estendido/multifocal, tórica, pré-carregada "AutonoMe", **custo de compra com IPI**, preço de
  venda a definir). `estoque_itens.lente_id` liga a unidade do estoque ao modelo. Leem: faturamento, admin, médico,
  enfermagem; alteram: faturamento e admin. Carregadas as 10 lentes premium da Alcon (tabela do e-mail de 01/04/2026: Clareon
  684,60; AutonoMe 861,00; Toric 1.584,45; Vivity e PanOptix 4.198,95; Vivity/PanOptix Toric 5.553,45 — valores lidos da foto,
  alinhados na ordem das linhas; pedir confirmação) + "Monofocal Hoya" 320,00.
- Tela: **Repasse médico → aba "Lentes"** (custo e preço de venda editáveis, nova lente).
- Próximo: escolher a lente do catálogo/estoque no lançamento (custo real + baixa sem duplicar a da cirurgia) e a regra da
  venda de lente premium ao paciente (falta a dona definir preço de venda e divisão).

### 23/11 (noite) — Venda de lente ao paciente
- **Preços de venda (dona):** lente simples (Hoya, monofocal) **R$ 2.900**; **Clareon** (tórica ou não; "independência
  de visão para longe") **R$ 7.500**; multifocais **Vivity e PanOptix R$ 15.000** (valor total). Gravados em
  `lentes_catalogo.preco_venda` (dado). Usado 15.000 também nas versões tóricas de Vivity/PanOptix e 7.500 nas Clareon
  monofocais (SY60WF, AutonoMe) — confirmar com a dona.
- **Regra (dona):** igual à das cirurgias — valor − imposto − taxa do cartão − **custo da lente** = sobra → 20% clínica /
  80% médico, conforme as parcelas. Usada principalmente em convênios (Unimed e outros): o convênio paga a cirurgia e o
  paciente paga a lente à parte. Entra no faturamento de convênios quando ele estiver completo.
- Tela: no "Novo lançamento", campo **"Ou: venda de lente ao paciente (catálogo)"** preenche descrição, valor (preço de venda)
  e o custo da lente. Ex.: PanOptix R$ 15.000 PIX → médico 6.840,84; em 12x → 5.674,44 (472,87/mês).

## 23/11/2026 (noite) — Central: um item só no menu + conversa interna da equipe (migração 0092)
- **Pedido da dona:** "Central de atendimento e WhatsApp não ficou a mesma coisa? Deveria ser um só" e "a gente fala com o
  paciente e fala entre a gente (funcionários e médicos) no sistema, tudo no mesmo local" (Interno/Grupos do Talklogos).
- **Menu:** fica **🎧 Central de atendimento** para toda a equipe, com o contador de mensagens novas (WhatsApp da clínica, da
  orientação e conversa interna). Quem atende (recepção/admin/orientação) trabalha só nela; as ferramentas do WhatsApp
  (lembretes, modelos, fora do horário, pesquisar, importar) abrem pelo botão **🧰 Ferramentas** do menu da Central.
  "WhatsApp (consulta)" continua para médico, enfermagem e faturamento; "Orientação cirúrgica (consulta)" para médicos/admin.
  Médicos, enfermagem e faturamento entram na Central só com a aba **Interno**.
- **Migração 0092 `chat_interno`** (aplicada; numerada 0092 porque outras sessões usaram 0081–0087): `interno_conversas`
  (direta com `chave_direta` única, ou grupo com nome), `interno_participantes` (com `lida_em`), `interno_mensagens`
  (texto até 4000; ninguém edita nem apaga). RLS: só participantes leem; cada um escreve em nome próprio e marca só a
  própria leitura. Funções `interno_abrir_direta`, `interno_criar_grupo`, `interno_adicionar`. Realtime nas mensagens.
  Obs.: há dois arquivos 0081 (`0081_agenda_toda_equipe` de outra sessão e `0081_central_atendido_desde`); ambos aplicados.
- **Tela:** aba **Interno** na Central (entre Canais e Telefone) com "✉️ Nova conversa" (escolhe o colega), "👥 Novo grupo",
  lista com não lidas; conversa no centro com o nome de quem escreveu e "+ Pessoas" nos grupos. Som e aviso do computador
  quando chega mensagem da equipe. Código: `app/src/components/Interno.tsx`, `app/src/lib/interno.ts`.
- **Testes:** banco real em transação desfeita (direta não duplica; não escreve como outro; não edita; enfermagem não vê a
  conversa recepção↔médico mas vê o grupo dela; marca só a própria leitura; anônimo bloqueado); tela com dados simulados.

### 23/11/2026 (noite) — Central: ordem das abas e ligações dentro da Central
- Abas na ordem **Interno · Canais · Telefone** (pedido da dona; nome "Canais" mantido por ser o que a equipe já conhece).
- **Ligações dentro da Central** (pedido da dona: ver perdidas e atendidas, retornar, achar a conversa e ouvir a gravação no
  mesmo lugar): aba **Telefone** com **Perdidas sem retorno** / Hoje / 7 dias; cada ligação mostra recebida/feita, situação,
  duração, quem atendeu e a anotação; ao clicar: **📞 Ligar de volta** (com o telefone conectado), **✓ Resolvida**,
  **💬 Conversa** (abre a conversa do WhatsApp do mesmo paciente/número na Central), **🎧 Ouvir** (desligado até a central
  da Telecall gravar — falta guardar o endereço da gravação em `ligacoes`) e Ficha. O item "Ligações" saiu do menu de quem
  atende; fica "Ligações (consulta)" para médico, enfermagem e faturamento.

## 23/11/2026 — Agenda da Orientação Cirúrgica (etapa 1) — migrações 0093–0094
Pedido da dona: a Alessandra registra na agenda cada paciente que a procura e, nas Notas, o que ele veio fazer (pagar
cirurgia, trazer risco, se informar…), como na aba "Orientação Cirúrgica" do Micrologos. É só registro.
- **Decisão:** a coluna "Orientação Cirúrgica" fica DENTRO da Agenda (escolha da dona), e é a própria pessoa que atende a
  orientação (`profissionais.orientacao_cirurgica` e não médico). Não criamos "pessoa falsa" (apareceria no chat, caixa…).
- **0093:** novo valor `orientacao` em `tipo_agendamento`. **0094:** gatilho `orientacao_tipo` força o tipo nessa coluna (e
  recusa esse tipo em médico); `tg_agendamento_conta` ignora `orientacao` (**não abre conta**). Testado no banco real:
  orientação chegou → 0 contas; consulta médica chegou → 1 conta.
- Horários da Alessandra cadastrados: seg–sex 8–17h, sáb 8–12h, 10 min.
- **Tela:** Agenda lista médicos + "Orientação Cirúrgica" (quem atende a orientação abre direto nela); no novo
  agendamento dessa coluna não há tipo/sala/1ª consulta e as **Notas** têm botões rápidos (Pagar cirurgia, Orçamento,
  Trazer risco cirúrgico…); no detalhe: editar notas, "Paciente chegou" (sem pergunta de consulta particular) e
  "✅ Atendido". Recepção, fila do médico e Início ignoram `tipo = 'orientacao'`. Horários e bloqueios inclui a agenda.
- Pendente: lembretes do WhatsApp (função whatsapp-enviar) ignorarem `orientacao` — hoje os lembretes nem rodam
  (número da clínica não está ligado ao sistema); etapa 2: calendário de 3 meses com ocupação + quadro de resumo.

### 23/11/2026 — Agenda no estilo do Micrologos (etapa 2) — migração 0095
- **Calendário de 3 meses** em cima da Agenda (`app/src/components/AgendaTopo.tsx`): cada dia colorido pela ocupação das
  agendas mostradas (vagas = horários cadastrados ÷ duração; ocupados = agendamentos não cancelados/faltas): 100%,
  51–99%, 1–50%, 0%, "não atende". Clicar no dia abre o dia.
- **Quadro de resumo**: um clique no paciente mostra telefones (principal e secundário), nascimento/idade, convênio,
  **Notas**, chegada, **Inclusão** (quem/quando) e **Alteração** (quem/quando); dois cliques (ou o botão) abrem o
  agendamento. **0095:** `agendamentos.atualizado_por` (gatilho `quem_alterou`).
- **Observação do dia** por coluna (tabela `agenda_obs_dia`, RLS para quem vê a agenda, auditada): "＋ obs. do dia" no topo.
- Só a coluna da Orientação na tela → grade de 10 em 10 min; com médicos, 15 min.
- **Correção (23/11, noite):** havia duas pessoas marcadas como "Atende a Orientação cirúrgica" (Alessandra e Andrea
  Camilo) e a Agenda mostrava duas colunas "Orientação Cirúrgica". Agora é **uma coluna só** (`listaAgendas` devolve uma
  coluna com `membros`; `colunaDoAgendamento` junta os agendamentos). A "dona" da coluna é quem tem horários
  cadastrados (hoje a Alessandra). Quem atende a orientação lança no próprio nome (fica registrado quem lançou).
- **Notas editáveis no quadro de resumo da Agenda (23/11, noite):** a dona não conseguia preencher as Notas. Agora o
  campo do resumo é editável para qualquer agendamento (grava `agendamentos.observacoes`, botão "Salvar notas").
- **Central dentro do sistema** (pedido da dona: "manter o padrão" — antes abria em tela cheia, sem o menu do sistema):
  `/central` agora é uma rota normal dentro do layout (menu do sistema à esquerda, como Agenda e as demais); a faixa de
  ícones da Central (Conversas · Atendimentos · Ferramentas) ficou clara e perdeu o botão "Sistema". Em telas até 1500 px a
  ficha do paciente à direita se esconde para sobrar espaço para a conversa (continua em Opções → Agendamentos e ficha).

## 23/11/2026 (noite) — Agenda: botões rápidos, busca, lista, nota rápida e confirmações pelo WhatsApp
- Pedido da dona: "tudo é importante"; prioridade para achar o paciente rápido, disparar as confirmações do dia
  seguinte direto da agenda, botões rápidos (encaixe, chegada, atendido, retorno, status) e preencher a nota rápido
  (ex.: entregar laudo, jejum, paciente indicação).
- **Barra de botões rápidos** (`app/src/pages/Agenda.tsx`), age no paciente selecionado (um clique): Incluir, Encaixar
  (mesmo médico e horário), Chegada (consulta particular abre a escolha cartão/Pix), Atendido (só depois da chegada),
  Retorno (abre agendamento tipo retorno já com o paciente), Status… (agendado, confirmado por canal, na espera,
  atendido, faltou, cancelar), Nota, Pedir confirmação (WhatsApp), Remarcar, Abrir.
  `DetalheAgendamento` ganhou `modoInicial` para abrir direto em cancelar/remarcar/chegada.
- **Busca de paciente** acima da agenda (nome, prontuário, CPF, telefone): mostra os agendamentos dos últimos 90 dias e
  os futuros; um clique leva ao dia e seleciona; botão para agendar o paciente.
- **Nota rápida** no quadro de resumo: botões prontos (Entregar laudo, Jejum, Indicação, Trazer exames anteriores,
  Dilatar, Acompanhante, Prioridade, Pendência no cadastro; na Orientação, os motivos da orientação), salva sozinha ao
  sair do campo ou com Ctrl+Enter. A nota aparece em amarelo dentro do quadradinho do paciente na grade.
- **Visão em lista** (Hora | Paciente | Agenda | Convênio | Status/chegada | Notas), com "mostrar horários vagos"
  (clique no vago agenda). A escolha Grade/Lista fica lembrada no computador. **Filtro de período**: dia todo, manhã
  (até 12h), tarde (12–18h), noite (depois das 18h).
- **Confirmações pelo WhatsApp:** botão "📲 Confirmações do dia" (recepção/admin) abre a janela de lembretes já no dia
  seguinte (ou no dia mostrado, se for futuro). "📲 Pedir confirmação" manda para um paciente só (pode repetir).
  Função `whatsapp-enviar` versão 13: ação `lembretes` aceita `agendamento_id` e **ignora `tipo = 'orientacao'`**
  (item pendente resolvido). Continua dependendo do número da clínica ligado à Meta e do modelo `lembrete_consulta`
  aprovado; até lá, os botões mostram o aviso "ainda não foi ligado".
- Sem mudança de banco.
### 23/11/2026 — Orientação cirúrgica com o mesmo layout da Central de atendimento
- Pedido da dona: a parte de WhatsApp da aba Orientação cirúrgica deve ficar igual à Central de atendimento.
- `/orientacao-cirurgica` agora abre a tela da Central (`Central.tsx`, prop `setor="orientacao"`), dentro do sistema com o menu ao lado, como `/central`.
  - Quem atende a orientação: igual à Central (status, equipe, fila, Pegar o próximo, Meus atendimentos, Interno, Telefone).
  - Médicos e admin (que só veem): modo consulta — fila e "Em atendimento (com quem)", conversa sem responder, histórico em Atendimentos.
  - `?paciente=` (botão 🩹 da ficha) abre a conversa do paciente; se não houver, vai às Ferramentas para começar uma.
- A tela antiga (pesquisar mensagens, modelos, fora do horário, importar, começar conversa) ficou em
  `/orientacao-cirurgica/ferramentas` (botão 🧰 Ferramentas), com "↩ Voltar ao atendimento".

### 24/11/2026 — Administração responde a Orientação + modelos ligados (migração 0096)
- Meta (conferido pelo Claude do Chrome): cartão MasterCard padrão da conta "Consumed Orientação Cirúrgica", sem aviso;
  foto de perfil "SETOR CIRÚRGICO" trocada; `retomar_orientacao` APROVADO (ligado no sistema);
  `aviso_novo_numero_orientacao` enviado como Utilidade, EM ANÁLISE (já cadastrado no sistema, desligado — ligar em
  WhatsApp → Ferramentas → 📝 Modelos quando a Meta aprovar).
- Desde 01/10/2026 a Meta cobra também as respostas dentro da janela de 24 h (antes grátis).
- Pedido da dona: a admin pode responder no número da orientação para avaliar o funcionamento.
  Banco (0096): `whatsapp_conversas.quem_atende_altera` aceita admin na orientação. Funções `whatsapp-enviar` (v14) e
  `whatsapp-transcrever` (v11): admin envia/transcreve na orientação. `podeResponderSetor` idem.
  A admin NÃO entra na fila da orientação (`interno.atende_orientacao()` não mudou); na aba Orientação ela fica no modo
  consulta com resposta liberada.
- `retomar` aceita `finalidade` (na orientação: `retomar_orientacao` ou `aviso_novo_numero_orientacao`); botões
  "📣 Avisar do número novo" na conversa (fora das 24 h) e ao começar conversa com paciente.
- (24/11, mais tarde) **✏️ Nova conversa** na Central/Orientação (menu da esquerda, para quem pode responder): escolhe
  paciente (ou só um celular + nome) e o modelo aprovado; a conversa abre já com quem começou como responsável.
  `whatsapp-enviar` v15: `retomar` aceita `telefone` e `nome` para conversa nova sem cadastro.
- (24/11) **🧰 Ferramentas dentro da tela**: na Central/Orientação o botão não sai mais da tela; abre uma lista na coluna do
  meio (Pesquisar mensagens, Modelos, Fora do horário, Lembretes na clínica) em janelas por cima. Importar e a tela antiga
  continuam como links (abrem outra tela). Pesquisa abre a conversa achada com a mensagem destacada, mesmo arquivada.

## 24/11/2026 — Prontuário: toda a equipe vê, só o médico escreve + impressão do prontuário
- Pedido da dona: recepção, telefone, administração e faturamento precisam CONSULTAR o prontuário (para marcar sabendo
  se é retina, glaucoma, rotina…); só o médico altera, com o próprio login.
- Migração `0088_prontuario_leitura_equipe`: política `equipe_ve_prontuario` (SELECT para recepcao/admin/faturamento) em
  23 tabelas clínicas (atendimentos, triagens, exames oftalmológicos, refrações, diagnósticos, receitas, óculos, pedidos,
  documentos, adendos, desenhos, exames realizados/arquivos, cirurgias, injeções, alergias, medicamentos, antecedentes,
  seguimentos, Memed, documentos do paciente, prontuário legado) + leitura nos buckets `exames` e `documentos`.
  Escrita NÃO mudou (médico; enfermagem só no que já fazia).
- Telas: abas do prontuário na ficha para todos; botões de alterar escondidos para quem só consulta (HistoricoSaude
  `somenteLeitura`, DocumentosPaciente `podeAnexar`, injeção/cirurgia); `/atendimento/:id` e `/cirurgias/:id` abertos
  para consulta (a tela já é somente leitura para quem não é médico). Abrir ficha/atendimento continua indo para a auditoria.
- Impressão do prontuário (`/imprimir/prontuario/:pacienteId`, botão "🖨️ Imprimir prontuário" na ficha): identificação,
  alergias/medicamentos/antecedentes e linha do tempo (atendimentos completos, prontuário da Micrologos, laudos,
  cirurgias, injeções), com período opcional, aviso LGPD e campo de recibo assinado pelo paciente. Cada impressão vai
  para a auditoria ("Imprimiu o prontuário…").
- Tela "🔍 Acessos ao prontuário" (`/acessos`, só admin; `pages/Acessos.tsx`) + aba "🔍 Acessos" na ficha do paciente
  (só admin): lista do `log_auditoria` com quem abriu, imprimiu ou registrou algo no prontuário (aberturas = LEITURA;
  alterações = INSERT/UPDATE/DELETE nas tabelas clínicas). Filtros por período, pessoa e tipo. Sem mudança no banco.
- Pendentes oferecidos à dona (aguardando decisão): sair sozinho após inatividade (ela teme atrapalhar a recepção) e
  verificação em duas etapas para a administração.

## 24/11/2026 — Verificação em duas etapas para a administração
- Pedido da dona (única admin): código do aplicativo autenticador (TOTP, Supabase Auth MFA) além da senha.
- Migração `0089_admin_duas_etapas`: `interno.mfa_ok()` (sessão aal2, ou nenhum fator verificado ainda);
  `interno.tem_funcao` e `interno.caixa_papel` só dão poderes de ADMIN com `mfa_ok()`. Outras funções não mudam.
  Testado: faturamento e admin sem código ativado continuam iguais.
- Função Edge `equipe-acesso` (v11): admin com fator verificado precisa de token aal2 para criar/redefinir senhas.
- Telas (`pages/DuasEtapas.tsx`): "Minha conta e senha" → "🔐 Verificação em duas etapas" (só admin) com QR code +
  chave manual + confirmação do código; depois do login, se tiver fator e sessão aal1, aparece a tela do código
  (`useAuth().precisaCodigo`). Celular perdido: remover o fator em `auth.mfa_factors` (suporte técnico) e reativar.

## 24/11/2026 — LGPD: encarregada de dados e política de privacidade
- A dona (advogada) é a **encarregada de dados**: "Ana Bertolin" na seção 9 da Política de Privacidade (`/privacidade`).
- Política atualizada (24/11): fornecedores com país (OpenAI — transcrição nos EUA; Anthropic/Claude — assistente, texto
  mascarado, EUA; Railway — só telas/site; Supabase — São Paulo; Meta; Memed; telefonia), transferência internacional
  pelo art. 33, proteções (duas etapas na administração, registro de acessos, criptografia, termo de confidencialidade).
- Proteção contra senhas vazadas (Supabase Auth → HaveIBeenPwned): não há ferramenta para ligar daqui; passo a passo
  dado à dona (painel Supabase → Authentication → Sign In / Providers → Email → "Prevent use of leaked passwords").
- Kit LGPD (documento do Claude, para a dona revisar): https://claude.ai/artifact/1PXFD46B3bBo61eEfMQJyT — resumo do que
  está feito, passo a passo das senhas vazadas, termos de confidencialidade (funcionários e médicos), assinatura digital
  ICP-Brasil (levantamento por médico; integração no sistema depende de escolher a certificadora e ver custo com a dona),
  fornecedores/DPAs e transferência para os EUA (Res. CD/ANPD 19/2024), plano de resposta a vazamento (3 dias úteis,
  Res. CD/ANPD 15/2024) e entrega de cópia do prontuário.

### 23/11 — Confirmações (lentes)
- Confirmado pela dona: R$ 15.000 para todas as Vivity e PanOptix (tóricas ou não); R$ 7.500 para todas as Clareon (inclusive AutonoMe).

---

## 24/11/2026 — Repasse: cirurgias de retina, facectomia e injeções (dados, sem mudança de estrutura)
- **Lente simples agora é Rayner (custo R$ 190)**, no lugar da Hoya: catálogo ganhou `RAYNER-MONO` (venda 2.900); Hoya
  inativada; os custos de lente dos procedimentos (Fascectomia, Fascectomia + TREC, Campo Grande) passaram a Rayner 190.
- **Procedimentos novos** (médico em branco = qualquer médico, até a dona dizer de quem são; anestesista "Fábio (anestesista)"):
  - Vitrectomia (sem faco) — 25.000; anestesista 2.000; sala 5.000 → médico 11.400,00 (PIX).
  - Vitrectomia + faco — 25.000; anestesista 2.000; sala 5.000; lente Rayner 190 → médico 11.248,00.
  - Facectomia (qualquer cirurgião) — 5.500; anestesista 350; sala 1.100; lente Rayner 190 → médico 2.428,00.
    Com lente premium da Alcon "cobra-se a diferença do valor da lente" (regra a detalhar).
  - Injeção antiangiogênica (Lucentis, Eylia ou Avastin; sem droga específica) — 2.200; anestesista 100; sala 600 → 936,00.
  - Injeção de Ozurdex — 7.500 (a dona não lembrava; disse para usar); anestesista 350; sala com o medicamento 3.000
    ("vai sair por 2.000, pode botar 3.000") → 2.420,00.
- Em aberto: de qual médico são as de retina; "Fascectomia" do Dr. Pedro parece ser a mesma Facectomia (com instrumentação 100);
  regra da diferença da lente premium; se o anestesista dos procedimentos do Dr. Pedro também é o Fábio.

### 24/11 — Quem fala é o Dr. Gelson (cirurgião de retina) e ajustes
- A conta do Claude é da Ana Carolina; nesta conversa quem passa as regras é o **Dr. Gelson** (marido, cirurgião de retina;
  só ele faz retina). Vitrectomia (com/sem faco), injeção antiangiogênica e Ozurdex ligadas ao Dr. Gelson.
- "Fascectomia" do Dr. Pedro = **facectomia**; ele paga R$ 100 de instrumentação a alguém de fora → procedimento renomeado
  "Facectomia (Dr. Pedro, com instrumentação de fora)" (e "Facectomia + TREC (Dr. Pedro)"). A Facectomia geral não tem
  instrumentação.
- **Anestesista é sempre o Fábio** (menos a Dra. Gisele, que não tem anestesista): custos de anestesista com favorecido
  "Fábio (anestesista)".
- **Facectomia com lente premium (jeito A, confirmado):** valor = valor da cirurgia + (preço de venda da premium − custo da
  lente simples, 190); o custo da lente passa a ser o da premium. Ex.: Facectomia 5.500 + PanOptix → 20.310; custos 350 +
  1.100 + 4.198,95; médico 9.291,64 (PIX). Tela: no lançamento, "Trocar a lente por premium (Alcon)" (aparece quando o
  procedimento tem lente; desfaz ao voltar para "lente simples").

### 24/11 (noite) — Vendas da Orientação Cirúrgica → Repasse médico (migração 0097)
- **Pedido do Dr. Gelson:** a **Alessandra** (Orientação Cirúrgica) recebe o pagamento de toda cirurgia (maquininha/PIX) e
  atende também os pacientes de convênio que pagam só a lente. Ela registra a venda no "cantinho" dela; o **Luciano**
  confere e faz a divisão. A Alessandra vê **só o valor** (custos e divisão só o Luciano).
- **Migração 0097 `orientacao_vendas`** (aplicada): tabela `orientacao_vendas` (tipo cirurgia | lente, paciente, médico,
  procedimento, lente, valor, forma, parcelas, datas, status aguardando → devolvida/lançada/cancelada, repasse_id);
  gatilho de regras (só faturamento devolve, com motivo; só o lançamento do repasse marca "lançada" — flag
  `app.venda_lancando`; lançada/cancelada não muda; faturamento não altera os dados, devolve); RLS: quem atende a orientação
  + faturamento + admin. Funções `orientacao_procedimentos()`, `orientacao_lentes()` e `orientacao_valor(proc, lente)`
  (SECURITY DEFINER, conferem o papel; mostram só nome e valor de venda — avisos do Supabase esperados).
  `repasse_lancar` aceita `venda_id` e marca a venda como lançada na mesma transação.
- **Telas:** menu **💳 Vendas da orientação** (`/orientacao-cirurgica/vendas`, quem atende a orientação e admin) e botão
  **💳 Vendas** na coluna da esquerda da tela da Orientação; formulário com valor sugerido (procedimento + diferença da lente
  premium, ou preço da lente), devolvidas em destaque, corrigir e reenviar, cancelar com motivo. **Repasse médico → aba
  "Para conferir"** (contador): "Conferir e lançar" abre o lançamento já preenchido (custos do procedimento + lente premium
  trocada) e "Devolver" com motivo.
- Testes: banco local (Alessandra não vê custos/repasses; recepção comum não vê; devolução/correção/lançamento; lançada não
  muda; lançar duas vezes desfaz tudo) e banco real (transação desfeita: valor sugerido 20.310, médico 7.712,34 em 12x);
  telas no navegador com dados simulados (Alessandra → Luciano).
- Próximo: entrada do pagamento da Alessandra no Caixa? (perguntar); lentes no estoque + nota fiscal (substituir o Invistto;
  ver com o Luciano como ele faz hoje).

## 24/11/2026 — Caixa da Orientação Cirúrgica, separado do caixa da recepção (migração 0098)
Pedido do Dr. Gelson: o dinheiro que a Alessandra recebe (cirurgias, lentes) entra no caixa, mas num caixa SEPARADO da recepção.
- `caixas.setor` = `recepcao` (tudo o que já existia) ou `orientacao`. Um caixa aberto **por setor** (índice `caixas_um_aberto_por_setor`).
  `caixa_abrir(p_fundo, p_setor default 'recepcao')`; `caixa_devolver` confere outro aberto só no mesmo setor.
- Permissões por setor: `interno.caixa_pode(p, setor)` / `interno.caixa_pode_caixa(p, caixa_id)` (RLS das 4 tabelas do caixa).
  Orientação: lança/vê quem tem a marcação Orientação Cirúrgica + faturamento + admin; quem confere/aprova vê os dois.
  A recepção não vê o caixa da orientação. (Obs.: a Alessandra está com função "recepção", então ela vê os dois.)
- Pagamento não pode cair no caixa do outro setor (gatilho `setor_venda`).
- Cada venda de `orientacao_vendas` entra sozinha no caixa da orientação aberto (gatilho `caixa` em orientacao_vendas;
  `caixa_atendimentos.venda_id`). Sem caixa aberto a venda não é registrada. Crédito 1x → crédito à vista; 2x+ → parcelado.
  Correção (depois de devolvida) cancela o pagamento antigo e lança o novo; cancelar a venda cancela no caixa.
  Se o caixa daquele dia já foi fechado, mudar valor/forma ou cancelar exige devolver o caixa antes.
  Lançamentos vindos de venda não são alterados pela tela do caixa (só pela tela de vendas).
- Tela Caixa: botões Recepção / Orientação Cirúrgica (quem vê os dois); tela de Vendas mostra se o caixa da orientação está aberto.
- Testado no banco local (abertura por setor, isolamento, venda → caixa, correção, cancelamento, caixa fechado, repasse).
- (0099) Pedido do Dr. Gelson: a Alessandra fica SÓ com o caixa da orientação. Regra: quem tem função "recepção" E a marcação
  Orientação Cirúrgica não abre/lança/vê o caixa da recepção (`interno.caixa_papel`). Conferir/aprovar não mudaram.
- Vendas da orientação: a lista de procedimentos agora mostra TODOS, agrupados por médico (o escolhido primeiro); antes, ao
  escolher o médico, sumiam os dos outros (para Dr. Max/Dra. Luísa só apareciam Facectomia e Refrativa). Escolher o
  procedimento antes do médico já preenche o médico. Faltam cadastrar os procedimentos do Dr. Max e da Dra. Luísa.
- Procedimentos novos (dados, 24/11, pedido do Dr. Gelson): "Facectomia (Dra. Luiza)" e "Facectomia (Dr. Max)" — regra geral,
  R$ 5.500, anestesista 350, sala 1.100, lente Rayner 190; "Facectomia + TREC (Dr. Max)" — igual à do Dr. Pedro (R$ 10.500,
  sala 1.800, lente 190, anestesista 800) SEM instrumentação de fora. PIX: catarata → médico 2.428; glaucoma Max → médico 4.908.
- (24/11, decisão do Dr. Gelson) Procedimento + médico: cada procedimento aparece UMA vez nas listas (Vendas da orientação e
  Novo repasse). A versão "padrão" não tem médico; a EXCEÇÃO de um médico é um registro com o MESMO nome e o médico
  (`varianteProcedimento` em `app/src/lib/repasse.ts`: exceção do médico → padrão → a única existente). Trocar o médico no
  repasse aplica a versão dele. Tabela de regras mostra padrão e "↳ exceção". Dados: "Facectomia" e "Facectomia + TREC"
  padrão (sem instrumentação) + exceção Dr. Pedro (instrumentação 100 / 200); "Facectomia (Dra. Luiza)" e "(Dr. Max)" desativadas
  (iguais ao padrão). Procedimentos de um médico só (pálpebra, retina) continuam com o médico e valem para quem for escolhido.
- (0101) Cancelar repasse que veio de venda da Orientação: função `repasse_cancelar(p_repasse, p_motivo, p_cancelar_venda)`
  (faturamento/admin) + gatilho `cancela_venda` em repasses. Na tela, o Luciano escolhe: "só corrigir" → a venda volta para
  "Para conferir" (dinheiro continua no caixa); "paciente desistiu" → venda cancelada e valor sai do caixa da Orientação.
  Bloqueia se já há parcela paga ao médico ou custo pago, e (para desistência) se o caixa do dia já foi fechado.
  Cancelar um repasse com venda por outro caminho devolve a venda para conferência (padrão seguro).

## 25/11/2026: Cadastro dos convênios do Micrologos começa pelo Bradesco Saúde (sessão "Dados para migração")
- A dona vai copiar **um convênio por dia** do Micrologos, com um texto padrão no Claude do computador (só leitura).
  Os arquivos ficam em `docs/micrologos/mapeamento-telas/convenios/`. O acompanhamento está no `LEIAME.md` dessa pasta.
- **Migração 0150 `tiss_cadastro_convenios`** (numeração 0150+ da sessão de migração, para não colidir com 0101…):
  - `convenios`: `tiss` (regras), `descontos`, `micrologos_codigo`;
  - `convenio_planos`: `mascara_carteirinha`, `micrologos_codigo`;
  - `precos`: `codigo_guia`, `tabela_guia`, `necessita_autorizacao`, `tabela_preco`;
  - tabelas novas `hospitais`, `hospital_convenio_codigos` e `profissional_convenio_codigos` (RLS: equipe lê, faturamento/admin alteram);
  - `interno.preco_linha` e `interno.tg_item_preco`: o item da conta pega o código e a tabela da guia do preço do convênio
    (ex.: Facectomia, código interno 19, sai como TUSS 30306027 tabela 22 no Bradesco).
    Conta particular continua igual (preços particulares não têm `codigo_guia`).
- **Migração 0151 `convenio_bradesco_saude`:**
  - convênio Bradesco Saúde (ANS 005711, código 0000110502, TISS 4.03.00, .zip) e planos Empresa (4) e Individual (5);
  - 47 procedimentos novos (código interno do Micrologos, tabela '00');
  - preços: 58 no plano Empresa e 55 no Individual, tirados das tabelas 31, 4, 3 e 20 do Micrologos;
  - os 14 hospitais (Unidades) e os 6 códigos de hospital no Bradesco.
  - Teste (desfeito): conta Bradesco Individual com OCT, Corpo estranho e Fluoresceína → 22/41501144 = 77,84; 22/30304032 = 64,04; 20/90548906 = 6,46.
- Pendências do Bradesco: no `LEIAME.md` da pasta de convênios (Epilação em duas tabelas, colírios como tabela 20…).
- Encarregada de dados: nome completo **Ana Carolina Bertolin Moura Brasil** (25/11) — Política de Privacidade e documentos
  do kit LGPD (termos, plano de vazamento). OAB não é exigida para encarregado; e-mail próprio ainda a definir.

### 25/11/2026 — Respostas rápidas do WhatsApp (migração 0102)
- Pedido da dona: a Alessandra usa no WhatsApp Business mensagens prontas com "/" — agora também no sistema.
- Tabela `whatsapp_respostas_rapidas` (setor, atalho, texto; única por setor+atalho; RLS: vê quem vê o número;
  inclui/altera/apaga quem responde o número e a admin; auditoria). Não é modelo da Meta: vai como texto comum (24 h).
- Na conversa: digitar "/" (ou botão ⚡) abre a lista; ↑↓ escolhe, Enter/Tab usa, Esc fecha. `{nome}` vira o primeiro
  nome do paciente. O texto entra na caixa para ajustar antes de enviar.
- Cadastro: 🧰 Ferramentas → ⚡ Respostas rápidas, ou "⚙ Cadastrar / editar" dentro da lista.
- (25/11) **Envio mais rápido na tela**: a mensagem de texto aparece na hora na conversa (🕓) e a caixa limpa; a ida à
  Meta (1–3 s, medido nos logs da função) acontece em segundo plano. Quando confirma vira ✓; se falhar, a bolha fica
  "Não enviada" com o motivo (o texto não se perde). Anexos e áudios continuam esperando o envio.

### 25/11/2026 — Vigia do recebimento do WhatsApp (migração 0103)
- Pedido da dona: o número da orientação está só na API (sem celular para conferir); se o webhook parar, ninguém veria.
- `whatsapp_vigia(setor)` (security invoker): última mensagem recebida, última confirmação ✓✓ da Meta, enviadas sem ✓✓.
- Faixa no alto da coluna do meio da Orientação (`components/VigiaWhatsApp.tsx`): 🟢 recebendo; 🟡 1 h sem sinal; 🔴 2 h
  sem sinal — contando só minutos DENTRO do horário de atendimento (tabela `whatsapp_ausencia`), ou 3+ enviadas sem ✓✓
  sem nenhuma confirmada em 3 h. Atualiza a cada minuto e ao chegar mensagem.
- Clicar abre detalhes e "Testar recebimento": espera até 3 min uma mensagem mandada de qualquer celular e diz se chegou.
- Só aparece no número da orientação (o da clínica ainda não está ligado à API).
- (25/11) **18 respostas rápidas da Orientação cadastradas** (aprovadas pela dona): textos do WhatsApp Business da
  Alessandra revisados (português, negrito, {nome}, campos ___ para completar, sem dados de paciente). Atalhos sem acento
  (endereco, marcacao, saudacao, revisaodeinjecao); a busca na conversa ignora acentos e mostra até 40, começando pelos
  atalhos que começam com o que foi digitado.

### 25/11 — Caixa: incluir exames no mesmo paciente, cancelar e reabrir caixa (migração 0110, pedido da dona)
- Caixa de teste da recepção aberto pela Soraline em 23/11 (vazio) **apagado direto no banco** a pedido da dona.
- **➕ Incluir** (linha do paciente, caixa aberto): o paciente que volta do médico e vai fazer exames fica no MESMO atendimento —
  soma o valor, completa a descrição ("Consulta + Exame (OCT)") e já recebe o pagamento. Não vale para cortesia nem venda da orientação.
  Se o caixa do dia já fechou, lança como novo recebimento.
- **🚫 Cancelar caixa** (só caixa aberto e sem lançamento válido — cancele as linhas antes): fica no histórico como "cancelado".
- **🔁 Reabrir para correção** (fechado, conferido ou aprovado): volta a aberto e passa de novo por fechar/conferir/aprovar.
- Os dois só para quem tem `profissionais.caixa_corrigir` (decisão da dona: **só ela**; não aparece na tela Equipe) + duas etapas da administração.
- Teste no banco (transação desfeita): incluir 100→250 com novo pagamento; Soraline não cancela; caixa com lançamento não cancela;
  fechar → reabrir; cancelar linhas → cancelar caixa → abrir outro. Build OK.

### 25/11 — Caixa: conferência em duas etapas (migração 0111, pedido da dona)
- Caminho novo: aberto → fechado → **dinheiro conferido** (1º check) → **conferido** (conferência completa, 2º check) → aprovado (Luciano).
- 1º check (recepção do 4º andar, no dia): digita o dinheiro que recebeu; a tela compara com o esperado e com o que o térreo contou.
- 2º check (durante a semana): lista com 💳 cartões, 📲 PIX e 🧾 notas fiscais (check geral, com observação), marcada aos poucos;
  com os três marcados, "Conferência completa: entregar ao Luciano".
- Decisão da dona: **a mesma pessoa** do 1º check termina a conferência (a administração com `caixa_corrigir` também pode, para não travar).
  Notas fiscais: check geral por enquanto (sugestão aceita; dá para virar paciente a paciente depois).
- Quem está conferindo pode devolver para correção; reabrir (só a dona) vale também para caixa em conferência.
- Teste no banco (desfeito): pular o 1º check bloqueado; concluir sem notas bloqueado; outra conferente bloqueada; fluxo completo OK. Build OK.
- (25/11) **Corretor, emojis e corrigir mensagem** na conversa do WhatsApp:
  - Caixa de texto com corretor do navegador em português (`spellCheck`, `lang="pt-BR"`): sublinha em vermelho; botão
    direito mostra as sugestões.
  - Botão 😊 com os emojis mais usados (a lista completa do Windows: tecla Windows + ponto).
  - "✏️ Corrigir" nas mensagens de texto enviadas (dentro das 24 h): a API da Meta NÃO permite editar nem apagar
    mensagem enviada; o sistema manda "✏️ *Correção:*" + texto certo como resposta citando a mensagem errada
    (`whatsapp-enviar` v17, parâmetro `corrige`; grava `em_resposta_a`). A mensagem errada fica marcada "corrigida abaixo".
- (25/11) Na Central (telefonia): corretor em português também na conversa interna (aba Interno) e na anotação depois
  da ligação; botão 😊 de emojis na conversa interna. O WhatsApp da Central usa o mesmo `Chat` da Orientação (já tem
  respostas rápidas por número, emojis, corretor e Corrigir). Vigia do recebimento passa a aparecer também no número da
  clínica assim que ele estiver ligado à API (`estado.configurado`).

## 25/11/2026 — Repasse abre em "Para conferir" quando há venda esperando
Primeira venda real (vitrectomia, venda nº 3): entrou certo no caixa da Orientação e ficou "aguardando", mas o Luciano
abriu o Repasse na aba "Lançamentos" e não achou. Agora, sem aba escolhida, a tela abre direto em "Para conferir" se houver
venda aguardando, e as outras abas mostram um aviso com botão para ir até elas.
- (25/11) **Editar mensagem na conversa interna** (migração 0104): o autor edita a própria mensagem por até 24 h
  ("✏️ Editar" no rodapé); fica marcada "editada" e o texto original é guardado em `texto_original` (gatilho
  `editada`; só o texto pode mudar). No WhatsApp, o "✏️ Corrigir" virou um botão azul mais visível (aparece só nas
  mensagens de texto que nós enviamos, enquanto a janela de 24 h estiver aberta).
- (0152) Anestesista pago DIRETO pelo paciente: `orientacao_vendas.anestesista_direto`. A Alessandra informa o valor (o que
  foi pago à clínica vai em "valor"); no repasse a linha do anestesista entra com valor 0 e a anotação "pago direto pelo
  paciente (R$ X)" — não é descontado de novo. No Novo repasse manual há a marcação "pago direto pelo paciente" na linha do
  anestesista. Custos de valor 0 não aparecem em "a pagar". Venda nº 3 (vitrectomia, R$ 23.000 + R$ 2.000 ao Fábio) ajustada.
- (0153, decisão do Dr. Gelson) Caixa é só DINHEIRO em espécie: a venda da Orientação só entra no caixa da Orientação se a
  forma for dinheiro; cartão e PIX não entram. Correção da venda acompanha (mudou para dinheiro → entra; deixou de ser → sai).
  Só precisa de caixa aberto para venda em dinheiro. A venda nº 3 (cartão) ficou no caixa de 25/11, que já estava fechado
  (não altera a conta da gaveta); para tirar, é preciso devolver o caixa e rodar a limpeza da 0153 de novo.
  Pendente perguntar: o caixa da RECEPÇÃO também deve deixar de registrar cartão/PIX?
- (0154) Correção: o Luciano não conseguia DEVOLVER a venda nº 3 (cartão) porque o gatilho da 0153 tentava tirá-la do caixa
  já fechado. Agora caixa fechado só bloqueia quando muda forma, valor ou a venda é cancelada.
- (25/11, migração 0112) A dona esclareceu: a conferência em duas etapas é **só do caixa da recepção**. O caixa da Orientação
  Cirúrgica voltou ao caminho simples (fechado → "Conferir" com um clique → aprovado).
- (0155, decisão do Dr. Gelson) Parcela do cartão "entra" sozinha: toda parcela (menos cobrança ao médico) nasce com
  recebido_em = data_prevista (gatilho `entra_sozinha`); repasses abertos foram preenchidos. Saiu o botão "Entrou hoje";
  a tela mostra "Cai na conta" (✅ já caiu / ⏳ futura). O relatório por médico filtra pelo mês em que a parcela cai
  (serve também de previsão). "Marcar pago hoje" (pagamento ao médico) continua manual.
- (25/11) **Atendimentos encerrados: busca em todos os dias.** Encerrar só arquiva (`arquivada = true`); nada é apagado.
  Na visão 📋 Atendimentos, escrevendo nome ou telefone na busca, a lista procura em todos os encerrados (não só no dia).
  Para o conteúdo, continua 🧰 Ferramentas → 🔎 Pesquisar mensagens (texto e transcrição dos áudios).
- Lançamentos do repasse: o filtro "até" era HOJE e escondia repasses de cirurgia futura (venda paga antes da cirurgia —
  repasse nº 29, vitrectomia de 26/11, "sumiu"). Agora o padrão vai até daqui a 1 ano.
- (25/11) Menu "📋 Atendimentos" da Central/Orientação virou **"📋 Encerradas"**; cartões com "✅ Encerrada · quem
  atendeu"; cabeçalho da conversa encerrada diz quem encerrou e que ela fica guardada em "Encerradas".
- (0156, decisões do Dr. Gelson) Pagamentos AUTOMÁTICOS, sem botão: médico no CRÉDITO → fechamento no dia 20 (parcela que cai
  até o dia 20 é paga no dia 25 do mês; depois, no dia 25 do mês seguinte); PIX/dinheiro/débito → no dia da cirurgia;
  terceiros (auxiliar/instrumentação/anestesista) → à vista no dia da cirurgia. Fim de semana/feriado não importa.
  `interno.repasse_dia_pagamento`, gatilhos `pagar_medico` (parcelas) e `pagar_terceiro` (custos); mudar a data da cirurgia
  recalcula. "Pago" = data de hoje ou passada (a tela calcula "Médico pago"; status no banco fica "aberto", só cobrança fecha).
  Cancelar só é bloqueado se já houver pagamento com data passada. Relatório por médico filtra pela data em que o médico recebe.
  Vitrectomia (repasse 29): parcela 1 cai 25/12 → médico recebe 25/01.
- Repasse: nova aba "Previsão de pagamentos" — tabela médico × mês (3/6/12/24 meses) com quanto cada médico recebe, pelas
  datas automáticas da 0156; clicar no valor mostra de quais repasses/parcelas vem.
- (0157, decisão do Dr. Gelson) Sociedade Dr. Gelson + Dr. Max: em todo repasse de um dos dois (qualquer procedimento,
  qualquer forma de pagamento, venda de lente, Clínica Vital) a parte do médico é dividida 50/50; o centavo que sobra fica com
  o Dr. Gelson. Tabela `repasse_sociedade` (fica_centavo) + visão `repasse_parcelas_medicos` (security_invoker; uma linha por
  parcela e por médico que recebe; demais partes divididas na mesma proporção). Relatório por médico e Previsão usam a visão;
  o repasse mostra a metade de cada um por parcela. Vale para os já lançados (vitrectomia nº 29: R$ 410,48 + R$ 410,48 por
  parcela). Clínica Vital: continua sem imposto e sem os 20%; cirurgião padrão = Dr. Max (R$ 250 para cada).

## 25/11/2026 — Cirurgias do dia: data pela agenda + check "Realizada" (migrações 0158–0159, decisões do Dr. Gelson)
- A venda nasce SEM data de cirurgia; a Alessandra marca depois (quando o paciente volta para exames) — num quadro que
  aparece ao selecionar o paciente na agenda da Orientação (`CirurgiaVendidaAgenda`), na lista de vendas ("marcar data")
  ou em "Cirurgias do dia". Caixinha "Fora da clínica" (sem dizer onde). A venda é a fonte: data, fora e realização vão
  sozinhas para o repasse (`tg_venda_repasse_cirurgia`); venda lançada aceita mudar só esses campos.
- `repasses.data_cirurgia` aceita vazio; repasses/vendas ganharam `fora_clinica`, `realizada_em`, `realizada_por`.
- Tela `/cirurgias-do-dia` (menu "Cirurgias do dia"): lista do dia (vendas + repasses sem venda), check "✔ Realizada"
  (função `cirurgia_realizada`; Alessandra, faturamento/admin e sócios Gelson/Max; a partir do dia da cirurgia),
  quanto cada um recebe (`cirurgias_valores`, só faturamento/admin/sócios; PIX/dinheiro/débito/terceiros no dia;
  crédito → dia 25), WhatsApp/Copiar/Imprimir, e "Faltam data ou check" (`cirurgias_lista(p_pendentes)`).
- SEM check ninguém recebe: relatório e custos a pagar só contam realizadas; o repasse mostra "aguarda realização";
  cancelamento só é barrado se já realizada e com data de pagamento passada. Previsão inclui as futuras.
- (0160) Guia "❓ Como funciona" (fluxo venda → conferência → data → cirurgia → check → pagamentos, + "E se…?") nas telas
  Vendas da orientação, Cirurgias do dia e Repasse médico (`app/src/components/GuiaVendas.tsx`). LEITURA OBRIGATÓRIA nas 5
  primeiras vezes de cada pessoa (tela cheia, faixa vermelha, "Li e entendi" só depois de rolar até o fim + 8 s; no máximo
  1 vez por abertura do sistema). Contagem em `guia_leituras` (funções `guia_vezes`/`guia_li`); admin vê quem leu em
  Cirurgias do dia. Mudou o fluxo? Atualize o texto e suba `GUIA_VERSAO` — a contagem recomeça.

## 25/11/2026: Colunas de setor na agenda, como no Micrologos (sessão "Dados para migração")
- Pedido da dona: a agenda fica com as mesmas colunas e a mesma ordem do Micrologos, **em ordem alfabética**, misturando
  médicos e setores (Antonio, Centro Cirúrgico, Contatólogo, Eveline (Campo Visual), Gelson, Gisele, Luiza, Matheus, Max,
  Orientação Cirúrgica, Ortóptica, Pedro, Renato).
- **Migração 0152 `agenda_colunas_setor`:**
  - `profissionais.agenda_recurso` (coluna de setor, não é pessoa) e `profissionais.sem_acesso` (ativo sem login);
  - o check `profissionais_email_se_ativo` passou a aceitar ativo sem e-mail quando `sem_acesso`;
  - criadas as colunas Centro Cirúrgico, Contatólogo, Eveline (Campo Visual) e Ortóptica (`funcao` enfermagem, sem login);
  - criado o cirurgião de fora **Antonio Carlos de Souza Ferreira** (CRM 52788066-RJ), ativo, sem login. Ele fatura pela
    Unimed como prestador PF.
- `app/src/lib/dados.ts` (`listaAgendas`): inclui `agenda_recurso` e ordena todas as colunas pelo nome. Horários e
  bloqueios dessas colunas são cadastrados na mesma tela dos médicos.
- Pendente (tarefa sugerida à dona): esconder as colunas de setor das listas de PESSOAS (chat interno, ramais, WhatsApp, Equipe).
- Médicos que saíram: Marcos Arnaut e Annamaria Ciminelli (inativos na migração).

## 25/11/2026: Encaixe no mesmo horário (sessão "Dados para migração")
- **Migração 0153 `agenda_encaixe_sobreposicao`:** a regra `agenda_sem_conflito` não vale mais para `encaixe = true` nem para
  agendamentos `atendido`, além de cancelado/faltou como antes. Antes, o botão "Encaixar" (mesmo horário, 15 min) era
  barrado pelo banco. No Micrologos, 26% dos agendamentos ficam no mesmo horário de outro.
- Agenda do Micrologos (ensaio local): 387.732 agendamentos migráveis, 12.950 encaixes.

## 26/11/2026 — Faturamento antigo do Micrologos e relatório de produção (sessão "Dados para migração")
- Migração 0163: `contas.arquivada`, `lotes.arquivado` e coluna `legado` (dados originais do Micrologos) em contas, itens e lotes.
  Conta/lote arquivado não muda (trava no banco); faturamento/admin podem desarquivar. Nº de guia novo pula números já usados.
- Migração 0164: `rel_faturamento(de, até)` — soma itens das contas por médico, convênio, tipo e procedimento.
- Tela Faturamento → Produção refeita: agrupa em 2 níveis, filtra por médico/convênio/tipo, compara com o mesmo período do
  ano anterior ou com o mês anterior, exporta planilha e imprime. Conta e lote mostram de onde vieram no Micrologos.
- Carga das contas: `migracao/transformacoes/06_faturamento.sql` (ensaio local ok; detalhes em `migracao/PROXIMOS-PASSOS.md`).
- Pedido da dona registrado em LACUNAS §4: tirar/recolocar paciente de cobrança já enviada (recurso) e gerar XML de novo.

## 25–26/11/2026 — E-mail da clínica: decisões da dona (sessão "E-mail da clínica")
- **Provedor:** Google Workspace **Business Starter**, pagamento flexível (mensal) no começo; passar para anual quando
  estiver tudo funcionando. Escolhido pelo antispam/antigolpe e pela facilidade de ligar ao sistema (API do Gmail).
- **Domínio só para e-mail: `cmdolhos.com.br`** (registrado pela dona no Registro.br em 25–26/11, titular a clínica,
  contatos na conta dela). DNS na **edição de zona do próprio Registro.br** — nada de Hostinger nem agência.
  "CMD" porque a clínica pensa em virar Hospital de Olhos da Baixada; no futuro o domínio novo entra como domínio extra
  no Google e os dois endereços chegam na mesma caixa.
- `consumedolhos.com.br` (site) **não é usado para e-mail** e não deve ser mexido por esta frente. O DNS dele fica na
  Hostinger (ns1/ns2.dns-parking.com); há uma caixa de e-mail na Hostinger que ninguém usa. O contato técnico no
  Registro.br é o Márcio (TI terceirizado): trocar para a dona junto com a troca do site.
- **Lista FINAL aprovada pela dona em 27/11** (domínio `cmdolhos.com.br`; tudo pelo sistema, ninguém usa Gmail/celular):
  - Contas pagas (2): `diretoria@` (só a dona, administradora do Google) e `clinica@` (conta da equipe; os demais
    endereços são apelidos grátis dela — limite de 30 por conta).
  - Médicos (7), cada um vê só o seu: `dr.gelson@`, `dr.gisele@`, `dr.luiza@`, `dr.matheus@`, `dr.max@`, `dr.pedro@`,
    `dr.renato@` ("dr." para todos, pedido da dona).
  - Setores (8) e quem acessa: `faturamento@` (Andrea, Sol) · `financeiro@` contas a pagar/boletos/notas/insumos
    (Luciano, Sol) · `centrocirurgico@` cirurgias + orientação cirúrgica (Alessandra, Andrea, Luciano, Sol, Guilherme) ·
    `exames@` (Juliany, Guilherme) · `centraldemarcacao@` (Isabelle, Ingrid) · `contato@` pacientes/público/formulário do
    site (Andrea, Sol) · `marketing@` Instagram e avaliações do Google (Andrea) · `recepcao@` (toda a recepção).
  - **Sem e-mail individual para a equipe** (só médicos). A admin (dona) vê todas as caixas.
  - "Sol" = Soraline Juliana (faturamento). Andrea Camilo cuida do Instagram/avaliações do Google. Nomes conforme
    `profissionais`: Juliany de Carvalho Camilo Crespo, Guilherme Pontes Campino, Isabelle Cristina, Ingrid Raiol.
  - Márcio Leandro da Silva: técnico de TI **terceirizado**, não recebe e-mail. Está em `profissionais` como recepção
    com login e é o contato técnico do `consumedolhos.com.br` no Registro.br — perguntar à dona se desliga o acesso e
    troca o contato (ainda sem resposta).
  - Ideias combinadas para a aba E-mail: aviso de e-mail sem resposta há X dias; separar boletos/notas do `financeiro@`.
- Próximos passos: dona conclui a contratação e a configuração do DNS (MX `smtp.google.com`, SPF, DMARC `p=none`,
  DKIM) pelo Claude do computador dela; depois criar `clinica@` e os apelidos; depois a aba E-mail (v1: ler, responder,
  encaminhar, enviar com anexos, guardado no banco no Brasil, registro de quem leu/respondeu), no padrão do WhatsApp.

### 26/11 — Caixa: Eveline (tecnóloga) na lista de profissionais (migração 0167, pedido da dona)
- A lista "Médico" do caixa só mostrava médicos. Novo campo `profissionais.atende_pacientes` ("Atende pacientes", tela Equipe):
  quem não é médico mas atende (ex.: tecnóloga) aparece no caixa em "Médico / profissional". Colunas de setor da agenda ficam de fora.
- Marcado para **Eveline Isabel Alves dos Santos** (tecnóloga: campo visual e ortóptica), especialidade preenchida.
- A agenda continua com as colunas "Eveline (Campo Visual)" e "Ortóptica" (migração 0152, sessão de migração) — não mexido.
- Função da Eveline trocada de "Recepção" para **"Enfermagem / Técnico(a)"** (dona, 26/11: ela acessa laudos e prontuário e escreve,
  principalmente na ortóptica). Com isso ela deixa de lançar no caixa; continua aparecendo no caixa como profissional.
- O caixa já tem os exames com preço particular: Campo Visual Particular (R$ 180), Teste Ortóptico (R$ 100),
  Exercício Ortóptico (R$ 50) e 10 sessões (R$ 400) — dá para lançar pelo exame e escolher a Eveline como profissional.
- Para a migração: descobrir no Micrologos onde ficam os registros da Eveline (ortóptica/campo visual — prontuário ou aba própria).

### 26/11 — Caixa: itens que faltavam (migração 0168, pedido da dona/recepção)
- Incluídos na tabela particular: **Consulta Glaucoma — Dr. Max** (R$ 500), **Consulta Córnea — Dr. Pedro** (R$ 600) e
  **Campo Visual — Dual (parceria)** (R$ 140). A Dual é clínica parceira que manda pacientes para campo visual.
- Em aberto: os itens antigos da Micrologos "Consulta Glaucoma" (R$ 600) e "Consulta Córnea" (R$ 500) têm valores trocados em relação
  ao que a recepção informou — perguntar à dona se desativa. Regras da Dual (exames, valores, descontos, quem paga) a levantar no Micrologos.
- (0169) Dona confirmou: consultas diferenciadas têm **preço por médico**. Incluídas também **Consulta Glaucoma — Dr. Pedro** (R$ 600)
  e **Consulta Córnea — Dr. Max** (R$ 500, valor a confirmar). Genéricos da Micrologos mantidos. Retina = só Dr. Gelson (R$ 600, item único).
  Dual: paciente paga na hora no caixa (provisório; muda se a Dual pagar depois).
- (0170) Dona confirmou Córnea — Dr. Max = R$ 500. Os genéricos "Consulta Glaucoma"/"Consulta Córnea" confundiam a recepção:
  o preço particular deles foi desativado (somem do caixa; o procedimento continua para migração/convênios).
- (26/11, só tela) "Exercício Ortóptico" (R$ 50) e "10 sessões" (R$ 400) já existiam, mas apareciam em "Procedimento" (tipo terapia)
  e a recepção não achava: no caixa, terapia agora aparece em **Exame** (junto do Teste Ortóptico). A busca do recebimento passou a
  procurar em **todos os grupos** (marca o grupo sozinho ao escolher o item).
- (26/11, só tela, pedido da recepção) Lista "Atendimentos do caixa": busca 🔎 pelo nome do paciente (sem acento) e botões
  "🕒 Por horário" / "🔤 De A a Z".

## 26/11/2026 — Agenda: campo "Cirurgião" na coluna do Centro Cirúrgico (migração 0175)
- Pergunta da dona: a Alessandra marca cirurgias e injeções na coluna "Centro Cirúrgico". Se ela escolhesse o médico
  em "Profissional", o paciente ia para a coluna do médico. O certo é ficar no Centro Cirúrgico, com o nome do médico.
- Migração `0175_agenda_cirurgiao`: `agendamentos.cirurgiao_id` (opcional, → profissionais). **Só informativo, para
  aparecer na agenda: NÃO entra no faturamento, na conta, no repasse nem no XML (decisão da dona).** RLS existente cobre.
  Advisors sem novidade. (Número 0175 para não repetir 0171–0174 de sessões em paralelo.)
- Tela: `ehCentroCirurgico` (`lib/dados.ts`: coluna de setor com "cirúrg" no nome). Em Novo agendamento/Encaixe, com a
  coluna Centro Cirúrgico aparece "Cirurgião (só aparece na agenda)" (lista de médicos). No agendamento aberto dá para
  trocar o cirurgião na hora (corrigir as cirurgias já lançadas). O nome aparece em azul (🩺) no quadradinho da grade,
  na lista e no quadro de resumo.
- A opção "Cirurgia" já existia em **Tipo** (injeção = "Procedimento"). Convênios: só Particular e Bradesco até a migração.

## 26/11/2026 — Convênios Unimed provisórios para a agenda (migração 0176)
- Pedido da dona: a Alessandra precisa marcar cirurgias da Unimed (e mandar o WhatsApp) antes de a migração terminar.
- Migração `0176_convenios_unimed_provisorio`: Unimed Gelson, Gisele, Luciano, Max, Consumed Cirurgia e Antonio,
  só com o nome, ANS 344397 e o **mesmo código do Micrologos** (`micrologos_codigo` 8, 10, 15, 22, 26, 29),
  marcados `tiss.provisorio = true`. Unimed Pedro ficou de fora (não atende mais pela Unimed).
- A carga da migração (`migracao/transformacoes/02_convenios.sql`) passou a completar os provisórios pelo código
  (TISS, planos, preços) sem duplicar. Aviso deixado em `migracao/PROXIMOS-PASSOS.md`.
- Não usar estes convênios para XML antes da carga (falta código do prestador e planos).

## 26/11/2026 — Agenda: "Primeira vez / Seguimento" e encaixe só com agenda cheia
- Queixa da dona: a janela abria como "Encaixe" sem ser encaixe (confundia a Alessandra). Causa: o clique num horário
  FORA do expediente cadastrado marcava encaixe sozinho, e o Centro Cirúrgico não tem horário cadastrado.
- Definição da dona: **encaixe** = a agenda está cheia e entra mais um paciente no mesmo horário. Agora o encaixe só
  vem marcado quando o horário clicado já tem paciente (ou pelo botão Encaixar). Se a pessoa tenta marcar num horário
  ocupado sem encaixe, o aviso explica (regra `agenda_sem_conflito`, migração 0153).
- **Primeira vez / Seguimento** (como no Micrologos) no lugar da caixinha "Primeira consulta": escolha obrigatória
  (menos na Orientação Cirúrgica). Sugere "Seguimento" sozinho se o paciente já tem atendimento (agendamento atendido
  ou prontuário do Micrologos) e no tipo Retorno. Grava em `agendamentos.primeira_vez` (sem mudança de banco).
- No agendamento aberto dá para trocar Primeira vez/Seguimento e Encaixe (corrigir o que já foi lançado).

### 26/11 — Caixa: "Entregar dinheiro ao administrativo" com check (migração 0171, pedido da dona)
- Quando junta muito dinheiro na gaveta (ex.: R$ 2.000 de laser), a recepção sobe com o dinheiro antes de fechar o caixa.
- O botão "Saída / sangria" virou dois: **💼 Entregar dinheiro ao administrativo** (`caixa_saidas.tipo = 'entrega_adm'`) e
  **🧾 Despesa (dinheiro do caixa)** (`'despesa'`). Os dois descontam do dinheiro esperado na gaveta.
- A entrega fica "⏳ aguardando check" até quem tem `profissionais.caixa_recebe_entrega` (Luciano, Soraline, Andrea — decisão da dona)
  ou a administração clicar **✔️ Recebi** (`caixa_entrega_receber`; vale mesmo com o caixa já fechado). Entrega recebida não pode ser cancelada.
  Tela inicial do Caixa mostra para eles as entregas esperando check. Fechar o caixa com entrega sem check: só avisa, não trava.
- Marcação "Recebe o dinheiro" na tela Equipe. Teste no banco (desfeito) OK. Build OK.
## 26/11/2026 — Horário do Centro Cirúrgico (migração 0177)
- Pedido da dona: Centro Cirúrgico funciona como a clínica: segunda a sexta 8h–17h, sábado 8h–12h. Cadastrado em
  `horarios_profissional` (intervalos de 15 min). Os médicos e as outras colunas ainda NÃO têm horário cadastrado.
- Agenda: a faixa de horas só encolhe para o horário cadastrado quando todas as colunas mostradas têm horário;
  senão continua 7h–19h (para não esconder as colunas sem horário).
- (26/11) **Salvar nome do contato** (migração 0180): `whatsapp_conversas.nome_salvo` e `contato_obs`, editáveis por quem
  responde o número (Opções → ✏️ Salvar nome do contato; na tela antiga, botão "✏️ Salvar nome"). Ordem do nome exibido:
  paciente ligado (prontuário) → nome salvo → nome do perfil do WhatsApp (que a Meta manda a cada mensagem e antes
  sobrescrevia qualquer ajuste). `{nome}` das respostas rápidas e a pesquisa de mensagens usam o nome salvo.
- (26/11) **💬 WhatsApp direto da Agenda** (pedido da Alessandra): no quadro de resumo do paciente selecionado, botão
  verde "💬 WhatsApp" abre a conversa numa janela lateral por cima da Agenda (`components/WhatsAppRapido.tsx`, reusa o
  `Chat`). Acha a conversa pelo prontuário ou pelo telefone do cadastro; sem conversa, abre a "Nova conversa" já com o
  paciente (modelo aprovado). Só aparece para quem responde algum número; só mostra números ligados à API.

## 26/11/2026 — Avisos do caixa da Orientação (pedido do Dr. Gelson)
`app/src/components/AvisoCaixaOrientacao.tsx`, para quem atende a Orientação (Vendas, Caixa e Agenda): a partir das 17h com o
caixa de hoje aberto → faixa amarela "não esqueça de fechar" (explica que o Luciano pode não estar e quem mais confere);
caixa de dia anterior aberto → faixa vermelha "feche primeiro" (passo a passo); ao fechar → mensagem verde (o que acontece,
quem confere, abrir normalmente no dia seguinte). Quem confere vem do cadastro (caixa_conferir). Guia "Como funciona" ganhou
2 itens no "E se…?" (sem mudar a versão, a contagem de leituras não recomeça).
- (0187, pedido do Dr. Gelson) MAIS DE UMA FORMA DE PAGAMENTO na mesma venda/repasse. Caso real: venda nº 6 (injeção do
  Dr. Gelson) paga R$ 1.300 dinheiro + R$ 900 PIX — estava como R$ 1.300 dinheiro; corrigida para total R$ 2.200 ('misto').
  `forma_pagamento = 'misto'` + `pagamentos` jsonb [{forma, parcelas, valor}] em orientacao_vendas e repasses; total = soma.
  Caixa: só a parte em dinheiro (`interno.pagamentos_dinheiro`). Repasse: taxa do cartão parte a parte
  (`interno.pagamentos_taxa`); parcelas = 1 "à vista" (dinheiro+PIX+débito, médico recebe no dia da cirurgia) + as de cada
  crédito (fechamento 20/pagamento 25); imposto, custos e clínica proporcionais; `repasse_parcelas.forma` (credito/avista)
  usado nas datas de pagamento e em "Cirurgias do dia". Telas: botão "➕ Pagou com mais de uma forma" na venda e no repasse
  (`app/src/components/OutrasFormas.tsx`); listas mostram "Dinheiro R$ 1.300 + PIX R$ 900".

## 27/11/2026 — Aviso de novidade (uma vez)
`app/src/components/Novidades.tsx` (no topo de todas as telas): aviso azul mostrado UMA vez a quem interessa, some no
"Entendi" (conta em guia_leituras). Primeiro aviso: "agora dá para registrar mais de uma forma de pagamento" — para quem
atende a Orientação (Alessandra, Andrea) e o faturamento (Luciano, Soraline). Novidade nova = nova entrada na lista NOVIDADES.

### 27/11/2026 — Api4Com desligada; botão do telefone some sem telefone ligado
- Pedido da dona: não usar mais a Api4Com (vai tentar a Telecall) e o botão "📞 Disponível" do canto tampava o Enviar.
- `telefonia_config.ligado = false` (feito no banco; a configuração da Api4Com e o ramal 1000 ficam guardados, desligados).
- O botão do canto (`app/src/components/Telefone.tsx`) agora só aparece quando há telefone de fato: some com o telefone
  desligado na administração, faltando configurar ou sem ramal. Volta sozinho quando a Telecall for configurada e ligada.
### 27/11/2026 — Correção automática no WhatsApp e na conversa interna
- A dona relatou que não via a correção. O `spellCheck` (sublinhado vermelho) estava publicado; ele depende do Chrome
  (Configurações → Idiomas → Verificação ortográfica ligada com Português (Brasil)) e só sublinha — não troca sozinho.
- Novo `app/src/lib/autocorretor.ts`: ao apertar espaço/pontuação, troca sozinho palavras comuns sem acento ou com erro
  (nao→não, voce→você, cirugia→cirurgia, amanha→amanhã, vc→você…), mantendo maiúsculas. Só palavras sem ambiguidade
  (esta/está, e/é, ate/até ficam de fora). Não mexe em atalhos "/". Usado no Chat do WhatsApp e na conversa interna.
- (27/11) **"⚠️ Enviei errado"** em foto/áudio/vídeo/documento enviados (dentro das 24 h): a API da Meta não permite
  apagar mensagem enviada (confirmado de novo; só no modo coexistência pelo app). O botão manda um aviso editável
  ("…foi enviado por engano. Por favor, desconsidere.") como resposta citando o arquivo, e o arquivo fica marcado
  "enviado por engano" no sistema (histórico preservado). Aviso de novidade para a orientação (`Novidades.tsx`).

### 27/11 — Caixa: fundo de troco separado do dinheiro do dia (migração 0172, pedido da recepção/Sol)
- A tela juntava fundo + dinheiro do dia num número só ("Dinheiro que deve estar na gaveta"). Agora há três quadros:
  **💰 Fundo de troco na gaveta**, **💵 Dinheiro do dia na gaveta** e **Total que deve estar na gaveta** (o fechamento também).
- "Entregar dinheiro ao administrativo" pergunta o que está sendo levado: **dinheiro do dia** (`entrega_adm`) ou **fundo de troco**
  (`entrega_fundo`, não passa do fundo na gaveta). Os dois pedem o "Recebi" do administrativo.
- Caixa de 27/11 foi fechado com R$ 2.000 contados (fundo 200 + dia 1.800) e uma entrega de R$ 2.000 cancelada — os R$ 200 do fundo
  entregues hoje não ficaram registrados (precisaria devolver o caixa para corrigir).

### 27/11 — Caixa: tabela de preços "Guia Rosa" (migração 0173, pedido da recepção)
- Fonte: folha "TABELA 2026 ATUALIZADA EM 15/06/26" (coluna GUIA ROSA). Nova tabela `precos_parceria` (tabela 'guia_rosa'),
  25 itens; consulta (AV de grau) R$ 200. Itens com ***** na folha não têm preço de Guia Rosa → usam o particular.
- Recebimento: botões "Particular" / "🩷 Guia Rosa" no topo; os valores somam sozinhos (vários exames). `caixa_atendimentos.tabela`
  guarda a tabela usada; etiqueta "🩷 Guia Rosa" na lista; o "➕ Incluir" usa a mesma tabela do recebimento.
- A confirmar com a dona: Ecobiometria (folha: particular 110 / Guia Rosa 160 — não cadastrado; "Ecobiometria pedido de fora" = Biometria
  externo 190 → 160 cadastrado); Laser única sessão (folha particular 450, sistema 400; Guia Rosa 350 cadastrado);
  "Pacote 5 sessões" (R$ 2.000) e Teste do Olhinho outros médicos (desconto pix R$ 250) não estão no caixa.
- (0174, respostas da Sol) Ecobiometria na Guia Rosa = R$ 160 nos dois casos (casa 110 / de fora 190 no particular).
  Laser única sessão: particular **R$ 450** por aplicação (era 400 da Micrologos; preço antigo desativado), Guia Rosa 350.
  Novo item **Laser — Pacote 5 sessões (cada olho)** R$ 2.000 só particular (some da lista na Guia Rosa: linha desativada em
  `precos_parceria`). Teste do Olhinho (Gelson 380 / outros 280) já estava certo.
- Aviso de novidade (Novidades.tsx) para a recepção e quem recebe entregas: Guia Rosa e fundo de troco separado.
- (27/11) **"↩ Responder" citando uma mensagem** (pedido da Alessandra): botão em cada mensagem (aparece forte ao passar o
  mouse); a resposta vai com `context.message_id` (a Meta mostra presa à mensagem no celular do paciente). `whatsapp-enviar`
  v18 aceita `responde` (qualquer mensagem da conversa). As bolhas mostram a citação (mensagem respondida, clicável) —
  vale também quando o PACIENTE responde citando (o webhook já grava `em_resposta_a`). "corrigida abaixo" agora só para
  correções/avisos de engano. Aviso de novidade para a orientação.

## 27/11/2026 — Aba E-mail no sistema, v1 (sessão "E-mail da clínica", migração 0190)
- **Banco (0190 `email`):** `email_caixas` (endereço, tipo setor/medico/geral, `profissional_id` do médico dono,
  `funcoes` = função inteira com acesso, ex.: recepção; `assinatura`), `email_caixa_acesso` (pessoa ↔ caixa),
  `email_conversas` (um fio do Gmail por caixa; não lida, arquivada, "quem está cuidando"), `email_mensagens`
  (texto, HTML, anexos em jsonb, `enviado_por`), `email_leituras` (quem abriu e quando). RLS: `interno.email_pode_caixa`
  (admin vê todas; dono, função ou acesso). Só a função Edge grava e-mails. Ações por RPC: `email_marcar_lida`,
  `email_arquivar`, `email_responsavel`, `email_contagem` (não lidas + sem resposta há 2 dias), `email_situacao`,
  `email_definir_credenciais` (admin). Segredos em `interno.email_google` (Client ID/Secret + refresh token; nunca voltam à tela).
  Bucket privado `email-anexos`. Agendador `email-sincronizar` a cada 2 min (só se conectado), com a chave do extrator.
  Caixas e acessos já gravados conforme a lista final da dona; `clinica@` = caixa "Geral" (só admin) para o que não cair em nenhuma.
- **Função Edge `email`** (verify_jwt = false; confere login por dentro; o GET é a volta do Google no OAuth):
  conectar/desconectar (admin), sincronizar (Gmail API: 30 dias na 1ª vez, depois pelo histórico), enviar (multipart,
  até ~18 MB de anexos, responde no mesmo fio com In-Reply-To/References, encaminha com anexos originais), anexo (baixa do
  Gmail na 1ª vez e guarda no Storage). Escopo `gmail.modify`. App OAuth do tipo **Interno** no Google Cloud da clínica.
- **Telas:** `/email` (menu ✉️ para todos; mostra só as caixas da pessoa; contador de não lidos no menu), com Entrada /
  Sem resposta / Arquivados, busca, "Eu cuido deste", "Lido por", e-mail formatado numa moldura sem scripts e com imagens
  de fora bloqueadas até clicar em "Mostrar imagens" (proteção contra rastreio/golpe). `/cadastros/email` (admin):
  conexão com o Google, caixas, quem acessa, assinatura e o passo a passo.
- **Falta (dona):** criar o projeto no Google Cloud (Gmail API + tela de consentimento Interna + ID do cliente Web com o
  redirecionamento `https://ogflxjolbwrzayjtxvhj.supabase.co/functions/v1/email`), colar Client ID/Secret na tela,
  "Conectar com o Google" com a conta clinica@, e cadastrar os 15 endereços em "Enviar e-mail como" no Gmail da clinica@
  (senão os e-mails saem como clinica@).
- Ideias combinadas ainda não feitas: respostas prontas, alerta de golpe (boleto/troca de conta), mensagens do site
  caindo no contato@, separar boletos/notas do financeiro@, ligar e-mail a convênio/paciente.

## 27/11/2026 — E-mail: alerta de golpe e caixa de spam (migração 0191, pedido da dona)
- **Alerta de golpe** (`supabase/functions/email/golpe.ts`): cada e-mail recebido é analisado ao chegar e ganha
  `email_mensagens.alerta` (motivos) e `email_conversas.alerta` ('alto' | 'atencao'). Regras: o Google não confirmou a
  origem (SPF/DKIM/DMARC falhou → alto); nome de empresa/convênio/banco com e-mail gratuito (alto); Reply-To para outro
  domínio; troca de conta bancária/chave Pix (alto se remetente novo); remetente novo falando de boleto/Pix/pagamento
  (alto se com urgência); pedido de senha/código/"confirme seus dados"; anexos perigosos (.exe, .html, .js…) e
  compactados de remetente novo. "Remetente conhecido" = já trocou e-mail com a clínica. Na tela: etiqueta
  "🚩 possível golpe" / "⚠️ cuidado" na lista e faixa com os motivos + "confirme por telefone" no e-mail.
  Motivo: o Gmail não repassa a outros sistemas a faixa "Tenha cuidado com esta mensagem".
- **Spam:** botão "🚫 Spam" na lista (ações `spam_listar` / `nao_e_spam` da função: mostra o que o Google segurou nos
  últimos 30 dias, só das caixas da pessoa; "Não é spam" tira do spam no Google e traz para a caixa) e botão
  "🚫 É spam" na conversa (`marcar_spam`: manda para o spam do Google, ensinando o filtro, e arquiva).

## 28/11/2026 — E-mail: Google Workspace contratado (resumo da dona)
- Domínio `cmdolhos.com.br` verificado no Google (27/11 ~21h), Gmail ativo. DNS no Registro.br: TXT de verificação,
  MX `smtp.google.com` (prioridade 1), SPF `v=spf1 include:_spf.google.com ~all`, DMARC `p=none` (relatórios para
  diretoria@). **DKIM ainda falta.** `consumedolhos.com.br` e Hostinger intocados.
- Contas: `diretoria@` (administradora) e `clinica@` (Equipe Clínica, senha provisória — definir a definitiva ANTES de
  conectar ao sistema, porque trocar a senha depois derruba a ligação). Os 15 endereços alternativos foram criados na clinica@.
- Plano Business Starter, flexível, 2 usuários; teste grátis até **11/12/2026**; depois R$ 39,20/usuário/mês + impostos.
  A dona quer avaliar um plano anual mais barato antes de 11/12 (conferir se mantém Gmail com domínio e acesso pela API).
- Falta: senha definitiva da clinica@, verificação em duas etapas nas duas contas, DKIM, e ligar ao sistema
  (Google Cloud + Cadastros → E-mail da clínica + "Enviar e-mail como" com os 15 endereços).

### 28/11/2026 — Central de atendimento ligada na Meta ("WhatsApp da clínica")
- Número novo **+55 21 97873-4616**, nome de exibição "Consumed Clínica de Olhos", na MESMA WABA da Orientação
  (1459910998987910); phone number ID **1412700881936910** salvo pela dona em `WHATSAPP_PHONE_NUMBER_ID`. PIN de duas
  etapas definido pela dona (não guardado). Número da Orientação (+55 21 96724-7984) não mudou.
- Teste: "Oi" da dona em 27/11 21:08 chegou no setor `clinica` (recebimento OK). Não foi preciso redeploy: as funções
  leem `WHATSAPP_PHONE_NUMBER_ID` a cada chamada (webhook separa os setores por ele; o envio usa ele no setor clínica).
- Modelos em análise na Meta: `lembrete_consulta` (texto igual ao do banco) e `retomar_conversa` com TEXTO NOVO (a Meta
  classificaria o antigo como Marketing): "Olá, {{1}}! Aqui é da Consumed Clínica de Olhos, sobre o seu atendimento que está
  em andamento conosco. Para darmos continuidade, por favor responda esta mensagem." — `whatsapp_modelos.corpo` atualizado.
  Quando aprovados, a dona liga os dois em WhatsApp → Modelos.
- (28/11) **DKIM ativo** (TXT `google._domainkey` no Registro.br, 2048 bits). O painel do Google não deixou trocar para um
  plano mais barato: continua Business Starter mensal. Falta: senha definitiva da clinica@, duas etapas, ligar ao sistema.

### 28/11/2026 — Nome da Central
- Pedido da dona: o item do menu e o título da tela passam a se chamar **"Agendamento telefônico e WhatsApp"** (primeiro tentamos "Central de agendamento telefônico e WhatsApp", ficou grande)
  (antes "Central de atendimento"). Rota continua `/central`.

## 28/11/2026 — Notas fiscais: plano aprovado (sem mudança no sistema)
Dr. Gelson aprovou o modelo de automação de notas (entrada de fornecedor → estoque; NFS-e e NF-e emitidas sozinhas) para
aposentar o Invistto. Tudo em `docs/sistema/notas-fiscais.md`, inclusive as divergências achadas nas notas atuais
(Simples optante × não optante; dois endereços) que o contador precisa resolver antes de emitir pelo sistema.

## 28/11/2026 — Entrada de nota de fornecedor pelo XML + nota em nome de outra pessoa (migração 0196)
- Pedido do Dr. Gelson (passos 1 e 2 do plano de notas). Estoque → "📄 Entrada por nota (XML)": o banco lê o XML, confere CNPJ
  da clínica e duplicidade, e dá entrada com lote/validade; boletos da nota em "Notas de fornecedor · boletos" (✔ Pago).
  Detalhes em `docs/sistema/notas-fiscais.md`. Testado com a nota real da Alcon (nº 261843) em banco local.
- Venda da Orientação: "🧾 Nota fiscal em nome de outra pessoa" (nome + CPF/CNPJ validado no banco, `interno.cpf_cnpj_valido`).
  Aparece na lista de vendas e no "Para conferir" do Repasse.
- Avisos de novidade (uma vez): Luciano/admin (entrada por XML) e quem atende a Orientação (nota em nome de outra pessoa).

## 28/11/2026 — Notas de fornecedor chegando sozinhas pelo Focus NFe (migração 0197, função `focus-nfe`)
- Dr. Gelson aprovou contratar o Focus NFe. Busca automática de hora em hora; nota com produtos já conhecidos entra sozinha
  no estoque; com produto novo fica "conferir" (botão Conferir abre a mesma tela da entrada por XML, já preenchida).
  Funções 0196 viraram internas (`interno.nfe_ler`/`nfe_importar`) + versões da tela. Testes no banco local OK
  (entrada automática, conferir, cancelada, cancelada depois de importar). Falta: conta no Focus + token (ver notas-fiscais.md).

## 28/11/2026 — Notas: quem emite e quem altera (só plano)
Dr. Gelson aprovou o desenho de emissão por setor (ver `docs/sistema/notas-fiscais.md`). **Só Soraline e Luciano alteram/cancelam notas.**
- (28/11) Dr. Gelson: Alessandra emite nota das lentes e de TODAS as cirurgias particulares.
- (28/11) Dr. Gelson: Andrea também emite nota das lentes e cirurgias particulares (igual à Alessandra).
- (29/11) Regime da clínica confirmado na Receita: LUCRO PRESUMIDO (não Simples); detalhes em notas-fiscais.md.
- (29/11) CORREÇÃO: lente intraocular NÃO está no Convênio ICMS 01/99 (não há isenção de ICMS no RJ); caminho possível = lente dentro da NFS-e da cirurgia (ISS). Ver notas-fiscais.md.
- (29/11) **E-mail LIGADO** ao sistema com a conta clinica@ (projeto Google Cloud "Sistema da clinica", organização
  cmdolhos.com.br, app OAuth Interno, Gmail API). Sincronização funcionando. Correção: o Supabase entrega HTML como texto
  (acentos quebravam na página "E-mail conectado"); a volta do Google agora redireciona para `/cadastros/email?google=ok|erro&msg=…`
  e a tela mostra o aviso. Falta: "Enviar e-mail como" com os 15 endereços (manual) e duas etapas.

### 29/11/2026 — WhatsApp: nome da atendente em cada mensagem (como no Talklogos) — migração 0210
- Pedido da dona: várias atendentes ao mesmo tempo; o paciente precisa ver quem fala. Formato escolhido por ela:
  **"*Ingrid - Consumed Clínica de Olhos*"** na primeira linha, nos dois números (agendamento e orientação), só o primeiro nome.
- **Migração 0210** (aplicada): `profissionais.nome_whatsapp` (opcional; vazio = primeiro nome do cadastro). Tela Equipe ganhou
  "Nome que o paciente vê no WhatsApp" (para recepção/admin e quem atende a orientação), com prévia do texto.
- **Função `whatsapp-enviar` v20** (publicada em 29/11 14:03 UTC): coloca a assinatura em toda mensagem escrita e na legenda de
  foto/vídeo/documento (áudio e modelos da Meta não aceitam). No banco o texto fica SEM a assinatura (a "Correção" e a pesquisa
  continuam iguais); se o texto vier já assinado, não repete.
- Tela: balões enviados a partir de 29/11 14:03 UTC mostram a assinatura em negrito no topo, igual o paciente vê
  (`ASSINATURA_DESDE` em `app/src/pages/WhatsApp.tsx`).
- (29/11) Token do Focus colado (produção, aceito). Diagnóstico: Focus ainda com 0 notas recebidas para o CNPJ (primeira captura na Sefaz pode demorar). Função focus-nfe v2 com acao "diagnostico".
- (29/11) **Ajustes da dona (migração 0211):** `centrocirurgico@` virou **`cirurgia@`** (nome "Cirurgia", mesmas pessoas).
  **Médicos sem e-mail por enquanto:** as 7 caixas `dr.<nome>@` ficaram desativadas (não apagadas). No Google, a dona
  troca o apelido centrocirurgico → cirurgia e tira os 7 apelidos dos médicos. Lista atual (8 caixas de setor):
  faturamento, financeiro, cirurgia, exames, centraldemarcacao, contato, marketing, recepcao.
- (29/11) **Migração 0212:** a dona tirou `exames@`, `centraldemarcacao@` e `marketing@` (desativadas). Ficam 5 caixas:
  faturamento@ (Andrea, Sol), financeiro@ (Luciano, Sol), cirurgia@ (Alessandra, Andrea, Luciano, Sol, Guilherme),
  contato@ (Andrea, Sol), recepcao@ (toda a recepção). No Google, tirar esses 3 apelidos também.
- (29/11) Emissão de NFS-e construída (0220, função notas-emitir, tela /notas, botões no Caixa e nas Vendas). Em modo TESTE até colar o token de homologação.
- (29/11) **Google ajustado pela dona:** a clinica@ ficou com exatamente 5 apelidos (faturamento, financeiro, cirurgia,
  contato, recepcao) e os mesmos 5 em "Enviar e-mail como". O formulário "Adicionar outro endereço" do Gmail abre em
  pop-up e o Claude no Chrome não consegue mexer nele (feito à mão). O Admin Console deu "erro desconhecido" ao salvar
  apelidos na 1ª vez; refeito e conferido. Sincronização sem erros. Falta: teste real (e-mail para contato@) e duas etapas.
- (29/11) **"Sair" agora só desconecta o computador atual** (`signOut({ scope: "local" })` em `lib/auth.tsx` e `Login.tsx`).
  Antes, o padrão "global" derrubava a pessoa em todos os computadores; a tela antiga continuava aberta com um token que
  o banco ainda aceitava, mas as funções Edge que conferem a sessão (`auth.getUser`, ex.: enviar e-mail) recusavam com
  "Sessão inválida". Descoberto no 1º teste de resposta de e-mail da dona (Auth: "Session not found").
- (29/11) Teste em homologação: DPS chega ao sistema nacional; ajustes do layout novo (IBS/CBS: CST 200, cClassTrib 200029, cIndOp 030101, indFinal, indDest, finNFSe). Falta resolver a recusa E0713 (o Focus parece mandar dado de Simples Nacional: conferir o regime da empresa no painel do Focus). Migração 0221: interno.focus_config.dps_extra (ajustar campos sem republicar).
- (29/11) **Teste completo OK:** e-mail enviado para financeiro@ caiu na caixa Financeiro; a resposta pelo sistema saiu
  como "Financeiro <financeiro@cmdolhos.com.br>", registrada como enviada pela Ana Bertolin. E-mail em uso.

## 29/11/2026 — Agenda: Procedim. e Fatura (conta do paciente com guias e TISS), como na Micrologos
- Análise dos prints do ML Clinic Master: `docs/micrologos/mapeamento-telas/agenda-procedim-fatura-2026-11-29.md`.
- Decisões da dona: UMA linha por paciente na agenda e UMA conta com consulta + exames (na Micrologos a conta única
  duplicava itens, por isso faturavam um exame por linha). Dentro da conta, os itens vão em guias que a funcionária
  junta ou separa conforme a autorização do portal do convênio (ex.: PAM + micro + topo juntos; capsulotomia sozinha).
  Procedim. e Fatura: todos os funcionários menos médicos (hoje recepção, faturamento e admin). Conferir TISS (verde) =
  faturado; des-conferir para corrigir. Contas antigas da migração continuam como estão.
- **Migração 0230 `agenda_procedim_guias`** (+ 0230b/0230c, ajustes): `procedimentos_com_preco(convênio, plano, data)`;
  `agenda_procedimentos(agendamento, itens, abreviar)` grava a lista FINAL (sem duplicar; consulta → guia de consulta,
  exames → guia SP/SADT, particular → uma guia; guia conferida não muda; guia vazia é cancelada) e põe as abreviaturas
  "{Consulta 1, Mapeamento de Retina 2}" no começo das notas; `conta_mover_item(item, guia|null)` junta/separa.
  Cada guia = uma linha de `contas` do mesmo `agendamento_id` (lote, impressão e XML sem mudança).
  Testado no banco como faturamento (com rollback): Bradesco Empresa, consulta R$ 135,44 (igual à Micrologos),
  gravar duas vezes não duplica, separar cria a 2ª guia SP/SADT.
- Tela (`components/ContaAgenda.tsx`): botões **📋 Procedim.** e **🧾 Fatura** na barra da agenda; Conta do paciente com as
  guias (Mover para… / Separar em guia nova, TISS, ✅ Conferir TISS, ↩ Des-conferir, 🖨️ Guia); TISS em 3 abas (Bloco
  Padrão, Executante, Atendimento). Paciente faturado fica **sublinhado** na agenda (grade e lista).
- Falta (próximas etapas combinadas): particular conferido vai sozinho para o caixa da recepção (forma de pagamento
  escolhida ao conferir, vinda da chegada) + coluna $ ✓/×; colunas 1ª, Rev, Nº At, Ações, Status Autorização, Motivo;
  Marcado completo; Mapa; Ag. Inteligente; Ordem de chegada; regras por convênio para sugerir guias separadas;
  campos TISS ainda sem coluna (tipo de saída, regime, indicação de acidente, tipo/tempo de doença).
- (29/11) **Migração 0231:** `email_caixas.remetente` = nome que quem recebe vê ("Consumed Clínica de Olhos – Financeiro" etc.,
  opção A escolhida pela dona) e **assinatura padrão** nas 5 caixas (setor, clínica, (21) 2667-0532, endereço de Nova Iguaçu).
  Editáveis em Cadastros → E-mail da clínica (campo "Nome que quem recebe vê"). Na mudança para Hospital de Olhos da Baixada, trocar aqui.
- (29/11, mais tarde) **Particular vai sozinho para o caixa** (decisão da dona). Migração `0231_particular_para_caixa`:
  `caixa_atendimentos.conta_id` (lançamento ligado à conta; só se corrige pela conta, gatilho `tg_caixa_conta`);
  `conta_particular_faturar(conta, forma, parcelas, pagador)` lança no caixa da RECEPÇÃO aberto (paciente, médico, itens,
  valor + pagamento) e deixa a conta "paga"; sem caixa aberto → avisa para abrir; valor R$ 0,00 → entra como cortesia.
  `conta_particular_desfazer(conta, motivo)` cancela o lançamento (só com o caixa ainda aberto) e volta a conta.
  Testado no banco como faturamento (rollback): Consulta Dinheiro/Pix + Tonometria = R$ 350,00 no Pix; trava do caixa ok;
  desfazer ok. Tela: na Conta do paciente, guia particular → "💵 Faturar e mandar ao caixa" (forma sugerida pela consulta
  escolhida na chegada; parcelas; quem pagou o PIX) e "↩ Desfazer". Agenda: ✓$ (pago no caixa) / ✗$ (ainda não faturado)
  ao lado do nome do particular que já chegou. Pagamento dividido em duas formas: ainda não (faturar numa forma e ajustar).
- (29/11) ✅ HOMOLOGAÇÃO OK: NFS-e de teste nº 1 (paciente CPF, R$ 150) e nº 2 (convênio CNPJ com retenção, R$ 15.254,50 → retenções R$ 938,15, líquido R$ 14.316,35, igual à nota real 2328) AUTORIZADAS. IBS/CBS calculados pelo sistema nacional (CST 200/200029, redução 60%). Atenção: para testar de novo, criar nota NOVA (a mesma ref só relê o erro antigo). Falta: teste pela tela (pessoa da equipe), teste de cancelamento (Luciano/Soraline), depois "Passar a emitir VALENDO". E-mail do prestador na nota vem do cadastro do Focus (mourabrasil@icloud.com) — trocar lá pelo e-mail da clínica, se quiserem.
- (29/11) **Migração 0232 + função `email`:** e-mail enviado com assinatura vai também em **HTML** (multipart/alternative)
  com o **logo da Consumed** embutido (`app/public/logo-escuro.png`, buscado no sistema publicado e anexado como imagem
  interna `cid:logo-consumed`). Assinatura igual ao cartão: endereço, (21) 2667-0532, (21) 97294-4307 (WhatsApp),
  www.consumedolhos.com.br. O texto simples continua junto (para quem não mostra HTML).
- (29/11) Pedido do Dr. Gelson: e-mail do prestador na NFS-e = financeiro@cmdolhos.com.br (interno.focus_config.dps_extra = {"email_prestador": ...}). Teste nº 3 autorizado com o e-mail novo. O cadastro no painel do Focus ainda tem mourabrasil@icloud.com (só afeta avisos do Focus).
- (29/11) **Caixa "📤 Enviados"** (pedido da dona; migração 0233): a Entrada mostra só conversas que receberam e-mail;
  "Enviados" lista tudo que a clínica mandou (pela data do último envio). Conversa nova nasce lida (`nao_lida` padrão
  false), para e-mail enviado não contar como não lido. Quando a pessoa responde, a conversa volta para a Entrada.
- (29/11) **E-mail aberto em tela inteira** (pedido da dona): a lista mostra caixas + e-mails em 2 colunas; ao abrir um
  e-mail ele ocupa a largura toda, com "← Voltar para <caixa>". Texto do e-mail em letra maior (16px).
- (29/11) Dr. Gelson também pode cancelar/alterar notas (migração 0222: altera_notas; quem tem essa marcação vê a tela Notas fiscais mesmo sendo médico).
- (29/11) Pedido do Dr. Gelson: valor da nota com vírgula automática (números entram pela direita: 1000 → 10,00) — mascaraValor em EmitirNota.tsx.
- (29/11) Comparação com nota real do portal (pedido do Dr. Gelson): ajustado em interno.focus_config.dps_extra → percentual_total_tributos_federais 6,15 (igual ao portal) e sem informacoes_complementares próprias (o Focus já imprime a linha dos totais; saía duplicada). dps_extra atual: {"email_prestador":"financeiro@cmdolhos.com.br","percentual_total_tributos_federais":6.15,"informacoes_complementares":null}. Teste nº 5 autorizado e conferido. Pendente opcional: endereço/telefone do paciente na nota.
- (29/11) Pedido do Dr. Gelson: endereço e telefone do tomador na NFS-e (migração 0234: tomador_telefone, tomador_endereco). Vêm do cadastro do paciente; se faltar, preenche na hora (CEP busca rua/bairro/cidade e o código IBGE no ViaCEP) e pode guardar no cadastro o que faltava. Endereço só vai para a nota se completo (CEP + IBGE + rua + bairro).
- (29/11) Regra do sistema nacional (E0245): a cidade do endereço do paciente tem que bater com o cadastro do CPF na Receita. Migração 0235 + notas-emitir v6: se recusar por isso, reenvia sozinha SEM endereço (nova ref e novo nº de DPS). Testado: nota nº 6 autorizada após o reenvio.
- (29/11) Botão "✕ Cancelar" sempre visível na lista e na nota autorizada; para quem não pode (ex.: admin), explica que só Luciano, Soraline e Dr. Gelson cancelam.
- (29/11) Ana Carolina também cancela/altera notas (0236). Quem cancela: Ana Carolina, Luciano, Soraline e Dr. Gelson.
- (29/11, noite) **Guias pelas regras de cada convênio + proteção da carteirinha** (aprovado pela dona). Migração
  `0232_regras_guia_carteirinha` (+ 0232b/c/d/e): tabelas `regras_guia` (um_por_guia, sozinho, consulta_em_sadt,
  fator_segundo_olho, sem_senha, com_senha; padrão = trecho do nome sem acento) e `convenio_carteirinha` (dígitos),
  semeadas com o levantamento de `docs/sistema/regras-faturamento-convenios.md`. `agenda_procedimentos` agora monta as
  guias pelas regras (Hapvida/Klini um por guia; OCT/capsulotomia/laser/antiangiogênico/ortóptica/campo visual sozinhos;
  consulta em SP/SADT na Klini, Amil e Assist; 2º olho a 70% → qtd 2, fator 0,85, unitário ajustado).
  `guia_pendencias(conta)` = semáforo (carteirinha fora do formato/vencida, sem senha quando exigida, senha vencida, item
  sem preço, exame "sozinho" misturado); gatilho `tg_conta_conferir` não deixa conferir (aberta → pronta) com pendência
  (fora cargas da migração e contas arquivadas). Testes no banco (rollback): Unimed, Hapvida e Bradesco como esperado;
  OCT sem senha barrada; carteirinha de 14 dígitos no Bradesco apontada.
  Telas: 🟢/🔴 em cada guia da Conta do paciente; carteirinha conferida pelo formato na chegada (Recepção), no cadastro do
  paciente e no TISS; no TISS, "mudou de carteirinha?" (compara com a última guia) e a correção vai para as outras guias
  abertas e para o cadastro (`lib/carteirinha.ts`).
- Leitores de código de barras: dona vai comprar 5 (um por computador da recepção). Recomendado leitor 2D "imager" que lê
  tela de celular (ex.: Elgin EL250 com pedestal). Funciona como teclado: clicar no campo da carteirinha e passar o cartão.
- (29/11) Cancelar nota: botão final sempre clicável; mostra quantas letras faltam no motivo (antes ficava bloqueado sem explicar).
- (29/11) **Autorização da dona (LGPD):** "Autorizo, pode ler os e-mails." O Claude pode ler o conteúdo dos e-mails da
  clínica para separar por setor e avisar remetentes do endereço novo. Plano combinado (ainda não feito): os 2 e-mails
  antigos (Hotmail e Gmail) encaminham tudo para `clinica+hotmail@` / `clinica+gmail@`; regras simples na hora + o
  Claude (plano da conta, tarefa agendada de hora em hora, sem chave de API) separa o resto; aviso do endereço novo
  uma vez por remetente; correções da equipe ("Caixa errada → mover") viram regra. A dona quer depender o mínimo da equipe.
- (29/11) **NF-e da lente (nota de PRODUTO) no sistema** — pedido do Dr. Gelson ("não quero mais o Invistto"). Migração
  0237 (notas_fiscais.tipo 'nfe', itens, chave_nfe, valor_icms; focus_config.nfe_impostos/serie_nfe) + notas-emitir v8
  (POST /v2/nfe). Botão "🧾 Nota da lente" nas Vendas da orientação (venda tipo "só a lente"); pede nº de série e validade
  (etiqueta da caixa), endereço obrigatório; pagamento vem da venda. Impostos: ICMS 20% + FECP 2% (CST 00), PIS 0,65/COFINS 3
  (CST 01), IBS/CBS 200/200030 (redução 60%; 2026: CBS 0,9 / IBS UF 0,1), origem 2, NCM 90213920, CFOP 5102, CRT 3.
  Teste em homologação AUTORIZADO (nº 1, série 1 — o Focus ignora a série enviada e usa a do painel).
  **Decisão do Dr. Gelson (29/11):** cirurgia particular = pacote com a lente dentro → NFS-e (ISS), descrita como um serviço
  só, sem preço da lente à parte; lente de paciente de CONVÊNIO (vendida separada) → NF-e com ICMS.
  Pendente: no painel do Focus, NF-e PRODUÇÃO na série 2 (a série 1 foi do Invistto) antes da 1ª nota real; contador
  conferir se o ICMS das notas antigas do Invistto ("Simples", sem ICMS) foi recolhido; PIS/COFINS alíquota zero para
  9021.39.20 não confirmado (ficou 0,65/3, o lado seguro).
- (29/11) **📊 Resumo fiscal do mês** (pedido do Dr. Gelson/dona: depender o mínimo do contador). Migração 0238/0238b:
  `interno.fiscal_parametros` (alíquotas/presunções; Claude ajusta quando a lei muda) + `fiscal_resumo(mês)`. Tela: botão
  em Notas fiscais (admin, faturamento, quem altera notas). Calcula ISS, PIS, COFINS (mês, menos retenções dos convênios),
  ICMS + FECP da lente, IRPJ/CSLL do trimestre (presunção 32% serviço — sociedade simples não tem a de 8%/12% —, 8%/12%
  lente; LC 224/2025 +10% acima de R$ 1,25 mi/trimestre, com aviso de que há decisões judiciais suspendendo).
  Só conta notas emitidas pelo sistema. Vencimentos de ISS (Nova Iguaçu) e ICMS (RJ): "conferir na guia" (não confirmados).

## 29/11/2026 — Menu enxuto por função (pedido da dona)
- "Cada um só vê o que é importante para ele; se precisar, eu acrescento." Só o MENU mudou (`app/src/App.tsx`); as
  permissões do banco e as rotas continuam iguais (link direto ainda abre o que a pessoa já podia ver).
- Médico: Início, Agenda, Consultório, Pacientes, Exames e laudos, Centro cirúrgico, Relatórios, Modelos de texto
  (+ Cirurgias do dia para Gelson/Max). Saíram: Recepção, Central, E-mail, WhatsApp/Ligações (consulta), Busca ativa, Estoque, Arquivos dos aparelhos.
- Enfermagem: Início, Agenda, Consultório, Pacientes, Exames e laudos, Arquivos dos aparelhos, Centro cirúrgico, Estoque, Modelos de texto.
- Recepção: Início, Agenda, Recepção, Pacientes, Central (agendamento telefônico e WhatsApp), Busca ativa, E-mail, Caixa,
  Horários e bloqueios. Saíram: Faturamento (fatura pela agenda), Notas fiscais, Relatórios, Assistente do WhatsApp, Convênios, Salas, Tipos de exame.
- Faturamento: Início, Agenda, Pacientes, E-mail, Caixa, Faturamento, Repasse, Notas fiscais, Cirurgias do dia, Estoque,
  Relatórios, Convênios, Procedimentos e preços. Saíram: Central, WhatsApp/Ligações (consulta), Recepção.
- Marcação "Orientação cirúrgica" (Alessandra, Andrea): + Central, Vendas da orientação, Notas fiscais, Cirurgias do dia.
- Administração (Ana Carolina): tudo. Aviso de novidade "menu ficou mais simples" para todos menos admin.
- (29/11) Ajustes do menu (dona): **Recepção volta a ver "Notas fiscais"** (o banco já deixava emitir). Médicos: ok como ficou.
- **Sócio com acesso de gestão** (migração `0245_acesso_gestao_socio`): `profissionais.acesso_gestao` (marcação "Sócio (acesso de
  gestão)" na tela Equipe, só para médico). `interno.tem_funcao` passa a tratar o sócio como tendo também faturamento e
  recepção (NUNCA admin); `caixa_papel` (lançar/ver) e `nota_pode_emitir` idem. Dr. Gelson marcado (+ `altera_notas`).
  Telas: `pode()` em `lib/auth.tsx`, menu, caixa e vendas reconhecem o sócio. Administração do sistema continua só com a
  Ana Carolina. Teste no banco: Gelson faturamento/admin = sim, só admin = não, médico = sim, caixa ver = sim.
- (29/11) **Alerta falso no formulário do site corrigido:** o formulário manda de `site@cmdolhos.com.br` com o paciente no
  "Responder" (Reply-To), e a regra "resposta vai para outro endereço" disparava. Agora e-mail de remetente
  `@cmdolhos.com.br` só passa pela checagem de origem (SPF/DKIM/DMARC); as outras regras não se aplicam
  (`supabase/functions/email/golpe.ts`). Alerta antigo do teste "[Site] Cirurgia – gelson" apagado.
- (29/11) **E-mail do site → responder pelo WhatsApp** (pedido da dona). Na tela de E-mail, mensagens "Nova mensagem pelo site"
  mostram "Prefere resposta por: …", **💬 Responder pelo WhatsApp** (destacado quando a preferência é WhatsApp) e 📞 Ligar
  (quando o ramal está ligado). O botão abre a Central (`/central?whats=55…&nome=…`): se já houver conversa com o número,
  abre a conversa; se não, abre "✏️ Nova conversa" já com nome e celular (1ª mensagem = modelo aprovado pela Meta).
  `dadosDoSite()` em `pages/Email.tsx`; `NovaConversa` ganhou `telefoneInicial`/`nomeInicial`.
- (29/11) Correção (teste da dona com "Prefere resposta por: Ligação"): o botão de ligar só aparecia com o ramal ligado, então
  só se via o do WhatsApp. Agora `RespostaDoSite` (pages/Email.tsx) mostra os botões NA ORDEM da preferência: Ligação →
  "📞 Ligar para (21) …" em destaque (pelo ramal quando ligado; senão o número grande + "Copiar número"), depois WhatsApp;
  WhatsApp → WhatsApp primeiro; E-mail → "↩️ Responder por e-mail" destacado.
- (29/11) **📰 Atualizações fiscais do Claude** (pedido: "contador atualizado, economizar o máximo dentro da lei"). Migração
  0239 (`fiscal_novidades` + `fiscal_novidade_resolver`), quadro na tela Notas fiscais (admin, faturamento, quem altera notas),
  tarefa agendada semanal (segunda 7h13, fira nesta sessão). Semeado com 5 itens (sociedade empresária, ICMS Invistto, SPED
  Fiscal, porte ME, LC 224). Cadastro na Receita conferido em 29/11: natureza 224-0 Sociedade Simples Limitada, porte ME,
  CNAEs 8630-5/01 (principal), 8630-5/02, 4774-1/00, 8690-9/99. Perguntas mandadas ao Júnior (assistente do contador) por WhatsApp:
  presunção usada, sociedade empresária, porte, ICMS Invistto, SPED Fiscal, PIS/COFINS e regra da NF-e de lente.

## 29/11/2026 (tarde) — E-mail: triagem dos endereços antigos (Hotmail/Gmail)
- Pedido da dona: os e-mails do Hotmail e do Gmail antigos (consumedclinicadeolhos@…) entram no sistema e o **Claude separa
  sozinho** por setor; a equipe só corrige se estiver errado. Autorização dela para o Claude ler esses e-mails (29/11).
- Encaminhamento: Hotmail → `clinica+hotmail@cmdolhos.com.br`; Gmail → `clinica+gmail@cmdolhos.com.br` (mantendo cópia lá).
- Migração 0246: caixa **Triagem (e-mails antigos)** (só admin), regras aprendidas (`email_regras`), avisos do e-mail novo
  (`email_avisos`, um por remetente) e `email_config` (aviso **desligado** até a dona aprovar o texto em Cadastros → E-mail).
  0247: `email_caixas_destino()` para o botão "↪ Mover para…" na conversa (mover também ensina a regra).
- Função `email` v8: reconhece a origem, aplica a regra ou manda para a Triagem; sem checagem SPF nos encaminhados;
  não deixa responder pela caixa Triagem; ação "avisos" (cron `email-avisos`, 10 em 10 min, só se ligado).
- Separação: tarefa agendada de hora em hora (7h–20h) numa sessão própria do Claude ("Triagem dos e-mails antigos"),
  texto em `docs/sistema/email-triagem-tarefa-agendada.md`. Usa só `email_triagem_preparar` / `email_triagem_decidir`.
- (noite) Histórico do Gmail antigo (pedido do Dr. Gelson): importado para a conta clinica@ pela ferramenta do próprio Gmail
  ("Importar e-mails e contatos"). Migração 0248 + função `email` v9: e-mail com o endereço antigo como destinatário/remetente
  conta como "veio do e-mail antigo"; conversa com mais de 30 dias vai para o setor já arquivada e lida; aviso do endereço novo
  só para quem escreveu nos últimos 60 dias; separação em lote por remetente (`email_triagem_remetentes` +
  `email_triagem_aplicar_regras`, que também roda a cada sincronização). A tarefa de hora em hora passou a rodar na própria
  sessão principal do e-mail (a sessão separada pedia autorização de ferramenta).
- (29/11) **Liberação por etapas das notas** (pedido da dona/Dr. Gelson, para começar 30/11). Migração 0240:
  `interno.focus_config.liberacao` {nfe, cnpj_todos}. Liberado: nota de serviço para CPF (Caixa, Vendas da orientação, avulsa).
  Bloqueado: nota da lente (NF-e) com aviso "em breve"; nota para CNPJ só Soraline/Luciano/Ana/Dr. Gelson e admin — os
  outros veem "fale com a Soraline ou com o Luciano". Testado no banco com login da recepção (CNPJ e lente barrados, CPF passa).
  Ligar lente: `update interno.focus_config set liberacao = liberacao || '{"nfe": true}' where id = 1;`
  Aviso de novidade para recepção e Orientação (notas pelo sistema; não usar mais portal/Invistto).
- (29/11, noite) **Notas VALENDO**: ambiente de emissão passado para PRODUÇÃO por Claude a pedido, com a Ana Carolina ciente (30/11 a recepção começa). NFS-e série 1 a partir do DPS nº 1 (o portal usa série 70000); NF-e série 2 no painel do Focus; lente e CNPJ ainda travados (0240).

## 30/11/2026 — E-mail: caixa ADM da Ana Carolina
- Pedido da Ana Carolina: um e-mail dela no domínio novo, dentro do sistema. Escolheu **adm@cmdolhos.com.br** (apelido grátis
  da conta clinica@, como os setores). Migração 0249: caixa "ADM (Ana Carolina)", só a administração vê; nome para quem recebe
  "Ana Carolina – Consumed Clínica de Olhos"; assinatura com "Diretoria" e o logo. O diretoria@ segue só como conta de
  administração do Google. Falta (no Google): criar o apelido adm@ na clinica@ e o "Enviar como".
- (30/11) **Sugestão de endereços ao escrever e-mail** (pedido do Dr. Gelson): nos campos Para/Cópia, ao digitar 2 letras do
  nome ou do e-mail aparecem as pessoas que já trocaram e-mail com as caixas que a pessoa vê (função `email_contatos`, 0251,
  respeita as regras de acesso). Clique, Enter ou Tab completa e já deixa a vírgula para o próximo.
- (30/11) **Sugestões ao digitar no sistema todo — etapa 1** (pedido do Dr. Gelson). Componente `CampoSugestao` + função
  `public.sugestoes(chave)` (0252, lista fechada, SECURITY INVOKER: cada pessoa só recebe valores de linhas que já pode ver).
  Ligado em Caixa (cortesia, despesa), Faturamento (cancelamento, glosa, item sem cadastro), Repasse (procedimento, custos,
  favorecido, fabricante da lente), Vendas (motivo), Estoque (descrição, fabricante, modelo, fornecedor), Cirurgias (sala,
  equipe, lente), Cadastros (conselho, especialidade, plano, bloqueio) e Pacientes (profissão e endereço).
  De propósito FORA (LGPD): prontuário, diagnóstico, CID, medicação, observações livres, nome/documento/contato de paciente,
  valores, datas e buscas.

### 30/11/2026 — IA aprendendo com as conversas dos DOIS números (migração 0253)
- Pedido da dona (via aba Dúvidas): ligar a IA para LER e APRENDER com as conversas da Orientação Cirúrgica e da Central,
  para um futuro robô responder "quase igual ao humano". Fase 1 = só aprendizagem; nada muda no atendimento.
- `whatsapp_extrator_config`: `modo_aprendizagem = true` (o gravar ignora pedidos de agendamento), `agendar_automatico`
  e `criar_paciente_automatico` DESLIGADOS, `ligado = true`.
- `bot_conhecimento`: `setor` (clinica/orientacao), `alerta` (sinal de alerta pós-operatório: sempre humano) e
  `respostas_equipe` (até 10 respostas reais, mascaradas, para aprender o jeito de responder). `bot_conhecimento_registrar`
  ganhou `p_setor` e `p_alerta`. Médicos leem e aprovam a base da Orientação (políticas `medico_*_orientacao`).
- Funções do assistente ajustadas por troca de trechos (pegar/tem_trabalho: os dois setores; preparar: diz o número e o
  setor de cada pergunta conhecida; gravar: setor/alerta; instruções: seção 5 "Aprender a responder como a equipe").
- Tarefa agendada `trig_01LZifj2S2htrZMt1RXH5Hkc` LIGADA (de hora em hora, 7h–20h, plano do Claude), texto atualizado;
  primeira rodada disparada em 30/11. Tela /whatsapp/assistente: filtro por número, etiqueta de alerta, respostas reais;
  médicos entram só na aba "Preparação do robô" (Orientação).
- Pendente: ver com a aba "Proteção de dados (LGPD)" se a Política de Privacidade precisa de uma linha sobre a leitura por IA.
- (30/11) **Política de Privacidade** (pedido da dona): seção 7 ganhou parágrafo sobre proteger todo o sistema (não só
  os dados): conexões criptografadas, regras de acesso por função, atualização/revisão, cópias de segurança diárias,
  acompanhamento de uso indevido. Seção 3 e Anthropic (seção 5): leitura das conversas por IA para aprender as dúvidas
  comuns, com dados mascarados, sem responder pacientes. Data: 30/11/2026. (Avisar a aba "Proteção de dados (LGPD)".)
- (30/11) **Notas de fornecedor antigas** (decisão da dona/Dr. Gelson: caminho 2). A Receita só aceita a ciência da operação até 10 dias após a emissão (rejeição 596, achada com a ação testar_nota da focus-nfe). Migração 0241: situação 'antiga' (51 notas de 31/08 a 02/10 saíram da lista de espera); focus-nfe v4 marca sozinha as que chegarem com mais de 10 dias. Se precisar de alguma no estoque: importar o XML do fornecedor. Não usar 'confirmação da operação' em lote.
- (30/11) **🔁 Substituir nota de serviço** (pedido da dona/Dr. Gelson). Migração 0242 (status 'substituida', substitui_id,
  substituida_por, chave_substituida, motivo; `nota_substituir`, `nota_marcar_substituida`) + notas-emitir v10 (chave da nota
  original + motivo; competência = a da original, regra E0059). Tela: botão na nota autorizada (Notas fiscais), corrige valor,
  descrição, nome, e-mail e retenção; CPF/CNPJ fixo. Testado em homologação. Prazos em docs/sistema/notas-fiscais.md.
- (30/11) Nota fiscal: ao digitar um **CNPJ**, o sistema busca a razão social, o endereço e a situação na Receita (BrasilAPI, grátis) e avisa se a empresa não estiver ATIVA (EmitirNota.tsx). CPF continua pelo cadastro de pacientes (decisão da dona).

### 30/11 — Caixa: vírgula automática nos valores (pedido da dona/recepção)
- Todos os campos de dinheiro do caixa (fundo, valor do atendimento, pagamentos, incluir, entregas, despesas, contagem da gaveta e
  conferência do dinheiro) usam `mascaraValor`: só números, os dois últimos são centavos (1 2 3 4 5 → "123,45"; "0" → "0,00").
  Valores preenchidos pelo sistema usam `valorCampo` (formato "1.234,50"). Só tela.
- (30/11) **E-mail principal da clínica: consumedolhos@cmdolhos.com.br** (pedido do Dr. Gelson; caminho 2: apelido novo, o
  clinica@ continua como conta "por trás"). É o endereço para divulgar (convênios, credenciamento, fornecedores). Migração 0253 +
  função `email` v10: o que chega só nele (sem setor junto) passa pela mesma separação automática (Triagem → setor, regras
  aprendidas), com origem "principal"; NÃO gera aviso de "mudamos de e-mail"; a checagem de golpe do Google continua valendo.
  Falta (no Google): criar o apelido consumedolhos@ na conta clinica@.
- (30/11) **Nota da lente LIBERADA** (dona: "pode liberar a lente"; ICMS destacado, regime normal — confirmado pelo contador). `liberacao.nfe = true`. Aviso de novidade para a Orientação.
- (30/11) Luciano e Soraline emitem **todas** as notas (pedido da dona): tela Vendas da orientação liberada para quem tem altera_notas (para a nota da lente); aviso de novidade para os dois.


### 30/11/2026 — Central: na Pausa/Almoço as conversas ficam com a atendente (migração 0260)
- Pedido da dona: ao pausar, os pacientes continuam na lista da atendente; se algum responder enquanto ela está fora, aquele
  vai sozinho para a fila geral. Decisões (sugestões aceitas): quem já esperava resposta na hora da pausa vai direto para a
  fila; a conversa que foi para uma colega **não volta** para a atendente original.
- **Migração 0260** (aplicada): `central_mudar_status` só devolve as conversas cuja última mensagem é do paciente; gatilho novo
  `devolve_pausa` em `whatsapp_mensagens` (roda antes do gatilho `fila`): mensagem recebida (não importada) numa conversa cuja
  responsável está em Pausa/Almoço → tira a responsável e a conversa entra na fila.
- Dicas dos botões e aviso ao pausar atualizados; aviso de novidade `novidade_pausa_mantem_conversas` para recepção/orientação.
- Testado no banco real em transação desfeita (pausa devolve só a que esperava; resposta durante o almoço vai para a fila;
  importada não mexe; com a colega disponível a conversa fica com ela; ao voltar, as que ficaram continuam com a atendente).
- (30/11) **Repasse: imposto da venda de lente separada = 28%** (dona/Dr. Gelson; ~28,7% de impostos menos o crédito do ICMS da compra). Migração 0243: repasse_config.imposto_lente_pct (28) e imposto_lente_desde (só vendas NOVAS da Orientação tipo 'lente' ou lente escolhida no catálogo no lançamento manual); repasses.lente_avulsa. Cirurgia particular (mesmo com premium) segue 15%. Campo editável em Repasse → Regras e taxas. Testado no banco (lente 28% = R$ 812; cirurgia 15%).

## 30/11/2026 — Recepção e faturamento na mesma pessoa
- Pedido da dona: Victoria (recepção) também no faturamento. Usa a mesma marcação do sócio (`acesso_gestao`, migração 0245), que dá os poderes de recepção + faturamento, nunca administração. Na tela Equipe a marcação aparece para recepção/faturamento como "Recepção e faturamento". Victoria marcada no banco em 30/11.
- (30/11) **Trava de nota repetida** (dona: a recepção duplicava notas). Migração 0244: nota_criar recusa mesmo CPF/CNPJ + mesmo valor nos últimos 7 dias (mostra qual nota já existe); só quem altera notas confirma "outro atendimento" (confirmar_duplicada); substituição não cai na trava. Tela mostra as notas recentes do CPF antes de emitir. Testado com a nota 2362. Achado: hoje faltam no sistema os nºs 2357, 2366, 2367, 2369, 2370, 2372 (emitidos fora, pelo portal) — orientar a parar de usar o portal. Aviso de novidade para recepção/Orientação.
- (30/11) Alcon (fornecedor de lentes) passou para o **Financeiro** (pedido do Dr. Gelson); regra trocada e as 2 confirmações movidas.
- (30/11) **"📤 Passar para outro setor"** (pedido do Dr. Gelson; migração 0254): botão na conversa que abre uma janelinha com o
  setor (inclui a caixa ADM), um recado opcional e a opção "os próximos e-mails deste remetente também vão para lá" (marcada só
  quando o e-mail veio do Hotmail/Gmail/principal). O setor que recebe vê como novo. Substitui o antigo "↪ Mover para…", que
  sempre criava regra (podia mandar a Unimed inteira para o lugar errado por causa de um e-mail só).
- (30/11) Texto do **aviso do endereço novo** trocado (pedido do Dr. Gelson): divulga só o e-mail principal
  **consumedolhos@cmdolhos.com.br** ("as pessoas têm que conhecer o e-mail novo, não os de setores"). Aviso segue DESLIGADO.
- (30/11) **Aviso do endereço novo LIGADO** (Dr. Gelson). Primeiros avisos saíram às 19h07 (Klini, Unimed, Hapvida, SEAMT). Filtro extra contra endereços de robô (0255).
- (30/11) **Rascunhos de e-mail** (pedido do Dr. Gelson; migração 0256, tabela `email_rascunhos`, RLS: só quem escreveu vê).
  O que a pessoa escreve fica salvo sozinho (1,5 s depois de parar de digitar e ao fechar); aba "📝 Rascunhos" em cada caixa;
  ao enviar, o rascunho some; botões "Fechar (fica em Rascunhos)" e "🗑️ Descartar". Anexos do computador não ficam no rascunho.
- (30/11) **Imagens embutidas nos e-mails** (logos e ícones "cid:", ex.: Alcon): o corpo do e-mail agora mostra essas imagens (baixadas pelo anexo) e elas saem da lista de anexos. Antes apareciam como imagem quebrada + anexos i0.PNG, i1.PNG… (16 de 23 e-mails com HTML tinham isso).

## 01/12/2026: Escala de folgas 5x2 (aba "Ponto eletrônico")
- **Pedido da dona** (via aba DÚVIDAS, 30/11): escala de folgas 5x2 automática. Lei: **EC 141/2026** (fim da 6x1) e **Portaria MTE
  2.041/2026**: 42 h/semana e 2 descansos de 16/12/2026 a 15/12/2027; depois 40 h. Comunicado do contador (Antonio Micho) confere.
- **Regras combinadas com a dona:** domingo folga de todos; seg–sex 8h–17h (1 h almoço), sábado 8h–12h; coordenadoras (Luana Silva,
  Isabelle Cristina, Juliany) folga fixa sáb/dom; rodízio igual de sábado dentro do setor (sem coordenadoras); mínimo no sábado:
  recepção principal 2, telefone 2, exames 1 (dona aceitou 1 "por enquanto"); quem trabalha no sábado folga: telefone sexta (as duas),
  recepção e exames uma na quinta e outra na sexta; telefone: 2 pessoas das 9h às 18h todo dia (rodízio inclui a coordenadora);
  **feriado:** clínica fechada, e se cair na folga de alguém NÃO há troca (decisão da dona; Portaria 2.041 não soma pagamento) — o sistema
  nunca empurra folga para feriado de propósito. Demais (Alessandra, Andrea, Guilherme, Luana Rocha, Luciano, Maria Alice, Soraline,
  Victoria): folga fixa sáb/dom. Quem monta: coordenadora; quem aprova: administração ou Luciano (`profissionais.escala_aprovar`).
- **Cadastros novos:** Sara de Araújo (telefone, usuário `sara.araujo`; a senha temporária é gerada na tela Equipe) e Luana Rocha
  (serviços gerais, `sem_acesso`, só para a escala).
- **Migrações 0270/0271:** `escala_setores`, `escala_membros`, `escala_regras`, `feriados`, `escalas` (rascunho → enviada → aprovada),
  `escala_dias`; RLS: funcionário vê só os próprios dias e só da escala aprovada; coordenadora vê/monta o setor dela; gestor tudo;
  gravação só pelas funções `escala_salvar/enviar/aprovar/devolver`; auditoria em todas. Testado no banco com usuários simulados.
- **Tela** `/escala` (menu 📆 Escala de folgas, todos menos médicos): Minha escala · Montar e aprovar (gera automático, ajusta célula a
  célula, avisos de regra, imprime A4 deitado) · Setores, pessoas e feriados (só quem aprova). Lógica em `app/src/lib/escala.ts`
  (rodízio pelo número da semana, então continua certo de um mês para o outro).
- Feriados cadastrados (pesquisa, 01/12): nacionais 25/12/2026 e de 2027; estaduais RJ: São Jorge 23/04 e **terça de Carnaval 09/02/2027**
  (Lei estadual 5.243/2008); municipais Nova Iguaçu: **aniversário 15/01** (Lei 3.657/2005) e **Santo Antônio 13/06** (Lei 3.593/2004).
  Segunda de Carnaval e Corpus Christi (27/05/2027) são ponto facultativo: NÃO cadastrados (clínica abre) — fonte só de sites de
  calendário, conferir no Diário Oficial de Nova Iguaçu. Troca de folga e ligação com a agenda: só com autorização da dona.
- (01/12) **Guilherme Pontes** passou para o setor **Exames** com folga fixa sáb/dom (papel "fixo": trabalha seg–sex, conta no mínimo do dia, fora do rodízio de sábado).
- Thiago = "Tiago Oliveira da Silva" (confirmado). Eveline, João Junior, Marcio e Rafael são prestadores de serviço: fora da escala.
- Ponto: decisão e cotação em `docs/sistema/ponto-eletronico.md`.

## 01/12/2026 — Função "Atendente (pré-exame)"
- Pedido da dona: Gabrielle, Juliany, Priscila e Darlene saem da recepção e viram **atendente** (migrações 0272–0273): veem agenda e prontuário (só leitura; a leitura fica registrada em Acessos), agendam/encaixam/excluem como toda a equipe, mexem no cadastro do paciente; não veem WhatsApp, telefone, caixa, notas nem estoque.
- Guilherme virou **Enfermagem / Técnico(a)** (técnico de enfermagem; centro cirúrgico e estoque). Atenção: enfermagem preenche pré-consulta e refração no atendimento.
- Darlene também é técnica de enfermagem, mas ficou como atendente (a dona só pediu centro cirúrgico/estoque para o Guilherme).
- Menu: todos que não atendem pacientes ganharam "💬 Conversa interna" (a Central abre só na aba Interno).
- Pendente: a dona vai mandar quem fala no WhatsApp/telefone com pacientes.

## 01/12/2026 — Central só para quem atende pacientes; excluir faturamento só com autorização
- Migração 0274: `profissionais.atende_central` (padrão ligado; desligado para Claudia, Luana, Maria Alice, Mayara, Tiago e Viviane: ficam só com a conversa interna, sem telefone/WhatsApp de atendimento e da orientação) e `exclui_faturamento` (Soraline e Luciano; admin sempre).
- Gatilho `excluir_faturamento` em `contas`: cancelar conta/guia com itens exige a marcação (automáticos continuam: guia vazia; agendamento cancelado/falta com guia aberta). `conta_particular_desfazer` também exige.
- Telas: botão "Cancelar conta" e "↩ Desfazer" só para quem pode; marcações na tela Equipe.
- 01/12: João (contatólogo) e Rafael (enfermeiro, dias de cirurgia) passaram a Enfermagem, como a Eveline (tecnóloga): leem o prontuário e escrevem só a parte deles (pré-consulta, refração, exames, adendos assinados); o atendimento do médico só o médico responsável altera. Ainda sem login (a dona libera depois). Márcio (TI) marcado "sem acesso" até a dona decidir.

## 01/12/2026 — Aba CRM (v1)
- Migração 0275: `whatsapp_conversas.origem/campanha/cidade`; funções `crm_desempenho(mes)` e `crm_origem(mes)` (só admin e médico sócio, `interno.pode_ver_crm`) e `crm_meu_mes(mes)` (só a própria linha). Tela `/crm` (menu 📈, Início com atalho) com abas Origem dos contatos e Desempenho da equipe; Início mostra "Meu mês" a cada funcionária.
- Indicadores v1: conversas/mensagens/nota/1ª resposta (WhatsApp), marcações e quantas vieram, chegadas, lançamentos no caixa, guias conferidas, particulares faturados. Faltam: pesos/pontos da premiação, estrelas do Google, clique "pré-exame feito", preenchimento automático da origem pelos anúncios.

## 01/12/2026 — Número do WhatsApp da Central
- Número oficial (API da Meta) da Central de atendimento: **(21) 97873-4616** ("Central Telefonica Consumed Clinica de Olhos"). O botão de WhatsApp do site da agência (e da nossa cópia em `site/public`) ainda aponta para (21) 97294-4307: trocar quando a dona aprovar (anúncios do Google Ads levam para esse botão).

## 01/12/2026 — Pesquisa de notas fiscais
- Tela 🧾 Notas fiscais ganhou a caixa "🔎 Pesquisar nota" (pedido da dona/Dr. Gelson): CPF/CNPJ (inteiro ou pedaço),
  nome de quem recebeu (sem ligar para acento) ou nº da nota, em **todas as datas** (até 300 resultados).
  Sem mudança no banco: a consulta usa a mesma regra de leitura (RLS `pode_emitir_nota`). Nome: o banco filtra com curinga
  nas letras que podem ter acento e a tela confere sem acento (`buscarNotas` em `app/src/pages/NotasFiscais.tsx`).

### 01/12 — Caixa: filtro por forma de pagamento (pedido da recepção)
- Lista "Atendimentos do caixa" ganhou "Mostrar:" Todos / Dinheiro / PIX / Débito / Crédito à vista / Crédito parcelado / Cortesia /
  Guia Rosa. Mostra só os pacientes daquele jeito, com quantidade e total (igual ao quadro da forma), destaca a parte do pagamento
  daquela forma e, no PIX, o nome de quem pagou. Imprimir sai com o filtro. Só tela. Aviso de novidade para recepção/conferentes.
- 01/12: conversa interna aceita print/arquivo (migração 0276: colunas `arquivo_*` em `interno_mensagens`, bucket privado `interno`, só participantes leem/enviam). Ctrl+V/arrastar/📎 no WhatsApp e na conversa interna (`app/src/lib/colar.ts`).

## 02/12/2026 — Boletos de fornecedor aparecem antes da conferência (migração 0277)
- Pedido da dona: os boletos que vêm na nota do fornecedor aparecem em **Estoque → Notas de fornecedor · boletos** assim que a
  nota chega pelo Focus, mesmo que ela ainda espere a conferência dos produtos novos (etiqueta amarela "nota ainda não conferida").
- `notas_recebidas.numero/duplicatas` (gatilho lê o XML); `nota_recebida_boleto` marca pago antes da conferência; ao entrar no
  estoque, o "pago" passa para `notas_entrada` (gatilho `notas_entrada_pagos`).
- A NF-e só traz valor e vencimento das parcelas, NUNCA o código de barras. O código vem pelo boleto (e-mail do fornecedor) ou
  pelo DDA do banco da clínica.

## 02/12/2026 — Boletos com código dentro do sistema (migração 0278, função Edge `boletos`)
- Pedido da dona (não quer DDA): o boleto aparece no sistema com a **linha digitável**, 📋 Copiar e 📄 Ver boleto.
- Função `boletos` (verify_jwt false; agendador `boletos-emails` a cada 10 min) lê os e-mails dos últimos 30 dias da caixa
  **Financeiro**: procura o código no texto e nos PDFs (unpdf), guarda o PDF no bucket privado `boletos` e registra em
  `public.boletos` (RLS: faturamento/admin). O banco confere os dígitos e tira valor/vencimento do código
  (`interno.boleto_decodificar`; fator de vencimento com a base nova de 22/02/2025). E-mails lidos em `interno.boletos_emails_lidos`.
- Tela Estoque → Notas de fornecedor · boletos: cada parcela de nota é ligada ao boleto de mesmo valor e vencimento até 5 dias
  (`juntarBoletos` em `app/src/components/Boletos.tsx`); boleto sem nota aparece sozinho (✔ Pago / 🗑). "➕ Boleto"/"➕ Adicionar
  boleto": colar a linha (`boleto_adicionar`) ou anexar o PDF (função `boletos`). A Alcon só dá boleto no portal do Citi → colar/anexar.
- Próximo passo: mandar os boletos para o Itaú (arquivo de pagamentos SISPAG ou API) para a dona aprovar no app — depende do gerente.

## 02/12/2026 — Arquivo de pagamentos para o Itaú (SISPAG CNAB 240, migração 0279)
- Pedido da dona (sem DDA, sem falar com gerente): o sistema gera o arquivo com os boletos marcados; o faturamento envia no
  Itaú Empresas → Transmissão de arquivos; a Ana Carolina aprova no app (alçada). Manual: "SISPAG CNAB versão 085" (out/2020),
  download.itau.com.br/bankline/sispag_cnab.pdf (host liberado no ambiente "secreto").
- Conta debitada: ag. 7352, c/c 13853-6 (DAC conferido) em `public.boletos_config`. Lotes: forma 30 (boleto Itaú), 31 (outros
  bancos) com segmentos J + J-52; forma 13 (concessionária, segmento O, código de barras 44 + 4 brancos). Tipo 20 (fornecedores).
  Data de pagamento = vencimento (ou hoje, se vencido). `public.itau_gerar_remessa(p_itens)` confere 240 posições por linha, guarda
  em `public.itau_remessas` (baixar de novo / desfazer) e marca `boletos.itau_enviado_em` (não vai em dois arquivos).
- J-52 exige CNPJ de quem recebe: a função `boletos` tira do PDF (perto de "Beneficiário"); se faltar, usa o CNPJ da nota do
  fornecedor ou a tela pede (⚠️ CNPJ). Testado em transação desfeita com os 8 boletos reais (contagens conferidas).
- Pendente: validar o 1º arquivo na área "Validação" do Itaú Empresas antes de usar; ler o arquivo de retorno do banco para marcar
  "pago" sozinho (ainda manual).

## 02/12/2026 — Menu "💸 Contas a pagar" (migração 0280)
- Pedido da dona: boleto não é assunto de estoque. Nova tela `/contas-pagar` (`app/src/pages/ContasPagar.tsx`, faturamento/admin), ao lado
  de Repasse: cartões (vencidas, 7 dias, até o fim do mês, no Itaú) e abas **A pagar** (parcelas das notas + boletos do e-mail + contas à
  mão; ☑ + "Gerar arquivo para o Itaú"), **No Itaú** (esperando aprovação da Ana Carolina; arquivos gerados com baixar de novo/desfazer)
  e **Pagas** (pesquisa por fornecedor e mês).
- "➕ Conta sem boleto" (aluguel, PIX…): `public.conta_avulsa_adicionar` → `boletos.tipo = 'avulsa'` (linha nula, `descricao`, `forma`);
  não entra no arquivo do Itaú (a função recusa).
- Estoque → "Notas de fornecedor" ficou só com as notas e a conferência; um aviso aponta para Contas a pagar. Novidade
  `novidade_contas_pagar` para o faturamento.

## 02/12/2026 — Boletos da Alcon direto do portal do Citi (migração 0281, função `alcon-boletos`) — ver "PRONTO" abaixo
- A Alcon só dá boleto no portal https://citi.portalcobrancaflex.com.br/AlconBrasil (Guasti "Portal Cobrança Flex", ASP.NET WebForms),
  usuário PAG3862 (do e-mail "Demonstrativo de títulos"). Proteção "NoBot" = conta simples em `challengeScript` (ex.: "~682"),
  resolvida sem navegador; espera 3,5 s antes do login. Host liberado no ambiente "secreto".
- Senha em `interno.alcon_portal` (tela Contas a pagar → 🔑 Portal da Alcon; `alcon_definir_acesso`); só a função lê (`alcon_portal_ler`).
- Função `alcon-boletos` v1: ação `reconhecer` (entra e devolve a estrutura das telas, sem senha). Falta: ação `sincronizar`
  (ler títulos e registrar em `boletos` com origem 'portal') + agendador — depois de ver as telas por dentro.

## 02/12/2026 — Alcon: títulos do "Demonstrativo de títulos" (migrações 0282/0282b) e mudança de rumo do robô
- O Luciano pega os boletos da Alcon em **digital.myalcon.com** (site de compras "Adi Store", login com e-mail
  consumedclinicadeolhos@hotmail.com), NÃO no portal do Citi (usuário PAG3862, senha desconhecida; 2 tentativas erradas lá).
- Etapa 1 (pronta): a função `boletos` lê o e-mail "Demonstrativo de títulos Alcon" (tabela Seu Número | Vencimento | Beneficiário |
  Banco | Valor) e lança cada título em `boletos` como `tipo='avulsa'` + `referencia` (= aguardando o código). Em Contas a pagar aparece
  "⏳ boleto no site da Alcon", junto da parcela da nota quando bate (valor/vencimento).
- Quando o código chegar (robô com `referencia`, PDF/linha colada na tela ou e-mail), `boleto_registrar`/`boleto_adicionar` completam
  a MESMA linha (`interno.titulo_aguardando`: mesmo valor, vencimento até 5 dias, mesma raiz de CNPJ) — não duplica.
- Etapa 2 (em andamento): robô com navegador (Playwright) no Railway para entrar em digital.myalcon.com (Okta/Auth0, Angular).
- Robô (02/12, testes daqui da sessão): `robo-alcon/robo.mjs` (Playwright) ENTRA sozinho em digital.myalcon.com: e-mail + senha
  (guardados em `interno.alcon_portal`) + código de verificação que a Okta manda por e-mail (lido de `email_mensagens` por
  `alcon_codigo_verificacao`; depois a Okta passou a reconhecer o robô e não pediu mais). Chave própria `interno.robo_chave`
  (cabeçalho x-robo-chave) na função `alcon-boletos` v3 (credenciais / codigo / relatorio / registrar / erro).
- O site lista as faturas pela API `occ/v2/alconBR/users/current/invoices/invoiceList` (docNo, docDate, dueDate, valor). O botão de
  baixar de cada fatura traz só a DANFE (com as duplicatas: "Fat 9179281475, Dup 0001…"). O "Seu Número" do Demonstrativo
  (0257525-01) = nº da NF + parcela. O link "Invoices & Payments Portal" (SAP, alcon-ccp…hana.ondemand.com) termina em
  identity.myalcon.com/info "ação concluída" — sem acesso. FALTA descobrir onde o Luciano pega o boleto com código.

## 02/12/2026 — Boletos da Alcon: PRONTO e automático pelo portal do Citi (migrações 0284/0284b/0285, `alcon-boletos` v8)
- O caminho certo é o portal de cobrança do Citi (PAG3862). A dona pediu "Esqueci minha senha" (fez o captcha à mão — o Claude não
  burla captcha); a senha veio por e-mail (guastitecnologia, "Login de Acesso") e `alcon_citi_capturar_senha` a guardou sem ninguém ver.
  No 1º acesso o portal obriga a trocar a senha: a função cria uma senha aleatória, guarda ANTES de enviar (`alcon_citi_gravar_senha`)
  e volta a anterior se o Citi recusar. Ninguém conhece a senha atual; se um dia travar, basta pedir "Esqueci minha senha" de novo.
- `citi_sincronizar`: login (NoBot) → `OPE/OPE002_BRW.aspx` (grade `gvBRW`, até 6 páginas) → para cada título "Entrada confirmada" sem
  valor de pagamento, postback `btnBoleto2Via` → `OPE/OPE002_BOLETO.aspx` → linha digitável → `boleto_registrar` (origem 'portal',
  referencia = nº NF-parcela, ex. 0253535-01). Pula títulos que já têm código. ~2 min por leitura (limite de 110 s; o resto fica para a próxima).
- Agendador `alcon-boletos-citi` (0285): 10h17/10h24, 15h17/15h24, 20h17/20h24 UTC (7h, 12h, 17h de Brasília), 2 passadas por horário.
- Tela Contas a pagar → "🔑 Boletos da Alcon" virou só a situação (última busca, quantos em aberto, último problema); não pede senha.
- 1ª leitura (02/12): 48 títulos em aberto no portal, inclusive vencidos de 20/11 a 02/12 sem pagamento registrado no portal —
  pedido à dona para conferir com o Luciano.
- O robô com navegador (`robo-alcon/`, site digital.myalcon.com) NÃO é necessário para boletos (esse site só dá a DANFE); fica guardado
  sem publicar.

### 02/12 — Caixa simplificado: cada um vê só a sua parte (migração 0290, pedido da dona)
- **Recepção (caixa aberto):** três botões grandes — ➕ Receber paciente (cortesia virou a opção "🎁 Sem cobrança" dentro dele),
  💼 Levar dinheiro para cima, 🔒 Fechar o caixa; despesa e cancelar caixa em "⋯ Mais opções". Sem quadros de valores (só "N pacientes ·
  falta receber"). Não vê o "dinheiro que saiu da gaveta": ao registrar entrega/despesa aparece só a confirmação.
- **Conferência (quem confere, caixa fechado/em conferência):** painel passo a passo — 1. contar o dinheiro, 2–4. cartões/PIX/notas
  (botão "🔎 Ver na lista" aplica o filtro; novo filtro "💳 Todos os cartões"), 5. entregar ao Luciano.
- **Visão completa** (`profissionais.caixa_visao_completa`: Luciano, Soraline, Andrea; administração sempre; marcação "Vê o caixa completo"
  na Equipe): "Resumo do dia" (uma tabela no lugar dos 11 quadros; clicar numa forma filtra a lista) + dinheiro que saiu da gaveta.
  Quem só recebe entregas (caixa_recebe_entrega, ex.: Vitória) vê só as entregas para dar o "Recebi".
- Banco: `caixa_saidas` do caixa da recepção só pode ser LIDO por visão completa ou quem recebe entregas (RLS); o total da gaveta para os
  demais vem de `caixa_esperado_dinheiro`. Orientação Cirúrgica sem mudança. "Caminho do caixa" recolhido. Aviso de novidade.
- Observado (02/12): caixa de hoje tem R$ 12.505 de "despesas" (segurança 6.777, estacionamento 1.200, Dra. Gisele cirurgia 4.176) com
  só R$ 1.200 de dinheiro na gaveta → gaveta esperada negativa. Parecem pagamentos feitos fora da gaveta — avisar a dona.

## 02/12/2026 — 📷 Código de barras na tela (Contas a pagar)
- Pedido da dona: enquanto o Luciano não tem a "Transmissão de arquivos" do Itaú, ele paga lendo o código com o celular.
  Cada boleto ganhou o botão **📷 Código de barras** (`components/Boletos.tsx`: `codigoDeBarras` converte a linha de 47/48
  números nos 44 do código; `BarrasBoleto` desenha em SVG o "Intercalado 2 de 5" da FEBRABAN, barra larga = 3x a fina).
- Testado com leitor de código (zxing): boletos Citi (745) e Santander (033) e uma conta de arrecadação de 48 números
  leram os 44 números certos, com o dígito verificador conferido.

## 02/12/2026 — Aluguel entra sozinho em Contas a pagar (migração 0286, `boletos` v8)
- Pedido da dona: o recibo do aluguel chega no Financeiro (Mônica Feital Doher, feitaldoher@gmail.com, "Recibo de Aluguel")
  como PLANILHA .xls, sem código de barras; paga-se por PIX/depósito na conta da locadora.
- `boletos` lê planilhas .xls/.xlsx anexadas (`reciboAluguel`: TOTAL A PAGAR, Competência + mês, Vencimento, LOCADOR/CNPJ, BANCO)
  e lança como conta 'avulsa' (forma pix) por `conta_email_registrar` (service_role; um e-mail = no máximo uma conta).
  A célula de vencimento veio com ano velho (15/12/25 para competência nov/2026): usa dia/mês da célula e o ano da competência.
- Ação de diagnóstico `planilha` (x-extrator-chave + mensagem_id) mostra o texto da planilha e o que o leitor entendeu.
- Aluguel de novembro/2026 lançado: R$ 26.561,60, vence 15/12/2026, Santander ag. 3957 c/c 13003902-8 (Doher e Feital, CNPJ
  15.213.452/0001-29). A locadora pede o comprovante por e-mail.

### 02/12 — 💼 Caixa do Administrativo ("cofre do Luciano") (migração 0291, pedido da dona)
- Tabela `adm_caixa_movimentos` (saldo_inicial, entrada_caixa, pagamento, deposito) + tela `/caixa-administrativo` (menu e botão no Caixa),
  para a visão completa (Luciano, Soraline, Andrea — "por enquanto" — e administração). Comprovantes no bucket privado `adm-comprovantes`.
- **Entrada automática só quando o caixa (recepção ou orientação) é APROVADO** (gatilho em `caixas`), só dinheiro em espécie:
  contado (conferência ou fechamento) − fundo de troco que ficou na gaveta + entregas do dia. O fundo não entra (volta à Soraline à noite e
  à recepção de manhã). Reabrir caixa aprovado cancela a entrada até aprovar de novo. Caixas de antes de 02/12 não geram entrada.
- **Não deixa pagar mais que o saldo** (dona: o Luciano aprova primeiro e depois paga). Tela mostra "a entrar quando aprovar".
- **Saldo inicial**: o Luciano informa quanto tem guardado AGORA; o sistema desconta os movimentos já registrados.
- **Trava nos caixas**: saída (despesa/entrega) não pode passar do dinheiro na gaveta.
- 02/12: Segurança Leitão 6.777, Estacionamento 1.200 e Dra. Gisele 4.176 cancelados no caixa da recepção e registrados como pagamentos
  no Caixa do Administrativo. Barra azul de prévia (Dinheiro/PIX/Débito/Crédito/Total/Na gaveta) no rodapé do caixa aberto e confirmação
  mais clara ao fechar. Avisos de novidade. Teste no banco (desfeito): entrada = 400 − 200 + 300 = 500 ✔; trava e saldo ✔.

## 02/12/2026 — Claude lança cobranças SEM código de barras do e-mail Financeiro (migração 0292, `boletos` v9)
- Pedido da dona: "qualquer outra situação como essa do aluguel no e-mail, pode fazer a mesma coisa".
- `boletos` guarda o texto dos anexos (PDF/planilha) dos e-mails do Financeiro onde NÃO achou boleto
  (`boletos_emails_lidos.anexos_texto`); ação `textos` preencheu os últimos 30 dias.
- `contas_email_preparar(n)` / `contas_email_decidir(id, conta|nada|duvida, motivo, json)` + `interno.contas_email_revisadas`.
  'conta' lança conta "sem boleto" (descrição com 🤖) via `conta_email_registrar`. Regras de golpe: dados bancários diferentes
  das contas anteriores do mesmo remetente, alerta do e-mail, urgência → 'duvida' com "⚠️ POSSÍVEL GOLPE".
- Tarefa agendada `trig_018XhweLVas7sAPjGuc1RhXE` (dias úteis 8h17/11h17/14h17/17h17), na sessão da triagem de e-mails.
  Texto em `docs/sistema/contas-email-tarefa-agendada.md`.
- 1ª rodada (feita nesta sessão, 38 e-mails): lançado boleto SEAMT nº 261118 (R$ 268,78, venceu 30/11; só veio link do
  portal Omie); dúvida: conta de luz enviada pelo Dr. Gelson em 29/11 (vence dia 10) sem boleto legível; o resto não era cobrança.

### 02/12/2026 — Central: "Conversas do dia" (como no Talklogos)
- Pedido da dona (foto do Talklogos: "Meus Atendimentos" + "Conversas"): as atendentes precisam ver todas as conversas do
  dia, de toda a equipe, e com quem cada paciente está.
- Na aba **Canais** de quem atende, abaixo de "Meus atendimentos": seção **Conversas do dia (N)** (abre/fecha), com escolha
  do dia e filtros **Todas / Com colegas / Na fila / Encerradas**. Cada cartão mostra a situação: "Você", "Com <colega>",
  "⏳ Na fila", "✅ Encerrada · <quem atendeu>". Clicar abre a conversa para ler (e "Assumir", se precisar). Atualiza ao vivo.
  Código: `app/src/pages/Central.tsx` (consulta `doDia`: conversas do setor com `ultima_mensagem_em` no dia).
## 02/12/2026 — E-mail: conversa sumia da Entrada depois de separada
- Caso: resposta da Telecall (Sergio) chegou na caixa ADM, mas não aparecia na Entrada. Causa: quando a separação
  (triagem do Claude ou "Passar para outro setor") junta um e-mail numa conversa que já existia no setor (mesmo fio),
  as datas da conversa não eram recalculadas — ela ficava sem "última recebida" e a Entrada a escondia.
- Migração 0293: nova `interno.email_recalcular_conversa` (datas, contagem, prévia, contato, anexo a partir das mensagens),
  chamada pela `email_mover_nucleo` ao juntar; consertou as 2 conversas afetadas (ADM/Telecall e Faturamento/teste).
- Recado semanal dos e-mails antigos: tarefa agendada (segundas 8h23) com números por origem e sugestão de quando
  desligar Hotmail/Gmail ou reduzir a frequência da separação (pedido da dona, 01–02/12).

## 02/12/2026 — E-mail com formatação (pedido da dona)
- O campo "Mensagem" do Escrever/Responder/Encaminhar virou editor com formatação (`app/src/components/EditorRico.tsx`):
  fonte, tamanho da letra, negrito, itálico, sublinhado, riscado, MAIÚSCULAS/minúsculas, cor da letra, marca-texto,
  listas, alinhamento, link, desfazer/refazer e limpar formatação. Colar do Word mantém a formatação (limpa o que é perigoso).
- O navegador manda `html` + `texto` (sem formatação); a função `email` (v11) limpa o HTML (`limparHtmlEnvio`) e envia
  em HTML com a assinatura/logo; a mensagem enviada guarda o HTML (aparece formatada no sistema).
- Migração 0294: `email_rascunhos.html` (rascunho guarda a formatação).
- (02/12) **Licença na escala** (migração 0272, pedido da dona): `escala_membros.licenca_inicio/licenca_fim/licenca_motivo`; no período a
  pessoa aparece como "Lic" (novo tipo `licenca` em `escala_dias`), sai do rodízio de sábado e dos turnos e não conta no mínimo. Na tela
  Setores, pessoas e feriados → coluna "Licença / afastamento" (apagar a data de início quando voltar). **Priscila** de licença desde
  01/12/2026, sem data de volta. **Exames: 2 pessoas no sábado** (uma folga quinta, outra sexta) — enquanto a Priscila estiver fora,
  Darlene e Gabrielle trabalham todo sábado.

## 02/12/2026 — Lente nacional no catálogo (migração 0295)
- Pedido da dona (a Alessandra notou a falta): **Lente intraocular nacional (monofocal)**, código `NACIONAL-MONO`, fabricante
  "Nacional", venda **R$ 700**. Entra como lente SIMPLES (não premium): `orientacao_lentes` e o "Trocar a lente por premium" do
  Repasse excluem Rayner, Hoya e Nacional. Mesma regra das outras na venda ao paciente/repasse (valor − imposto − taxa do cartão
  − custo da lente → 20/80). Custo de compra **R$ 90** (informado pela dona em 02/12).
- Aviso de novidade `novidade_lente_nacional` para a orientação cirúrgica.

## 02/12/2026 — Contas suspeitas aparecem em Contas a pagar (pedido da dona)
- Antes, cobrança com sinal de golpe ficava só "em dúvida" (não aparecia). Agora entra em 💸 Contas a pagar com o quadro
  vermelho "⚠️ Possível golpe: <motivo>" e não pode ir no arquivo do Itaú até o faturamento/admin clicar "✔ É verdadeira".
- Migração 0296 (aplicada como "0295_contas_suspeitas"): `boletos.suspeita`, `conta_email_registrar`/`contas_email_decidir` aceitam "suspeita", nova
  `boleto_confirmar_verdadeira(id)`. Tarefa agendada das contas (trig_018XhweLVas7sAPjGuc1RhXE) atualizada.
- Tokio Marine (seguro empresarial, parcela 10/10, R$ 407,87, venc. 27/11) lançada sem aviso: a dona confirmou que o seguro existe.
  O PDF do boleto fica num site com bloqueio de robôs (Incapsula) — não dá para ler o código daqui; liberado o host
  portal.tokiomarine.com.br no ambiente, mas o site recusa acesso automático.

## 02/12/2026: Escala de folgas — calendário de mesa (aba "Ponto eletrônico")
- (02/12) **Escala em calendário de mesa** (pedido da dona): botão **📅 Calendário | 📋 Tabela** na Minha escala e no Montar e aprovar;
  a escolha fica guardada por pessoa (`escala_preferencias`, migração 0273, RLS: cada um só a própria). Calendário do setor mostra só o que
  muda (quem folga, quem faz 9h–18h, quem trabalha no sábado), com cor por pessoa; opção "mostrar todos com o horário"; clicar no dia abre
  o ajuste. Componente `app/src/components/EscalaCalendario.tsx`. Impressão da tabela corrigida (antes cortava os últimos dias; agora cabe
  no A4 deitado) e Minha escala ganhou botão Imprimir.

## 02/12/2026 — Login a cada abertura do navegador
- Pedido da dona: em computador compartilhado, quem abria o sistema (ou o link de outra pessoa) entrava na conta de quem usou antes. `auth.tsx`: a conta só continua aberta enquanto houver uma janela do sistema aberta (marca na sessionStorage + BroadcastChannel entre abas: F5, atualização automática e abas novas seguem logadas); fechou tudo, pede usuário e senha. Link `?u=` de outra pessoa sai da conta aberta. Senha guardada pelo navegador é do computador (Chrome), não do sistema.
## 02/12/2026 — E-mail: agenda de endereços comum
- Pedido da dona: o Max aparecia nas sugestões dela mas não nas da Soraline. A sugestão (0251) só olhava as caixas que a
  pessoa vê. Migração 0297: `email_contatos()` vira agenda comum (security definer) — quem tem acesso a alguma caixa recebe
  sugestões de todas as caixas de setor/médico/geral, menos a ADM (pessoal da Ana Carolina) e a Triagem. Só nome e endereço.

## 02/12/2026 — Agenda: dois cliques no paciente abrem o CADASTRO
- Pedido da dona: na agenda, em qualquer status (agendado, na espera, atendido…), dois cliques no paciente abrem o
  cadastro para alterar na hora (CPF, carteirinha, nascimento…).
- `FormPaciente` (em `app/src/pages/Pacientes.tsx`) separado de `PacienteEditar`: o mesmo formulário da tela
  Pacientes, agora também numa janela larga por cima da Agenda (`emJanela`), com Salvar/Cancelar no topo.
- Agenda (grade e lista): dois cliques → cadastro. O agendamento abre pelo botão "Abrir agendamento…" da barra
  rápida, pelo botão do quadro de resumo ou pelo link "Abrir o agendamento" dentro da janela do cadastro.
  Barra rápida ganhou "👤 Cadastro". Sem mudança de banco.

## 02/12/2026 — Agenda: ao dar chegada, o cadastro abre sozinho
- Pedido da dona: dar chegada no paciente abre direto a janela do cadastro (para conferir CPF, carteirinha etc.).
  Os dois cliques continuam abrindo o cadastro em qualquer status.
- Vale para todas as formas de dar chegada na Agenda: botão 🛎️ Chegada, "Status… → Na espera" e a janela do
  agendamento (inclusive consulta particular, depois de escolher cartão ou Pix). `DetalheAgendamento.aoAlterar`
  agora recebe os campos gravados. A janela mostra "✓ Chegada registrada: confira o cadastro". A Recepção não mudou.

### 02/12 — Caixa "🛠️ Em correção" (migrações 0292, 0292b, 0293; pedido da dona)
- Caso: paciente Luna lançada nos caixas de 01/12 e 02/12; o de 01/12 não podia ser corrigido com o de 02/12 aberto (1 aberto por setor).
- Devolver para correção e Reabrir (administração) agora levam o caixa para `em_correcao` (pode existir junto com o aberto do dia).
  Em correção: cancelar/ajustar lançamentos, cancelar saídas, lançar pagamento de paciente DAQUELE caixa e "Incluir"; paciente/saída nova
  não. `caixa_concluir_correcao` recalcula esperado e diferença (mantém o contado no fechamento) e volta a `fechado` → conferência e
  aprovação de novo. Saindo de "aprovado", a entrada no Caixa do Administrativo é cancelada e refeita na nova aprovação.
- Venda da Orientação Cirúrgica também corrige caixa em correção (0293). Tela: faixa laranja, botão "✔️ Concluir correção", caixas em
  correção em "Esperando por você" de quem lança. Aviso de novidade. Teste (desfeito) OK.
- Observação: ao cancelar no dia errado um paciente que pagou em DINHEIRO, o caixa daquele dia passa a mostrar "sobrou" (o dinheiro
  contado continua) — é esperado; explicar na observação da correção.
- 02/12 (cont.): tela de entrada lembra o usuário do dono do computador ("Este computador é meu", localStorage `consumed-usuario-deste-computador`) e mostra "Entrando como X" com campo de usuário só leitura (o Chrome preenchia login+senha da Andrea no computador do Luciano). "Não é você? Entrar com outro usuário" para a administração e colegas. Senha errada avisa que o navegador pode ter preenchido a senha de outra pessoa.
- 02/12 (cont.): campos de senha do login e da troca de senha deixaram de ser `type=password` (texto com `-webkit-text-security: disc`, nome aleatório, `autocomplete=off`): o Chrome não oferece salvar nem preenche, cada um digita a senha toda vez (pedido da dona: "todo mundo salva no Chrome"). Navegador sem esse CSS usa o campo de senha comum. Botão 👁️ mostra a senha.

### 02/12 — Caixa: dividir o valor entre médicos (migração 0298; pedido da dona/recepção)
- Caso: paciente com consulta do Dr. Pedro + campo visual da Eveline; o caixa só aceitava um médico por paciente.
- `caixa_atendimentos.divisao` jsonb `[{medico_id, valor, item}]` (nula = tudo para `medico_id`); restrição
  `interno.caixa_divisao_ok`: soma das partes = valor do paciente. O pagamento não muda; só diz para quem vai cada parte.
- Tela: "➗ Dividir o valor entre médicos" no Receber paciente; botão "➗ Dividir" na linha (paciente já lançado, refazer ou tirar
  a divisão); "➕ Incluir" pergunta quem fez o item incluído (se outro médico, vira divisão). Coluna Médico mostra cada parte.
  Aviso de novidade para recepção/conferentes. Teste no banco (desfeito) OK.
- Observação: há duas Evelines ativas em profissionais ("Eveline (Campo Visual)" sem login e "Eveline Isabel Alves dos Santos").

### 02/12 — Luna movida para o caixa de 02/12 + trava do faturamento da agenda (migração 0299)
- Luna (R$ 500, dinheiro) foi faturada pela agenda em 02/12 ~07h33, quando o caixa da recepção de 01/12 ainda estava aberto
  (fechado só às 09h05) — caiu no caixa de 01/12. Por vir da agenda (`conta_id`), a recepção não conseguia cancelar no caixa
  (gatilho `tg_caixa_conta`). A pedido da dona: cancelado no caixa de 01/12 (em correção) e relançado no caixa aberto de 02/12
  (mesma conta, mesmo pagamento), registrado como feito pela Ana Carolina. O dinheiro foi contado no fechamento de 01/12 (R$ 666).
- 0299: `conta_particular_faturar` só fatura no caixa da recepção de HOJE; se o aberto for de outro dia, pede para fechar e abrir o de hoje.
- Eveline: "Eveline (Campo Visual)" é coluna da agenda (agenda_recurso, não aparece no caixa); a do login é enfermagem (tecnóloga), sem nada de recepção.

## 02/12/2026 — Acesso só da clínica (trava)
- Migração 0300 (pedido da dona): `profissionais.acesso_externo` (admin, médicos e sócios marcados), `public.dispositivos` (hash do código do navegador, pendente/aprovado/recusado), `interno.rede_clinica` (IPs da clínica: computador que entra por eles é liberado sozinho), `interno.sessoes_liberadas` (sessão do Supabase liberada) e `interno.trava_acesso` (liga/desliga; nasce DESLIGADA). `interno.email_atual()` devolve vazio para sessão não liberada: todas as regras de acesso param. Funções `dispositivo_validar` (chamada no login), `trava_situacao/trava_ligar/rede_clinica_marcar/rede_clinica_remover/dispositivo_decidir` (admin).
- Telas: painel "🔒 Acesso só da clínica" no topo da Equipe; marcação "Pode acessar de fora da clínica"; tela "Computador não liberado"; aviso no Início da administração com pedidos pendentes. Código do navegador em `app/src/lib/dispositivo.ts`.
- Lacuna conhecida: funções Edge que usam a chave de serviço (WhatsApp, notas) conferem o cargo, não a trava; sem a tela liberada a pessoa não chega a usá-las.

## 02/12/2026 — Nota de convênio igual à do portal (migração 0301, `notas-emitir` v11)
- A dona mandou a NFS-e 1864 (CEDAE Saúde, R$ 5.330, feita à mão no Emissor Nacional antes do sistema) para conferir.
  Tudo batia (04.03.03, ISS 3% não retido, IR 1,5%, PIS/COFINS/CSLL retidos 4,65%, PIS 0,65% + COFINS 3% próprios, 6,15%),
  menos 1 centavo: o portal CORTA o meio centavo (PIS 34,645 → 34,64; retidos 247,845 → 247,84) e o sistema arredondava para cima.
- Agora `nota_criar` (trunc, imposto a imposto: IR 1,5%; PIS 0,65% + COFINS 3% + CSLL 1%; ISS 3%), `notas-emitir` (valor_pis /
  valor_cofins cortados) e a prévia da tela calculam como o portal. Conferido: 5.330 → IR 79,95, retidos 247,84.
- `public.notas_tomadores` (RLS: lê quem emite nota): o sistema lembra cada CNPJ para quem emitiu NFS-e (gatilho em
  notas_fiscais): nome, contato, endereço e se RETÉM. Na tela, ao digitar o CNPJ, vem tudo preenchido e "retém impostos" marcado.
  Já cadastrados: CEDAE Saúde (31.934.805/0001-36, retém, dados da nota 1864) e Notre Dame Intermédica (retém).
- 02/12 (cont.): trava destravada/desligada a pedido da dona (o pedido de desligar não chegava ao servidor: caixinha `confirm()` do navegador; trocada por confirmação na tela). Migração 0305: **trava por horário** (`horario_ligado`, `horarios` por dia da semana; fora do horário quem não tem acesso de fora não entra em lugar nenhum) e **sugestão da internet da clínica** (os computadores passam a ser registrados sempre; `trava_situacao.sugestoes` = IP mais usado pela equipe nos últimos 3 dias).
- 03/12 (corrigido: 'infinity' quebrava o login de todos ao criar senha; agora 2999-12-31, migração 0311): a pedido da dona, login do **Tiago Oliveira da Silva** BLOQUEADO (auth.users.banned_until = infinity + sessões apagadas) até ela decidir, porque tentou entrar às 6h25 de uma internet desconhecida (189.113.128.118). Para desbloquear: `update auth.users set banned_until = null where email = 'tiago.silva@equipe.consumedolhos.com.br'`. Luciano marcado "Pode acessar de fora" (trabalha de casa).
- 03/12: botão "🔒 Bloquear login / 🔓 Desbloquear login" na lista da Equipe (migração 0310: `equipe_bloquear_login`, `equipe_logins_bloqueados`; usa `auth.users.banned_until` e encerra as sessões). Etiqueta "login bloqueado".
- 03/12: **saída automática** (pedido da dona; só para quem não tem acesso de fora): migração 0312 (cron `saida-fim-expediente` a cada 5 min encerra as sessões fora do horário da trava) e `auth.tsx` (1 hora sem uso em nenhuma aba = sai, com aviso na tela de entrada; a cada 5 min confere a trava e mostra "travado fora do horário"; a TV /painel-tv não conta). Causa do caso Tiago: sessão aberta desde 02/12 15h39 num computador que ficou ligado; ninguém digitou a senha dele em 03/12.

### 03/12/2026 — Cada número do WhatsApp apita só para a sua equipe
- Problema relatado pela dona: mensagens do número da Central (agendamento telefônico) faziam apitar o computador de quem
  atende a Orientação Cirúrgica. Os dados estavam certos (cada mensagem no seu setor); o erro era só o aviso geral
  (`useNaoLidas` em `App.tsx`): a Alessandra é `recepcao` + `orientacao_cirurgica`, então recebia também o aviso da Central.
- Correção: o contador/som/título da Central só liga para recepção/admin **sem** a marcação "atende a orientação".
  Quem atende a orientação continua com o aviso só da orientação. Telas e listas já filtravam por setor.

### 03/12/2026 — Conversa interna: mensagem lida continuava "não lida"
- Relato da dona: lia a mensagem e ela continuava contando como não lida (acontecia com todos). Causa: a leitura só era
  marcada ao ABRIR a conversa ou quando o aviso ao vivo chegava; mensagem que aparecia com a conversa já aberta (pela
  conferência a cada 15 s) não marcava. Ex.: conversa da dona com mensagem de 01/12 e última leitura em 27/11.
- **Migração 0313 `interno_marcar_lida`** (aplicada): função que marca a própria leitura com a hora do SERVIDOR e nunca
  volta no tempo (só a própria linha; anônimo não executa; SECURITY INVOKER, respeita o RLS). Testada no banco real numa
  transação desfeita.
- `Interno.tsx`: marca como lida ao abrir, a cada mensagem nova de colega que aparece na tela e ao voltar para a aba —
  só com a tela visível (mensagem que chega com a aba escondida continua contando até a pessoa olhar).
- Obs.: o sistema ainda NÃO tem telefone ligado (só WhatsApp) — dona, 03/12.

## 03/12/2026 — Pendências do Financeiro (repassadas pela aba DÚVIDAS, a pedido da dona) — estado conferido
1. **Arquivo de pagamentos do Itaú:** 1 arquivo já gerado no sistema; ainda NÃO validado no banco — o Luciano não tem a
   "Transmissão de arquivos" e o serviço talvez não esteja contratado (dona escreveu à gerente em 02/12). Falta: validar o 1º
   arquivo (Itaú Empresas → Transmissão de arquivos → Validação) e, depois, fazer o sistema ler o ARQUIVO DE RETORNO (baixa automática do "pago").
2. **Alcon:** 46 títulos em aberto, todos com código (leitura automática do portal do Citi 3x/dia, última 03/12 7h24). Vencidos:
   0248528-01 R$ 528,14 (20/11) e 0767832-01 R$ 761,39 (27/11) — confirmar com o Luciano se foram pagos.
   "Boleto do seguro não legível": não há boleto de seguro em Contas a pagar; a única dúvida registrada é a **conta de luz**
   (e-mail do Dr. Gelson de 29/11, vence dia 10) sem boleto legível — pedir o PDF/código.
3. **Notas pelo portal da prefeitura/governo:** orientar a equipe a emitir SÓ pelo sistema (as do portal não entram no Resumo fiscal).
   Sugestão: aviso de novidade para quem emite nota (Soraline, Luciano) — aguardando o ok da dona.
4. **Nota de serviço "valendo":** emissão em PRODUÇÃO ativa (87 NFS-e autorizadas, 1 cancelada = cancelamento já testado);
   NF-e da lente liberada e série 2 configurada, mas nenhuma NF-e de lente emitida em produção ainda — a 1ª real vai confirmar.
5. **Repasse:** faltam as regras dos próximos médicos e o cadastro dos procedimentos de dois médicos (dona informa quais).

### 03/12 — Pendências do Caixa vindas da aba Dúvidas (conferência)
1. "O caixa da recepção deve deixar de registrar cartão/PIX?" (pendente desde a 0153): nunca respondida formalmente, mas as
   decisões seguintes da dona pressupõem que REGISTRA (conferência com check de cartões/PIX/notas, filtro por forma, extrato do
   PIX, relatório da maquininha). Só o caixa da Orientação Cirúrgica é só dinheiro. A confirmar com a dona.
2. "Consulta Glaucoma"/"Consulta Córnea" com valores trocados (Micrologos): RESOLVIDO em 26/11 (0170) — preço particular dos
   genéricos desativado; no caixa só aparecem os itens por médico (Glaucoma Max 500 / Pedro 600; Córnea Max 500 / Pedro 600). Conferido no banco.
3. Pagamento em mais de uma forma: FEITO em 26/11 (0187) na venda da Orientação e no repasse; no "Receber paciente" do caixa já dá para
   várias formas. Ainda é UMA forma só no faturamento particular pela agenda (🧾 Fatura → `conta_particular_faturar`); a recepção
   contorna dividindo no caixa? Não: o pagamento da agenda não se edita no caixa. Perguntar à dona se precisa lá também.

### 03/12 — Caixa: botão "✏️ Editar" + Consulta não vem marcada (migração 0314; pedido da dona)
- Caso: Manoel lançado como "Consulta + Procedimento (Iridotomia)" (R$ 900, crédito 3x), mas só fez o procedimento. Causa: no
  Receber paciente o tipo "Consulta" vinha marcado. Agora nada vem marcado (cortesia continua com Consulta/Retorno) e sem marcar
  nada não salva.
- `caixa_editar_atendimento(id, descricao, medico, motivo)`: muda SÓ descrição e médico (valor/pagamento não), caixa aberto ou em
  correção, quem lança, motivo obrigatório, não vale para Fatura da agenda (conta_id) nem venda (venda_id), paciente dividido acerta
  médico no ➗ Dividir. Histórico em `caixa_edicoes` (só leitura; RLS 'ver'; gravação só pela função). Retorna se há nota fiscal
  emitida (a tela avisa que a nota não muda junto).
- Trava `interno.tg_caixa_atendimento_edicao`: ninguém muda descrição/médico/paciente por fora (só Editar; Incluir só acrescenta
  " + …" com valor maior; Dividir muda médico junto com a divisão; rotinas da agenda/venda pelas flags). Teste (desfeito) OK.
- Tela: marca "✏️ editado" com quem/quando/motivo e como estava antes. Aviso de novidade para recepção/conferentes.
## 03/12/2026 — CRM: conversões do WhatsApp (migração 0315, aba CRM)
- Pedido da dona: saber o que cada conversa virou e quem atendeu, **sem mexer na agenda** (as meninas ainda marcam na
  Micrologos) e sem a atendente digitar nada.
- A IA do assistente (tarefa de hora em hora; instruções vêm do banco, o texto da tarefa NÃO mudou) agora devolve o campo
  `desfecho`: marcou / remarcou / nao_marcou (+ motivo: preço, convênio não atendido, sem horário, vai pensar, parou de
  responder, a clínica não respondeu, não fazemos, outro) / so_duvida / ja_paciente / em_andamento / outro, tipo, data, médico
  e origem citada. `interno.crm_gravar_desfecho` (chamado pelo `whatsapp_extrator_gravar`) guarda em `whatsapp_analises`
  (`desfecho*`, `atendente_id` = última pessoa da equipe que respondeu no trecho).
- Origem: Central sem origem = "Google Ads" (dona, 03/12); "Vim pelo site…" = "Site". `whatsapp_conversas.origem_auto`
  = preenchida pelo sistema/IA (pode ser corrigida pela IA); o código do anúncio, quando existir, deve gravar `origem_auto=false`.
- Conversas analisadas antes de 03/12: resultado **estimado** (`desfecho_estimado`), pelas anotações da IA; as 27 análises
  da Central foram revisadas uma a uma pelos resumos. A Orientação antiga ficou só com o que dava para estimar.
- Relatório `public.crm_conversoes(de, ate)` (só `interno.pode_ver_crm`): uma linha por conversa no período com o melhor
  resultado (marcou > não marcou > só dúvida > remarcou > já paciente > em andamento > outro). Tela: CRM → aba
  **Conversões** (`app/src/components/CrmConversoes.tsx`): hoje/semana/mês/datas, Central/Orientação, por atendente, motivos,
  por origem, conversa por conversa, 🖨️ Imprimir e ⬇️ Planilha.
- Limite: "veio" só aparece quando a marcação existe na agenda do sistema novo. Pendentes: mostrar conversões no "Meu mês";
  botão de resultado ao encerrar na Central (combinar com a aba da telefonia); código do anúncio no WhatsApp.
- Lembrete marcado para segunda 07/12 8h40 (pedido da dona): testar o assistente marcando direto na agenda nova.

## 03/12/2026 — Repasse: imposto da venda de lente VOLTOU a 15% (decisão provisória da dona)
- "Eu sei que não está certo, mas volta para os 15% enquanto a gente discute." `repasse_config.imposto_lente_pct` 28 → **15**
  (dado; a regra de 0243 continua, só o percentual mudou; editável em Repasse → Regras e taxas).
- Ficaram 3 repasses de lente lançados em 02/12 com 28% (nacional, Rayner, Clareon Toric) — aguardando a dona dizer se recalcula.
- Ponto fiscal (aberto): a venda de lente separada paga de fato ~28,7% (ICMS 20% + FECP 2% − crédito da compra, PIS/COFINS,
  IRPJ/CSLL 8%/12%); com 15% no repasse, a diferença sai da parte da clínica.
- (03/12, depois) **Os 3 repasses de lente de 02/12 (nº 37, 38, 39) recalculados com 15%** (dona: "volte tudo para 15%").
  Migrações 0316/0316b: travas "regras" (repasses) e "calculo" (parcelas) desligadas só durante a correção; nenhuma parcela
  tinha sido paga ao médico. Médico: nº 37 331,20 → 404,00; nº 38 1.318,42 → 1.620,02; nº 39 2.620,44 → 3.322,44.
- **Nota da venda de lente volta a ser NOTA DE SERVIÇO** (dona: "eu sei o que estou fazendo"): `liberacao.nfe = false` e a tela
  `EmitirNota` passa a emitir NFS-e quando a NF-e da lente está desligada (antes mostrava "bloqueada"). Para voltar à NF-e:
  `liberacao.nfe = true`. Aviso de novidade para a orientação. ⚠️ Fiscal (registrado): lente vendida separada é mercadoria (ICMS);
  em nota de serviço o risco é de autuação do ICMS da venda — decisão consciente da dona, em discussão com o contador.

### 03/12 — Caixa do Administrativo: "Registrar pagamento" → "Retirada do caixa" (só tela; pedido da dona)
- Botão, título da janela e tipo na lista viram "Retirada"; campo "O que foi feito com o dinheiro" (obrigatório, ex.: segurança,
  água, lanche, suco do centro cirúrgico) e "Para quem / onde (opcional)". No banco o tipo continua `pagamento` (lançamentos antigos valem).

### 03/12 — E-mail: assinatura com logo logo depois da resposta (pedido da dona; função `email` v12)
- Antes, ao responder/encaminhar, a assinatura com o logo ia no fim de tudo, depois do e-mail antigo citado (com ">").
- Agora (versão "verde" aprovada pela dona): texto novo → assinatura com logo → embaixo, "Em …, Fulano escreveu:" e o
  e-mail antigo com uma barrinha cinza à esquerda (sem os ">"). Vale para o texto simples e para o HTML do editor.
- Só mudou a montagem no envio (`separarCitacao`, `textoComAssinatura`, `citacaoHtml`, `montarHtml`); sem migração.

## 03/12/2026 — Procedimento novo: Ciclofotocoagulação (dado, pedido do Dr. Gelson)
- `repasse_procedimentos` "Ciclofotocoagulação" (regra geral, qualquer médico): R$ 7.500; anestesista R$ 350 (Fábio); taxa de sala
  R$ 1.500. No PIX: 7.500 − imposto 15% (1.125) − custos 1.850 = 4.525 → centro cirúrgico 20% 905 → médico 3.620.
- Dr. Gelson: o valor pode ser negociado na hora com o paciente (desconto) — já é possível: na venda da Orientação e no
  lançamento do Repasse o valor vem sugerido e pode ser corrigido; a divisão é feita sobre o valor realmente pago.
- (03/12) Cirurgias do dia: Gelson e Max (sócios, `repasse_sociedade`) já veem todas as cirurgias do dia e as metades de cada um;
  a venda nº 11 (Max) recebeu data de hoje por engano e voltou a ficar sem data (pedido do Dr. Gelson).
- (03/12) **Todo procedimento vale para qualquer médico** (Dr. Gelson: "como são médicos, todo mundo pode fazer"). Os 14
  procedimentos de regra geral que estavam presos a um médico (Gisele: oculoplástica; Gelson: vitrectomias e injeções) passaram a
  "qualquer médico" (profissional_id vazio), com os mesmos valores e custos. Mantidos por médico: Facectomia/Facectomia + TREC do
  Dr. Pedro (mesmo valor da geral), Clínica Vital (Dr. Max, regra direto) e as cobranças de Campo Grande (Dr. Pedro).

## 03/12/2026 — Agenda: lista com abas no estilo Micrologos (pedido da dona)
- A dona e a equipe aprovaram o modelo (lista com abas, como no Micrologos), pedindo **notas maiores**.
- **Visão em lista agora é o padrão** (preferência nova `agenda.visao2`; a grade continua no botão "▦ Grade").
- Uma linha por paciente: Hora · Paciente · Pront. · Tipo (1ª vez / Seguim. / encaixe) · Agenda (só em "Todas") · Convênio · $ ·
  Status · Chegada · Procedimento (com 🩺 cirurgião no Centro Cirúrgico) · **Notas** · Ação · 💬.
- Linha inteira colorida pelo status (verde atendido, amarelo na espera, lilás em atendimento, riscado faltou/cancelou).
- **Notas**: coluna larga (~30%), mesma letra do nome, até 2 linhas (passando o mouse mostra tudo); avisos rápidos
  (Jejum, Dilatar, Prioridade, Entregar laudo…) destacados em amarelo. Caixa de notas do resumo passou de 2 para 4 linhas.
- **Botão de ação na linha**: "🛎️ Chegada" (agendado/confirmado; particular pergunta a forma de pagamento como antes) e
  "📋 Procedim." (na espera/em atendimento, só quem fatura).
- **Abas embaixo** com o nome de cada agenda e o nº de pacientes do dia; por padrão só agendas com paciente ou horário no dia
  (caixinha "só agendas do dia"); aba "Todas as agendas" na ponta. A lista (e a grade) ocupam o resto da tela, então a parte de
  cima (calendário, resumo, botões) e as abas ficam visíveis; só os pacientes rolam.
- Não testado com login (sem acesso de teste); build ok.

## 03/12/2026 — ✏️ Ajustar valores no dia da cirurgia (migração 0317, pedido do Dr. Gelson e da dona)
- Desconto grande/caridade: valor cobrado, sala e anestesista (e auxiliar/instrumentação) são decididos no dia. Em **Cirurgias do dia**,
  botão "✏️ Ajustar valores" (quem vê valores: faturamento, administração, sócios) em cada cirurgia com repasse lançado.
- `public.repasse_ajustar(repasse, valor, custos[], motivo, caridade)`: refaz imposto (mesmo %), taxa do cartão (mesmo %), custos,
  20% da clínica, médico e as PARCELAS (mesmas fórmulas do lançamento); a venda da Orientação acompanha o valor (nota/caixa).
  Pagamento "misto": só os custos mudam. Antes do ✔ Realizada: faturamento/admin/sócios; depois: só a administração; com parcela
  já paga ao médico: bloqueado. Motivo obrigatório; histórico em `public.repasse_ajustes` (antes/depois, quem, quando).
- Caridade: se imposto + taxa + custos passam do valor cobrado e a caixinha "Caridade — a clínica cobre a diferença" está marcada,
  médico = 0 e `centro_cirurgico_total` fica NEGATIVO (= quanto a clínica cobriu); `repasses.caridade = true`.
- As travas (`tg_repasse_regras`, `tg_repasse_parcela_calculo`, `tg_repasse_custo_trava`) deixam passar só com `app.repasse_ajuste = on`,
  ligado apenas dentro de `repasse_ajustar`. Testado no banco (desfeito): 5.500 → 3.000 refez tudo; caridade 300 → médico 0, clínica cobre 574,16.
- Aviso de novidade para faturamento e sócios.
- (03/12) **Caridade também no LANÇAMENTO** (migração 0318): a Ciclofotocoagulação vendida por R$ 2.000 não lançava (imposto 300 +
  sala 1.500 + anestesista 350 = 2.150). `repasse_lancar` aceita `caridade: true` (GUC `app.repasse_caridade`) e o gatilho grava
  médico 0, centro cirúrgico negativo (clínica cobre) e `caridade = true`. Tela do Repasse: na prévia, aviso + caixinha
  "Caridade — a clínica cobre a diferença". Testado (desfeito): sem a caixinha recusa; com ela, cc −150, médico 0, parcela 2.000.

## 03/12/2026 — Agenda: ajustes da lista (nome gigante, tamanho da letra, caber na tela)
- **Nome do paciente enorme**: a lista usava a classe `col-nome`, que já existia (impressão de colírios, 26px). Renomeada para `ag-nome`.
- **Tamanho da letra por pessoa**: botões **A− A A+** na faixa de filtros da lista. Muda a letra da linha inteira por igual.
  Guardado no login (tabela `agenda_preferencias`, migração **0320**, RLS: cada um lê/grava só a própria) e no navegador.
- **Caber na tela como no Micrologos**: nome quebra em até 2 linhas em vez de alargar; Convênio/Agenda com largura máxima
  (passando o mouse mostra o nome todo); abas com nome curto ("Gisele" em vez do nome completo; setores ficam inteiros;
  primeiro nome repetido usa dois nomes) e numa linha só; "só agendas do dia" foi para a faixa de filtros.
- Pendente (dona pediu para NÃO fazer ainda): ordenar a lista por nome (A–Z) e busca rápida dentro da própria lista.

## 03/12/2026 — Agenda: sem vazio embaixo do calendário, busca rápida e ordem A–Z na lista
- O quadro do calendário esticava até a altura do resumo (notas) e sobrava um vazio. A barra de botões rápidos passou para
  dentro dessa coluna, logo abaixo do calendário (`.agenda-topo-esq`); a lista de pacientes sobe na tela.
- **Busca rápida na lista**: campo "Filtrar nesta lista" na faixa de filtros (nome sem acento, nº do prontuário ou texto da nota),
  filtra na hora, só no dia/agenda da tela. A busca do alto da página continua para outros dias.
- **Ordem**: clique no título "Paciente" = A–Z; em "Hora" = por horário (padrão). Em A–Z os horários vagos não aparecem.

- (03/12) **"Sala e anestesista serão ajustados no dia da cirurgia"** (migração 0319, Dr. Gelson): no lançamento, quando os custos passam
  do valor, a prévia oferece essa opção (padrão) ou a caridade. Com ela o repasse entra com `ajuste_pendente = true` (médico 0
  provisório); Cirurgias do dia mostra "⚠️ ajustar valores no dia" e o ✔ Realizada fica bloqueado (também no banco,
  `cirurgia_realizada`) até o "✏️ Ajustar valores" (repasse_ajustar tira a pendência). `cirurgias_lista` ganhou `ajuste_pendente`.
  Testado (desfeito): ciclofoto 2.000 → pendente, check bloqueado → ajuste sala 900 + anestesista 200 → clínica 120, médico 480 → check ok.
- (03/12) Venda nº 13 (Jorge Luiz da Silveira Guimarães, Ciclofotocoagulação R$ 2.000 PIX, Dr. Max, cirurgia 10/12) voltou para a
  conferência do Luciano (migração 0321) — tinha sido cancelada junto com o repasse nº 43 ("erro"). Repasse 43 segue cancelado (histórico).

## 03/12/2026 — Central: fotos da equipe com Online/Offline, 💬 e 📞 (opção A, "bolinhas")
- Pedido da dona (comparou com o Micrologos e escolheu a opção A, bolinhas, depois de ver as duas num exemplo).
- Migração 0330 (`equipe_fotos`): `profissionais.foto_caminho`, bucket PRIVADO `equipe-fotos` (2 MB, só imagem; pasta = id do
  profissional), toda a equipe logada vê; cada um troca só a própria (admin troca qualquer uma); RPC `equipe_definir_foto`.
- Na Central, clicar na própria bolinha abre "Minha foto" (a foto é cortada em quadrado e reduzida a 256×256 no navegador).
- Online/Offline de verdade por presença ao vivo (Supabase Realtime, canal `central-presenca`, em `lib/central.tsx`): quem está
  com o sistema aberto em qualquer tela aparece Online; quem não está fica apagado no fim da lista. Se a presença falhar, mostra como antes.
- 💬N = conversas de WhatsApp abertas com a pessoa; 📞 + "Em ligação" (borda vermelha) quando o ramal dela está numa ligação
  (só funciona quando o telefone for ligado, depois da Telecall).
- Filtros: Todos · Livres · Ocupados (em ligação) · Em pausa. Aviso em Novidades (`novidade_foto_equipe`).

## 03/12/2026 — Conversa interna: ✓ enviada / ✓✓ lida
- Pedido da dona: na conversa interna não aparecia que a mensagem foi lida. Agora cada mensagem própria mostra ✓ (enviada)
  e ✓✓ azul quando o colega leu (usa `interno_participantes.lida_em`, atualizado ao vivo; em grupo mostra "2/4" e quem leu no passar do mouse).
- O número que não sumia ao ler foi corrigido mais cedo no mesmo dia pela migração 0313 (`interno_marcar_lida`, hora do servidor);
  quem estava com o sistema aberto desde antes precisa atualizar a página (F5).

## 03/12/2026 — Site e Google Ads: vale o site atual (decisão do Dr. Gelson)
- O Dr. Gelson decidiu: o site oficial é o atual (WordPress na Hostinger), que ele já vem melhorando pela conta pessoal
  do Claude. A ideia de refazer o site do zero (cópia estática em `site/`, serviço Railway `site`, marca "Hospital de
  Olhos da Baixada") e a troca de DNS para ela estão **canceladas** e devem ser esquecidas por todas as abas.
- O trabalho de site/Ads da conta dele vai passar para esta conta (aba "Site e Google Ads"); até lá nada muda no site nem no Ads.
- O serviço Railway `site` continua no ar no endereço provisório, sem uso; desligar/apagar só com ok da dona/Dr. Gelson.
## 03/12/2026 — Robôs do WhatsApp: Raio-X, manual por número, robô sombra e painel de evolução (migrações 0340/0341)
- Nova aba "Robôs do WhatsApp" assumiu o assistente (passagem da aba Orientação Cirúrgica). Dr. Gelson lidera o projeto
  (objetivo: robô quase igual ao humano, com venda; com o tempo substituir a maior parte do atendimento). Plano em 12 passos;
  feitos hoje os passos 1–7, sempre na fase "só aprender" (nada muda no atendimento).
- Números: Central (21) 97873-4616 = **só site/Google Ads** (decisão do Dr. Gelson: manter exclusivo); Orientação Cirúrgica;
  um 3º número antigo (pacientes da casa, estava no Ads até 02/12) vai entrar depois como setor próprio (`casa` já previsto em `bot_manual`).
- **Raio-X** (`docs/sistema/robo-whatsapp/raio-x-2026-12-03.md`): Central no 1º dia de anúncio ≈ 37 conversas, 14% marcaram, ≈24%
  convênio/rede não atendido, ≈22% "vou pensar" após o preço; resposta rápida (mediana 1,6 min). Problema = conversão (preço sem
  valor e sem horário, convênio não atendido encerra a conversa, queixas com dor/trauma tratadas como rotina). Orientação: 5% das
  mensagens sem resposta, inclusive dúvidas de pós-operatório.
- **Pesquisa** com fontes (`pesquisa-conversao.md`) e **manuais v1 rascunho** (`manual-central.md`, `manual-orientacao.md`), também em
  `public.bot_manual` (versões; tela 📘 Manual; gestão salva nova versão e aprova; vale o aprovado, senão o rascunho mais novo).
- **Robô sombra** (`public.bot_sombra`): para cada mensagem de paciente, o robô escreve a resposta SEM ver a da equipe (ação:
  responder/passar_pessoa/urgencia/aguardar; o que faltou de informação ao vivo); depois avalia robô × equipe pela mesma régua
  (notas 0–100, % parecido, vencedor, erros de cada um, "aprendizado"). Gestão marca 👍/👎 em cada caso para calibrar o juiz.
  Tarefa agendada `trig_014SCWMkMtrRmon9w8HKaeXg` (8h37–20h37). 1ª rodada feita à mão pela aba: 8 casos, robô 80 × equipe ~60.
- **Painel** 🤖 Assistente → 📈 Evolução do robô (`app/src/components/RoboEvolucao.tsx`, RPC `robo_evolucao`): semana a semana por
  número (conversas, marcou, convênio não atendido, vai pensar, 1ª resposta, sem resposta, notas), metas para a Fase 2,
  onde o robô erra, o que faltou, onde a equipe perde. Acesso: `interno.pode_ver_crm()` (Ana Carolina e Dr. Gelson).
- Pendências: (1) ligar o conector Supabase na tarefa do robô sombra (claude.ai → tarefas agendadas); (2) áudios do Dr. Gelson
  com o jeito dele de vender → manual v2; (3) ⚠️ a equipe responde "não atendemos urgência" e ofereceu vaga para o dia seguinte
  a trauma no olho — definir regra (encaixe no dia × orientar pronto-socorro); (4) avisar a aba CRM: conversões para o Google Ads
  sem nenhum dado de saúde (LGPD art. 11 §4º); (5) ≈24% dos contatos do anúncio têm convênio/rede não atendido — avisar a aba
  Site e Google Ads; (6) próximos passos 8–12 só com o "ok" da dona e do Dr. Gelson.
- (03/12, depois) Decisões do Dr. Gelson: **regra de urgência** no WhatsApp = 1) encaixar hoje; 2) se não der, recomendar pronto-socorro
  oftalmológico; 3) se não conseguir ir, primeiro horário do dia seguinte. **Jeito de atender:** "não convenço ninguém" — honestidade e
  paciente à vontade para escolher. Os dois entraram no **manual v2** (migração 0342, rascunho) e num aviso de novidade para a recepção/
  Central e a Orientação (`novidade_whatsapp_urgencia`). O robô sombra passou a rodar como PARTE 2 da tarefa do Assistente
  (a tarefa própria não recebeu o conector do Supabase e foi apagada).
- (03/12, depois) **Manuais APROVADOS pelo Dr. Gelson** (migração 0343): Central v3, com preços e exames incluídos de cada consulta conferidos por ele (geral 280 cartão/250 PIX; retina Dr. Gelson 600 com OCT de mácula, mapeamento e ultrassom; glaucoma Dr. Pedro 600 com paquimetria, gonioscopia e OCT de disco; córnea/glaucoma Dr. Max 500, córnea com Pentacam), e Orientação v2. Versões anteriores arquivadas.
- (03/12, depois) Catarata no manual da Central agora segue o **site oficial** (pedido do Dr. Gelson; migração 0344): a partir de R$ 5.500 ou 12x de R$ 458,33, com lente importada, anestesista, exames pré (inclusive sangue e raio-x), avaliação com cardiologista e retornos. ⚠️ O site diz atendimento seg–sex **8h–17h**; a mensagem automática do WhatsApp e o manual dizem **8h–18h** — perguntar ao Dr. Gelson qual vale.

## 03/12/2026 — Origem do paciente: site/anúncio → WhatsApp da Central → CRM (aba "Site e Google Ads")
- Pedido do Dr. Gelson (passo 1 da integração site + WhatsApp + sistema). Migração **0343**: `public.site_cliques` (cada clique
  no WhatsApp da Central no site, com código curto, gclid/gbraid/wbraid, utm_*, `loc`/`interesse`, página; o site só INSERE com a
  chave publicável; leitura só `interno.pode_ver_crm`), `public.ads_campanhas` e `public.ads_locais` (nomes das 3 campanhas e das
  cidades do anúncio), gatilho `site_codigo` em `whatsapp_mensagens` → `interno.site_vincular_codigo()`: mensagem recebida com
  "cód. XXXXXX" liga o clique à conversa e preenche `origem` (Google Ads/Site), `campanha`, `cidade`, `origem_auto=false`
  (a IA não passa por cima; não sobrescreve origem marcada por pessoa). Testado com conversa fictícia (desfeita).
- Site: script `site/js/origem.js` + snippet `snippets/origem-paciente.php` no repositório `mourabrasil-ops/consumed-blog`
  (o snippet busca o script no GitHub a cada 15 min). Falta instalar o snippet uma vez pelo Chrome (WordPress → Code Snippets)
  e salvar o sufixo de URL no Google Ads (`utm_campaign={campaignid}`, `loc={loc_physical_ms}` …) para vir campanha e cidade.
- Próximos: 2) devolver ao Google Ads quem marcou/veio (conversões offline pelo gclid); 3) custo por paciente no CRM;
  4) pedido de avaliação no Google; 5) marcação pelo site.
- (03/12, depois) **Horário seg–sex = 8h–17h** (Dr. Gelson; sábado 8h–12h), igual ao site. Corrigidos (migração 0345): resposta automática fora do horário da Central (estava 8h–18h, alterada às 8h33 de 03/12), horário padrão do assistente e manual do robô. A Orientação já estava 8h–17h.
- (03/12, depois) **Correção:** são dois horários (Dr. Gelson): **consultas seg–sex 8h–17h** e **WhatsApp com gente seg–sex 8h–18h** (sábado 8h–12h nos dois). Migração 0346: resposta automática da Central voltou a 8h–18h; horário padrão de consultas do assistente continua 17h; manual explica os dois. Orientação Cirúrgica segue 8h–17h na resposta automática (perguntar se deve ser 18h).
- (03/12, depois) Dr. Gelson confirmou: Orientação Cirúrgica (Alessandra) atende seg–sex 8h–17h (a resposta automática já estava certa). Horário incluído no manual da Orientação (migração 0347).

## 03/12/2026 — Conversões do sistema para o Google Ads (passo 2, aba "Site e Google Ads")
- Migração **0344** + função Edge **`ads-conversoes`** (sem login; exige `?chave=`, guardada em `interno.ads_conversoes_chave`,
  NUNCA no repositório). Devolve CSV no formato de importação de conversões de clique (`Parameters:TimeZone=America/Sao_Paulo`,
  `Google Click ID,Conversion Name,Conversion Time,...`): uma linha por gclid de `site_cliques` cuja conversa teve desfecho
  `marcou` em `whatsapp_analises` (últimos 85 dias). Nome da conversão: **"Consulta marcada (sistema)"**. Só gclid + hora.
- Falta (pelo Chrome, conta Ads gelsimdt): criar a ação de conversão de importação com esse nome exato (começar como
  SECUNDÁRIA, só observação) e programar o upload diário por HTTPS desse endereço. Quando a agenda sair da Micrologos, somar
  "Compareceu" e "Cirurgia realizada".
- Snippet do site instalado pelo Dr. Gelson (Code Snippets id 12) e sufixo de URL salvo na conta Ads (03/12 ~20h35).
  Cache do LiteSpeed da página inicial ainda sem o script (limpar em LiteSpeed Cache → Purge All).
- (03/12, noite) **Conferência automática com o Dr. Gelson** (pedido dele: não quer lembrar nem entrar na tela): tarefa agendada
  `trig_01C6y3FQ9YLgi4yRLhBfHVgn`, terças e sextas 19h07, que volta para a aba "Robôs do WhatsApp". Em cada uma: (1) "vigia" de
  mudanças da clínica, `public.robo_vigia_mudancas()` (migração 0348; foto de preços particulares, convênios/planos ativos, médicos
  ativos, respostas rápidas e mensagens fora do horário, comparada com a anterior em `interno.robo_vigia_fotos`), para manter o
  manual em dia sozinho; (2) 6 casos do robô sombra para ele dar 👍/👎 respondendo na própria conversa (o Claude grava em
  `bot_sombra.revisao`); (3) boletim curto. Primeira foto tirada em 03/12.
- Achados na tabela de preços particulares (03/12) que ainda não estão no manual — perguntar ao Dr. Gelson: "Consulta Córnea — Dr. Pedro"
  R$ 600; "Consulta Drº Gelson" R$ 350 (×"Consulta Retinologo" R$ 600); "Consulta Drº Renato" R$ 500; "Olho Seco Severo Consulta" R$ 400;
  "Consulta Òtica Júnior" R$ 120.
- (03/12, noite) Dr. Gelson: consulta geral/óculos com ele = **R$ 350** (quase não faz mais; atende principalmente retina, R$ 600); **exceção: avaliação de catarata (paciente que ainda não operou) com ele = R$ 280 cartão / R$ 250 PIX**. Incluídos no manual também Dr. Pedro córnea R$ 600 (tabela) e Dr. Renato na oftalmopediatria (migração 0349). Em aberto: 'Olho Seco Severo Consulta' R$ 400 e 'Consulta Òtica Júnior' R$ 120.
- (03/12, noite) Dr. Gelson: 'Consulta Òtica Júnior' é convênio interno com uma ótica — o robô nunca oferece; 'Olho Seco Severo' também não é oferecida no anúncio (quem atende: perguntar na conferência de sexta). Migração 0350. Pendências da conferência ficam em docs/sistema/robo-whatsapp/pendencias.md (a tarefa lê no início).

## 03/12/2026 (noite) — Google Ads recebendo as conversões do sistema (aba "Site e Google Ads")
- Pelo Chrome do computador da Ana Carolina, com autorização da **Carol (Ana Carolina)**: ação de conversão
  **"Consulta marcada (sistema)"** (ctId 7928787783; categoria Reservar horário; Uma; janela 90 dias; **SECUNDÁRIA**, fora dos
  lances) e conexão **Central de dados → HTTPS → conversoes.csv** ligada a ela, **diária entre 6h e 7h** (São Paulo).
  Mapeamento: Conversion_Time → data/hora; Google_Click_ID → GCLID. Usuário/senha da conexão são só preenchimento
  (o cabeçalho Authorization não chega à função); a proteção é a chave no caminho do endereço.
- CSV ajustado para a Central de dados (0355 linha-modelo temporária, já desligada; 0356 cabeçalho na 1ª linha e fuso -03:00).
- "Reservar horário" virou meta padrão da conta, mas só com essa ação secundária. Decidir em 3–4 semanas (com ~30 marcadas)
  se ela passa a primária (o Google passa a buscar quem marca, não só quem clica) — decisão do Dr. Gelson.
- Snippet do site com `data-no-optimize` (LiteSpeed não atrasa mais o script); caches limpos; conferido sem login.

## 04/12/2026 — CRM → aba "Anúncios": custo por paciente (passo 3, aba "Site e Google Ads")
- Migração **0357**: `public.ads_custos` (gasto/cliques/impressões por dia × campanha × cidade; `loc_id=''` = total da campanha;
  leitura só `pode_ver_crm`), `public.ads_custos_gravar(chave, linhas)` (só service_role) e `public.crm_anuncios(de, ate)`
  (gestão): por campanha e cidade, gasto, contatos vindos do anúncio (`site_cliques`), marcadas (`whatsapp_analises.desfecho`),
  custo por contato e por paciente que marcou. Campanhas novas ganham nome sozinhas (`ads_campanhas`).
- Função Edge **`ads-custos`** (POST, sem login; chave no caminho, a mesma das conversões). Script do Google Ads em
  `ads/custos-para-sistema.js` do repositório consumed-blog (público: SEM a chave; colar ao instalar). Roda 1x/dia, só lê o Ads.
- Tela: CRM → **Anúncios** (`app/src/components/CrmAnuncios.tsx`). Testado com dados fictícios (desfeitos).
- Falta: instalar o script no Google Ads pelo Chrome (computador da Ana Carolina).
- (04/12, madrugada) Script do Ads instalado pela Carol pelo Chrome (scriptId 12833322, diário 7h–8h); 1ª execução gravou 370
  linhas (36 totais + 334 por lugar). Boa parte do gasto vem por BAIRRO (códigos 919xxxx). Migração **0358**: o script v2 manda
  `loc_nome` e o sistema cadastra o lugar em `ads_locais` (sem trocar nomes já cadastrados). Falta atualizar o código no Ads.
- (03/12 ~22h) Pedido do Dr. Gelson: Duque de Caxias e Nilópolis **excluídas** da campanha principal (22611455884; já não eram
  incluídas, mas a opção "estão ou frequentam" fazia a principal gastar ~R$ 4.900/30 dias, 15%, com quem estava lá). Agora só a
  campanha "Caxias e Nilópolis" (R$ 150/dia) atende essas cidades — observar se ela fica limitada pelo orçamento.
- Script do Ads v3 + migração **0360**: cidade = local físico do usuário (antes somava a cidade pesquisada); a cada envio as
  linhas por cidade são trocadas inteiras. Falta colar a v3 no Ads.
- (04/12) Script do Ads **v4** + migração **0361**: cidade pelo "Local do usuário" (`user_location_view`), com plano B automático
  (geographic_view/presença) e linha **"Sem cidade identificada"** (`loc_id='0'`) com o que sobrar, para a soma das cidades bater
  com o total da campanha. Log do script mostra a fonte usada e o % do gasto com cidade. Acentos corrigidos ao cadastrar o lugar.

## 04/12/2026 — Pacientes do anúncio: "📅 Marquei" + conferência da telefonia (aba "Site e Google Ads")
- Pedido do Dr. Gelson, aprovado pela Carol. Enquanto a agenda é a da Micrologos, a telefonia (4º andar) lança no sistema os
  pacientes do WhatsApp da Central (Google Ads) que marcou, só para contar; a recepção (1º andar) NÃO muda nada.
- Migração **0362**: `public.anuncio_marcacoes` (paciente, telefone, convênio, médico, dia/hora, tipo; situação marcado/veio/faltou/
  desmarcou; quem/como conferiu: manual ou micrologos). NÃO entra em `agendamentos`. RLS: recepção/admin lançam e conferem;
  gestão (`pode_ver_crm`) vê. Funções `anuncio_sugestao(conversa)` (aviso amarelo da IA: desfecho marcou/remarcou sem lançamento),
  `anuncio_lista(dia)`, `anuncio_esquecidas()` (14 dias).
- Migração **0363**: o lançamento manual também conta em "Consulta marcada (sistema)" (CSV do Google Ads) e na aba CRM → Anúncios,
  que ganhou **Vieram** e **Custo por paciente que veio**.
- Telas: botão **"📅 Marquei (anúncio)"** + aviso amarelo da IA na conversa da Central (`components/AnuncioMarcacao.tsx`, só setor
  clínica); tela **📣 Pacientes do anúncio** (`/anuncio`, `pages/AnuncioPacientes.tsx`): dia (padrão ontem), Veio/Faltou/Desmarcou,
  lista "A IA viu marcação que ninguém lançou". Testado no banco (desfeito).
- Próximo: preenchimento automático do "Veio/Faltou" pela cópia diária da Micrologos (combinar com a aba "Dados para migração").
  Aviso de novidade para a telefonia só depois que o Dr. Gelson/Carol virem a tela.

## 04/12/2026 — Cirurgia como prioridade (aba "Site e Google Ads")
- Objetivo do Dr. Gelson: converter o máximo de pacientes de cirurgia (catarata primeiro) e errar o mínimo.
- **Manual do robô da Central v4 APROVADO pelo Dr. Gelson** (`bot_manual`, setor clinica; v3 arquivada): seção "3A. Cirurgia é
  prioridade" (catarata passo a passo; não dar preço de outra cirurgia sem avaliação; não mandar para a Orientação antes de marcar
  a avaliação; retomada gentil em ~1 h). **Refrativa fica para depois:** o robô passa para uma pessoa da equipe.
- Resposta rápida **"/catarata"** trocada (aprovada): acolhe, inclui o que o pacote cobre, fala das lentes especiais, pede a
  carteirinha e oferece 2 horários (as atendentes completam). "/refrativa" NÃO mudou (decisão adiada; registro: a clínica tem
  avaliação, exames — inclusive Pentacam — e cirurgiões; o laser é feito em centro parceiro; falta o preço da avaliação).

## 04/12/2026 — Placar de cirurgia, testes e "Retomar hoje" (aba "Site e Google Ads")
- Pedido do Dr. Gelson: as abas Site/Ads e Robôs trocam ideias 2x/semana (seg/qui e ter/sex 10h17) e são julgadas por um placar
  comum. Migração **0364**: `interno.conversas_cirurgia`, `public.placar_calcular` (tela só gestão; direto no banco liberado para as
  tarefas), `public.placar_semanal`, `public.experimentos` (1º teste: /catarata nova + manual v4, avaliar 18/12),
  `public.anuncio_retomar()` (quadro "🔁 Retomar hoje" em /anuncio). Resumo de segunda 7h47 (tarefa nesta aba). Aviso de novidade
  para a telefonia. Mural: `docs/site-ads/mural-ideias.md`.
- (04/12) Manual da Central **v4 aprovado pelo Dr. Gelson** (feito pela aba Site e Google Ads: seção 3A cirurgia é prioridade; refrativa vai para pessoa); cópia atualizada. **Regra do Dr. Gelson:** pedidos entre as abas Robôs e Site/Ads são autorizados automaticamente (CLAUDE.md); revisão mútua 3x por dia útil (10h17, 14h17, 18h17) na fase inicial.
- (04/12) Manual da Central **v5 aprovado** pelo Dr. Gelson (seção 3B; Unimed só Dr. Gelson e Dra. Gisele; migrações 0371/0373). **Convênios recusados** (pedido dele, para negativar no Google Ads): `public.robo_convenios_recusados(de, ate)` (migração 0372) entra nas rodadas de ideias e no boletim da conferência; a conferência também aprende médico × convênio pelas conversas e confirma com ele.
- (04/12) Site (aba Site/Ads): página de consulta com preço do particular, aviso das redes não atendidas e botão "Quero marcar uma consulta para hoje ou amanhã". Manual da Central v5 ganhou como responder (2 vagas: hoje e amanhã; sempre há vaga hoje, Dr. Gelson) — migração 0374.
- (04/12) **Plano de contingência** (aba própria): decisões, pendências e o pedido de check-up diário de tudo de que o
  sistema depende ficam em `docs/sistema/CONTINGENCIA.md`. Nada contratado ainda (dona retoma no fim de semana).

## 04/12/2026 — Nota fiscal com a data do atendimento (competência)
- Pedido do Dr. Gelson: quando a nota é emitida depois (esqueceram no dia; convênio que pede outra data). Migração **0385**:
  `notas_fiscais.data_competencia` + `competencia_motivo`; `nota_criar` aceita a data (nunca futura; motivo obrigatório se não for
  hoje; antes do 1º dia do mês passado só quem altera notas/admin); `nota_substituir` mantém a competência da original;
  `fiscal_resumo` conta cada nota no mês da competência; `nota_competencia_sugerida(origem, id)` sugere a data do caixa/da cirurgia.
- A data de EMISSÃO continua sendo sempre agora (a Receita não aceita outra). `notas-emitir` v12 manda `data_competencia` da nota.
- Tela: "📅 Data do atendimento: hoje" + botão "📅 Mudar data"; aviso de ISS de mês anterior (contador complementa se a guia já
  foi paga); lista e detalhe mostram as duas datas. Aviso de novidade para quem emite nota. NF-e da lente não tem competência.
- Pendente: data padrão por convênio quando o Dr. Gelson mandar as notas dos planos.

## 04/12/2026 — Soraline com acesso de fora (aba "Segurança e acessos")
- Pedido da dona: a **Soraline** (braço direito dela; responsável por todo o faturamento, cadastro de convênios, cirurgias e
  faturamento de injeções) acessa de casa → `profissionais.acesso_externo = true` (fica fora da trava por computador e por horário,
  como o Luciano). Registrado também que o **Luciano é o administrador da clínica, não médico** (CLAUDE.md, "Pessoas-chave").
- Lista de acesso de fora agora: admin Ana, Luciano, Soraline e os médicos Gelson, Gisele, Luiza, Matheus, Max, Pedro Boni, Renato.
- Regra da dona (04/12): liberações do Luciano no sistema só podem ser pedidas/autorizadas pela Ana Carolina ou pelo Dr. Gelson.
- (04/12) Ana Carolina: atendentes acharam que "sem compromisso" parecia consulta grátis. Manual v5 corrigido (valor junto do horário; "se não puder, é só me avisar que eu troco"; regra "nada que pareça gratuito"; janela de 24 h → modelo "retomar conversa" primeiro) — migração 0375; aviso de novidade `novidade_whatsapp_sem_compromisso`; pedido à aba Site/Ads para ajustar a tela Retomar hoje. ⚠️ Modelo `retomar_conversa` da Central continua desligado (whatsapp_modelos.ativo=false): Ana Carolina vai conferir na Meta.
- (04/12) Ana Carolina aprovou para a tela Retomar hoje: botão Tirar da lista, saída automática de quem recusou e marca convênio/particular/não disse com sugestão própria. Ajudas `interno.conversa_recusou` e `interno.conversa_pagamento` (migração 0398); tela pedida à aba Site/Ads. **Regra dela:** sugestões das rodadas de ideias só entram depois do "resumo das rodadas" que ela pede, para o Dr. Gelson decidir.

### 04/12 — E-mail: excluir e Lixeira (pedido da dona; migração 0400)
- Botão **🗑️ Excluir** dentro do e-mail e um 🗑️ pequeno em cada linha da lista (sem pergunta, porque dá para desfazer).
- O excluído vai para a aba **🗑️ Lixeira** da caixa, de onde volta com **♻️ Restaurar**. Depois de 30 dias é apagado de vez
  (tarefa `email-esvaziar-lixeira`, todo dia 04h17). Se chegar e-mail novo na conversa, ela sai da Lixeira sozinha.
- Colunas `email_conversas.excluida_em/excluida_por`, função `email_excluir` (confere o acesso à caixa), contagem ignora a Lixeira.
  Nada muda no Google (o e-mail continua guardado lá).

### 04/12/2026 — WhatsApp: mensagem que a Meta não repassa agora diz o motivo
- Dúvida da dona: chegou "(tipo de mensagem que o sistema ainda não mostra — veja no celular)" na Central, e a clínica não
  tem mais o WhatsApp no celular. Eram mensagens `unsupported` da Meta (5 desde 27/11, nos dois números): coisas que a API
  oficial não entrega (mensagem editada, enquete, visualização única, apagada etc.). O conteúdo não chega a ninguém.
- `whatsapp-webhook` v14: lê `unsupported.type` / `errors[0]` e grava o motivo em português ("O paciente editou uma
  mensagem…", "enviou uma enquete"…) + orientação para pedir que reenvie como mensagem normal; registra no log o tipo
  (sem conteúdo). Testado com avisos simulados. As 5 mensagens antigas ficam com o texto antigo (o motivo não foi guardado).

## 04/12/2026: Ponto e escalas — caixa, agenda dos médicos, turnos e conferência (aba "Ponto eletrônico")
- Menu renomeado para **🕒 Ponto e escalas**. Em "Montar e aprovar", cada setor tem abas de escala:
  **Recepção principal** (monta Luana): Folgas · **Caixa** (1 pessoa/dia, sábado incluso) · **Agenda dos médicos** (1 funcionária por
  médico por dia, rodízio). **Atendimento ao telefone** (monta Isabelle): Folgas · **Turnos** (mín. 2 das 9h às 18h, seg–sex; mesmo grupo
  na semana, sem repetir a semana anterior) · **Conferência do caixa** (1/dia, sábado incluso). Exames: só folgas. Coordenadoras entram
  nos rodízios (dona: "por enquanto"). Aprovação: dona ou Luciano.
- **Migração 0274:** `escalas.tipo` (folgas/caixa/agenda/turnos/conferencia; único por setor+mês+tipo), `escala_setor_tipos`,
  `escala_tarefas` (caixa/conferencia/agenda+medico/turno2), `escala_tarefas_salvar`, `escala_medicos_dia` (médicos com agenda no dia;
  só coordenadoras/gestão). RLS: funcionário vê só as próprias tarefas aprovadas. Testado com usuários simulados.
- As escalas extras usam a escala de **folgas** do mesmo mês para saber quem está presente; avisam se alguém ficou escalado em folga.
  Médicos de cada dia vêm da agenda; dia futuro sem agenda usa quem atendeu naquele dia da semana nas últimas 8 semanas.
- Telefone: a escala de folgas deixou de decidir o turno das 9h (agora é a escala de Turnos). Folgas antigas do telefone (dez/jan já salvas)
  ainda têm horário 9h–18h gravado; ao gerar de novo, saem todas 8h–17h e o turno vem da escala de Turnos.
- Minha escala mostra, no dia: horário (o turno das 9h troca o horário), 💵 Caixa, 🔎 Confere o caixa, 📅 Agenda Dr(a). X.
- Lógica: `app/src/lib/escalaTarefas.ts`; tela: `app/src/pages/EscalaTarefas.tsx`.
### 04/12 — E-mail: ver PDF e fotos sem baixar (pedido da dona)
- Anexo PDF ou foto (👁️ no botão) abre numa janela grande por cima do e-mail, com Imprimir, Baixar, abrir em outra aba
  (↗️, útil no celular) e Fechar (ou Esc). Word, Excel e outros continuam baixando (📎). Só tela (`PreviaAnexo` em
  `app/src/pages/Email.tsx`, `lerAnexo`/`tipoPrevia` em `app/src/lib/email.ts`); sem migração.

### 04/12 — Caixa: rodapé mostra crédito à vista e parcelado separados (só tela; pedido da recepção, aprovado pela dona)
- "💳 Crédito R$ total (à vista R$ X · parcelado R$ Y)", para bater com a maquininha sem calculadora.

### 04/12/2026 — Orientação: ficha do paciente e erro 131026
- A ficha do paciente ao lado da conversa dava "more than one relationship was found for 'agendamentos' and 'profissionais'"
  (desde a coluna `cirurgiao_id` em agendamentos, outra aba). Consulta passou a usar `profissionais!agendamentos_profissional_id_fkey`.
- Erros da Meta que chegam pelo aviso de entrega (em inglês) agora aparecem traduzidos na bolha (131026, 131047, 131049, 131050).
  131026 = número sem WhatsApp, paciente bloqueou ou WhatsApp desatualizado (ex.: 3 tentativas do modelo retomar_orientacao em 04/12).
- (04/12) **Prévia obrigatória da nota + nome pelo CPF** (pedido do Dr. Gelson: erros de nome/CPF). Na tela de emitir, o botão virou
  "👁️ Conferir nota"; só na prévia aparece "✔ Está certo, emitir", liberado depois da caixinha "Conferi o nome e o CPF com o
  documento". Ao digitar o CPF, o sistema busca o nome no cadastro de pacientes (e, se não achar, na última nota daquele CPF);
  preenche se o nome estiver vazio e avisa em amarelo quando o nome é diferente ou o CPF é novo. Grátis (sem Serpro; preço do
  Serpro levantado: ~R$ 0,36–0,56 por consulta, tabela oficial a confirmar na Loja Serpro). Só front-end; aviso de novidade.
- (04/12) **Formas de pagamento "Transferência / TED" e "Depósito bancário"** na venda da Orientação e no repasse (pedido do Dr. Gelson;
  a Alessandra não tinha como lançar). Migração **0386**: aceitas nas vendas, repasses e no "pagou com mais de uma forma"; tratadas
  como o PIX (sem taxa, recebido na data do pagamento).
- (04/12) **Impostos retidos do jeito de cada convênio** (pedido do Dr. Gelson: nota da GEAP dava 4 centavos de diferença). A GEAP
  ARREDONDA os centavos (nota 1909: IR 14,05, PIS 6,09, COFINS 28,10, CSLL 9,37); a CEDAE e o portal CORTAM. Migração **0387**:
  `notas_tomadores.arredondamento` (cortar/arredondar; GEAP 03.658.432/0021-26 cadastrada: retém e arredonda), colunas
  `valor_pis_retido/valor_cofins_retido/valor_csll_retido/impostos_ajustados` em `notas_fiscais`, `nota_criar` calcula pela regra e
  aceita `retencoes` ajustadas ao demonstrativo (até 1 centavo; só quem altera notas/admin). `notas-emitir` v13 manda PIS/COFINS
  retidos gravados. Tela: quadro com IR/PIS/COFINS/CSLL e líquido, botão "✏️ Ajustar ao demonstrativo", regra mostrada ao digitar
  o CNPJ e na prévia ("Líquido da nota" para comparar com o "Líquido NF" do convênio). Lista marca "impostos ajustados".
- (04/12) **Caixa Econômica Federal nas notas** (pedido do Dr. Gelson; nota nº 2124 de 17/11 conferida: R$ 1.336,48 → IR 4,8% 64,15,
  PIS 8,69, COFINS 40,09, CSLL 13,36, ISS retido 40,09, líquido 1.170,10). Migração **0388**: `notas_tomadores.ir_pct` e `retem_iss`;
  `notas_fiscais.iss_retido` e `ir_pct`; Caixa 00.360.305/0185-85 cadastrada (retém, IR 4,8%, ISS retido, arredonda). `nota_criar`
  usa o % do IR do convênio; `notas-emitir` manda ISS "retido pelo tomador" (tipo 2); o 📊 Resumo fiscal tira o ISS retido da guia
  da clínica. A Caixa não tem demonstrativo: conferir pelo líquido na prévia. IR 4,8% = IN RFB 1.234/2012, código 6190 (coerente
  com a presunção de 32% usada hoje).

### 04/12 — E-mail: anexo do rascunho não some mais (pedido da dona; migração 0402)
- Ao anexar, o arquivo vai na hora para a pasta privada `email-rascunhos` (`<profissional>/<rascunho>/<arquivo>`; cada pessoa
  só lê/grava/apaga a própria pasta) e a lista fica em `email_rascunhos.anexos`. Reabrindo o rascunho, os anexos estão lá;
  ao enviar, o sistema pega os arquivos guardados; ao enviar ou descartar, apaga a cópia guardada. Rascunho com anexo mostra 📎.
- (04/12, noite) Dr. Gelson (pela aba Site/Ads): catarata congênita em criança → sempre Dr. Renato (Unimed/Hapvida → particular); resposta para "R$ 5.500 é para os dois olhos?". Manual v5 atualizado (migração 0405). Conferência de sexta enviada (6 casos, pendências A–C).
- (04/12, noite) Dr. Gelson: ceratocone → Dr. Max (R$ 500 com Pentacam), nunca valor de cirurgia de ceratocone pelo WhatsApp (sem aviso individual à atendente, a pedido dele). Migração 0408.
- (04/12, noite) **1ª conferência com o Dr. Gelson:** toda criança → Dr. Renato; olho seco e vias lacrimais → Dra. Gisele (vias lacrimais R$ 400); retinólogo seg–sex menos quinta; injeções só às quintas, na data calculada (não mudar sem a equipe/médico). 5 casos conferidos (2 👍, 3 👎: o juiz chamou de "inventou" algo que estava na conversa e puniu demais quando faltava agenda/autorização). Juiz corrigido (`robo_sombra_instrucoes` agora acrescenta a regra; texto antigo em `robo_sombra_instrucoes_v1`). Migração 0410.

## 05/12/2026 — Agenda: horários dos médicos + vagos e bloqueios na lista
- **Horários de atendimento** passados pela dona, de 10 em 10 min (migração **0415**, dados em `horarios_profissional`):
  Luiza seg 08–15h, ter–qui 08–15h30, sex 08–13h30 · Gisele seg–qui 08–15h30, sex 08–14h ·
  Max seg 09–16h30, ter 10–16h30, qua 09–15h40, sex 09–16h30 · Gelson seg–qua 09–16h30, sex 08–14h.
  **Falta o Dr. Pedro** (dona ainda vai passar). Horários podem ser mudados na tela Horários e bloqueios.
- **Lista, aba de um médico:** os horários vagos aparecem sozinhos (como no Micrologos); clique no vago abre o agendamento
  já com médico, dia e hora. Horário **bloqueado** (ex.: almoço) aparece em **vermelho** com o motivo e não deixa agendar.
  Em "Todas as agendas" os vagos continuam pela caixinha "mostrar horários vagos".
- (05/12) Dr. Gelson (via aba Site/Ads): sem vaga hoje → oferecer o próximo dia útil com 2 horários, nunca só "hoje não tem"; nada de "1. SIM 2. NÃO". Manual da Central v5 (migração 0420).
- (05/12) **Treino mais rápido (Dr. Gelson: "quero o modelo mais forte, inclusive quando o robô for substituir"):**
  (3) **Pacientes de mentira** — `bot_simulacao_personas` (34 personagens: catarata, convênio não atendido, criança, urgência,
  ceratocone, sábado, desconto, "é grátis?", pós-operatório, injeção…) e `bot_simulacao` (conversa, nota, erros, "buraco" do manual);
  funções `robo_simulacao_preparar/gravar` (só service_role), cota 30/dia; roda como PARTE 3 da tarefa do Assistente (migração 0425).
  (4) **Modelo mais forte:** tarefa do Assistente (`trig_01LZifj2S2htrZMt1RXH5Hkc`) e `whatsapp_extrator_config.modelo` passaram para
  **Opus 5.5**; robô sombra até 4 rodadas por hora. **Decisão:** o robô que um dia atender também deve usar o modelo mais forte.
  (5) **Conferência diária às 19h07**, um tema por vez, 3 casos + dúvidas + buracos da simulação (`trig_01C6y3FQ9YLgi4yRLhBfHVgn`).
- (05/12) **Olhos do robô (1ª parte):** cada caso do robô sombra traz a **agenda do próprio paciente** (`interno.robo_agenda_paciente`, últimos 60 dias e próximos 120; `robo_sombra_preparar` virou um invólucro do `_v1`), e a régua manda usá-la. Teste: o caso da "tia" de 04/12 mostra a injeção de 10/12. Horários livres por médico ficam para depois da cópia noturna do Micrologos (07/12): `horarios_profissional` ainda tem pouca grade. Migrações 0432/0433. Também: **mapa dos dados** (`docs/sistema/MAPA-DOS-DADOS.md`) e regra "pesquisar antes de afirmar" no CLAUDE.md.
