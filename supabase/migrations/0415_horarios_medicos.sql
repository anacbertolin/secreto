-- =====================================================================
-- 0415 — Horários de atendimento dos médicos na agenda (passados pela dona, 05/12/2026). Consultas de 10 em 10 minutos.
-- Com isso a lista/grade mostram os horários vagos de cada médico (clique no vago = agendar) e o calendário mostra a ocupação.
--   Luiza:  seg 08–15h; ter a qui 08–15h30; sex 08–13h30
--   Gisele: seg a qui 08–15h30; sex 08–14h
--   Max:    seg 09–16h30; ter 10–16h30; qua 09–15h40; sex 09–16h30
--   Gelson: seg a qua 09–16h30; sex 08–14h
--   Pedro:  ainda sem horário (dona vai passar)
-- Não duplica: só insere onde o médico ainda não tem horário ativo naquele dia da semana.
-- =====================================================================
insert into public.horarios_profissional (profissional_id, dia_semana, hora_inicio, hora_fim, duracao_min, ativo)
select p.id, d.dia, d.ini::time, d.fim::time, 10, true
from (values
  ('Luiza Morone Pereira', 1, '08:00', '15:00'), ('Luiza Morone Pereira', 2, '08:00', '15:30'),
  ('Luiza Morone Pereira', 3, '08:00', '15:30'), ('Luiza Morone Pereira', 4, '08:00', '15:30'),
  ('Luiza Morone Pereira', 5, '08:00', '13:30'),
  ('Gisele Ribeiro Moura Brasil', 1, '08:00', '15:30'), ('Gisele Ribeiro Moura Brasil', 2, '08:00', '15:30'),
  ('Gisele Ribeiro Moura Brasil', 3, '08:00', '15:30'), ('Gisele Ribeiro Moura Brasil', 4, '08:00', '15:30'),
  ('Gisele Ribeiro Moura Brasil', 5, '08:00', '14:00'),
  ('Max Oliveira Guimarães', 1, '09:00', '16:30'), ('Max Oliveira Guimarães', 2, '10:00', '16:30'),
  ('Max Oliveira Guimarães', 3, '09:00', '15:40'), ('Max Oliveira Guimarães', 5, '09:00', '16:30'),
  ('Gelson Ribeiro Moura Brasil', 1, '09:00', '16:30'), ('Gelson Ribeiro Moura Brasil', 2, '09:00', '16:30'),
  ('Gelson Ribeiro Moura Brasil', 3, '09:00', '16:30'), ('Gelson Ribeiro Moura Brasil', 5, '08:00', '14:00')
) d(nome, dia, ini, fim)
join public.profissionais p on p.nome = d.nome and p.ativo and p.funcao = 'medico'
where not exists (select 1 from public.horarios_profissional h where h.profissional_id = p.id and h.dia_semana = d.dia and h.ativo);
