-- 0350 — Manual da Central (v3, aprovado): consultas que o robô NÃO oferece (Dr. Gelson, 03/12/2026).
update public.bot_manual set texto = replace(texto,
'- Telefone fixo da clínica: (21) 2667-0532.',
'- Telefone fixo da clínica: (21) 2667-0532.
- **NÃO oferecer** a quem chega pelo anúncio: "Consulta Òtica Júnior" (R$ 120, convênio interno com uma ótica; não aparece
  para ninguém) e "Consulta Olho Seco Severo" (R$ 400).')
where setor = 'clinica' and versao = 3 and position('**NÃO oferecer**' in texto) = 0;
