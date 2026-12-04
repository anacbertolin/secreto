-- 0375 — Manual da Central v5: tira "sem compromisso" (parecia consulta grátis), valor junto do horário, regra das 24 h
-- (Ana Carolina, 04/12/2026, a partir da dúvida das atendentes).
update public.bot_manual set texto = replace(texto, $a$  Maria, separei a sexta às 9h10 para a avaliação da catarata, sem compromisso. Quer que eu deixe reservado no seu nome?".
  No dia seguinte, no máximo mais uma. Depois disso, respeitar.$a$, $b$  Maria, separei sexta às 9h10 para a sua avaliação da catarata. A consulta é R$ 250 no PIX ou R$ 280 no cartão. Quer que eu
  deixe reservado no seu nome? Se não puder, é só me avisar que eu troco o horário.". No dia seguinte, no máximo mais uma.
  Depois disso, respeitar. **Janela de 24 h (regra da Meta):** passou de 24 h da última mensagem do paciente, primeiro vai o
  modelo aprovado "retomar conversa" (pede para responder); só depois que ele responder, a mensagem com horário e valor.$b$) where setor = 'clinica' and versao = 5;
update public.bot_manual set texto = replace(texto, $a$  um horário separado para você, sem compromisso. Qualquer dúvida, é só chamar." Deixar endereço e horário de atendimento.$a$, $b$  um horário separado para você — a consulta é R$ 250 no PIX ou R$ 280 no cartão. Se não puder vir, é só me avisar que eu troco."
  Deixar endereço e horário de atendimento.$b$) where setor = 'clinica' and versao = 5;
update public.bot_manual set texto = replace(texto, $a$- Pedir dados além do necessário; repetir CPF/telefone do paciente nas mensagens.$a$, $b$- Pedir dados além do necessário; repetir CPF/telefone do paciente nas mensagens.
- **Nada que pareça gratuito** (Ana Carolina, 04/12/2026, a partir da dúvida das atendentes): nunca usar "sem compromisso",
  "sem custo", "grátis" ou parecidos. Sempre dizer o **valor junto com o horário**. Para tirar a pressão, usar "se não puder,
  é só me avisar que eu troco o horário".$b$) where setor = 'clinica' and versao = 5;
