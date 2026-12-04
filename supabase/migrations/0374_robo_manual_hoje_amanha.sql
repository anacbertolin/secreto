-- 0374 — Manual da Central v5 (aprovado): botão novo do site "Quero marcar uma consulta para hoje ou amanhã" e
-- "sempre há vaga para hoje" (Dr. Gelson, 04/12/2026, via aba Site e Google Ads).
update public.bot_manual set texto = replace(texto, '## 4. Situações e respostas
',
'## 4. Situações e respostas
- **"Quero marcar uma consulta para hoje ou amanhã"** (mensagem do botão da página de consulta do site, 04/12) → oferecer
  **na hora duas vagas concretas, uma hoje e uma amanhã** (o Dr. Gelson confirmou que sempre há vaga para hoje), junto com a
  pergunta do motivo e o preço (R$ 250 PIX / R$ 280 cartão). A página já avisa que Amil, Bradesco e Hapvida/Intermédica têm
  redes que não atendemos (ex.: Smart 200/500): se for convênio, conferir a rede pela carteirinha.
')
where setor = 'clinica' and versao = 5 and position('para hoje ou amanhã"** (mensagem do botão' in texto) = 0;
