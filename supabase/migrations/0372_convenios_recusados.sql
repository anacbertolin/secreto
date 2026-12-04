-- 0372 — Convênios que estamos recusando no WhatsApp (pedido do Dr. Gelson, 04/12/2026): base para negativar no Google Ads
-- e para o robô saber o que não atendemos. Lê as conversas da Central em que a equipe recusou o convênio ("não atendemos",
-- "não aceitamos", "não somos credenciados"...) ou em que a IA marcou desfecho "convênio não atendido", e conta os planos citados
-- pelo paciente (lista de nomes conhecidos). Só gestão (interno.pode_ver_crm) ou tarefa (service_role).
create or replace function public.robo_convenios_recusados(p_de date default current_date - 30, p_ate date default current_date)
returns table (plano text, conversas bigint, do_anuncio bigint, ultima date, exemplos text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if current_user not in ('postgres', 'service_role') and not interno.pode_ver_crm() then
    raise exception 'sem permissão';
  end if;
  return query
  with recusa as (
    select distinct c.id, c.origem
      from public.whatsapp_conversas c
     where c.setor = 'clinica'
       and (exists (select 1 from public.whatsapp_mensagens m
                     where m.conversa_id = c.id and m.direcao = 'enviada'
                       and (m.quando at time zone 'America/Sao_Paulo')::date between p_de and p_ate
                       and m.texto ~* '(n[ãa]o (atendemos|aceitamos|somos credenciad|trabalhamos com)|n[ãa]o faz mais parte da rede)')
         or exists (select 1 from public.whatsapp_analises a
                     where a.conversa_id = c.id and a.desfecho_motivo = 'convenio_nao_atendido'
                       and (a.ate at time zone 'America/Sao_Paulo')::date between p_de and p_ate))),
  textos as (
    select r.id, r.origem, m.quando, lower(m.texto) t
      from recusa r join public.whatsapp_mensagens m on m.conversa_id = r.id
     where m.texto is not null),
  planos(nome, padrao) as (values
    ('Hapvida / NotreDame Intermédica', 'hapvida|rapvida|happy ?vida|notre ?dame|interm[ée]dica|gndi'),
    ('Hapvida — rede Smart', 'smart ?\d{3}'),
    ('Amil', 'amil'), ('SulAmérica', 'sul ?am[ée]rica'), ('Bradesco Saúde', 'bradesco'),
    ('Leve Saúde', 'leve ?(sa[úu]de|premium|s[êe]nior)'), ('Appai', 'appai'), ('Assim Saúde', 'assim'),
    ('Golden Cross', 'golden'), ('Porto Seguro', 'porto ?seguro'), ('Unimed', 'unimed'), ('Klini', 'klini'),
    ('Prevent Senior', 'prevent'), ('Mediservice', 'mediservice'), ('GEAP', 'geap'), ('Cassi', 'cassi'),
    ('Saúde Caixa', 'sa[úu]de caixa'), ('Postal Saúde', 'postal'), ('Itaú', 'ita[úu]'), ('Blue Saúde', 'blue'),
    ('SUS', '\msus\M'), ('Ótica / exame de vista barato', '[óo]tica'))
  select p.nome, count(distinct x.id), count(distinct x.id) filter (where x.origem = 'Google Ads'),
         max((x.quando at time zone 'America/Sao_Paulo')::date),
         left(string_agg(distinct substring(x.t from p.padrao || '[^.,!?\n]{0,25}'), ' | '), 200)
    from planos p join textos x on x.t ~* p.padrao
   group by p.nome
   order by 2 desc;
end $$;
revoke execute on function public.robo_convenios_recusados(date, date) from public, anon;
grant execute on function public.robo_convenios_recusados(date, date) to authenticated, service_role;
