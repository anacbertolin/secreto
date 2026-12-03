-- 0347 — Manual da Orientação: horário da Alessandra (Dr. Gelson, 03/12/2026): seg–sex 8h–17h.
update public.bot_manual set texto = replace(texto, '## 6. Proibido',
'## 6. Horário
A Orientação Cirúrgica (Alessandra) atende de segunda a sexta, das 8h às 17h. Fora disso, a mensagem fica registrada e é
respondida no próximo horário — exceto sinais de alerta, que seguem a regra de urgência acima.

## 7. Proibido')
where setor = 'orientacao' and versao = 2 and position('## 6. Horário' in texto) = 0;
