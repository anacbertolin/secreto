// ✏️ Ajustar valores no dia da cirurgia (migração 0317, pedido do Dr. Gelson e da dona, 03/12/2026).
// Desconto grande ou caridade: muda o valor cobrado e os custos (sala, anestesista, auxiliar…) antes do ✔ Realizada.
// O banco (repasse_ajustar) refaz imposto, taxa do cartão, 20% da clínica, parte do médico e as parcelas, e registra quem mudou.
import { useState } from "react";
import { supabase, msgErro } from "../lib/supabase";
import { useCarregar, ok, Aviso, Carregando, Modal, Campo } from "./ui";
import { fmtDataHora, fmtMoeda } from "../lib/util";

interface Custo { id?: string; tipo: string; descricao: string; favorecido: string | null; valor: string }
interface Dados {
  id: string; numero: number; procedimento: string; medico: string; regra: string; valor_total: number; forma_pagamento: string;
  parcelas: number; imposto_pct: number; taxa_interna_pct: number | null; centro_cirurgico_pct: number; taxa_interna_total: number;
  medico_total: number; centro_cirurgico_total: number; caridade: boolean; realizada: boolean; pode: boolean;
  custos: { id: string; tipo: string; descricao: string; valor: number; favorecido: string | null }[];
  ajustes: { em: string; por: string | null; motivo: string; valor_antes: number; valor_depois: number }[];
}

const TIPOS: Record<string, string> = { sala: "Taxa de sala", anestesista: "Anestesista", auxiliar: "Auxiliar", instrumentacao: "Instrumentação", insumo: "Material/lente", outro: "Outro" };
const paraNumero = (s: string) => Number(String(s).replace(/\./g, "").replace(",", ".")) || 0;
const paraTexto = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");

export function AjusteValoresDia(props: { repasseId: string; aoFechar: () => void; aoSalvar: () => void }) {
  const d = useCarregar(async () => ok(await supabase.rpc("repasse_ajuste_ler", { p_repasse: props.repasseId })) as Dados | null, [props.repasseId]);
  if (d.carregando && !d.dados) return <Modal titulo="✏️ Ajustar valores do dia" aoFechar={props.aoFechar}><Carregando /></Modal>;
  if (!d.dados) return <Modal titulo="✏️ Ajustar valores do dia" aoFechar={props.aoFechar}><Aviso>{d.erro || "Você não pode ajustar este repasse."}</Aviso></Modal>;
  return <Formulario dados={d.dados} {...props} />;
}

function Formulario({ dados, aoFechar, aoSalvar }: { dados: Dados; aoFechar: () => void; aoSalvar: () => void }) {
  const [valor, setValor] = useState(paraTexto(Number(dados.valor_total)));
  const [custos, setCustos] = useState<Custo[]>(dados.custos.map((c) => ({ id: c.id, tipo: c.tipo, descricao: c.descricao, favorecido: c.favorecido, valor: paraTexto(Number(c.valor)) })));
  const [motivo, setMotivo] = useState("");
  const [caridade, setCaridade] = useState(false);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const misto = dados.forma_pagamento === "misto";

  // prévia (a conta oficial é a do banco)
  const v = paraNumero(valor);
  const totalCustos = custos.reduce((s, c) => s + paraNumero(c.valor), 0);
  const imposto = Math.round(v * Number(dados.imposto_pct)) / 100;
  const taxa = misto ? Number(dados.taxa_interna_total) : Math.floor(v * Number(dados.taxa_interna_pct ?? 0)) / 100;
  const sobra = Math.round((v - imposto - taxa - totalCustos) * 100) / 100;
  const centro = sobra < 0 ? sobra : Math.round(sobra * Number(dados.centro_cirurgico_pct)) / 100;
  const medico = sobra < 0 ? 0 : Math.round((sobra - centro) * 100) / 100;

  const muda = (i: number, campo: keyof Custo, valorNovo: string) => setCustos((l) => l.map((c, j) => (j === i ? { ...c, [campo]: valorNovo } : c)));
  const novo = (tipo: string) => setCustos((l) => [...l, { tipo, descricao: TIPOS[tipo], favorecido: "", valor: "" }]);

  async function salvar() {
    setErro("");
    if (motivo.trim().length < 4) return setErro("Escreva o motivo (ex.: caridade, desconto combinado com o Dr. Gelson).");
    if (sobra < 0 && !caridade) return setErro("Os custos passam do valor cobrado. Se for caridade, marque a caixinha de caridade.");
    setSalvando(true);
    const { error } = await supabase.rpc("repasse_ajustar", {
      p_repasse: dados.id, p_valor: v, p_motivo: motivo.trim(), p_caridade: caridade,
      p_custos: custos.map((c) => (c.id ? { id: c.id, valor: paraNumero(c.valor) }
        : { tipo: c.tipo, descricao: c.descricao, valor: paraNumero(c.valor), favorecido_nome: c.favorecido || null })),
    });
    setSalvando(false);
    if (error) return setErro(msgErro(error));
    aoSalvar();
  }

  return (
    <Modal titulo={`✏️ Ajustar valores do dia — repasse nº ${dados.numero}`} aoFechar={aoFechar} largo
      rodape={<><button onClick={aoFechar}>Cancelar</button>
        {dados.pode && <button className="primario" disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : "Salvar ajuste"}</button>}</>}>
      <p className="sub">{dados.procedimento} · {dados.medico}. Mude o que foi combinado no dia (desconto, caridade, sala, anestesista).
        O sistema refaz imposto, taxa do cartão, os 20% da clínica, a parte do médico e as parcelas. Fica registrado quem mudou.</p>
      {!dados.pode && <Aviso tipo="alerta">{dados.realizada
        ? "A cirurgia já está marcada como realizada: só a administração (Ana Carolina) pode ajustar agora."
        : "Este repasse não pode ser ajustado por aqui."}</Aviso>}
      <Aviso>{erro}</Aviso>
      <fieldset disabled={!dados.pode} style={{ border: 0, padding: 0, margin: 0 }}>
        <Campo rotulo={`Valor cobrado do paciente (R$)${misto ? " — pago em mais de uma forma: não muda por aqui" : ""}`}>
          <input inputMode="decimal" value={valor} disabled={misto} onChange={(e) => setValor(e.target.value)} />
        </Campo>
        <table className="tabela" style={{ marginTop: 8 }}>
          <thead><tr><th>Custo</th><th>Para quem</th><th style={{ textAlign: "right" }}>Valor (R$)</th></tr></thead>
          <tbody>
            {custos.map((c, i) => (
              <tr key={c.id ?? `novo-${i}`}>
                <td>{c.descricao}</td>
                <td>{c.id ? (c.favorecido ?? <span className="muted">clínica</span>)
                  : <input value={c.favorecido ?? ""} placeholder="Nome (ex.: Dr. Fulano)" onChange={(e) => muda(i, "favorecido", e.target.value)} />}</td>
                <td style={{ textAlign: "right" }}><input inputMode="decimal" style={{ width: 110, textAlign: "right" }} value={c.valor} onChange={(e) => muda(i, "valor", e.target.value)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="linha" style={{ gap: 6, marginTop: 6 }}>
          <span className="muted pequeno">Acrescentar:</span>
          <button className="mini" onClick={() => novo("auxiliar")}>+ Auxiliar</button>
          <button className="mini" onClick={() => novo("instrumentacao")}>+ Instrumentação</button>
          <button className="mini" onClick={() => novo("anestesista")}>+ Anestesista</button>
          <button className="mini" onClick={() => novo("outro")}>+ Outro</button>
        </div>
        <div className="painel" style={{ marginTop: 10, padding: 10 }}>
          <div className="pequeno">Valor {fmtMoeda(v)} − imposto {fmtMoeda(imposto)} − taxa do cartão {fmtMoeda(taxa)} − custos {fmtMoeda(totalCustos)} = <b>{fmtMoeda(sobra)}</b></div>
          {sobra >= 0
            ? <div>Clínica (20%): <b>{fmtMoeda(centro)}</b> · Médico: <b>{fmtMoeda(medico)}</b>{/^(gelson|max)/i.test(dados.medico) ? ` (metade para cada sócio: ${fmtMoeda(medico / 2)})` : ""}</div>
            : <div style={{ color: "#b26a00" }}>Os custos passam do valor cobrado: o médico fica com R$ 0 e a <b>clínica cobre {fmtMoeda(-sobra)}</b>.</div>}
          <div className="muted pequeno">Antes do ajuste: valor {fmtMoeda(dados.valor_total)} · médico {fmtMoeda(dados.medico_total)}.</div>
        </div>
        {sobra < 0 && <label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={caridade} onChange={(e) => setCaridade(e.target.checked)} /> <b>Caridade — a clínica cobre a diferença</b></label>}
        <Campo rotulo="Motivo do ajuste (obrigatório)">
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: caridade; desconto combinado com o Dr. Gelson" />
        </Campo>
      </fieldset>
      {dados.ajustes.length > 0 && <div className="muted pequeno" style={{ marginTop: 8 }}>
        <b>Ajustes anteriores:</b>{dados.ajustes.map((a, i) => <div key={i}>{fmtDataHora(a.em)} · {a.por?.split(" ")[0] ?? "—"} · {fmtMoeda(a.valor_antes)} → {fmtMoeda(a.valor_depois)} · {a.motivo}</div>)}
      </div>}
    </Modal>
  );
}
