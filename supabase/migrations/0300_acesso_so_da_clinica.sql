-- 0300 — Acesso só da clínica (pedido da dona, 02/12/2026): quem não tem "pode acessar de fora" só usa o sistema em
-- computador liberado. Liberação: automática para computador que entra pela internet da clínica (IP marcado pela dona) ou
-- manual pela dona (tela Equipe), de qualquer lugar. A trava nasce DESLIGADA; a dona liga na tela Equipe.
-- Como trava: cada login (sessão) é "liberado" uma vez por computador; sessão não liberada não enxerga nada
-- (interno.email_atual() devolve vazio, e todas as regras de acesso dependem dele). Administração e "pode acessar de
-- fora" nunca são travados.

alter table public.profissionais add column if not exists acesso_externo boolean not null default false;
comment on column public.profissionais.acesso_externo is 'Pode usar o sistema fora da clínica (0300).';
update public.profissionais set acesso_externo = true where funcao in ('admin', 'medico') or acesso_gestao;

create table if not exists interno.trava_acesso (id int primary key default 1 check (id = 1), ligada boolean not null default false,
  alterada_em timestamptz, alterada_por uuid);
insert into interno.trava_acesso (id) values (1) on conflict do nothing;
alter table interno.trava_acesso enable row level security;

create table if not exists interno.rede_clinica (ip text primary key, descricao text, criado_em timestamptz not null default now(), criado_por uuid);
alter table interno.rede_clinica enable row level security;

create table if not exists public.dispositivos (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  descricao text,
  ip text,
  profissional_id uuid references public.profissionais(id),
  situacao text not null default 'pendente' check (situacao in ('pendente', 'aprovado', 'recusado')),
  criado_em timestamptz not null default now(),
  decidido_em timestamptz, decidido_por uuid,
  ultimo_uso timestamptz
);
comment on table public.dispositivos is 'Computadores/navegadores liberados para usar o sistema (0300).';
alter table public.dispositivos enable row level security;
create policy admin_le on public.dispositivos for select to authenticated using ((select interno.tem_funcao('admin')));

create table if not exists interno.sessoes_liberadas (session_id uuid primary key, profissional_id uuid, dispositivo_id uuid,
  criado_em timestamptz not null default now());
alter table interno.sessoes_liberadas enable row level security;

create or replace function interno.ip_requisicao()
returns text language sql stable set search_path to '' as $$
  select nullif(trim(coalesce(
    (current_setting('request.headers', true)::json ->> 'cf-connecting-ip'),
    split_part(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ',', 1))), '')
$$;

-- Sessão pode ver os dados?
create or replace function interno.acesso_liberado()
returns boolean language sql stable security definer set search_path to '' as $$
  select not coalesce((select t.ligada from interno.trava_acesso t where t.id = 1), false)
      or exists (select 1 from public.profissionais p
                 where p.email = lower(nullif(auth.jwt() ->> 'email', '')) and p.ativo and (p.funcao = 'admin' or p.acesso_externo))
      or exists (select 1 from interno.sessoes_liberadas s where s.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid)
$$;

create or replace function interno.email_atual()
returns text language sql stable set search_path to '' as $$
  select case when interno.acesso_liberado() then lower(nullif(auth.jwt() ->> 'email', '')) end
$$;

-- Chamada pelo sistema logo depois do login, com o código guardado no navegador
create or replace function public.dispositivo_validar(p_token text, p_descricao text)
returns text language plpgsql volatile security definer set search_path to '' as $$
declare
  v_email text := lower(nullif(auth.jwt() ->> 'email', ''));
  v_sessao uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  v_prof public.profissionais; v_ip text := interno.ip_requisicao(); v_hash text; d public.dispositivos;
begin
  if auth.uid() is null then return 'sem_login'; end if;
  select * into v_prof from public.profissionais where email = v_email and ativo;
  if not coalesce((select ligada from interno.trava_acesso where id = 1), false)
     or v_prof.funcao = 'admin' or coalesce(v_prof.acesso_externo, false) then
    return 'liberado';
  end if;
  if coalesce(length(p_token), 0) < 32 then return 'pendente'; end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select * into d from public.dispositivos where token_hash = v_hash;
  if not found then
    insert into public.dispositivos (token_hash, descricao, ip, profissional_id)
    values (v_hash, left(p_descricao, 200), v_ip, v_prof.id) returning * into d;
  end if;
  if d.situacao = 'pendente' and v_ip is not null and exists (select 1 from interno.rede_clinica r where r.ip = v_ip) then
    update public.dispositivos set situacao = 'aprovado', decidido_em = now() where id = d.id returning * into d;
  end if;
  update public.dispositivos set ultimo_uso = now(), ip = coalesce(v_ip, ip),
    profissional_id = coalesce(v_prof.id, profissional_id) where id = d.id;
  if d.situacao <> 'aprovado' then return d.situacao; end if;
  if v_sessao is not null then
    insert into interno.sessoes_liberadas (session_id, profissional_id, dispositivo_id) values (v_sessao, v_prof.id, d.id)
    on conflict (session_id) do nothing;
  end if;
  delete from interno.sessoes_liberadas where criado_em < now() - interval '45 days';
  return 'liberado';
end $$;
revoke execute on function public.dispositivo_validar(text, text) from public, anon;
grant execute on function public.dispositivo_validar(text, text) to authenticated;

-- Administração: situação da trava e internet de onde ela está agora
create or replace function public.trava_situacao()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not interno.tem_funcao('admin') then raise exception 'Só a administração.'; end if;
  return jsonb_build_object(
    'ligada', (select ligada from interno.trava_acesso where id = 1),
    'meu_ip', interno.ip_requisicao(),
    'redes', coalesce((select jsonb_agg(jsonb_build_object('ip', ip, 'descricao', descricao, 'criado_em', criado_em) order by criado_em)
                       from interno.rede_clinica), '[]'::jsonb));
end $$;

create or replace function public.trava_ligar(p_ligada boolean)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not interno.tem_funcao('admin') then raise exception 'Só a administração.'; end if;
  update interno.trava_acesso set ligada = p_ligada, alterada_em = now(), alterada_por = interno.profissional_atual() where id = 1;
end $$;

create or replace function public.rede_clinica_marcar(p_ip text, p_descricao text)
returns void language plpgsql security definer set search_path to '' as $$
declare v_ip text := nullif(trim(coalesce(p_ip, interno.ip_requisicao())), '');
begin
  if not interno.tem_funcao('admin') then raise exception 'Só a administração.'; end if;
  if v_ip is null then raise exception 'Não consegui identificar a internet.'; end if;
  insert into interno.rede_clinica (ip, descricao, criado_por) values (v_ip, nullif(trim(p_descricao), ''), interno.profissional_atual())
  on conflict (ip) do update set descricao = coalesce(excluded.descricao, interno.rede_clinica.descricao);
  -- computadores que estavam esperando nessa internet ficam liberados
  update public.dispositivos set situacao = 'aprovado', decidido_em = now(), decidido_por = interno.profissional_atual()
  where situacao = 'pendente' and ip = v_ip;
end $$;

create or replace function public.rede_clinica_remover(p_ip text)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not interno.tem_funcao('admin') then raise exception 'Só a administração.'; end if;
  delete from interno.rede_clinica where ip = p_ip;
end $$;

create or replace function public.dispositivo_decidir(p_id uuid, p_situacao text)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not interno.tem_funcao('admin') then raise exception 'Só a administração.'; end if;
  if p_situacao not in ('aprovado', 'recusado') then raise exception 'Situação inválida.'; end if;
  update public.dispositivos set situacao = p_situacao, decidido_em = now(), decidido_por = interno.profissional_atual() where id = p_id;
  if p_situacao = 'recusado' then delete from interno.sessoes_liberadas where dispositivo_id = p_id; end if;
end $$;

do $$ declare f text; begin
  foreach f in array array['public.trava_situacao()', 'public.trava_ligar(boolean)', 'public.rede_clinica_marcar(text, text)',
                           'public.rede_clinica_remover(text)', 'public.dispositivo_decidir(uuid, text)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
