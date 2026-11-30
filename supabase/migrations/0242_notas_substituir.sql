-- 0242 — Substituir nota de serviço (NFS-e) em vez de cancelar (pedido da dona/Dr. Gelson, 30/11/2026).
-- Sistema nacional: a nova DPS leva a chave da nota errada (chSubstda) + motivo; ao autorizar, a antiga vira "substituída".
-- Regras: só quem altera notas (Ana Carolina, Luciano, Soraline, Dr. Gelson); só NFS-e autorizada; o TOMADOR (CPF/CNPJ)
-- não pode mudar (regra nacional — para trocar a pessoa, cancelar e emitir outra). Prazo: o da prefeitura (Nova Iguaçu).
alter table public.notas_fiscais drop constraint notas_fiscais_status_check;
alter table public.notas_fiscais add constraint notas_fiscais_status_check
  check (status in ('processando', 'autorizada', 'erro', 'cancelada', 'substituida'));
alter table public.notas_fiscais
  add column substitui_id uuid references public.notas_fiscais(id),
  add column substituida_por uuid references public.notas_fiscais(id),
  add column chave_substituida text,
  add column motivo_substituicao_codigo text check (motivo_substituicao_codigo in ('01', '02', '03', '04', '05', '99')),
  add column motivo_substituicao text;
create index notas_fiscais_substitui_idx on public.notas_fiscais (substitui_id);
create index notas_fiscais_substituida_por_idx on public.notas_fiscais (substituida_por);

-- a nota substituta pode conviver com a original (ainda autorizada) até ser autorizada
drop index public.notas_fiscais_uma_por_origem;
create unique index notas_fiscais_uma_por_origem on public.notas_fiscais (tipo, origem, origem_id, ambiente)
  where origem_id is not null and status in ('processando', 'autorizada') and substitui_id is null;

-- p: {descricao?, valor?, tomador_nome?, tomador_email?, retem_federais?, motivo_codigo ('05'|'99'), motivo (>= 15 letras)}
create or replace function public.nota_substituir(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare o public.notas_fiscais; v_novo uuid; v_chave text; v_cod text := coalesce(nullif(p->>'motivo_codigo', ''), '99');
  v_mot text := trim(coalesce(p->>'motivo', ''));
begin
  if not interno.pode_alterar_nota() then
    raise exception 'Só a Ana Carolina, o Luciano, a Soraline e o Dr. Gelson podem substituir nota fiscal.' using errcode = '42501';
  end if;
  select * into o from public.notas_fiscais where id = p_id for update;
  if o.id is null then raise exception 'Nota não encontrada.'; end if;
  if o.tipo <> 'nfse' then raise exception 'Só nota de serviço pode ser substituída. Nota da lente: cancelar em até 24 horas.'; end if;
  if o.status <> 'autorizada' then raise exception 'Só nota autorizada pode ser substituída.'; end if;
  if exists (select 1 from public.notas_fiscais where substitui_id = p_id and status in ('processando', 'autorizada')) then
    raise exception 'Esta nota já tem uma substituição em andamento.';
  end if;
  v_chave := (regexp_match(coalesce(o.url, '') || ' ' || coalesce(o.caminho_xml, ''), '(\d{50})'))[1];
  if v_chave is null then raise exception 'Não achei a chave da nota original. Avise o Claude.'; end if;
  if v_cod not in ('05', '99') then raise exception 'Motivo inválido.'; end if;
  if length(v_mot) < 15 then raise exception 'Escreva o motivo da substituição (pelo menos 15 letras).'; end if;

  v_novo := public.nota_criar(jsonb_build_object(
    'origem', 'avulsa', 'paciente_id', o.paciente_id, 'tomador_documento', o.tomador_documento,
    'tomador_nome', coalesce(nullif(trim(p->>'tomador_nome'), ''), o.tomador_nome),
    'tomador_email', case when p ? 'tomador_email' then p->>'tomador_email' else o.tomador_email end,
    'tomador_telefone', o.tomador_telefone, 'tomador_endereco', o.tomador_endereco,
    'descricao', coalesce(nullif(trim(p->>'descricao'), ''), o.descricao),
    'valor', coalesce(nullif(p->>'valor', '')::numeric, o.valor),
    'retem_federais', coalesce((p->>'retem_federais')::boolean, o.retem_federais)));
  update public.notas_fiscais set origem = o.origem, origem_id = o.origem_id, substitui_id = o.id, chave_substituida = v_chave,
         motivo_substituicao_codigo = v_cod, motivo_substituicao = left(v_mot, 255)
   where id = v_novo;
  return v_novo;
end $$;
revoke execute on function public.nota_substituir(uuid, jsonb) from public, anon;
grant execute on function public.nota_substituir(uuid, jsonb) to authenticated;

-- usada pela função Edge quando a substituta é autorizada
create or replace function public.nota_marcar_substituida(p_nova uuid)
returns void language sql security definer set search_path = '' as $$
  update public.notas_fiscais o set status = 'substituida', substituida_por = n.id,
         motivo_cancelamento = coalesce(n.motivo_substituicao, o.motivo_cancelamento), cancelada_em = now()
    from public.notas_fiscais n
   where n.id = p_nova and n.status = 'autorizada' and o.id = n.substitui_id
$$;
revoke execute on function public.nota_marcar_substituida(uuid) from public, anon, authenticated;
grant execute on function public.nota_marcar_substituida(uuid) to service_role;
