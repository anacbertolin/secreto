-- 0271 · Escala: avisos de desempenho do Supabase (índices das chaves e uma política de leitura só por tabela)
create index if not exists escalas_montado_por on public.escalas(montado_por);
create index if not exists escalas_enviado_por on public.escalas(enviado_por);
create index if not exists escalas_aprovado_por on public.escalas(aprovado_por);

do $$
declare t text;
begin
  foreach t in array array['escala_setores', 'escala_membros', 'feriados'] loop
    execute format('drop policy if exists gestor on public.%I', t);
    execute format('create policy gestor_inclui on public.%I for insert to authenticated with check ((select interno.escala_gestor()))', t);
    execute format('create policy gestor_altera on public.%I for update to authenticated using ((select interno.escala_gestor())) with check ((select interno.escala_gestor()))', t);
    execute format('create policy gestor_apaga on public.%I for delete to authenticated using ((select interno.escala_gestor()))', t);
  end loop;
end $$;
