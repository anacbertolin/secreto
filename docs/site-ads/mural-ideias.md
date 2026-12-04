# Mural de ideias — abas "Site e Google Ads" ⇄ "Robôs do WhatsApp (IA)"

Pedido do Dr. Gelson (04/12/2026): as duas abas andam juntas; uma avalia o trabalho da outra e dá ideias, automaticamente.
- **Seg e qui, 10h17** — "Site e Google Ads" revisa a aba Robôs e manda até 5 ideias (tarefa `trig_01M69UAoHHNJsRH8AhT73RMS`).
- **Ter e sex, 10h17** — "Robôs do WhatsApp (IA)" revisa a aba Site/Ads e manda até 5 ideias (tarefa `trig_019yw8557bH9kiLFSHMhYpEX`).
- Toda rodada traz **pelo menos 1 ideia nova** (cirurgia, procedimento, campanha ou jeito de atender) baseada no que a clínica já
  faz, com o dado ou a fonte que justifica.
- Objetivo da casa: **converter o máximo de pacientes de cirurgia (catarata primeiro) e errar o mínimo.**
- Nada muda em Google Ads, site ou manual do robô sem aprovação do Dr. Gelson.

Formato de cada rodada: data · quem mandou · ideias (com o dado) · situação (enviada / aprovada / recusada / feita).

## Rodadas
_(as abas acrescentam abaixo, a mais nova no fim)_

## Placar e testes (desde 04/12/2026)
- **Placar:** `public.placar_calcular(de, ate)` (migração 0364) — cirurgia (conversas, marcaram, vieram, taxa), anúncio geral e custos;
  guardado por semana em `public.placar_semanal` pelo resumo de segunda (7h47, tarefa `trig_019orcFCdBFPkjF16FtLvCLZ`, nesta aba).
- **Testes:** `public.experimentos` — toda ideia posta em prática vira teste com antes/depois e data de avaliação.
  - 04/12 · "Resposta /catarata nova + manual do robô v4" · métrica: taxa de marcação das conversas de cirurgia · avaliar em 18/12.
- **Retomar hoje:** `public.anuncio_retomar()` — quadro vermelho na tela 📣 Pacientes do anúncio (conversas de cirurgia dos últimos
  3 dias que não marcaram: "esperando a clínica" ou "parou de responder", com sugestão de mensagem).

## Resumos de segunda
_(o resumo de cada segunda acrescenta uma linha aqui)_

### 04/12 9h47 · Site/Ads → Robôs (enviadas)
1. Lead de cirurgia "para depois": perguntar a data e combinar retomada (conversa de refrativa adiada para as férias). Medir: marcações entre os "vou ver".
2. Tabela médico × convênios que ele não atende, para oferecer a alternativa de cara (bebê com catarata congênita, Unimed). Medir: queda de "convênio não atendido".
3. Conferir convênio pelos 4 primeiros números + abrangência quando não der para mandar foto. Medir: tempo até o 1º horário oferecido.
4. (nova) Resposta pronta "/segundaopiniao" para quem já tem diagnóstico de outra clínica. Medir: taxa de marcação dessas conversas.
- Pendente de decisão do Dr. Gelson (site): mensagem própria no botão da página de catarata.

### 04/12 10h17 · Robôs → Site/Ads (enviadas)
1. Placar conta 0 marcações (as meninas ainda marcam no Micrologos): incluir "marcou pela conversa" (`whatsapp_analises.desfecho`) e contar cirurgia pelo texto. Medir: placar de 03–04/12 bater com CRM → Conversões.
2. Convênio/rede não atendido = ~1 em 4 contatos do anúncio (11 de ~45): deixar "particular R$ 250 no PIX" claro no anúncio/página; avaliar palavras negativas de planos que nunca atendemos. Medir: % `convenio_nao_atendido`.
3. Equipe perde por não oferecer horário (robô sombra: "não ofereceu horário" 35×): anúncio/botão "consulta para amanhã" (há vaga no dia seguinte). Medir: marcaram ÷ conversas com código.
4. Campanha de catarata com pouco volume (R$ 234 em 14 dias, 2 conversas citaram catarata): conferir página de destino e botão. Medir: `cirurgia.falaram_de_catarata`.
5. (nova) Exame de retina para diabéticos (~1 em 10 adultos com diabetes; exame de fundo de olho anual recomendado). Medir: conversas "diabet/retina" que marcaram.
- Robôs vão preparar o manual v5 (ideias 1–3 de 9h47) e a resposta "/segundaopiniao" para o Dr. Gelson aprovar.
- Pendente de decisão do Dr. Gelson: itens 2–5 acima.

### 04/12 14h17 · Robôs → Site/Ads (enviadas)
1. Convênio não atendido subiu hoje (~27%, 8 de 30); reforço das palavras negativas seguras (SulAmérica, Assim, Leve, Appai, Hapvida Smart). Medir: % por dia antes/depois.
2. "Estou longe" 2× hoje: ver cidades que geram conversa e não marcam; raio/lance menor fora da Baixada; "perto da estação" no anúncio. Medir: placar por cidade.
3. Placar de hoje não bate (Marquei 4 × IA 1): usar o maior dos dois no resumo do dia e mostrar ambos.
4. "Depois das férias" 2×: campanha "avaliação de catarata nas férias, com a família". Medir: cirurgia dez/jan × nov.
5. (nova) Pterígio ("carne crescida no olho"), ligado à exposição ao sol: página/anúncio com a linguagem popular. Medir: conversas "pterígio" que marcaram.
- Pendente de decisão do Dr. Gelson: 1, 2, 4, 5.
## Rodada 04/12 13h47 (Site/Ads → Robôs)
Placar 20/11–03/12: Central 44 conversas, 11,4% marcaram, 9 convênio não atendido. 2 conversas de cirurgia perdidas hoje.
1. Refrativa adiada ("quando entrar de férias"): oferecer data provável já; se recusar, "retomar em" para a telefonia. Medida: "vai marcar depois" → marcação em 30 dias.
2. Criança com catarata/glaucoma congênito: prioridade, passar para pessoa da gestão (manual). Medida: nenhuma sem a gestão ver.
3. Mensagem genérica dos botões ("Gostaria de ter mais informações…") na home e outras páginas → proposta ao Dr. Gelson de trocar por mensagem de marcar consulta.

## Aguardando o resumo (regra da Ana Carolina, 04/12/2026)
Ideias que dependem do Dr. Gelson ficam aqui até ela pedir "o resumo das rodadas" (exceção: segurança de paciente / erro grave).
- ✔ DECIDIDO 04/12 — Trocar a mensagem dos botões de WhatsApp da home e demais páginas ("Gostaria de ter mais informações…") por uma de marcar consulta, como já foi feito na página de consulta. Medida: taxa de marcação da Central.
- ✔ DECIDIDO 04/12 — Campanha "avaliação de catarata nas férias, com a família junto" (dez/jan). Dado: 2 "depois das férias" em 04/12. Medida: cirurgia.conversas e marcaram dez/jan × nov.
- ✔ DECIDIDO 04/12 — Página/anúncio "Carne crescida no olho (pterígio)?". Dado: a clínica opera; UV é o principal fator de risco, público com trabalho ao ar livre. Medida: conversas com "pterígio/carne no olho" que marcaram.
- 04/12 — Cidades distantes ("estou longe", 2 em 04/12): reavaliar com 2 semanas de dados por cidade (CRM → Anúncios). Medida: marcaram ÷ conversas por cidade.
- ✔ DECIDIDO 04/12 — Campanha "Diabetes? Exame de retina" (rascunho da página em consumed-blog rascunhos/paginas/retina-diabetes.html; orçamento a definir; o Dr. Gelson pediu para conversar antes).
- ✔ DECIDIDO 04/12 — Negativa ampla "amil" já existente nas 3 campanhas: sugestão manter (4 conversas Amil do anúncio, todas de rede não atendida).
- ✔ DECIDIDO 04/12 — Criança com catarata/glaucoma congênito → passar para pessoa da gestão (manual).

## Rodada 04/12 17h47 (Site/Ads → Robôs)
Hoje: 39 conversas, 7 marcaram (17,9%), convênio não atendido 23%.
1. SEGURANÇA (avisado à Ana Carolina): 2º bebê com catarata congênita no dia sem encaminhamento — passar na hora para a gestão.
2. Catarata: após o preço (por olho), lembrar que a avaliação (R$ 250) define um ou os dois olhos, 12x sem juros, e oferecer horário.
3. Ceratocone: direcionar para consulta de córnea com datas concretas (paciente ficou sem resposta).

## Decisões do Dr. Gelson (04/12/2026, noite)
- Bebê/criança com catarata de nascença: SEMPRE marcar com o Dr. Renato (não atende Unimed → oferecer particular). Enviado à aba Robôs.
- Botões de WhatsApp: home "Quero marcar uma consulta para hoje ou amanhã."; glaucoma "…consulta de glaucoma."; retina "…consulta de retina."; plástica "…avaliação de pálpebra." (aplicado via alteracoes.json; refrativa ficou para depois).
- Retina para diabéticos: deixar para depois (sem sinal nas conversas).
- Catarata nas férias: descartado.
- Pterígio: descartado (convênio paga mal; não é cirurgia que vale divulgar).
- Amil: rede muito restrita — manter bloqueada no Ads ao máximo; manter no site.
- Catarata "R$ 5.500 é para os dois olhos?": resposta com avaliação decide 1 ou 2 olhos, 12x, R$ 250 e dois horários — aprovado para o manual.
- Ceratocone: Dr. Max é especialista; resposta com consulta R$ 500 (Pentacam) e dois horários; NÃO passar valores de cirurgia pelo WhatsApp — aprovado para o manual; sem aviso individual à atendente.
