# Site da clínica, Google Ads e Perfil da Empresa — guia de trabalho

Trazido da conta pessoal do Dr. Gelson em 03/12/2026 (documento "Como o Claude cuida do site, do Google Ads e do
Perfil da Empresa da Consumed"). Aba responsável: **"Site e Google Ads"**. Quem decide site e Ads: **Dr. Gelson**.
Sem senhas aqui: senhas e códigos de verificação o Dr. Gelson digita.

**Histórico completo do Google Ads (antes/depois, configuração e números de referência): `docs/site-ads/historico-google-ads.md`.**

## 0. OBJETIVO (Dr. Gelson, 04/12/2026)
**Converter o máximo possível de pacientes de CIRURGIA — catarata em primeiro lugar (é o que mais se pesquisa), depois refrativa e
as outras — e errar o mínimo com eles.** Vale para anúncios, site, atendimento da Central e o robô do WhatsApp (manual da Central
v4, seção 3A). Medir em CRM → Anúncios (custo por paciente que marcou/veio) e em 📣 Pacientes do anúncio.

**Sempre propor coisas novas (Dr. Gelson, 04/12/2026):** entender cada vez melhor as cirurgias e procedimentos da clínica e,
por conta própria, sugerir melhorias e novidades efetivas (não só repetir o que já se faz — pode haver coisa que não está boa),
com o dado ou a fonte que justifica. Troca automática de ideias com a aba dos robôs: `docs/site-ads/mural-ideias.md`.

## 1. Decisão de base (03/12/2026)
- O site oficial é o ATUAL: **consumedolhos.com.br**, WordPress na Hostinger, já melhorado pelo Dr. Gelson.
- A cópia estática antiga (pasta `site/`, Railway `site`) e a troca de DNS estão **canceladas**. Não usar.

## 2. Regras de trabalho (do Dr. Gelson)
- Sempre em português do Brasil, simples e curto.
- Público da clínica é humilde (celular velho, internet ruim): tudo leve, rápido e simples.
- Melhorias do site que não custam dinheiro podem ser feitas direto; mudanças no Google Ads (lances, orçamento,
  palavras, públicos, anúncios) precisam de aprovação dele antes. Leitura de números é livre.
- Nunca digitar senhas nem códigos de verificação; o Dr. Gelson faz isso.
- Só a conta Google `gelsimdt@gmail.com` mexe no Google Ads.
- Todas as campanhas seguem as regras da principal: seg–sex 6h–18h, sáb 6h–12h, sem domingo; 7 cidades da Baixada em
  "Presença"; Pesquisa (+ parceiros). Exceções aprovadas na catarata: Maximizar conversões (sem CPA de R$ 18) e AI Max
  desligado. "Expansão de URL final" desligada nas campanhas com AI Max.
- Uma campanha não pode fazer o papel da outra: "catarata" é negativa na principal e na de Caxias.
- Não usar nomes comerciais de remédios (Eylea, Lucentis, Ozurdex, Botox), nem "grátis", "único", "melhor",
  "raro na Baixada", nem promessa de resultado (CFM 2.336/2023). Não citar blefaroplastia; refrativa é PRK/LASIK,
  sem lente fácica, e não dizer que é feita no centro cirúrgico próprio. Não chamar médicos de "especialista".
- Laser de glaucoma: a clínica faz MLT (alternativa ao SLT, resultados semelhantes), iridotomia e
  ciclofotocoagulação. NUNCA dizer que faz SLT.
- Catarata particular: pacote a partir de R$ 5.500 (lente monofocal importada, anestesista, exames pré-operatórios,
  sangue, raio-x, cardiologista, retornos), 12x sem juros só no cartão; anestesia com colírio + sedação (não "local").
- Convênios aceitos: Unimed, Bradesco, Porto Seguro, Mediservice, Klini, Amil (rede limitada), Saúde Caixa, Blue,
  Hapvida/NotreDame (+ GEAP, Select). Não atende Assim nem SulAmérica.
- Corpo clínico: Gelson (RQE 21212, diretor técnico, retina), Gisele, Max Oliveira Guimarães (catarata, córnea, lentes
  de contato, glaucoma clínico e cirúrgico), Luiza Morone Pereira, Renato Sztern Queiroz, Pedro Boni Gonçalves
  (glaucoma), Matheus de Souza Cerveira Pereira. Diretor técnico: Dr. Gelson Ribeiro Moura Brasil – CRM 52-86360-2 – RQE 21212.
- Horário da clínica: seg–sex 8h–17h, sáb 8h–12h.
- WhatsApp novo (Ads/site): (21) 97873-4616 (Central, API da Meta). Antigo (21) 97294-4307 continua ativo.
  Fixo (21) 2667-0532. Marcação cirúrgica: (21) 96724-7984.
- Depois de mudar o site, limpar o cache da Hostinger (hPanel > Desempenho > CDN > Limpar cache) e conferir a página no ar.

## 3. Como se acessa cada coisa
| Caminho | Para quê | Depende de computador ligado? |
|---|---|---|
| Extensão **Claude in Chrome** no **computador da Ana Carolina** (skill `chrome-browser`) | Google Ads, hPanel, WordPress, Perfil da Empresa, Search Console | Sim (computador dela ligado, Chrome aberto) |
| GitHub **`mourabrasil-ops/consumed-blog`** (repositório do Dr. Gelson; `add_repo` com acesso "push") | Mudanças no site e blog sem Chrome | Não |
| WebFetch / busca na web | Páginas públicas, concorrentes | Não |

- **Decisão do Dr. Gelson (03/12):** o Chrome usado por esta conta é o do **computador da Ana Carolina** (o do dia a dia),
  NÃO o Mac do Dr. Gelson. No Chrome dela precisam estar logados: `consumedclinicadeolhos@gmail.com` (Perfil da Empresa,
  Search Console), `gelsimdt@gmail.com` (Google Ads, ocid 6985451030) e o hPanel da Hostinger. Os números `authuser`
  (0, 1…) dependem da ordem de login naquele Chrome: confira qual conta está ativa antes de agir, não confie no número.
- WordPress: entra pelo hPanel (sem senha): `hpanel.hostinger.com/websites/consumedolhos.com.br/redirect?l=wpAdmin&source=website_dashboard&directory=`.
  Usuário GelsonMoura é Administrador. Com o painel aberto, usar a API interna do WordPress pela sessão logada.
- Cache Hostinger: `hpanel.hostinger.com/websites/consumedolhos.com.br/performance/cdn`.
- Google Ads: `ads.google.com/aw/campaigns?ocid=6985451030&authuser=1`. Se pedir confirmação de identidade, o Dr. Gelson faz.
- A extensão do Chrome fica ligada a UMA conta do Claude por vez.

### Repositório `mourabrasil-ops/consumed-blog`
- `site/alteracoes.json`: mudanças (substituir texto, CSS extra, desfazer). O site aplica a cada 15 min, uma vez só,
  guardando cópia para desfazer. Aplicar na hora: `https://consumedolhos.com.br/wp-json/consumed/v1/alteracoes?sync=1`.
  Status: `https://consumedolhos.com.br/wp-json/consumed/v1/alteracoes`.
- `aprovados/` + `aprovados/index.json`: artigos aprovados; o site publica de hora em hora
  (na hora: `wp-admin/options-general.php?consumed_blog_sync=1`). `rascunhos/`: aguardando aprovação (não publica).
- `site/img/`: fotos preparadas. `ads/robo-google-ads.js` + `ads/comandos.json`: robô do Google Ads (Scripts do Ads;
  não se sabe se está instalado; lista de comandos vazia).

### Dados úteis
- Campanhas: "captação de pacientes - pesquisa" (22611455884, R$ 1.150/dia, CPA R$ 18; grupos Grupo de anúncios 1,
  Convênios, Glaucoma); "captação de pacientes - Caxias e Nilópolis" (24538010081, R$ 150/dia); "Cirurgia de catarata -
  pesquisa" (24589898524, R$ 100/dia, Maximizar conversões, sem AI Max).
- Contagem: Google Tag Manager GTM-TK82LRFH conta clique em link com "api.whatsapp" (conversão "whatsapp"); ligações
  pelo anúncio em "Calls from ads"; toque no telefone dentro do site NÃO é contado (decisão: não mexer).
- Páginas WordPress: Início 1616 · Consulta/destino do Ads 1565 · Catarata 1687 · Glaucoma 1693 · antigas: catarata 1548,
  glaucoma 1600 · médicos no tipo "medico" (Dr. Max 1627).
- Snippets (Code Snippets): 5 Nota do Google automática (lista de páginas sem cabeçalho antigo: 1616, 1565, 1687, 1693) ·
  6 Caixa de alterações via GitHub · 7 Site leve · 8 Formulário de contato leve.
- Botão de WhatsApp flutuante: plugin "WhatsApp" (NinjaTeam), conta "Clique aqui" (ID 850).
- Automações que rodam sozinhas no site/Google (não dependem do Claude): caixa de alterações (15 min), publicação do blog
  (1 h), nota do Google (1x/dia), robô do Ads (se instalado).

## 4. Receitas do dia a dia
**Site**
- Trocar texto/número: entrada `substituir` em `site/alteracoes.json` (`pagina: "todas"` ou o número) + entrada `css`
  vazia com id novo; abrir `?sync=1`, conferir quantas páginas trocou, limpar cache.
- O GitHub NÃO alcança (precisa do Chrome no WordPress): widgets, snippets, plugin do botão flutuante, fichas dos médicos,
  upload de fotos.
- Página nova "leve": modelo Elementor Canvas, HTML próprio copiando cabeçalho/rodapé/convênios da 1565; incluir o número
  na lista de exclusão do snippet 5; WhatsApp com mensagem pronta; ligar a partir da home e da página antiga do assunto.
- Foto: WebP 640/1040/1320 px (qualidade 80), subir em `site/img/`, enviar à Mídia e trocar `src`/`srcset`; sempre leve.

**Google Ads** (aprovação antes, exceto leitura)
- Termos de pesquisa (30 dias): separar lixo (ótica, colírio, outros médicos/clínicas, SUS/grátis, convênios não
  atendidos, neuro-oftalmologia), mostrar a lista e, com ok, negativar. Nunca bloquear "Moura Brasil" de forma que
  atrapalhe buscas pela própria clínica.
- Campanha nova: só Pesquisa (+ parceiros), 7 cidades em "Presença", horário padrão, AI Max desligado (apagar palavras e
  títulos que o Google preenche), copiar negativas da principal, palavra principal como negativa nas outras.
- Título até 30 caracteres, descrição até 90; o Google recusa "glaucoma + cidade" (saúde personalizada).
- Números do dia: Campanhas, período "Hoje". Contatos = WhatsApp do site + ligações pelo anúncio.
- Concorrência: Insights → Informações do leilão (7 e 30 dias) + adstransparency.google.com.

**Perfil da Empresa**: conta 0 → buscar "Consumed Clínica de Olhos" → Editar perfil. Mudanças passam por revisão do
Google (10 min a 7 dias).

## 5. Tarefas programadas desta conta (criadas em 03/12, DESLIGADAS até a troca)
Ficam desligadas até o Dr. Gelson desligar as iguais na conta pessoal dele (para nada rodar em dobro). Nomes iguais
aos da conta antiga, com "(conta clínica)" no fim. Texto completo dentro de cada tarefa.
- Checagem diária do site Consumed — todo dia 7h23 (só leitura).
- Blog Consumed (seg e qui) — 6h38; precisa do GitHub (colaborador) e do conector PubMed nesta conta.
- Revisão bimestral das avaliações do site — dia 5 de jan/mar/mai/jul/set/nov, 10h23 (Chrome).
- Conferir confusão Reclame Aqui na IA do Google — dias 1 e 15, 15h23 (Chrome).
- Lembretes únicos: 07/12 10h13 Search Console · 14/12 9h13 buscas "barata/popular" da catarata · 15/12 9h07 catarata
  particular pela recepção · 28/12 9h00 campanha de cirurgias.
- Fica na conta antiga (vence antes da troca): "Checar telefone no Google Meu Negócio" (04/12, repete até 10/12).

## 6. Passagem — o que falta (estado 03/12)
1. Dr. Gelson convidar o usuário GitHub `anacbertolin` como colaborador de `mourabrasil-ops/consumed-blog` (só esse repositório).
2. Ligar o conector **PubMed** nesta conta do Claude (claude.ai → Configurações → Conectores).
3. No Chrome do computador da Ana Carolina (extensão já nesta conta): fazer login uma vez em gelsimdt@gmail.com,
   consumedclinicadeolhos@gmail.com e hPanel (o Dr. Gelson digita as senhas) e testar (ler Ads, abrir WordPress, limpar cache).
   O Mac continua na conta pessoal dele até as tarefas de lá serem desligadas.
4. Desligar na conta antiga as 9 tarefas (lista no documento original, seção 6) e ligar as daqui.
5. Na segunda/quinta seguinte, conferir que saiu só UM artigo do blog.

## 7. Integração com o sistema (esta conta) — 03/12/2026
- Divisão combinada com o Dr. Gelson: as tarefas de rotina (checagem diária, blog, avaliações, Reclame Aqui, lembretes) ficam na
  conta pessoal dele; ESTA conta cuida da ligação site/anúncios ↔ WhatsApp ↔ sistema. Antes de mudar o site, olhar o histórico do
  GitHub e o status das alterações para ver o que a outra conta fez.
- Origem do paciente: `site/js/origem.js` (repositório consumed-blog) põe "(cód. XXXXXX)" na mensagem do WhatsApp da Central e grava
  o clique em `public.site_cliques`; o gatilho do banco preenche origem/campanha/cidade da conversa (migração 0343).
- O Chrome que esta conta usa é o do computador da Ana Carolina (pelo aplicativo do Claude lá; a aba na nuvem não enxerga o Chrome).

## 8. Pendente (adiado pelo Dr. Gelson em 04/12/2026): pedido de avaliação no Google
- Plano proposto: Fase 1 = botão "⭐ Pedir avaliação" na conversa do WhatsApp (modelo Meta aprovado + link direto de avaliação
  do Perfil da Empresa; anota quem recebeu para não repetir). Fase 2 = automático ~2 h após "atendido", quando a agenda sair da
  Micrologos (hoje o status de atendido no sistema é só a cópia da Micrologos até 24/11). Depois: robô semanal (Chrome) lendo
  estrelas/avaliações para o CRM.
- Decisões em aberto: custo (~R$ 0,35/mensagem de marketing, ~R$ 100/mês), número que envia (sugestão: o da conversa),
  quem pode apertar o botão. O modelo "avaliacao_google" NÃO está cadastrado em `whatsapp_modelos`.
- Regras: pedir para TODOS (Google proíbe filtrar só satisfeitos) e sem brinde/desconto em troca (Google e CFM).

## 9. Pendente: "Veio/Faltou" automático pela Micrologos (resposta da aba "Dados para migração", 04/12/2026)
- Comparecimento da Micrologos fica em `public.agendamentos` (status atendido/faltou/cancelado/agendado/confirmado); só os que
  têm linha em `legacy_micrologos.mapa_ids` (entidade 'agenda') vieram da Micrologos. Telefone: `public.pacientes`, casar com
  `interno.chave_telefone(...)`.
- Plano: casar `anuncio_marcacoes` ↔ esses agendamentos por chave_telefone + mesmo dia/horário (±30 min) + médico; 'atendido'→veio,
  'faltou'→faltou, `conferido_como='micrologos'` (não mexer no que a telefonia já conferiu à mão).
- A CARGA DIÁRIA AINDA NÃO EXISTE (falta o ok da dona sobre "quem manda em quê" e o Marcio mandar a cópia todo dia; última cópia
  25/11). A aba da migração vai avisar o horário e como saber que a carga terminou (ex.: `legacy_micrologos.cargas`).

## 10. Pendentes que estavam no CLAUDE.md (movidos em 05/12/2026)
- Passagem do site/Ads da conta pessoal do Dr. Gelson para esta conta.
- Decidir com a dona/Dr. Gelson se o serviço Railway `site` (cópia cancelada) será desligado ou apagado (apagar = avisar antes).
