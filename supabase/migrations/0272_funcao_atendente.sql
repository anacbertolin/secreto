-- 0272 — Nova função "atendente" (pré-exame), pedido da dona (01/12/2026).
-- Atendentes fazem o pré-exame: veem a agenda e o prontuário SEM alterar nada clínico, agendam/encaixam como toda a equipe
-- e usam a conversa interna (que já vale para qualquer pessoa da equipe). Não falam com pacientes por WhatsApp/telefone.
alter type public.funcao_profissional add value if not exists 'atendente';
