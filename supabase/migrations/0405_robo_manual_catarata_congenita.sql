-- 0405 — Manual da Central v5 (aprovado): bebê/criança com catarata congênita → sempre Dr. Renato; Unimed/Hapvida → particular
-- e resposta para "R$ 5.500 é para os dois olhos?" (decisões do Dr. Gelson, 04/12/2026, passadas pela aba Site e Google Ads).
update public.bot_manual set texto = replace(texto, '- **Segunda opinião** (já tem', $a$- **Bebê ou criança com catarata de nascença (congênita)** (decisão do Dr. Gelson, 04/12/2026): marcar **SEMPRE com o Dr. Renato**
  (oftalmopediatra, R$ 500, às quartas). O Dr. Renato **não atende Unimed** (nem Hapvida): nesses casos oferecer a consulta
  **particular** com ele, com acolhimento ("entendemos a preocupação; o Dr. Renato é o nosso especialista em olhos de criança").
  Nunca terminar a conversa só com o preço: oferecer a data mais próxima dele.
$a$ || '- **Segunda opinião** (já tem')
where setor = 'clinica' and versao = 5 and position('catarata de nascença (congênita)' in texto) = 0;
update public.bot_manual set texto = replace(texto, '- **Outra cirurgia na mesma conversa', $a$- **"Os R$ 5.500 são para os dois olhos?" / estranhou o valor** (aprovado pelo Dr. Gelson, 04/12/2026): "É por olho, mas quem diz
  se precisa operar um ou os dois é a avaliação, e muitas vezes se começa por um olho só. Dá para parcelar em 12x sem juros.
  A avaliação é R$ 250 no PIX (R$ 280 no cartão). Tenho [amanhã às 9h] ou [às 14h]. Qual fica melhor?" — sempre com duas
  opções de horário.
$a$ || '- **Outra cirurgia na mesma conversa')
where setor = 'clinica' and versao = 5 and position('são para os dois olhos?' in texto) = 0;
