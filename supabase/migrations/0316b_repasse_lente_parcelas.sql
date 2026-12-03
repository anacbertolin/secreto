-- 0316b — complemento da 0316: as PARCELAS também têm uma trava (gatilho "calculo") que mantém os valores; desligada só aqui.
-- Redistribui imposto, centro cirúrgico e médico de cada parcela pelos totais já corrigidos (15%) dos repasses nº 37, 38 e 39.
do $$
declare r record; i int; n int; a numeric(12,2); c numeric(12,2); d numeric(12,2);
begin
  alter table public.repasse_parcelas disable trigger calculo;
  for r in select * from public.repasses where lente_avulsa and imposto_pct = 15 and status <> 'cancelado' and regra = 'geral'
           and forma_pagamento <> 'misto' and numero in (37, 38, 39) loop
    n := r.parcelas;
    for i in 1..n loop
      a := case when i = n then r.imposto_total - trunc(r.imposto_total / n, 2) * (n - 1) else trunc(r.imposto_total / n, 2) end;
      c := case when i = n then r.centro_cirurgico_total - trunc(r.centro_cirurgico_total / n, 2) * (n - 1) else trunc(r.centro_cirurgico_total / n, 2) end;
      d := case when i = n then r.medico_total - trunc(r.medico_total / n, 2) * (n - 1) else trunc(r.medico_total / n, 2) end;
      update public.repasse_parcelas set imposto = a, centro_cirurgico = c, medico = d, valor = a + taxa_interna + custos + c + d
       where repasse_id = r.id and numero = i;
    end loop;
  end loop;
  alter table public.repasse_parcelas enable trigger calculo;
end $$;
