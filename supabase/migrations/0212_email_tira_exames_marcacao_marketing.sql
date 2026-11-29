-- 0212 — E-mail: a dona tirou exames@, centraldemarcacao@ e marketing@ (29/11/2026).
-- Caixas desativadas (não apagadas; dá para religar em Cadastros → E-mail da clínica). Nenhum e-mail tinha chegado nelas.
-- Ficam 5 caixas: faturamento@, financeiro@, cirurgia@, contato@, recepcao@ (+ "Geral" da clinica@, só admin).
update public.email_caixas set ativo = false
 where endereco in ('exames@cmdolhos.com.br', 'centraldemarcacao@cmdolhos.com.br', 'marketing@cmdolhos.com.br');
