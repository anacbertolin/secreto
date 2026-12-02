-- 0285 — Boletos da Alcon entram sozinhos (pedido da dona, 02/12/2026): 3 vezes por dia (7h17, 12h17 e 17h17 de Brasília)
-- a função Edge "alcon-boletos" entra no portal de cobrança do Citi, abre a 2ª via de cada título em aberto e grava o
-- boleto com o código em public.boletos. Cada leitura tem ~2 min; uma 2ª passada 7 min depois termina o que faltou.
create or replace function interno.chamar_alcon_citi()
returns void language sql security definer set search_path = '' as $$
  select null::void from (
    select net.http_post(
      url := 'https://ogflxjolbwrzayjtxvhj.supabase.co/functions/v1/alcon-boletos',
      headers := jsonb_build_object('Content-Type', 'application/json',
                                    'x-extrator-chave', (select chave from interno.extrator_chave where id = 1)),
      body := '{"acao":"citi_sincronizar"}'::jsonb,
      timeout_milliseconds := 150000)
  ) x
$$;
revoke execute on function interno.chamar_alcon_citi() from public, anon, authenticated;
select cron.schedule('alcon-boletos-citi', '17,24 10,15,20 * * *', $c$ select interno.chamar_alcon_citi(); $c$);

-- a tela "Portal da Alcon" mostra a leitura automática do Citi (não precisa mais de senha digitada)
create or replace function public.alcon_situacao()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('automatico', true, 'tem_senha', coalesce(citi_senha, '') <> '', 'ultima_sinc', ultima_sinc,
    'ultimo_erro', ultimo_erro, 'resumo', case when ultimo_resumo ? 'boletos' then ultimo_resumo->'boletos' end)
  from interno.alcon_portal where id = 1 and interno.tem_funcao('faturamento', 'admin')
$$;
