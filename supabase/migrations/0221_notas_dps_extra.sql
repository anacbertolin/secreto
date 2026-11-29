-- 0221 — Campos extras/ajustes da DPS guardados no banco (ajustar o layout da NFS-e nacional sem republicar a função).
-- Chave com valor null = tira o campo do envio.
alter table interno.focus_config add column dps_extra jsonb not null default '{}'::jsonb;
create or replace function public.notas_config_ler()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('token_producao', token, 'token_homologacao', token_homologacao, 'ambiente', ambiente_emissao,
                            'dps_extra', dps_extra)
    from interno.focus_config where id = 1
$$;
revoke execute on function public.notas_config_ler() from public, anon, authenticated;
grant execute on function public.notas_config_ler() to service_role;
