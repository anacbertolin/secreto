# Plano de contingência e "check-up" diário do sistema

Memória da aba **Plano de contingência** (aberta em 28/11/2026 a pedido da dona). Leia antes de continuar o assunto.
**Ao retomar a conversa com a dona, lembre-a deste ponto:** o plano foi pausado em 03/12 e ela quer se dedicar a ele
no fim de semana; junto, ela pediu uma **verificação diária de tudo de que o sistema depende** (seção 3).

## 1. Decisões da dona
- Quer o plano completo, com bom custo-benefício para o porte da clínica.
- Aprovou (03/12), mas ainda **não executado**:
  1. **"Máquina do tempo" do Supabase** (Point in Time Recovery, 7 dias, ~US$ 100/mês). Em 04/12 o banco já tem
     2 GB de `shared_buffers` / 160 conexões (tamanho grande), então **não deve precisar** aumentar o compute.
     Ligar à noite. Ao ligar, as cópias diárias do Supabase são substituídas pelo PITR.
  2. **Cópia noturna fora do Supabase** no **Google Cloud São Paulo** (`southamerica-east1`), conta
     `diretoria@cmdolhos.com.br`, projeto `copias-seguranca`, bucket `hob-copias-seguranca`, regras de limpeza por
     prefixo (`diario/` 8 dias, `semanal/` 36 dias, `mensal/` 370 dias). Banco **e** arquivos do Storage
     (o backup do Supabase NÃO inclui os arquivos). Criptografada. Teste de restauração mensal.
     Escolhido Google (e não Amazon) porque o Supabase roda na Amazon: provedores diferentes.
  3. Itens grátis aprovados: PDF da agenda do dia seguinte por e-mail, aviso automático de queda, folha do plano (1 página).
- A dona **não quer clicar**: pediu um texto para o Claude do computador (com a extensão do Chrome) fazer os cliques
  e parar na senha/cartão/aceite de termos. O texto foi entregue no chat em 03/12 (Partes 1 e 2). Falta a Parte 3
  (chave HMAC de uma conta de serviço só com "Storage Object Creator" + "Storage Object Viewer", colada direto numa
  variável do Railway, nunca no chat).
- **Servidor da clínica:** a dona quer desativar (quebra, é caro). Não é necessário para o plano. Cuidado: o Micrologos
  (Clinic Master SP) pode depender dele; não desligar enquanto o Micrologos for oficial sem confirmar.
- Sugerido: cópia mensal num HD externo guardado com a dona (contra ataque/vírus). Não decidido.
- Internet de reserva (chip 4G/5G no roteador): só orientação. Não decidido.
- Banco "gêmeo": descartado por ora (caro e complexo).

## 2. Tamanhos (para estimar custos)
| Data | Banco | Arquivos (Storage) |
|---|---|---|
| 28/11 | 1,5 GB | 3,5 GB (223 arquivos) |
| 04/12 | 1,5 GB | 3,5 GB |

## 3. Check-up diário (pedido da dona em 04/12)
Objetivo: descobrir antes que algo trave (como a falta de memória do Supabase no início e a sobrecarga de 27/11).
Proposta (aguardando o "ok" da dona): tarefa agendada do Claude (plano da conta, sem API), todo dia útil cedo, que
manda à dona um resumo 🟢/🟡/🔴. Uma revisão mensal mais funda cobre planos e custos.

**Diário:** Supabase (saúde, uso de CPU/memória/disco, conexões, erros 5xx no login/API e nas funções Edge,
backup da noite feito, avisos de segurança novos), Railway (sistema e site no ar, deploys com falha, memória),
GitHub (verificações automáticas falhando), endereços respondendo, certificados válidos, assistente/tarefas
agendadas rodando, cópia noturna (quando existir).

**Mensal:** planos e limites × uso (Supabase Pro e compute, Railway Hobby, GitHub, Google Workspace e espaço das
caixas, Google Cloud), vencimentos (domínios no Registro.br, cartões, tokens do WhatsApp/Meta, créditos OpenAI,
Api4Com), crescimento do banco/arquivos e o que conviria pagar mais (ou menos).

### Primeira verificação feita à mão (04/12)
- Railway: `sistema` e `site` no ar, sem falhas em 48 h. Rascunho antigo `secreto` continua "staged" (ignorar, ver CLAUDE.md).
- Supabase: saudável; 33 de 160 conexões; cache 100%; sem alerta crítico. Avisos de segurança são os já conhecidos
  e intencionais (funções que conferem o papel de quem chama; `portal_abrir` e `verificar_documento` são públicas
  de propósito). 45 avisos de desempenho "várias regras na mesma tabela": não urgentes.
