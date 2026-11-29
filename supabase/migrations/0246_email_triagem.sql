-- =====================================================================
-- 0246 — E-mail: triagem dos e-mails antigos (Hotmail e Gmail) feita pelo Claude
-- =====================================================================
--  Pedido da dona (29/11/2026): os 2 e-mails antigos da clínica (consumedclinicadeolhos@hotmail.com e
--  consumedclinicadeolhos@gmail.com) encaminham tudo para clinica+hotmail@ / clinica+gmail@cmdolhos.com.br.
--  O sistema separa sozinho por setor, sem depender da equipe:
--   1. regras aprendidas (remetente ou domínio → caixa) na hora em que o e-mail chega (função Edge `email`);
--   2. o que sobrar fica na caixa "Triagem" e o Claude (tarefa agendada, plano da conta, sem chave de API) lê e decide;
--   3. o remetente recebe UMA vez o aviso do endereço novo do setor (desligado até a dona aprovar o texto);
--   4. quem vê um e-mail na caixa errada usa "Mover para…" — vira regra para os próximos.
--  Autorização da dona para o Claude ler os e-mails: HISTORICO, 29/11.
-- =====================================================================

-- Caixa de triagem (só a administração vê; não envia e-mail)
alter table public.email_caixas drop constraint if exists email_caixas_tipo_check;
alter table public.email_caixas add constraint email_caixas_tipo_check check (tipo in ('setor', 'medico', 'geral', 'triagem'));
insert into public.email_caixas (endereco, nome, descricao, tipo, ordem)
values ('triagem@cmdolhos.com.br', 'Triagem (e-mails antigos)',
        'E-mails dos endereços antigos (Hotmail e Gmail) que o Claude ainda vai separar por setor', 'triagem', 190)
on conflict (endereco) do nothing;

-- De onde veio e como foi separado
alter table public.email_conversas
  add column origem text check (origem in ('hotmail', 'gmail')),
  add column triagem text check (triagem in ('pendente', 'regra', 'claude', 'manual')),
  add column triagem_motivo text,
  add column remetente_humano boolean;
comment on column public.email_conversas.origem is 'E-mail antigo de onde veio (encaminhado): hotmail ou gmail.';
comment on column public.email_conversas.triagem is 'Como foi separado: pendente (na Triagem), regra, claude ou manual.';
create index email_conversas_triagem_idx on public.email_conversas (triagem) where triagem = 'pendente';

-- Regras aprendidas (remetente exato ou domínio → caixa)
create table public.email_regras (
  id         uuid primary key default gen_random_uuid(),
  tipo       text not null check (tipo in ('remetente', 'dominio')),
  valor      text not null check (valor = lower(valor)),
  caixa_id   uuid not null references public.email_caixas(id) on delete cascade,
  criado_por text not null default 'manual' check (criado_por in ('claude', 'manual')),
  criado_em  timestamptz not null default now(),
  unique (tipo, valor)
);
create index email_regras_caixa_idx on public.email_regras (caixa_id);
comment on table public.email_regras is 'Para onde vai o e-mail antigo de cada remetente/domínio (aprendido pelo Claude ou pelo "Mover para…").';

-- Avisos do endereço novo (um por remetente)
create table public.email_avisos (
  email        text primary key check (email = lower(email)),
  caixa_id     uuid not null references public.email_caixas(id) on delete cascade,
  conversa_id  uuid references public.email_conversas(id) on delete set null,
  situacao     text not null default 'pendente' check (situacao in ('pendente', 'enviado', 'falhou')),
  erro         text,
  criado_em    timestamptz not null default now(),
  enviado_em   timestamptz
);
create index email_avisos_caixa_idx on public.email_avisos (caixa_id);
create index email_avisos_conversa_idx on public.email_avisos (conversa_id);
comment on table public.email_avisos is 'Aviso "a clínica mudou de e-mail" — no máximo um por remetente.';

-- Configuração (aviso nasce DESLIGADO até a dona aprovar o texto)
create table public.email_config (
  id              int primary key default 1 check (id = 1),
  avisos_ligados  boolean not null default false,
  texto_aviso     text not null,
  atualizado_em   timestamptz not null default now()
);
insert into public.email_config (id, texto_aviso) values (1,
'Olá!

A Consumed Clínica de Olhos está com e-mails novos. Recebemos a sua mensagem e ela já está com o setor responsável.

Para assuntos de {setor}, escreva a partir de agora para {email}.

Obrigado!');

alter table public.email_regras enable row level security;
alter table public.email_avisos enable row level security;
alter table public.email_config enable row level security;
create policy admin_tudo on public.email_regras for all to authenticated
  using (interno.tem_funcao('admin')) with check (interno.tem_funcao('admin'));
create policy admin_le on public.email_avisos for select to authenticated using (interno.tem_funcao('admin'));
create policy admin_le on public.email_config for select to authenticated using (interno.tem_funcao('admin'));
create policy admin_altera on public.email_config for update to authenticated
  using (interno.tem_funcao('admin')) with check (interno.tem_funcao('admin'));
grant select, insert, update, delete on public.email_regras to authenticated;
grant select on public.email_avisos to authenticated;
grant select, update (avisos_ligados, texto_aviso) on public.email_config to authenticated;

-- ---------- Núcleo: mover uma conversa para outra caixa ----------
create or replace function interno.email_mover_nucleo(p_conversa uuid, p_caixa uuid, p_triagem text, p_motivo text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.email_conversas; v_dest uuid;
begin
  select * into v from public.email_conversas where id = p_conversa for update;
  if v.id is null then raise exception 'Conversa não encontrada.'; end if;
  if v.caixa_id = p_caixa then
    update public.email_conversas set triagem = p_triagem, triagem_motivo = p_motivo where id = v.id;
    return v.id;
  end if;
  -- Já existe a mesma conversa (fio do Gmail) na caixa de destino? junta as mensagens nela.
  select id into v_dest from public.email_conversas where caixa_id = p_caixa and gmail_thread_id = v.gmail_thread_id;
  if v_dest is not null then
    update public.email_mensagens m set conversa_id = v_dest
     where m.conversa_id = v.id
       and not exists (select 1 from public.email_mensagens x where x.conversa_id = v_dest and x.gmail_id = m.gmail_id);
    update public.email_avisos set conversa_id = v_dest where conversa_id = v.id;
    update public.email_conversas d set
      triagem = p_triagem, triagem_motivo = p_motivo, origem = coalesce(d.origem, v.origem),
      remetente_humano = coalesce(d.remetente_humano, v.remetente_humano), nao_lida = d.nao_lida or v.nao_lida,
      qtd_mensagens = (select count(*) from public.email_mensagens where conversa_id = v_dest)
     where d.id = v_dest;
    delete from public.email_conversas where id = v.id;
    return v_dest;
  end if;
  update public.email_conversas set caixa_id = p_caixa, triagem = p_triagem, triagem_motivo = p_motivo, arquivada = false
   where id = v.id;
  return v.id;
end $$;
revoke execute on function interno.email_mover_nucleo(uuid, uuid, text, text) from public, anon, authenticated;

create or replace function interno.email_remetente(p_conversa uuid)
returns text language sql stable security definer set search_path = '' as $$
  select lower(substring(coalesce(m.de, '') from '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'))
    from public.email_mensagens m where m.conversa_id = p_conversa and m.direcao = 'recebida'
   order by m.quando limit 1
$$;
revoke execute on function interno.email_remetente(uuid) from public, anon, authenticated;

-- Domínios de e-mail gratuito: para eles a regra é pelo remetente exato, nunca pelo domínio
create or replace function interno.email_dominio_gratuito(p text)
returns boolean language sql immutable set search_path = '' as $$
  select p = any (array['gmail.com','googlemail.com','hotmail.com','hotmail.com.br','outlook.com','outlook.com.br','live.com',
    'msn.com','yahoo.com','yahoo.com.br','ymail.com','bol.com.br','uol.com.br','terra.com.br','ig.com.br','icloud.com',
    'me.com','proton.me','protonmail.com','gmx.com','aol.com'])
$$;

-- Guarda regra + aviso depois de decidir a caixa de um e-mail antigo
create or replace function interno.email_pos_decisao(p_conversa uuid, p_caixa uuid, p_aprender boolean, p_aviso boolean, p_quem text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_rem text := interno.email_remetente(p_conversa); v_dom text; v_tipo text; v_humano boolean;
begin
  if v_rem is null or v_rem like '%@cmdolhos.com.br' then return; end if;
  v_dom := split_part(v_rem, '@', 2);
  if p_aprender then
    v_tipo := case when interno.email_dominio_gratuito(v_dom) then 'remetente' else 'dominio' end;
    insert into public.email_regras (tipo, valor, caixa_id, criado_por)
    values (v_tipo, case when v_tipo = 'remetente' then v_rem else v_dom end, p_caixa, p_quem)
    on conflict (tipo, valor) do update set caixa_id = excluded.caixa_id, criado_por = excluded.criado_por, criado_em = now();
  end if;
  select remetente_humano into v_humano from public.email_conversas where id = p_conversa;
  if p_aviso and coalesce(v_humano, true)
     and exists (select 1 from public.email_conversas where id = p_conversa and origem is not null)
     and exists (select 1 from public.email_caixas where id = p_caixa and tipo = 'setor') then
    insert into public.email_avisos (email, caixa_id, conversa_id) values (v_rem, p_caixa, p_conversa)
    on conflict (email) do nothing;
  end if;
end $$;
revoke execute on function interno.email_pos_decisao(uuid, uuid, boolean, boolean, text) from public, anon, authenticated;

-- ---------- Equipe: "Mover para…" (vira regra para os próximos e-mails antigos) ----------
create or replace function public.email_mover(p_conversa uuid, p_caixa uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_origem uuid; v_novo uuid;
begin
  select caixa_id into v_origem from public.email_conversas where id = p_conversa;
  if v_origem is null or not interno.email_pode_caixa(v_origem) then
    raise exception 'Você não tem acesso a esta conversa.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.email_caixas where id = p_caixa and ativo and tipo in ('setor', 'medico', 'geral')) then
    raise exception 'Caixa de destino inválida.';
  end if;
  v_novo := interno.email_mover_nucleo(p_conversa, p_caixa, 'manual', 'Movido por ' || coalesce(
    (select nome from public.profissionais where id = interno.profissional_atual()), 'alguém da equipe'));
  perform interno.email_pos_decisao(v_novo, p_caixa, true, true, 'manual');
  return v_novo;
end $$;
revoke execute on function public.email_mover(uuid, uuid) from public, anon;
grant execute on function public.email_mover(uuid, uuid) to authenticated;

-- ---------- Tarefa agendada do Claude (chamadas só pelo SQL da tarefa; ninguém da equipe chama) ----------
create or replace function public.email_triagem_preparar(p_limite int default 10)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'caixas', (select jsonb_agg(jsonb_build_object('endereco', c.endereco, 'nome', c.nome, 'serve_para', c.descricao) order by c.ordem)
                 from public.email_caixas c where c.ativo and c.tipo = 'setor'),
    'conversas', coalesce((select jsonb_agg(x) from (
       select v.id as conversa_id, v.origem, v.remetente_humano,
              (select m.de from public.email_mensagens m where m.conversa_id = v.id and m.direcao = 'recebida' order by m.quando limit 1) as de,
              v.assunto,
              (select left(regexp_replace(coalesce(m.texto, ''), '\s+', ' ', 'g'), 1500) from public.email_mensagens m
                where m.conversa_id = v.id and m.direcao = 'recebida' order by m.quando limit 1) as texto,
              (select jsonb_agg(a->>'nome') from public.email_mensagens m, jsonb_array_elements(m.anexos) a
                where m.conversa_id = v.id) as anexos
         from public.email_conversas v
         join public.email_caixas c on c.id = v.caixa_id and c.tipo = 'triagem'
        where v.triagem = 'pendente'
        order by v.ultima_mensagem_em
        limit greatest(1, least(p_limite, 20))) x), '[]'::jsonb))
$$;

create or replace function public.email_triagem_decidir(p_conversa uuid, p_caixa_endereco text, p_motivo text,
  p_aprender boolean default true, p_aviso boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_caixa uuid; v_novo uuid;
begin
  if p_caixa_endereco is null or lower(p_caixa_endereco) in ('', 'triagem', 'triagem@cmdolhos.com.br') then
    update public.email_conversas set triagem_motivo = left(p_motivo, 300), triagem = 'claude'
     where id = p_conversa and triagem = 'pendente';
    return jsonb_build_object('ok', true, 'ficou_na_triagem', true);
  end if;
  select id into v_caixa from public.email_caixas where endereco = lower(p_caixa_endereco) and ativo and tipo = 'setor';
  if v_caixa is null then
    return jsonb_build_object('ok', false, 'erro', 'Caixa desconhecida: ' || p_caixa_endereco);
  end if;
  v_novo := interno.email_mover_nucleo(p_conversa, v_caixa, 'claude', left(p_motivo, 300));
  perform interno.email_pos_decisao(v_novo, v_caixa, p_aprender, p_aviso, 'claude');
  return jsonb_build_object('ok', true, 'conversa_id', v_novo);
end $$;

revoke execute on function public.email_triagem_preparar(int), public.email_triagem_decidir(uuid, text, text, boolean, boolean)
  from public, anon, authenticated;
grant execute on function public.email_triagem_preparar(int), public.email_triagem_decidir(uuid, text, text, boolean, boolean)
  to service_role;

-- ---------- Envio dos avisos (a cada 10 min, só se ligado e houver pendentes) ----------
select cron.schedule(
  'email-avisos',
  '*/10 * * * *',
  $cron$
  select interno.chamar_email('{"acao":"avisos"}'::jsonb)
  where coalesce((select avisos_ligados from public.email_config where id = 1), false)
    and exists (select 1 from public.email_avisos where situacao = 'pendente');
  $cron$
);
