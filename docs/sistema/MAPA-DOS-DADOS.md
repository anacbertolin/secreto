# Mapa dos dados do sistema (o que já existe e onde) — LEIA ANTES DE PLANEJAR

Criado em 05/12/2026 a pedido do Dr. Gelson, depois de a aba "Robôs do WhatsApp" afirmar que o robô "não via a agenda" quando
as injeções já estavam na agenda do sistema. **Regra para todas as abas:** antes de dizer que algo não existe, não está no
sistema ou não dá para fazer, **pesquise no banco (Supabase, `execute_sql`) e no código**. Este mapa é o ponto de partida;
ele pode estar desatualizado — confira contando as linhas e a data do registro mais recente.

Números aproximados de 05/12/2026.

## Pacientes e atendimento
| O quê | Tabela | Volume / atualização | Observação |
|---|---|---|---|
| Pacientes | `pacientes` | ~117 mil | Cadastro do Micrologos (mesmo nº de prontuário) + novos do sistema |
| Agenda (consultas, exames, injeções, cirurgias) | `agendamentos` | ~388 mil, de 2016 a 2027 | Micrologos copiado + marcações feitas no sistema. **Injeções e procedimentos da Orientação são marcados direto no sistema** (agenda "Centro Cirúrgico", ex.: 26 injeções em 10/12). Consultas da Central ainda são marcadas no Micrologos → chegam pela **cópia noturna a partir de 07/12/2026** |
| Agendas por médico/recurso | `profissionais` (inclui recursos: Centro Cirúrgico, Ortóptica, Orientação Cirúrgica…) | | `agendamentos.profissional_id` |
| Grade de horários de cada médico | `horarios_profissional` | ~30 linhas | dia da semana, início/fim, duração (migração 0415) |
| Prontuário antigo | `prontuario_legado` | ~607 mil | só leitura |
| Atendimentos do sistema novo / cirurgias | `atendimentos`, `cirurgias` | quase vazios em 05/12 | |
| Vendas da Orientação (cirurgia particular) | `orientacao_vendas` | dezenas | |
| Exames | `exames_realizados`, `exame_arquivos`, `solicitacoes_exames` | | |

## Dinheiro e convênios
| O quê | Tabela | Observação |
|---|---|---|
| Convênios / planos | `convenios`, `convenio_planos` | ~31 / ~384 |
| Preços (particular = `convenio_id` nulo) | `precos` + `procedimentos` | ~14 mil |
| Faturamento | `contas`, `conta_itens`, `lotes` | ~333 mil / 425 mil (Micrologos) |
| Caixa da recepção | `caixa_atendimentos`, `caixa_pagamentos` | |
| Repasse | `repasse_*` | |
| Notas fiscais | `notas_fiscais`, `notas_recebidas` | |
| Boletos | `boletos` | |

## Comunicação
| O quê | Tabela | Observação |
|---|---|---|
| WhatsApp | `whatsapp_conversas` (setor `clinica` = Central/anúncio, `orientacao`), `whatsapp_mensagens` | `whatsapp_conversas.paciente_id` liga a conversa ao paciente → dá para ver a agenda dele |
| Leitura da IA | `whatsapp_analises` (desfecho, motivo, origem), `bot_conhecimento` | |
| Robô | `bot_manual`, `bot_sombra`, `bot_simulacao*` | |
| Anúncio | `ads_custos`, `site_cliques`, `anuncio_marcacoes`, `placar_calcular()`, `experimentos` | aba Site e Google Ads |
| E-mail | `email_conversas`, `email_mensagens` | |
| Telefone | `ligacoes` | |
| Respostas prontas e fora do horário | `whatsapp_respostas_rapidas`, `whatsapp_ausencia` | |

## Como conferir rápido
```sql
select c.relname, c.reltuples::bigint from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relkind='r' order by 2 desc;
```
