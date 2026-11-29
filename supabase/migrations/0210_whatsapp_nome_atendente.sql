-- =====================================================================
-- 0210 — WhatsApp: nome da atendente no topo de cada mensagem (como no Talklogos)
-- =====================================================================
-- Pedido da dona (29/11/2026): várias atendentes respondem ao mesmo tempo; o paciente precisa saber quem está falando.
-- Cada mensagem escrita (e legenda de foto/documento) sai com "*Ingrid - Consumed Clínica de Olhos*" na primeira linha,
-- nos dois números (agendamento e orientação). Quem coloca é a função Edge whatsapp-enviar (não dá para esquecer).
--  * profissionais.nome_whatsapp: nome que o paciente vê (a admin define na tela Equipe); vazio = primeiro nome do cadastro.
-- Só uma coluna opcional nova.
-- =====================================================================
alter table public.profissionais add column nome_whatsapp text
  check (nome_whatsapp is null or length(trim(nome_whatsapp)) between 1 and 40);
comment on column public.profissionais.nome_whatsapp is
  'Nome que o paciente vê no WhatsApp ("Ingrid - Consumed Clínica de Olhos"). Vazio = primeiro nome do cadastro.';
