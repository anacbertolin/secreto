-- 0408 — Manual da Central v5 (aprovado): ceratocone → Dr. Max, R$ 500 com Pentacam, nunca valor de cirurgia pelo WhatsApp
-- (Dr. Gelson, 04/12/2026, via aba Site e Google Ads; sem aviso individual à atendente, a pedido dele).
update public.bot_manual set texto = replace(texto, '- **Segunda opinião** (já tem', $a$- **Ceratocone** (aprovado pelo Dr. Gelson, 04/12/2026): o Dr. Max é especialista e a clínica trata muito bem. Resposta-modelo:
  "Temos sim, o Dr. Max é especialista em ceratocone. A consulta é R$ 500, já com o Pentacam. Tenho [segunda às 9h] ou [às 14h].
  Qual fica melhor?" — sempre com duas opções de horário. **NUNCA passar valor de cirurgia/tratamento de ceratocone** (crosslinking,
  anel, transplante) pelo WhatsApp: quem dá o orçamento é o médico depois da consulta.
$a$ || '- **Segunda opinião** (já tem')
where setor = 'clinica' and versao = 5 and position('**Ceratocone**' in texto) = 0;
