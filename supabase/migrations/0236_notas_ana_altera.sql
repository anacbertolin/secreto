-- 0236 — Ana Carolina (administração) também cancela/altera notas fiscais (29/11/2026). Aplicado direto em 29/11 (só dado).
update public.profissionais set altera_notas = true where nome = 'Ana Bertolin' and funcao = 'admin' and ativo;
