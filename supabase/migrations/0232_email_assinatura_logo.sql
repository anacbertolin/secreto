-- 0232 — E-mail: assinatura igual ao cartão da clínica (pedido da dona, 29/11/2026).
-- O e-mail enviado passa a ir também em HTML, com o logo da Consumed (app/public/logo-escuro.png) embutido acima
-- da assinatura (função Edge `email`). Aqui só o texto da assinatura: endereço, telefone, WhatsApp e site.
update public.email_caixas
   set assinatura = nome || E'\nConsumed Clínica de Olhos\nRua Coronel Bernardino de Melo, 1679\nCentro – Nova Iguaçu\n(21) 2667-0532\n(21) 97294-4307 (WhatsApp)\nwww.consumedolhos.com.br'
 where tipo = 'setor';
