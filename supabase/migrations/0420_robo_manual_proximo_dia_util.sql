-- 0420 — Manual da Central v5: sem vaga hoje → próximo dia útil com 2 horários (Dr. Gelson, 05/12/2026, via aba Site e Google Ads).
update public.bot_manual set texto = replace(texto, $a$  redes que não atendemos (ex.: Smart 200/500): se for convênio, conferir a rede pela carteirinha.
$a$, $b$  redes que não atendemos (ex.: Smart 200/500): se for convênio, conferir a rede pela carteirinha.
- **Quando não há mais vaga hoje** (sábado depois do fim do atendimento, sexta à tarde, véspera de feriado — Dr. Gelson, 05/12/2026):
  NUNCA responder só "hoje não tem e amanhã não funciona". Oferecer na hora o **próximo dia útil com duas opções concretas**:
  "Hoje já encerramos, mas tenho segunda às 8h ou às 9h. Posso deixar reservado para o senhor?". Depois, nada de "1. SIM 2. NÃO".
$b$)
where setor = 'clinica' and versao = 5 and position('Quando não há mais vaga hoje' in texto) = 0;
