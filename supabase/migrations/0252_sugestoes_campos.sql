-- 0252 — Sugestões ao digitar (pedido do Dr. Gelson, 30/11/2026): "campos que já foram preenchidos no passado devem
-- sugerir valores parecidos enquanto a pessoa digita". Mesmo modelo de 0251 (email_contatos).
--
-- UMA função com LISTA FECHADA de campos (chave → tabela.coluna). Chave fora da lista → nada.
-- SECURITY INVOKER: as regras RLS de cada tabela continuam valendo (cada pessoa só recebe valores de linhas que já pode ver).
-- Só campos administrativos/de rotina (motivo, fornecedor, fabricante, sala, cidade, bairro…). NUNCA prontuário,
-- diagnóstico, CID, medicação, laudo, nome/CPF/telefone/e-mail de paciente, senhas ou valores (LGPD).
-- Os nomes de tabela/coluna vêm só da lista abaixo (constantes), nunca do parâmetro.
create or replace function public.sugestoes(p_campo text)
returns table (valor text, vezes int)
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_sql text;
begin
  select string_agg(format('select trim(t.%I::text) as v from public.%I t where t.%I is not null%s',
                           f.coluna, f.tabela, f.coluna, coalesce(' and ' || f.filtro, '')), ' union all ')
    into v_sql
    from (values
      -- Caixa
      ('caixa.motivo_cortesia',        'caixa_atendimentos',         'motivo_cortesia',         null),
      ('caixa.cortesia_autorizou',     'caixa_atendimentos',         'cortesia_autorizada_por', null),
      ('caixa.despesa_motivo',         'caixa_saidas',               'motivo',                  $f$t.tipo = 'despesa'$f$),
      ('caixa.despesa_autorizou',      'caixa_saidas',               'autorizado_por',          null),
      -- Faturamento
      ('faturamento.motivo_cancelamento', 'contas',                  'motivo_cancelamento',     null),
      ('faturamento.glosa_motivo',     'conta_itens',                'glosa_motivo',            null),
      ('faturamento.item_descricao',   'conta_itens',                'descricao',               't.procedimento_id is null'),
      -- Repasse
      ('repasse.procedimento',         'repasses',                   'procedimento',            null),
      ('repasse.motivo_cancelamento',  'repasses',                   'motivo_cancelamento',     null),
      ('repasse.custo_descricao',      'repasse_custos',             'descricao',               null),
      ('repasse.custo_descricao',      'repasse_procedimento_custos','descricao',               null),
      ('repasse.favorecido_nome',      'repasse_custos',             'favorecido_nome',         null),
      ('repasse.favorecido_nome',      'repasse_procedimento_custos','favorecido_nome',         null),
      ('repasse.lente_fabricante',     'lentes_catalogo',            'fabricante',              null),
      -- Vendas da Orientação Cirúrgica (motivo de devolução/cancelamento)
      ('vendas.motivo',                'orientacao_vendas',          'motivo',                  null),
      -- Estoque
      ('estoque.descricao',            'estoque_itens',              'descricao',               null),
      ('estoque.fabricante',           'estoque_itens',              'fabricante',              null),
      ('estoque.modelo',               'estoque_itens',              'modelo',                  null),
      ('estoque.fornecedor',           'estoque_lotes',              'fornecedor',              null),
      -- Cirurgias (dados de rotina, não clínicos)
      ('cirurgias.sala',               'cirurgias',                  'sala',                    null),
      ('cirurgias.equipe',             'cirurgias',                  'equipe',                  null),
      ('cirurgias.lio_fabricante',     'cirurgias',                  'lio_fabricante',          null),
      ('cirurgias.lio_modelo',         'cirurgias',                  'lio_modelo',              null),
      -- Cadastros
      ('cadastros.especialidade',      'profissionais',              'especialidade',           null),
      ('cadastros.conselho',           'profissionais',              'conselho',                null),
      ('cadastros.bloqueio_motivo',    'bloqueios_agenda',           'motivo',                  null),
      ('cadastros.plano_nome',         'convenio_planos',            'nome',                    null),
      -- Pacientes (só endereço e profissão; nunca nome, documento ou contato)
      ('pacientes.logradouro',         'pacientes',                  'logradouro',              null),
      ('pacientes.bairro',             'pacientes',                  'bairro',                  null),
      ('pacientes.cidade',             'pacientes',                  'cidade',                  null),
      ('pacientes.profissao',          'pacientes',                  'profissao',               null)
    ) as f(chave, tabela, coluna, filtro)
   where f.chave = p_campo;

  if v_sql is null then return; end if;  -- chave desconhecida → vazio

  return query execute format(
    'select x.v, count(*)::int from (%s) x where length(x.v) >= 2 group by x.v order by count(*) desc, x.v limit 500', v_sql);
end $$;

comment on function public.sugestoes(text) is
  'Sugestões ao digitar (0252): valores já usados num campo administrativo da lista fechada, mais usados primeiro. SECURITY INVOKER (RLS vale).';

revoke execute on function public.sugestoes(text) from public, anon;
grant execute on function public.sugestoes(text) to authenticated;
