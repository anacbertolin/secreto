-- 0305 — Trava por horário + descobrir a internet da clínica (pedido da dona, 02/12/2026).
-- Fora do horário de trabalho, quem não tem "acesso de fora" não usa o sistema em lugar nenhum (o funcionário "fecha o
-- computador e o login trava"). Os computadores passam a ser registrados sempre (mesmo com a trava desligada), para o
-- sistema sugerir qual é a internet da clínica (a mais usada pela equipe no horário de trabalho).
alter table interno.trava_acesso add column if not exists horario_ligado boolean not null default false;
alter table interno.trava_acesso add column if not exists horarios jsonb not null default
  '{"1":["06:30","20:00"],"2":["06:30","20:00"],"3":["06:30","20:00"],"4":["06:30","20:00"],"5":["06:30","20:00"],"6":["06:30","14:00"]}'::jsonb;

-- Dentro do horário de trabalho agora? (chave = dia da semana, 0 = domingo; dia sem chave = fechado)
create or replace function interno.dentro_do_horario()
returns boolean language sql stable security definer set search_path to '' as $$
  with agora as (select (now() at time zone 'America/Sao_Paulo') as t), h as (
    select t.horarios -> extract(dow from a.t)::int::text as faixa, a.t from interno.trava_acesso t, agora a where t.id = 1)
  select coalesce((select h.t::time >= (h.faixa ->> 0)::time and h.t::time < (h.faixa ->> 1)::time from h where h.faixa is not null), false)
$$;

create or replace function interno.acesso_liberado()
returns boolean language sql stable security definer set search_path to '' as $$
  with t as (select ligada, horario_ligado from interno.trava_acesso where id = 1),
  p as (select (p.funcao = 'admin' or p.acesso_externo) as livre from public.profissionais p
        where p.email = lower(nullif(auth.jwt() ->> 'email', '')) and p.ativo)
  select coalesce((select livre from p), false)
      or ( (not coalesce((select horario_ligado from t), false) or interno.dentro_do_horario())
           and ( not coalesce((select ligada from t), false)
                 or exists (select 1 from interno.sessoes_liberadas s where s.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid)))
$$;

create or replace function public.dispositivo_validar(p_token text, p_descricao text)
returns text language plpgsql volatile security definer set search_path to '' as $$
declare
  v_email text := lower(nullif(auth.jwt() ->> 'email', ''));
  v_sessao uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  v_prof public.profissionais; v_ip text := interno.ip_requisicao(); v_hash text; d public.dispositivos; t interno.trava_acesso;
begin
  if auth.uid() is null then return 'sem_login'; end if;
  select * into v_prof from public.profissionais where email = v_email and ativo;
  select * into t from interno.trava_acesso where id = 1;
  -- registra o computador sempre (serve para descobrir a internet da clínica)
  if coalesce(length(p_token), 0) >= 32 then
    v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
    select * into d from public.dispositivos where token_hash = v_hash;
    if not found then
      insert into public.dispositivos (token_hash, descricao, ip, profissional_id)
      values (v_hash, left(p_descricao, 200), v_ip, v_prof.id) returning * into d;
    end if;
    if d.situacao = 'pendente' and v_ip is not null and exists (select 1 from interno.rede_clinica r where r.ip = v_ip) then
      update public.dispositivos set situacao = 'aprovado', decidido_em = now() where id = d.id returning * into d;
    end if;
    update public.dispositivos set ultimo_uso = now(), ip = coalesce(v_ip, ip), profissional_id = coalesce(v_prof.id, profissional_id)
    where id = d.id;
  end if;
  if v_prof.funcao = 'admin' or coalesce(v_prof.acesso_externo, false) then return 'liberado'; end if;
  if t.horario_ligado and not interno.dentro_do_horario() then return 'fora_do_horario'; end if;
  if not t.ligada then return 'liberado'; end if;
  if d.id is null then return 'pendente'; end if;
  if d.situacao <> 'aprovado' then return d.situacao; end if;
  if v_sessao is not null then
    insert into interno.sessoes_liberadas (session_id, profissional_id, dispositivo_id) values (v_sessao, v_prof.id, d.id)
    on conflict (session_id) do nothing;
  end if;
  delete from interno.sessoes_liberadas where criado_em < now() - interval '45 days';
  return 'liberado';
end $$;

create or replace function public.trava_situacao()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare t interno.trava_acesso;
begin
  if not interno.tem_funcao('admin') then raise exception 'Só a administração.'; end if;
  select * into t from interno.trava_acesso where id = 1;
  return jsonb_build_object(
    'ligada', t.ligada, 'horario_ligado', t.horario_ligado, 'horarios', t.horarios, 'dentro_do_horario', interno.dentro_do_horario(),
    'meu_ip', interno.ip_requisicao(),
    'redes', coalesce((select jsonb_agg(jsonb_build_object('ip', ip, 'descricao', descricao, 'criado_em', criado_em) order by criado_em)
                       from interno.rede_clinica), '[]'::jsonb),
    -- internet mais usada pela equipe (sem acesso de fora) nos últimos 3 dias = provável internet da clínica
    'sugestoes', coalesce((select jsonb_agg(x order by x.pessoas desc) from (
        select d.ip, count(distinct d.profissional_id) as pessoas, count(*) as computadores, max(d.ultimo_uso) as ultimo
        from public.dispositivos d join public.profissionais p on p.id = d.profissional_id
        where d.ultimo_uso > now() - interval '3 days' and d.ip is not null and p.funcao <> 'admin' and not p.acesso_externo
          and not exists (select 1 from interno.rede_clinica r where r.ip = d.ip)
        group by d.ip having count(distinct d.profissional_id) >= 2 order by 2 desc limit 3) x), '[]'::jsonb));
end $$;

create or replace function public.trava_horario(p_ligado boolean, p_horarios jsonb)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not interno.tem_funcao('admin') then raise exception 'Só a administração.'; end if;
  update interno.trava_acesso set horario_ligado = coalesce(p_ligado, horario_ligado), horarios = coalesce(p_horarios, horarios),
    alterada_em = now(), alterada_por = interno.profissional_atual() where id = 1;
end $$;
revoke execute on function public.trava_horario(boolean, jsonb) from public, anon;
grant execute on function public.trava_horario(boolean, jsonb) to authenticated;
