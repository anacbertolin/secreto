-- 0248 — E-mail: importação do histórico do Gmail/Hotmail antigos (29/11/2026, pedido da dona).
-- • Conversa antiga (> 30 dias) ao ser separada vai para o setor já ARQUIVADA e lida (não enche a Entrada).
-- • Aviso do endereço novo só para quem escreveu nos últimos 60 dias; nunca aprende regra do próprio endereço antigo.
-- • email_triagem_aplicar_regras: aplica as regras aprendidas aos pendentes da Triagem (chamada a cada sincronização).
-- • email_triagem_remetentes: resumo dos pendentes por remetente, para o Claude separar em lote.

-- Quem é "o outro lado" da conversa: o remetente; se foi a própria clínica (endereço antigo), o 1º destinatário
create or replace function interno.email_remetente(p_conversa uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case when x.de in ('consumedclinicadeolhos@gmail.com', 'consumedclinicadeolhos@hotmail.com')
              then nullif(x.para, '') else x.de end
    from (select lower(substring(coalesce(m.de, '') from '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}')) as de,
                 lower(substring(coalesce(m.para, '') from '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}')) as para
            from public.email_mensagens m where m.conversa_id = p_conversa and m.direcao = 'recebida'
           order by m.quando limit 1) x
$$;
revoke execute on function interno.email_remetente(uuid) from public, anon, authenticated;

create or replace function interno.email_mover_nucleo(p_conversa uuid, p_caixa uuid, p_triagem text, p_motivo text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.email_conversas; v_dest uuid; v_velha boolean;
begin
  select * into v from public.email_conversas where id = p_conversa for update;
  if v.id is null then raise exception 'Conversa não encontrada.'; end if;
  v_velha := coalesce(v.ultima_mensagem_em, now()) < now() - interval '30 days';
  if v.caixa_id = p_caixa then
    update public.email_conversas set triagem = p_triagem, triagem_motivo = p_motivo where id = v.id;
    return v.id;
  end if;
  select id into v_dest from public.email_conversas where caixa_id = p_caixa and gmail_thread_id = v.gmail_thread_id;
  if v_dest is not null then
    update public.email_mensagens m set conversa_id = v_dest
     where m.conversa_id = v.id
       and not exists (select 1 from public.email_mensagens x where x.conversa_id = v_dest and x.gmail_id = m.gmail_id);
    update public.email_avisos set conversa_id = v_dest where conversa_id = v.id;
    update public.email_conversas d set
      triagem = p_triagem, triagem_motivo = p_motivo, origem = coalesce(d.origem, v.origem),
      remetente_humano = coalesce(d.remetente_humano, v.remetente_humano), nao_lida = d.nao_lida or (v.nao_lida and not v_velha),
      qtd_mensagens = (select count(*) from public.email_mensagens where conversa_id = v_dest)
     where d.id = v_dest;
    delete from public.email_conversas where id = v.id;
    return v_dest;
  end if;
  update public.email_conversas set caixa_id = p_caixa, triagem = p_triagem, triagem_motivo = p_motivo,
         arquivada = v_velha, nao_lida = case when v_velha then false else nao_lida end
   where id = v.id;
  return v.id;
end $$;
revoke execute on function interno.email_mover_nucleo(uuid, uuid, text, text) from public, anon, authenticated;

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
     and exists (select 1 from public.email_conversas where id = p_conversa and origem is not null)
     and exists (select 1 from public.email_caixas where id = p_caixa and tipo = 'setor') then
    insert into public.email_avisos (email, caixa_id, conversa_id) values (v_rem, p_caixa, p_conversa)
    on conflict (email) do nothing;
  end if;
end $$;
revoke execute on function interno.email_pos_decisao(uuid, uuid, boolean, boolean, text) from public, anon, authenticated;

create or replace function public.email_triagem_aplicar_regras(p_limite int default 1000)
returns int language plpgsql security definer set search_path = '' as $$
declare r record; v_novo uuid; n int := 0;
begin
  for r in
    select v.id, coalesce(
             (select g.caixa_id from public.email_regras g join public.email_caixas c on c.id = g.caixa_id and c.ativo
               where g.tipo = 'remetente' and g.valor = interno.email_remetente(v.id)),
             (select g.caixa_id from public.email_regras g join public.email_caixas c on c.id = g.caixa_id and c.ativo
               where g.tipo = 'dominio' and g.valor = split_part(interno.email_remetente(v.id), '@', 2))) as caixa
      from public.email_conversas v join public.email_caixas t on t.id = v.caixa_id and t.tipo = 'triagem'
     where v.triagem = 'pendente'
     order by v.ultima_mensagem_em
     limit greatest(1, least(p_limite, 5000))
  loop
    continue when r.caixa is null;
    v_novo := interno.email_mover_nucleo(r.id, r.caixa, 'regra', 'Separado pela regra aprendida para este remetente');
    perform interno.email_pos_decisao(v_novo, r.caixa, false, true, 'claude');
    n := n + 1;
  end loop;
  return n;
end $$;

-- Pendentes agrupados por remetente (o Claude decide por remetente; uma decisão vira regra para todos)
create or replace function public.email_triagem_remetentes(p_limite int default 100)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x.qtd desc), '[]'::jsonb) from (
    select interno.email_remetente(v.id) as remetente, count(*) as qtd, bool_or(v.remetente_humano) as humano,
           (array_agg(left(coalesce(v.assunto, ''), 90) order by v.ultima_mensagem_em desc))[1:6] as assuntos,
           (array_agg(v.id order by v.ultima_mensagem_em desc))[1] as exemplo
      from public.email_conversas v join public.email_caixas t on t.id = v.caixa_id and t.tipo = 'triagem'
     where v.triagem = 'pendente'
     group by 1
     order by 2 desc
     limit greatest(1, least(p_limite, 500))) x
$$;

revoke execute on function public.email_triagem_aplicar_regras(int), public.email_triagem_remetentes(int) from public, anon, authenticated;
grant execute on function public.email_triagem_aplicar_regras(int), public.email_triagem_remetentes(int) to service_role;
