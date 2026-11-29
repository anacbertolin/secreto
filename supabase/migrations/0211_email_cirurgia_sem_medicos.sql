-- 0211 — E-mail: ajustes da dona (29/11/2026)
--  * centrocirurgico@ passa a se chamar cirurgia@ (mesmas pessoas: Alessandra, Andrea, Luciano, Sol, Guilherme).
--  * Médicos ficam SEM e-mail por enquanto: as 7 caixas dr.<nome>@ são desativadas (não apagadas; dá para religar
--    em Cadastros → E-mail da clínica). Nenhum e-mail tinha chegado nelas.
update public.email_caixas
   set endereco = 'cirurgia@cmdolhos.com.br', nome = 'Cirurgia'
 where endereco = 'centrocirurgico@cmdolhos.com.br';

update public.email_caixas set ativo = false where tipo = 'medico';
