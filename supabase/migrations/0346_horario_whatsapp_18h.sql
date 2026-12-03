-- 0346 — Corrige a 0345 (Dr. Gelson, 03/12/2026): são DOIS horários diferentes.
--   • Consultas/atendimento médico: seg–sex 8h–17h (sábado 8h–12h) — é o que o site mostra.
--   • Atendimento de gente no WhatsApp da Central: seg–sex 8h–18h (sábado 8h–12h).
-- A resposta automática da Central volta a 8h–18h; o horário padrão de consultas do assistente fica 17h; o manual explica os dois.
update public.whatsapp_ausencia set texto = replace(texto, 'das 8h às 17h', 'das 8h às 18h'),
  horarios = '{"1":["08:00","18:00"],"2":["08:00","18:00"],"3":["08:00","18:00"],"4":["08:00","18:00"],"5":["08:00","18:00"],"6":["08:00","12:00"]}'::jsonb,
  atualizado_em = now()
 where setor = 'clinica';
update public.bot_manual set texto = replace(texto,
  '- Atendimento: segunda a sexta 8h–17h; sábado 8h–12h (alguns sábados).',
  '- Consultas (atendimento médico): segunda a sexta 8h–17h; sábado 8h–12h (alguns sábados).
- Atendimento pelo WhatsApp (equipe responde): segunda a sexta 8h–18h; sábado 8h–12h. Fora disso, a mensagem fica registrada
  e é respondida no próximo horário.')
 where setor = 'clinica' and versao = 3;
