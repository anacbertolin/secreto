-- 0272 · Escala: licença/afastamento temporário (pedido da dona, 02/12/2026: Priscila de licença, volta depois)
-- A pessoa continua no setor, mas no período da licença aparece como "Licença" e sai do rodízio de sábado e dos turnos.
alter table public.escala_membros
  add column if not exists licenca_inicio date,
  add column if not exists licenca_fim    date,   -- vazio = sem data de volta
  add column if not exists licenca_motivo text,
  add constraint escala_membros_licenca_ok check (licenca_fim is null or licenca_inicio is null or licenca_fim >= licenca_inicio);

alter table public.escala_dias drop constraint if exists escala_dias_tipo_check;
alter table public.escala_dias add constraint escala_dias_tipo_check check (tipo in ('trabalho', 'folga', 'feriado', 'licenca'));

-- Exames: 2 pessoas no sábado (uma folga na quinta, outra na sexta) — pedido da dona, 02/12/2026
update public.escala_setores set min_sabado = 2, atualizado_em = now() where nome = 'Exames (atendentes)';
-- Priscila de licença a partir de 01/12/2026, sem data de volta
update public.escala_membros m set licenca_inicio = '2026-12-01', licenca_motivo = 'Licença'
from public.profissionais p where p.id = m.profissional_id and p.nome = 'Priscila de Azevedo Oliveira';
