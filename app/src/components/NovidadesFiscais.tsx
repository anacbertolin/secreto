// Atualizações fiscais escritas pela tarefa semanal do Claude (migração 0239; pedido da dona/Dr. Gelson, 29/11/2026).
import { useState } from "react";
import { supabase, msgErro } from "../lib/supabase";
import { useCarregar, ok, Aviso, Etiqueta } from "./ui";
import { fmtData } from "../lib/util";

interface Novidade { id: string; titulo: string; resumo: string; impacto: string | null; acao: string | null; urgencia: string;
  fonte_url: string | null; resolvida: boolean; criado_em: string }

const URG: Record<string, { rotulo: string; cor: string; ordem: number }> = {
  urgente: { rotulo: "🔴 urgente", cor: "vermelho", ordem: 0 },
  economia: { rotulo: "💰 economia", cor: "verde", ordem: 1 },
  importante: { rotulo: "🟡 importante", cor: "amarelo", ordem: 2 },
  info: { rotulo: "ℹ️ informação", cor: "cinza", ordem: 3 },
};

export function NovidadesFiscais() {
  const [verResolvidas, setVerResolvidas] = useState(false);
  const [erro, setErro] = useState("");
  const { dados, recarregar } = useCarregar(async () => ok(await supabase.from("fiscal_novidades").select("*")
    .order("criado_em", { ascending: false }).limit(100)) as Novidade[], []);
  const lista = (dados ?? []).filter((n) => verResolvidas || !n.resolvida)
    .sort((a, b) => Number(a.resolvida) - Number(b.resolvida) || (URG[a.urgencia]?.ordem ?? 9) - (URG[b.urgencia]?.ordem ?? 9));
  if (!dados) return null;
  async function marcar(n: Novidade) {
    setErro("");
    const { error } = await supabase.rpc("fiscal_novidade_resolver", { p_id: n.id, p_resolvida: !n.resolvida });
    if (error) return setErro(msgErro(error));
    recarregar();
  }
  return (
    <details className="painel" open style={{ marginBottom: 12 }}>
      <summary><b>📰 Atualizações fiscais do Claude</b> <span className="muted pequeno">— toda segunda-feira o Claude confere mudanças de impostos que afetem a clínica
        ({dados.filter((n) => !n.resolvida).length} em aberto)</span></summary>
      <Aviso>{erro}</Aviso>
      {lista.length === 0 && <p className="muted pequeno">Nada em aberto.</p>}
      {lista.map((n) => (
        <div key={n.id} style={{ borderTop: "1px solid var(--borda, #ddd)", padding: "8px 0", opacity: n.resolvida ? 0.6 : 1 }}>
          <div className="linha" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
            <span><Etiqueta cor={URG[n.urgencia]?.cor ?? "cinza"}>{URG[n.urgencia]?.rotulo ?? n.urgencia}</Etiqueta> <b>{n.titulo}</b>
              <span className="muted pequeno"> · {fmtData(n.criado_em)}</span></span>
            <button className="mini" onClick={() => marcar(n)}>{n.resolvida ? "↩ reabrir" : "✔ resolvido"}</button>
          </div>
          <div className="pequeno">{n.resumo}</div>
          {n.impacto && <div className="pequeno"><b>Para a clínica:</b> {n.impacto}</div>}
          {n.acao && <div className="pequeno"><b>O que fazer:</b> {n.acao}</div>}
          {n.fonte_url && <div className="pequeno"><a href={n.fonte_url} target="_blank" rel="noreferrer">Fonte</a></div>}
        </div>
      ))}
      <label className="pequeno"><input type="checkbox" checked={verResolvidas} onChange={(e) => setVerResolvidas(e.target.checked)} /> mostrar resolvidas</label>
    </details>
  );
}
