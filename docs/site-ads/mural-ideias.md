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
