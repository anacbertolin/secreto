-- 0345 — Horário de atendimento seg–sex é 8h–17h (Dr. Gelson, 03/12/2026): resposta fora do horário da Central,
-- horário padrão do assistente e manual do robô. (Sábado continua 8h–12h.)
update public.whatsapp_ausencia set texto = replace(texto, 'das 8h às 18h', 'das 8h às 17h'),
  horarios = '{"1":["08:00","17:00"],"2":["08:00","17:00"],"3":["08:00","17:00"],"4":["08:00","17:00"],"5":["08:00","17:00"],"6":["08:00","12:00"]}'::jsonb,
  atualizado_em = now()
 where setor = 'clinica';
update public.whatsapp_extrator_config set padrao_fim = '17:00' where id = 1;
update public.bot_manual set texto = replace(texto, 'segunda a sexta 8h–18h', 'segunda a sexta 8h–17h') where setor = 'clinica' and versao = 3;
