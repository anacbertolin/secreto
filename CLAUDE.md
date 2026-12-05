# CLAUDE.md — instruções permanentes do projeto "secreto"

## Quem é a dona do projeto e como trabalhar com ela
- **Sempre fale em português (pedido da dona, 15/11/2026):** todas as respostas, mensagens, resumos, descrições de
  PR e textos para a dona em português do Brasil — mesmo que a conversa, o código ou as ferramentas estejam em inglês.
- A dona do projeto **não é técnica**. Explique tudo em português simples, sem jargão.
- **Quem escreve nas sessões (29/11/2026):** a conta é da Ana Carolina (dona, administração do sistema), mas o **Dr. Gelson** (marido dela,
  cirurgião de retina, sócio) também usa — às vezes é um, às vezes o outro, sem avisar. Os dois decidem juntos e devem ter acessos
  muito parecidos no sistema. Quando a mensagem disser "eu" num pedido de permissão/acesso e não der para saber quem é, pergunte.
  A **administração do sistema fica só com a Ana Carolina** (decisão do Dr. Gelson, 29/11); o login do Dr. Gelson é de médico com liberações extras.
- **Pessoas-chave da equipe (dona, 04/12/2026):** **Luciano** (Luciano Campino Pinto) é o **administrador da clínica** — NÃO é
  médico (no sistema a função dele é "faturamento" com liberações extras; a administração do SISTEMA continua só com a Ana Carolina).
  **Liberações do Luciano no sistema: só a Ana Carolina ou o Dr. Gelson podem pedir/autorizar** (dona, 04/12) — nunca a pedido dele mesmo ou de outra pessoa.
  **Soraline** (Soraline Juliana) é o **braço direito da dona** e a **responsável por todo o faturamento**: organização do faturamento,
  cadastro de convênios, tudo de cirurgia e de faturamento de injeções. Os dois moram no mesmo endereço e acessam de casa:
  ambos têm "Pode acessar de fora" (`acesso_externo`), que os livra da trava por computador e por horário.
- **Autorização total (dada em 2026-11-14):** Claude pode criar, configurar, publicar e
  alterar tudo no **Supabase** e no **Railway** sem pedir permissão a cada passo.
  Não precisa perguntar "posso?" para tarefas técnicas normais.
- Ainda assim, **avise antes** de ações que apagam dados ou não têm volta
  (apagar projeto, tabela, banco, volume, serviço com dados) e de qualquer coisa
  que aumente a conta além dos planos já assinados.

## Regra da dona sobre IA (15/11/2026)
- **Nunca chamar o Claude pela API (chave `ANTHROPIC_API_KEY` / console.anthropic.com).** Todo uso do Claude deve sair do
  **plano da conta** (sessões e tarefas agendadas do Claude, como o assistente do WhatsApp). Não criar funções que dependam
  de `ANTHROPIC_API_KEY` e não pedir essa chave à dona.
  - Pendente: o "Resumo do prontuário por IA" (função `prontuario-resumo`, migração 0027, outra sessão) foi feito para a
    API e está desligado; precisa ser refeito no mesmo modelo do assistente (tarefa/sessão do Claude) ou removido.
- Outros serviços de IA pagos à parte só com pedido explícito da dona (ex.: Whisper da OpenAI para transcrever áudios).

## Infraestrutura
- **Supabase** (banco de dados — guarda prontuários e demais dados)
  - Organização: "Hospital de Olhos da Baixada" (`alqrkumhvyexvrmxaugj`) — plano Pro (assinado pela dona)
  - Projeto principal: **secreto** — id `ogflxjolbwrzayjtxvhj`, região **sa-east-1 (São Paulo)**
- **Railway** (hospedagem — onde o sistema e servidores MCP rodam)
  - Workspace: "anacbertolin's Projects" (`4ddac66d-395d-4818-8895-cfd0b50da2c2`) — plano Hobby
  - Projeto: `generous-smile` (`154b859a-9285-4396-8f26-a4dfa59ac13c`), ambiente `production`
  - Conectado ao GitHub (repositório `anacbertolin/secreto`) para deploy automático.
  - Serviços no projeto:
    - `sistema` (`d327757c-981f-4f82-ae0e-7179625a7ea9`) — **o sistema da clínica** (agenda, recepção, prontuário,
      exames). Pasta raiz `/app`. Publica a partir do `main` (desde 14/11/2026, depois do PR #2).
    - `secreto` (`7284d56c-4c07-426b-b479-69ed3a9c45da`) — rascunho antigo ("staged", nunca publicado, sem pasta raiz).
      NÃO usar: o sistema roda no serviço `sistema`. Não aceitar o rascunho (o build falharia).
    - `site` (`825f64cf-f877-4a67-8e0d-c90a487cc6d3`) — cópia antiga do site, **CANCELADA** (03/12, ver seção do site). Não usar.
- **Rede do ambiente de nuvem "secreto"** (sessões Claude): hosts liberados incluem
  `consumedolhos.com.br`, `www.consumedolhos.com.br` e `site-production-8c641078.up.railway.app` (cópia cancelada).
  O host do Supabase (`*.supabase.co`) NÃO está liberado — testar o banco pelas ferramentas MCP.

## Site público da clínica e Google Ads — DECISÃO DO DR. GELSON (03/12/2026)
- **O site oficial é o ATUAL: consumedolhos.com.br (WordPress na Hostinger)**, já melhorado pelo Dr. Gelson
  (home nova, páginas de catarata/glaucoma/consulta para os anúncios, blog, WhatsApp da Central). Todo trabalho de
  site e de Google Ads parte do que JÁ EXISTE no ar e nas campanhas atuais. Quem decide site e Ads é o Dr. Gelson.
- **CANCELADO e esquecido (todas as abas):** a ideia de refazer o site do zero / a cópia estática da pasta `site/`
  (serviço Railway `site`, endereço site-production-8c641078.up.railway.app, marca "Hospital de Olhos da Baixada")
  e a **troca de DNS** para essa cópia. **NUNCA** apontar o domínio para o Railway, nunca rodar `preparar_copia.py`/
  `trocar_marca.py` etc., nem usar a cópia como referência do site. A pasta `site/` e o serviço `site` ficam parados
  até a dona/Dr. Gelson decidirem desligar ou apagar (apagar = avisar antes).
- **Nunca mexer no DNS de consumedolhos.com.br** (nem registros de e-mail) sem o "ok" da dona e combinar com a aba "E-mail da clínica".
- **Aba responsável:** "Site e Google Ads" (aberta em 03/12). O Dr. Gelson está trazendo para esta conta o trabalho que fazia
  na conta pessoal dele (Hostinger/WordPress pelo Chrome do Mac, repositório GitHub `mourabrasil-ops/consumed-blog`
  para alterações do site e blog, tarefas programadas). Até a passagem terminar, nada muda no site nem no Ads sem pedido dele.
- Mensagens antigas do formulário da cópia continuam em `public.site_mensagens` (Supabase).
- **Guia de trabalho (regras, acessos, receitas, tarefas programadas): `docs/site-ads/LEIAME.md`** — leia antes de mexer em site, Ads ou Perfil da Empresa.

## Próximos passos (pendentes)
1. Passagem do site/Ads da conta pessoal do Dr. Gelson para esta conta (aba "Site e Google Ads").
2. Decidir com a dona/Dr. Gelson se o serviço Railway `site` (cópia cancelada) será desligado ou apagado.
3. (Resolvido) O aviso do Supabase sobre `public.abrir_atendimento` (SECURITY DEFINER) é intencional:
   a função confere se quem chama é médico ou enfermagem (ver `docs/sistema/HISTORICO.md`).

## Plano de contingência e check-up diário
- Estado e decisões em **`docs/sistema/CONTINGENCIA.md`**. Ao falar com a dona sobre contingência, backup ou
  estabilidade, **lembre-a do que está pendente lá** (pedido dela, 04/12/2026).

## Pesquisar antes de afirmar (regra do Dr. Gelson, 05/12/2026 — vale para TODAS as abas)
- Antes de dizer que algo **não existe, não está no sistema ou não dá para fazer**, pesquise no banco (`execute_sql`) e no código.
- Comece pelo **mapa dos dados: `docs/sistema/MAPA-DOS-DADOS.md`** (o que existe e onde; ex.: a agenda tem as injeções e os
  procedimentos marcados pela Orientação; consultas da Central chegam do Micrologos pela cópia noturna a partir de 07/12).
  Ao descobrir algo novo que falta no mapa, acrescente.

## Regras de qualidade para todas as abas (Dr. Gelson, 05/12/2026)
- **Conferir antes de dizer "pronto":** testar de verdade (abrir a tela, rodar a consulta) e dizer o que foi conferido.
- **Lições aprendidas:** leia `docs/sistema/LICOES-APRENDIDAS.md` antes de trabalhar. Quando errar e o Dr. Gelson ou a
  Ana Carolina corrigirem, anote ali uma linha (data, aba, o que errou, como evitar).
- **Quem faz o quê:** `docs/sistema/ABAS.md`. Se o assunto for de outra aba, pergunte para ela em vez de chutar.
- **Na dúvida, perguntar:** se a pesquisa no sistema não resolver, pergunte ao Dr. Gelson ou à Ana Carolina numa frase curta.
- **CLAUDE.md curto:** aqui só regras importantes; detalhes em documentos à parte.

## Como as mudanças entram (decisão da dona, 14/11/2026)
- O **`main` é a versão oficial**. Cada sessão trabalha no seu ramo `claude/*` e manda o trabalho por **PR para o `main`**.
- **Autorização permanente da dona (14/11/2026): Claude abre o PR, faz o merge e o deploy sozinho, sem pedir.**
  Fluxo de toda mudança: commit no ramo `claude/*` da sessão → PR para o `main` → merge (método "merge")
  → Railway publica sozinho a partir do `main` → conferir que o deploy terminou e o sistema/site responde.
  - Antes do merge, confira: sem conflito com o `main` (se houver, junte o `main` no ramo e resolva),
    verificações automáticas (CI) verdes e o build passando (`npm run build` em `app/` quando mexer no sistema).
  - Mudança de banco: aplique a migração (`apply_migration`) e rode `get_advisors` antes do merge.
  - Depois do merge, avise a dona em linguagem simples o que entrou no ar.
  - A autorização não muda as regras de "avise antes": apagar dados, ações sem volta e aumento de custo continuam
    exigindo aviso à dona antes.
- Nunca empurrar direto no `main` nem reescrever o histórico dele (sempre via PR).
- **Avisos de novidade (autorização do Dr. Gelson, 27/11/2026):** quando uma mudança pedida por ele (ou pela dona) mudar o jeito
  de alguém da equipe trabalhar — principalmente quando nasceu de um erro/dúvida dessa pessoa —, Claude pode, sem pedir,
  colocar um aviso curto para quem precisa saber: nova entrada na lista `NOVIDADES` de `app/src/components/Novidades.tsx`
  (aparece uma vez, some no "Entendi"). Texto simples, com o nome da pessoa e o que fazer; e avisar a dona/Dr. Gelson no resumo.

## Regras para dados de saúde (LGPD)
- Prontuário é dado pessoal sensível. Sempre:
  - Habilitar **RLS** (Row Level Security) em toda tabela do schema `public`, com políticas explícitas.
  - Nunca expor a chave `service_role` no frontend nem em commits; segredos só em variáveis do Railway/Supabase.
  - Rodar `get_advisors` (security e performance) depois de toda mudança de estrutura.
  - Manter dados no Brasil (sa-east-1).
- Mudanças de estrutura do banco: usar migrações (`apply_migration`), nunca SQL solto para DDL.

## Sistema (app web) — `app/`
- **Memória do projeto:** leia `docs/sistema/HISTORICO.md` antes de mexer no sistema (o que foi feito, decisões,
  combinados com a sessão de migração, pendências). Acrescente uma seção ao fim a cada dia de trabalho.
- React + Vite + TypeScript, servido como site estático (`npm run build` → `npm start`) no Railway (serviço `sistema`, pasta raiz `/app`).
- Fala direto com o Supabase usando só a chave **publicável**; quem protege os dados são as regras RLS.
- Login: **usuário + senha** para médicos e funcionários; **e-mail + senha** só para a administração (decisão da dona, 16/11;
  migração 0063: o usuário vira por trás o e-mail interno `<usuario>@equipe.consumedolhos.com.br`, que nunca recebe nada).
  Só e-mails cadastrados e ativos em `profissionais` conseguem criar conta
  (gatilho `somente_equipe` em `auth.users`). Senhas temporárias são criadas pelo admin na tela Equipe
  (função Edge `equipe-acesso`); a pessoa troca no primeiro acesso.
- Identidade visual: Consumed · Clínica de Olhos (logos em `app/public`, dados da clínica em `app/src/lib/marca.ts`).
- Módulos v1: Agenda, Recepção, Pacientes, Consultório/Prontuário (PEP oftalmológico), Exames e laudos, Cadastros,
  **Faturamento** (contas/guias, lotes, glosas, produção; migrações 0009–0010; função de equipe `faturamento`),
  **Relatórios** (funções `rel_*`, migração 0011).
  **Caixa da recepção** (migração 0066; menu 💵; separado do repasse; aberto → fechado → conferido → aprovado; marcações
  "Confere o caixa"/"Aprova o caixa" na tela Equipe; detalhes em `docs/sistema/HISTORICO.md`, 19–23/11).
  **Repasse médico** (cirurgia particular; migração 0060; menu 💰, só faturamento/admin; regras em `docs/sistema/HISTORICO.md`, 16/11). Listas oficiais CID-10/ANVISA em `app/public/dados/` (script `app/scripts/gerar_listas.py`).
- Testes de tela com login: NÃO publicar a função `equipe-acesso` com chave mestra/bootstrap (o sistema de segurança
  bloqueia e está certo). Peça à dona um acesso de teste criado por ela na tela Equipe.
- Arquivos de exames: bucket privado `exames` no Storage (até 50 MB por arquivo).
- Importação do Micrologos (migração 0008): `prontuario_legado` (PEP antigo, só leitura, aparece na linha do tempo),
  `paciente_documentos` + bucket privado `documentos` (SHA-256), `convenio_planos` + `plano_id`,
  e-mail opcional para profissional inativo, auditoria pulada com `set app.migracao = 'on'`.
  Decisão da dona: o paciente mantém o MESMO nº de prontuário do Micrologos (carga com OVERRIDING SYSTEM VALUE + setval).
  A coluna `prontuario_anterior` fica disponível para outros números antigos, se necessário.
- **WhatsApp (API oficial da Meta, 15/11/2026):** migração 0012, funções Edge `whatsapp-webhook` (sem login, protegida
  pela assinatura da Meta) e `whatsapp-enviar`, tela `/whatsapp`. Segredos `WHATSAPP_*` ficam só no Supabase (nunca no
  código nem no chat). Toda a equipe (inclusive faturamento) VÊ as conversas; só recepção e admin respondem (decisão da dona, 15/11). Estado e passos para ligar: `docs/sistema/HISTORICO.md` (15/11).
- **Assistente do WhatsApp (15/11/2026):** migrações 0016–0019. Roda pelo **plano do Claude** (tarefa agendada de hora em hora,
  texto em `docs/sistema/assistente-tarefa-agendada.md`) chamando funções do banco; a função Edge `whatsapp-extrator` ficou parada;
  tela `/whatsapp/assistente`. Lê as conversas com IA (Claude), marca na agenda o que foi combinado, avalia o atendimento
  e monta a base do futuro robô (`bot_conhecimento`). Modelo Sonnet 5.5; horário padrão da clínica é parâmetro na tela.
  Nasce **desligado** (liga na tela). Não usa chave de API (decisão da dona); ela já deu o aval para o envio do texto mascarado. Detalhes: `docs/sistema/HISTORICO.md` (15/11, Assistente).
- **Robôs do WhatsApp (03/12/2026, aba própria; o Dr. Gelson lidera):** robô sombra (`bot_sombra`, migração 0340) escreve em segredo a
  resposta que daria e compara com a da equipe pelo manual do número (`bot_manual`); painel 🤖 Assistente → 📈 Evolução / 📘 Manual
  (só gestão: `interno.pode_ver_crm`). Central (21) 97873-4616 é **só do site/Google Ads**. Documentos em `docs/sistema/robo-whatsapp/`.
- **Abas "Robôs do WhatsApp" e "Site e Google Ads" trabalham juntas (regra do Dr. Gelson, 04/12/2026):** todo pedido de uma
  dessas duas abas para a outra está **autorizado automaticamente** (não precisa perguntar ao Dr. Gelson). Continuam valendo:
  mudar Google Ads, site ou manual do robô só com aprovação do Dr. Gelson, e avisar antes de apagar dados, ações sem volta ou
  aumento de custo. Nesta fase inicial elas se revisam 3x por dia útil (tarefas `trig_019yw8557bH9kiLFSHMhYpEX` e `trig_01M69UAoHHNJsRH8AhT73RMS`).
- **E-mail da clínica (25–26/11/2026):** Google Workspace Business Starter no domínio **`cmdolhos.com.br`** (só e-mail; DNS no
  Registro.br, sem Hostinger). Contas pagas `diretoria@` (dona) e `clinica@`; o resto são apelidos grátis (5 setores: faturamento, financeiro, cirurgia, contato, recepcao; os médicos ficaram
  sem e-mail por enquanto, 29/11; quem acessa cada caixa no HISTORICO). Cada setor/médico vê só a sua caixa; admin vê todas. NÃO usar `consumedolhos.com.br` para e-mail.
  Decisões e estado: `docs/sistema/HISTORICO.md` (25–26/11, E-mail).
  **Decisão da dona (29/11): a clínica passa a depender SÓ do e-mail novo `@cmdolhos.com.br`, tudo pelo sistema.** O Hotmail e
  o Gmail antigos (consumedclinicadeolhos@hotmail.com / @gmail.com) serão esquecidos: só encaminham para o sistema (o Claude
  separa por setor) e o histórico é importado. Nada novo deve depender deles (ex.: a rotina de boletos que lê o Hotmail deve
  passar a ler a caixa Financeiro do sistema).
  **E-mail principal (30/11): `consumedolhos@cmdolhos.com.br`** — apelido da conta clinica@ para divulgar (convênios,
  credenciamento, fornecedores); o que chega nele é separado automaticamente por setor (migração 0253). Caixa pessoal da
  Ana Carolina: `adm@` (só ela vê).
- **Notas fiscais (plano aprovado pelo Dr. Gelson, 28/11/2026):** substituir o Invistto; entrada de notas de fornecedor
  automática no estoque e emissão automática de NFS-e (consulta/exame no caixa, cirurgia no "✔ Realizada", convênio mensal)
  e NF-e de lente. **Focus NFe aprovado pelo Dr. Gelson (28/11)**; notas de entrada chegam sozinhas (função `focus-nfe`, migração 0197) assim que o token for colado. Emitir: cada setor na sua tela; **alterar/cancelar nota: só Ana Carolina, Soraline, Luciano e Dr. Gelson** (Dr. Gelson, 28–29/11). Plano e pendências: `docs/sistema/notas-fiscais.md`.
- **Claude como "olho fiscal" da clínica (pedido da dona/Dr. Gelson, 29/11/2026):** as áreas Financeiro, Repasse e Notas fiscais
  servem também para Claude acompanhar a situação fiscal. Sempre que mexer nelas (ou perceber algo), Claude deve, por conta própria,
  avisar em português simples: o que está certo, o que pode estar errado, o risco de multa e a saída LEGAL mais segura (sem "rolo").
  Não confiar cegamente no contador (pode errar); conferir a lei/fonte oficial e dizer quando algo precisa de consulta formal à
  Fazenda/Receita (quem protocola é o contador; Claude prepara o texto). Lista viva de pontos de atenção: `docs/sistema/notas-fiscais.md`
  (seção "Pontos de atenção fiscal"). Claude não substitui contador registrado — deixar isso claro quando houver risco.
  **Contador atualizado (29/11):** objetivo = sempre dentro da lei, economizar o máximo. Tarefa agendada semanal
  "Atualização fiscal semanal da clínica" (segundas 7h13, `trig_01AgyS2tUHV2qd5Xo8gRAPSJ`) pesquisa novidades e grava em
  `public.fiscal_novidades` (migração 0239), que aparece em Notas fiscais → "📰 Atualizações fiscais do Claude". O contador
  tem um assistente, o **Júnior** (perguntas por WhatsApp; perguntas de 29/11 em docs/sistema/notas-fiscais.md).
- **Transcrição de áudios (15/11/2026):** Whisper da OpenAI (decisão da dona; áudio processado nos EUA). Migração 0040,
  função Edge `whatsapp-transcrever`, segredo `OPENAI_API_KEY`. Detalhes: `docs/sistema/HISTORICO.md`.
- **Telefone no sistema (15/11/2026):** migrações 0050–0051, ramal SIP no navegador (JsSIP/WebRTC) para qualquer central que
  aceite ramal pelo navegador; teste escolhido pela dona: **Api4Com**, sem portabilidade (Telecall continua). Senha do ramal
  em `interno.telefonia_senhas` (nunca no código nem no chat; a admin digita na tela Cadastros → Telefone). Histórico em
  `ligacoes`. Detalhes e passos para ligar: `docs/sistema/HISTORICO.md` (15/11, Telefone).
- Dados de teste do v1 apagados em 14/11/2026 (com autorização). A função Edge `limpeza-teste` está desativada (responde 410).

## Sistema legado: Micrologos (referência obrigatória)
O sistema atual da clínica, que vamos substituir e de onde vamos importar todos os dados, é o **Micrologos**
(Clinic by Micrologos na web + Clinic Master SP no Windows). Tudo o que se sabe sobre ele está em **`docs/micrologos/`**.
Consulte essa pasta antes de projetar telas, tabelas ou importações:
- `docs/micrologos/README.md`: índice e resumo em 30 segundos
- `docs/micrologos/modulos/`: o que o legado faz (agenda, PEP, laudos, faturamento TISS/SUS, repasse, estoque, financeiro, comunicação, cadastros)
- `docs/micrologos/03-modelo-de-dados.md`: entidades legadas (`ID_*`)
- `docs/micrologos/04-migracao-de-dados.md`: ordem de carga e regras de importação
- `docs/micrologos/05-riscos-e-pendencias.md`: riscos, perguntas em aberto e decisões
- `docs/micrologos/anexos/`: inventários brutos (menus, rotas, endpoints, campos, textos da interface), bons para `grep`
- Marcadores nos documentos: ✅ confirmado · 🔶 inferido · ❓ a confirmar. Ao confirmar algo, atualize o documento.
- O ambiente de nuvem **"secreto"** libera acesso aos sites `*.micrologos.com.br` (o ambiente Default não tem esse acesso).

## Migração dos dados do Micrologos (sessão "Dados para migração")
- **Comece por `migracao/PROXIMOS-PASSOS.md`** (estado atual e o que fazer). Roteiro técnico: `migracao/README.md` · Guia para a dona: `migracao/GUIA-PASSO-A-PASSO.md`.
- Dados crus entram no schema privado `legacy_micrologos` (migração `0100_migracao_staging`); de-para em `legacy_micrologos.mapa_ids`.
- **Nunca** commitar arquivos exportados (dados de pacientes). Ficam fora do repositório e no Storage `migracao-micrologos`.
