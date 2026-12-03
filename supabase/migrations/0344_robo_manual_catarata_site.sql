-- 0344 — Manual da Central (v3, aprovado): catarata conforme o site oficial (pedido do Dr. Gelson, 03/12/2026)
-- Fonte: https://consumedolhos.com.br/cirurgia-de-catarata-nova-iguacu/
update public.bot_manual set texto = replace(texto,
'- Catarata (cada olho): pacote R$ 5.500 em até 12x, com exames pré, risco cirúrgico, centro cirúrgico, equipe e lente comum.',
$c$- **Catarata** (conforme o site oficial, consumedolhos.com.br/cirurgia-de-catarata-nova-iguacu): pacote particular **a partir de
  R$ 5.500** (cada olho), ou **12x de R$ 458,33 sem juros** no cartão de crédito. **Incluso:** cirurgia com **lente importada**,
  **anestesista**, exames oftalmológicos pré-operatórios, **exames de sangue e raio-x**, **avaliação com cardiologista** (risco
  cirúrgico) e **consultas de retorno** depois da cirurgia. Lentes especiais (que diminuem o uso de óculos) têm valor diferente;
  o médico explica na avaliação. Anestesia com colírio + sedação; volta para casa no mesmo dia, com acompanhante; opera-se um olho
  de cada vez. Para a avaliação não precisa de encaminhamento. Convênio: confirmar a cobertura do plano com a equipe.
- Telefone fixo da clínica: (21) 2667-0532.$c$)
where setor = 'clinica' and versao = 3;
