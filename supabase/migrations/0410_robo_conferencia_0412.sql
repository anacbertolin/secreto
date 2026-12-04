-- 0410 — Conferência de 04/12 com o Dr. Gelson: criança sempre com o Dr. Renato; olho seco e vias lacrimais com a Dra. Gisele
-- (vias lacrimais R$ 400); retinólogo seg–sex menos quinta; injeções só às quintas, data calculada pelo médico;
-- e o juiz do robô sombra passa a não chamar de "inventou"/"informação errada" o que está na conversa ou o que faltou ver ao vivo.
update public.bot_manual set texto = replace(texto, $a$- **Bebê ou criança com catarata de nascença (congênita)**$a$, $b$- **Criança, qualquer problema de olho** (Dr. Gelson, 04/12/2026): é **sempre com o Dr. Renato** (oftalmopediatra), inclusive
  glaucoma de nascença, reflexo branco na pupila e olho que entortou. Unimed/Hapvida → particular com ele (R$ 500).
- **Bebê ou criança com catarata de nascença (congênita)**$b$) where setor = 'clinica' and versao = 5;
update public.bot_manual set texto = replace(texto, $a$- Oftalmopediatria e estrabismo (Dr. Renato): R$ 500, às quartas (três primeiras do mês).$a$, $b$- Oftalmopediatria e estrabismo (Dr. Renato): R$ 500, às quartas (três primeiras do mês). **Toda criança é com ele.**
- **Olho seco** (consulta "Olho Seco Severo", R$ 400): Dra. Gisele — não oferecer no anúncio.
- **Vias lacrimais** (lacrimejamento, canal entupido): Dra. Gisele, consulta R$ 400 (Dr. Gelson, 04/12/2026).
- **Retinólogo** atende de segunda a sexta, menos quinta. **Injeções** do Dr. Gelson: só às quintas.$b$) where setor = 'clinica' and versao = 5;
update public.bot_manual set texto = replace(texto, $a$- Lembrar o 2º olho e a próxima injeção, conforme o médico indicou.$a$, $b$- Lembrar o 2º olho e a próxima injeção, conforme o médico indicou.
- **Injeções (Dr. Gelson, 04/12/2026):** sempre às **quintas**, na data já agendada: chegar às 8h (dilatação, OCT e PAM antes),
  jejum conforme o lembrete, acompanhante maior de 18 anos, sem maquiagem, não dirigir depois. O **intervalo entre as injeções é
  calculado pelo médico** (protocolo em semanas): se o paciente pedir outra data, explicar com carinho que é importante manter a
  quinta marcada e que qualquer mudança passa pela equipe e pelo Dr. Gelson. Nunca oferecer outro dia da semana.$b$) where setor = 'orientacao' and versao = 2;
-- juiz: mantém o texto da 0340 e acrescenta a regra antes da lista de erros
alter function public.robo_sombra_instrucoes() rename to robo_sombra_instrucoes_v1;
revoke execute on function public.robo_sombra_instrucoes_v1() from public, anon, authenticated;
create or replace function public.robo_sombra_instrucoes()
returns text language sql immutable set search_path = '' as $f$
  select replace(public.robo_sombra_instrucoes_v1(), 'Erros possíveis (use só estes códigos):', $j$ANTES DE MARCAR "inventou" ou "informacao_errada": releia TODO o contexto (inclusive mensagens de dias anteriores). Se a informação está
na conversa, NÃO é invenção. Se o robô errou porque não tinha como ver algo ao vivo (agenda, data já remarcada, situação da guia ou
autorização do convênio), NÃO é "informacao_errada": não use erro grave, desconte pouco e deixe claro no comentário "faltou ver ao vivo
(agenda/autorização)". (Correção pedida pelo Dr. Gelson na conferência de 04/12.)
Erros possíveis (use só estes códigos):$j$)
$f$;
revoke execute on function public.robo_sombra_instrucoes() from public, anon, authenticated;
grant execute on function public.robo_sombra_instrucoes() to service_role;
