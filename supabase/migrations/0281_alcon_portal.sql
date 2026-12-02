-- 0281 — Boletos da Alcon buscados sozinhos no portal de cobrança do Citi (pedido da dona, 02/12/2026).
-- A Alcon só disponibiliza os boletos em https://citi.portalcobrancaflex.com.br/AlconBrasil (usuário PAG3862).
-- * Usuário e senha ficam em interno.alcon_portal (a admin/faturamento digita na tela Contas a pagar; nunca no chat
--   nem no código). Só a função Edge "alcon-boletos" lê (alcon_portal_ler, service_role).
-- * O robô entra no portal (site ASP.NET; o "NoBot" é só uma conta simples), lista os títulos em aberto e registra os
--   boletos em public.boletos com origem 'portal' — aí eles aparecem em Contas a pagar com o código, como os do e-mail.
create table interno.alcon_portal (
  id int primary key default 1 check (id = 1),
  usuario text, senha text,
  ultima_sinc timestamptz, ultimo_erro text, ultimo_resumo jsonb,
  atualizado_em timestamptz, atualizado_por uuid
);
insert into interno.alcon_portal (id, usuario) values (1, 'PAG3862');
alter table interno.alcon_portal enable row level security;

alter table public.boletos drop constraint boletos_origem_check;
alter table public.boletos add constraint boletos_origem_check check (origem in ('email', 'manual', 'portal'));

create or replace function public.alcon_definir_acesso(p_usuario text, p_senha text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not interno.tem_funcao('faturamento', 'admin') then raise exception 'Só o faturamento e a administração mudam o acesso ao portal da Alcon.'; end if;
  if coalesce(trim(p_usuario), '') = '' or coalesce(p_senha, '') = '' then raise exception 'Informe o usuário e a senha do portal.'; end if;
  update interno.alcon_portal set usuario = trim(p_usuario), senha = p_senha, ultimo_erro = null,
         atualizado_em = now(), atualizado_por = interno.profissional_atual() where id = 1;
end $$;

-- situação para a tela (sem a senha)
create or replace function public.alcon_situacao()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('usuario', usuario, 'tem_senha', coalesce(senha, '') <> '', 'ultima_sinc', ultima_sinc,
    'ultimo_erro', ultimo_erro, 'resumo', ultimo_resumo)
  from interno.alcon_portal where id = 1 and interno.tem_funcao('faturamento', 'admin')
$$;

-- só a função Edge
create or replace function public.alcon_portal_ler()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('usuario', usuario, 'senha', senha) from interno.alcon_portal where id = 1
$$;
create or replace function public.alcon_portal_gravar(p jsonb)
returns void language sql security definer set search_path = '' as $$
  update interno.alcon_portal set ultima_sinc = coalesce((p->>'ultima_sinc')::timestamptz, ultima_sinc),
    ultimo_erro = case when p ? 'ultimo_erro' then p->>'ultimo_erro' else ultimo_erro end,
    ultimo_resumo = coalesce(p->'resumo', ultimo_resumo) where id = 1
$$;

revoke execute on function public.alcon_definir_acesso(text, text), public.alcon_situacao() from public, anon;
grant execute on function public.alcon_definir_acesso(text, text), public.alcon_situacao() to authenticated;
revoke execute on function public.alcon_portal_ler(), public.alcon_portal_gravar(jsonb) from public, anon, authenticated;
grant execute on function public.alcon_portal_ler(), public.alcon_portal_gravar(jsonb) to service_role;
