-- 0362 — Marcações dos pacientes do anúncio (aba "Site e Google Ads", 04/12/2026; pedido do Dr. Gelson, aprovado pela Carol).
-- Enquanto a agenda ainda é a da Micrologos, a telefonia (Central, WhatsApp do Google Ads) lança AQUI, com o botão
-- "📅 Marquei" da conversa, os pacientes do anúncio que marcou (só para contar; o atendimento continua na Micrologos).
-- No dia seguinte a própria telefonia confere na Micrologos e clica "Veio"/"Faltou" (tela 📣 Pacientes do anúncio).
-- Quando a cópia diária da Micrologos chegar, a conferência poderá ser preenchida sozinha (conferido_como = 'micrologos').
-- NÃO entra na agenda do sistema (public.agendamentos) para não confundir com a carga da Micrologos.

create table if not exists public.anuncio_marcacoes (
  id              uuid primary key default gen_random_uuid(),
  conversa_id     uuid not null references public.whatsapp_conversas(id) on delete cascade,
  paciente_nome   text not null check (length(trim(paciente_nome)) between 2 and 120),
  telefone        text check (length(telefone) <= 30),
  convenio        text check (length(convenio) <= 80),
  profissional_id uuid references public.profissionais(id),
  inicio          timestamptz not null,
  tipo            text not null default 'consulta' check (tipo in ('consulta', 'exame', 'retorno', 'procedimento', 'cirurgia')),
  situacao        text not null default 'marcado' check (situacao in ('marcado', 'veio', 'faltou', 'desmarcou')),
  obs             text check (length(obs) <= 300),
  conferido_por   uuid references public.profissionais(id),
  conferido_em    timestamptz,
  conferido_como  text check (conferido_como in ('manual', 'micrologos')),
  criado_por      uuid references public.profissionais(id) default interno.profissional_atual(),
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now()
);
comment on table public.anuncio_marcacoes is
  'Pacientes do anúncio (Central) marcados também no sistema, só para contar marcações e comparecimento (0362).';
create index if not exists anuncio_marcacoes_conversa on public.anuncio_marcacoes (conversa_id);
create index if not exists anuncio_marcacoes_inicio on public.anuncio_marcacoes (inicio);
create index if not exists anuncio_marcacoes_prof on public.anuncio_marcacoes (profissional_id);
create index if not exists anuncio_marcacoes_criado_por on public.anuncio_marcacoes (criado_por);
create index if not exists anuncio_marcacoes_conferido_por on public.anuncio_marcacoes (conferido_por);

drop trigger if exists atualizado_em on public.anuncio_marcacoes;
create trigger atualizado_em before update on public.anuncio_marcacoes for each row execute function interno.tg_atualizado_em();

alter table public.anuncio_marcacoes enable row level security;
revoke all on public.anuncio_marcacoes from anon;
grant select, insert, update on public.anuncio_marcacoes to authenticated;
-- quem atende a Central (recepção/telefonia) e a administração lançam e conferem; a gestão (CRM) também vê
drop policy if exists anuncio_ver on public.anuncio_marcacoes;
create policy anuncio_ver on public.anuncio_marcacoes for select to authenticated
  using ((select interno.tem_funcao('recepcao', 'admin')) or (select interno.pode_ver_crm()));
drop policy if exists anuncio_lancar on public.anuncio_marcacoes;
create policy anuncio_lancar on public.anuncio_marcacoes for insert to authenticated
  with check ((select interno.tem_funcao('recepcao', 'admin')));
drop policy if exists anuncio_conferir on public.anuncio_marcacoes;
create policy anuncio_conferir on public.anuncio_marcacoes for update to authenticated
  using ((select interno.tem_funcao('recepcao', 'admin')))
  with check ((select interno.tem_funcao('recepcao', 'admin')));

-- Ao conferir (Veio/Faltou/Desmarcou), anota quem e quando
create or replace function interno.tg_anuncio_conferido()
returns trigger language plpgsql set search_path to '' as $$
begin
  if new.situacao is distinct from old.situacao then
    if new.situacao = 'marcado' then
      new.conferido_por := null; new.conferido_em := null; new.conferido_como := null;
    else
      new.conferido_em := now();
      new.conferido_como := coalesce(new.conferido_como, 'manual');
      if new.conferido_como = 'manual' then new.conferido_por := interno.profissional_atual(); end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists conferido on public.anuncio_marcacoes;
create trigger conferido before update on public.anuncio_marcacoes for each row execute function interno.tg_anuncio_conferido();

-- Sugestão da IA para a conversa: o que ela viu combinado e que ainda não foi lançado (aviso amarelo na conversa)
create or replace function public.anuncio_sugestao(p_conversa uuid)
returns table (analise_id uuid, data_marcada date, profissional_id uuid, tipo text, evidencia text, visto_em timestamptz)
language sql stable security definer set search_path to '' as $$
  select a.id, a.desfecho_data, a.desfecho_profissional_id, coalesce(a.desfecho_tipo, 'consulta'), a.desfecho_evidencia, a.criado_em
    from public.whatsapp_analises a
    join public.whatsapp_conversas c on c.id = a.conversa_id and c.setor = 'clinica'
   where a.conversa_id = p_conversa
     and a.desfecho in ('marcou', 'remarcou')
     and (select interno.tem_funcao('recepcao', 'admin'))
     and not exists (select 1 from public.anuncio_marcacoes m where m.conversa_id = a.conversa_id and m.criado_em >= a.de)
   order by a.criado_em desc
   limit 1
$$;
revoke execute on function public.anuncio_sugestao(uuid) from public, anon;
grant execute on function public.anuncio_sugestao(uuid) to authenticated;

-- Lista da telefonia: marcações de um dia (pela data da consulta) + conversas em que a IA viu marcação e ninguém lançou
create or replace function public.anuncio_lista(p_dia date)
returns table (id uuid, conversa_id uuid, paciente_nome text, telefone text, convenio text, medico text, inicio timestamptz,
               tipo text, situacao text, conferido_por text, conferido_como text, lancado_por text, origem text, campanha text, cidade text)
language sql stable security definer set search_path to '' as $$
  select m.id, m.conversa_id, m.paciente_nome, m.telefone, m.convenio, p.nome, m.inicio, m.tipo, m.situacao,
         cp.nome, m.conferido_como, lp.nome, c.origem, c.campanha, c.cidade
    from public.anuncio_marcacoes m
    join public.whatsapp_conversas c on c.id = m.conversa_id
    left join public.profissionais p on p.id = m.profissional_id
    left join public.profissionais cp on cp.id = m.conferido_por
    left join public.profissionais lp on lp.id = m.criado_por
   where (m.inicio at time zone 'America/Sao_Paulo')::date = p_dia
     and ((select interno.tem_funcao('recepcao', 'admin')) or (select interno.pode_ver_crm()))
   order by m.inicio
$$;
revoke execute on function public.anuncio_lista(date) from public, anon;
grant execute on function public.anuncio_lista(date) to authenticated;

-- Conversas da Central em que a IA viu marcação e ninguém lançou (últimos 14 dias)
create or replace function public.anuncio_esquecidas()
returns table (conversa_id uuid, contato text, data_marcada date, medico text, visto_em timestamptz)
language sql stable security definer set search_path to '' as $$
  select distinct on (c.id) c.id, coalesce(c.nome_salvo, c.nome_contato, c.telefone), a.desfecho_data, p.nome, a.criado_em
    from public.whatsapp_analises a
    join public.whatsapp_conversas c on c.id = a.conversa_id and c.setor = 'clinica'
    left join public.profissionais p on p.id = a.desfecho_profissional_id
   where a.desfecho in ('marcou', 'remarcou')
     and a.criado_em > now() - interval '14 days'
     and (select interno.tem_funcao('recepcao', 'admin'))
     and not exists (select 1 from public.anuncio_marcacoes m where m.conversa_id = a.conversa_id and m.criado_em >= a.de)
   order by c.id, a.criado_em desc
$$;
revoke execute on function public.anuncio_esquecidas() from public, anon;
grant execute on function public.anuncio_esquecidas() to authenticated;
