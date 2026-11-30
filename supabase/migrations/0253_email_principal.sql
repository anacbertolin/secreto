-- 0253 — E-mail principal da clínica: consumedolhos@cmdolhos.com.br (pedido do Dr. Gelson, 30/11/2026).
-- Apelido da conta clinica@ para divulgar (convênios, credenciamento, fornecedores). O que chega SÓ nele passa pela
-- mesma separação automática dos e-mails antigos (Triagem → setor, regras aprendidas). Origem 'principal'.
-- Diferença: quem escreve no principal NÃO recebe o aviso "a clínica mudou de e-mail" (o endereço é o oficial).
alter table public.email_conversas drop constraint if exists email_conversas_origem_check;
alter table public.email_conversas add constraint email_conversas_origem_check
  check (origem in ('hotmail', 'gmail', 'principal'));
comment on column public.email_conversas.origem is
  'De onde veio para a separação automática: hotmail/gmail (endereços antigos) ou principal (consumedolhos@).';

create or replace function interno.email_pos_decisao(p_conversa uuid, p_caixa uuid, p_aprender boolean, p_aviso boolean, p_quem text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_rem text := interno.email_remetente(p_conversa); v_dom text; v_tipo text; v_humano boolean; v_recente boolean;
begin
  if v_rem is null or v_rem like '%@cmdolhos.com.br'
     or v_rem in ('consumedclinicadeolhos@gmail.com', 'consumedclinicadeolhos@hotmail.com') then return; end if;
  v_dom := split_part(v_rem, '@', 2);
  if p_aprender then
    v_tipo := case when interno.email_dominio_gratuito(v_dom) then 'remetente' else 'dominio' end;
    insert into public.email_regras (tipo, valor, caixa_id, criado_por)
    values (v_tipo, case when v_tipo = 'remetente' then v_rem else v_dom end, p_caixa, p_quem)
    on conflict (tipo, valor) do update set caixa_id = excluded.caixa_id, criado_por = excluded.criado_por, criado_em = now();
  end if;
  select remetente_humano, coalesce(ultima_recebida_em, ultima_mensagem_em) > now() - interval '60 days'
    into v_humano, v_recente from public.email_conversas where id = p_conversa;
  if p_aviso and coalesce(v_humano, true) and coalesce(v_recente, false)
     and exists (select 1 from public.email_conversas where id = p_conversa and origem in ('hotmail', 'gmail'))
     and exists (select 1 from public.email_caixas where id = p_caixa and tipo = 'setor') then
    insert into public.email_avisos (email, caixa_id, conversa_id) values (v_rem, p_caixa, p_conversa)
    on conflict (email) do nothing;
  end if;
end $$;
revoke execute on function interno.email_pos_decisao(uuid, uuid, boolean, boolean, text) from public, anon, authenticated;
