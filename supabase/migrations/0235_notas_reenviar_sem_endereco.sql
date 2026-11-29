-- 0235 — Se o sistema nacional recusar o endereço do paciente (E0245: a cidade não bate com o cadastro do CPF na Receita),
-- a nota é reenviada sozinha SEM endereço, com nova referência e novo número de DPS (usada só pela função Edge).
create or replace function public.nota_reenviar_sem_endereco(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_amb text; v_num bigint; v_ref text := 'nf' || replace(gen_random_uuid()::text, '-', '');
begin
  select ambiente into v_amb from public.notas_fiscais where id = p_id and tomador_endereco is not null for update;
  if v_amb is null then return null; end if;
  if v_amb = 'producao' then
    update interno.focus_config set proximo_dps_producao = proximo_dps_producao + 1 where id = 1 returning proximo_dps_producao - 1 into v_num;
  else
    update interno.focus_config set proximo_dps_homologacao = proximo_dps_homologacao + 1 where id = 1 returning proximo_dps_homologacao - 1 into v_num;
  end if;
  update public.notas_fiscais set ref = v_ref, numero_dps = v_num, tomador_endereco = null, status = 'processando',
         mensagem = 'Endereço do paciente diferente do cadastro na Receita: reenviada sem endereço.'
   where id = p_id;
  return (select to_jsonb(n) from public.notas_fiscais n where id = p_id);
end $$;
revoke execute on function public.nota_reenviar_sem_endereco(uuid) from public, anon, authenticated;
grant execute on function public.nota_reenviar_sem_endereco(uuid) to service_role;
