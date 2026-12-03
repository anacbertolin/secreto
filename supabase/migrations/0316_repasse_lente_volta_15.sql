-- 0316 — Repasses de venda de lente lançados com 28% voltam a 15% (pedido da dona, 03/12/2026: "volte tudo para 15%").
-- Só repasses abertos com lente_avulsa e imposto ≠ 15% (3 lançados em 02/12: nº 37, 38, 39), nenhuma parcela paga ao médico.
-- O gatilho "regras" não deixa mudar valores depois de lançados; aqui ele fica desligado só durante esta correção
-- (a auditoria continua registrando). Recalcula como o lançamento: imposto, centro cirúrgico 20% e médico, e as parcelas.
do $$
declare r record; i int; n int; a numeric(12,2); c numeric(12,2); d numeric(12,2); v_imp numeric; v_hon numeric; v_cc numeric; v_med numeric;
begin
  if exists (select 1 from public.repasses x join public.repasse_parcelas p on p.repasse_id = x.id
             where x.lente_avulsa and x.imposto_pct <> 15 and x.status <> 'cancelado' and p.pago_medico_em <= current_date) then
    raise exception 'Algum desses repasses já teve parcela paga ao médico; revise à mão.';
  end if;
  alter table public.repasses disable trigger regras;
  for r in select * from public.repasses where lente_avulsa and imposto_pct <> 15 and status <> 'cancelado'
           and regra = 'geral' and forma_pagamento <> 'misto' loop
    v_imp := round(r.valor_total * 15 / 100, 2);
    v_hon := r.valor_total - v_imp - r.taxa_interna_total - r.custos_total;
    v_cc  := round(v_hon * r.centro_cirurgico_pct / 100, 2);
    v_med := v_hon - v_cc;
    update public.repasses set imposto_pct = 15, imposto_total = v_imp, centro_cirurgico_total = v_cc, medico_total = v_med where id = r.id;
    n := r.parcelas;
    for i in 1..n loop
      a := case when i = n then v_imp - trunc(v_imp / n, 2) * (n - 1) else trunc(v_imp / n, 2) end;
      c := case when i = n then v_cc  - trunc(v_cc / n, 2)  * (n - 1) else trunc(v_cc / n, 2) end;
      d := case when i = n then v_med - trunc(v_med / n, 2) * (n - 1) else trunc(v_med / n, 2) end;
      update public.repasse_parcelas set imposto = a, centro_cirurgico = c, medico = d, valor = a + taxa_interna + custos + c + d
       where repasse_id = r.id and numero = i;
    end loop;
  end loop;
  alter table public.repasses enable trigger regras;
end $$;
