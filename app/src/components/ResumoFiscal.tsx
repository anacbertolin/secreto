// Resumo fiscal do mês (migração 0238): impostos calculados a partir das notas emitidas pelo sistema, para conferir
// as guias do contador. Pedido do Dr. Gelson/dona (29/11/2026) — "depender o mínimo do contador".
import { useState } from "react";
import { supabase } from "../lib/supabase";
import { useCarregar, ok, Aviso, Carregando, Modal, Campo } from "./ui";
import { fmtMoeda } from "../lib/util";

interface Imposto { imposto: string; valor: number; como: string; vence: string; trimestral?: boolean }
interface Resumo {
  mes: string; ambiente: string; trimestre_inicio: string;
  receita: { servicos: number; produtos: number; total: number; notas_servico: number; notas_produto: number; com_retencao: number };
  impostos: Imposto[]; retencoes: { irrf: number; pis: number; cofins: number; csll: number };
  icms_compras: { valor: number; notas: number }; avisos: string[];
}

const NOME_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function ResumoFiscal({ aoFechar }: { aoFechar: () => void }) {
  const hoje = new Date();
  const [mes, setMes] = useState(`${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`);
  const { dados: r, erro, carregando } = useCarregar(async () => ok(await supabase.rpc("fiscal_resumo", { p_mes: `${mes}-01` })) as Resumo, [mes]);
  const mensais = r?.impostos.filter((i) => !i.trimestral) ?? [];
  const trimestrais = r?.impostos.filter((i) => i.trimestral) ?? [];
  const [a, m] = mes.split("-").map(Number);
  const tri = Math.floor((m - 1) / 3);

  return (
    <Modal titulo="📊 Resumo fiscal do mês" largo aoFechar={aoFechar}
      rodape={<><button onClick={() => window.print()}>🖨️ Imprimir</button><button onClick={aoFechar}>Fechar</button></>}>
      <p className="muted pequeno" style={{ marginTop: 0 }}>Quanto a clínica deve de imposto, calculado pelas notas que o sistema emitiu.
        Use para <b>conferir as guias que o contador manda</b>: se o valor da guia for bem diferente, pergunte o porquê.</p>
      <Campo rotulo="Mês"><input type="month" value={mes} onChange={(e) => setMes(e.target.value)} style={{ width: 200 }} /></Campo>
      <Aviso>{erro}</Aviso>
      {carregando && !r ? <Carregando /> : r && (
        <div>
          {r.avisos.map((t, i) => <Aviso key={i} tipo={/TESTE/.test(t) ? "alerta" : "info"}>{t}</Aviso>)}
          <div className="cartoes">
            <div className="cartao"><div className="num">{fmtMoeda(r.receita.servicos)}</div><div className="rot">Serviços ({r.receita.notas_servico} notas)</div></div>
            <div className="cartao"><div className="num">{fmtMoeda(r.receita.produtos)}</div><div className="rot">Lentes ({r.receita.notas_produto} notas)</div></div>
            <div className="cartao"><div className="num">{fmtMoeda(r.receita.total)}</div><div className="rot">Total de {NOME_MES[m - 1]}/{a}</div></div>
          </div>
          <h3>Impostos de {NOME_MES[m - 1]}/{a}</h3>
          <TabelaImpostos lista={mensais} />
          <h3>Impostos do {tri + 1}º trimestre de {a} <span className="muted pequeno">({NOME_MES[tri * 3]} a {NOME_MES[tri * 3 + 2]}, somando até agora)</span></h3>
          <TabelaImpostos lista={trimestrais} />
          <h3>Outras informações</h3>
          <ul className="pequeno">
            <li>Impostos retidos pelos convênios neste mês (já descontados acima): IR {fmtMoeda(r.retencoes.irrf)} · PIS {fmtMoeda(r.retencoes.pis)} ·
              COFINS {fmtMoeda(r.retencoes.cofins)} · CSLL {fmtMoeda(r.retencoes.csll)}. Peça ao convênio o <b>comprovante de retenção</b> — sem ele não dá para descontar.</li>
            <li>ICMS nas notas de compra do mês: {fmtMoeda(r.icms_compras.valor)} ({r.icms_compras.notas} notas). Só pode ser descontado o ICMS das lentes que foram
              <b> revendidas</b> com nota de lente; material usado na cirurgia não dá desconto.</li>
          </ul>
        </div>
      )}
    </Modal>
  );
}

function TabelaImpostos({ lista }: { lista: Imposto[] }) {
  const total = lista.reduce((s, i) => s + Number(i.valor), 0);
  return (
    <div className="rolagem">
      <table className="tabela">
        <thead><tr><th>Imposto</th><th style={{ textAlign: "right" }}>Valor</th><th>Como foi calculado</th><th>Vencimento</th></tr></thead>
        <tbody>
          {lista.map((i) => (
            <tr key={i.imposto}><td><b>{i.imposto}</b></td><td style={{ textAlign: "right" }}>{fmtMoeda(i.valor)}</td>
              <td className="pequeno">{i.como}</td><td className="pequeno">{i.vence}</td></tr>
          ))}
          <tr><td><b>Total</b></td><td style={{ textAlign: "right" }}><b>{fmtMoeda(total)}</b></td><td /><td /></tr>
        </tbody>
      </table>
    </div>
  );
}
