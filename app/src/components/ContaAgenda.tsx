// Procedim. → Conta do paciente (guias) → TISS → Conferir, pela agenda (pedido da dona, 29/11/2026; migração 0230).
// Uma conta (atendimento) = as `contas` do mesmo agendamento; cada `contas` é UMA guia. Juntar/separar itens entre guias
// conforme a autorização do convênio. Conferir (verde) = faturado; des-conferir para corrigir.
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase, msgErro } from "../lib/supabase";
import { useCarregar, ok, Aviso, Carregando, Modal, Campo, Etiqueta } from "./ui";
import { pendencias } from "../pages/Faturamento";
import type { Agendamento, Convenio } from "../lib/dados";
import { CLINICA } from "../lib/marca";
import { conferirCarteirinha } from "../lib/carteirinha";
import { useAuth, podeExcluirFaturamento } from "../lib/auth";
import { fmtData, fmtHora, fmtMoeda, nomeExibicao } from "../lib/util";

const TIPO_GUIA: Record<string, string> = { consulta: "Guia de consulta", sadt: "Guia SP/SADT", honorarios: "Honorários", particular: "Particular" };
const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

interface Item { id: string; conta_id: string; procedimento_id: string | null; codigo: string | null; descricao: string; quantidade: number; valor_unitario: number | null; valor_total: number | null }
interface Guia {
  id: string; tipo_guia: string; status: string; lote_id: string | null; numero_guia_prestador: string; numero_guia_operadora: string | null;
  senha_autorizacao: string | null; data_autorizacao: string | null; validade_senha: string | null; carteirinha: string | null;
  validade_carteirinha: string | null; convenio_id: string | null; plano_id: string | null; profissional_id: string | null;
  solicitante_id: string | null; cid10: string | null; indicacao_clinica: string | null; observacoes: string | null;
  data_atendimento: string; valor_total: number; criado_em: string; conta_itens: Item[]; paciente_id?: string;
  pendencias?: string[];
}

async function carregarGuias(agendamentoId: string) {
  const gs = ok(await supabase.from("contas").select("*, conta_itens(*)").eq("agendamento_id", agendamentoId)
    .neq("status", "cancelada").order("criado_em")) as Guia[];
  // semáforo de cada guia (migração 0232): o que falta para conferir, pelas regras do convênio
  await Promise.all(gs.map(async (g) => {
    if (g.status !== "aberta" || !g.convenio_id) { g.pendencias = []; return; }
    const r = await supabase.rpc("guia_pendencias", { p_conta: g.id });
    g.pendencias = (r.data as string[] | null) ?? [];
  }));
  return gs;
}

// ============================================================ Procedim.
export function ProcedimAgenda({ ag, convenios, aoFechar, aoSalvar }: { ag: Agendamento; convenios: Convenio[]; aoFechar: () => void; aoSalvar: () => void }) {
  const [busca, setBusca] = useState("");
  const [soComPreco, setSoComPreco] = useState(true);
  const [abreviar, setAbreviar] = useState(true);
  const [marcados, setMarcados] = useState<Map<string, number> | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const plano = useCarregar(async () => {
    if (ag.plano_id || !ag.convenio_id) return ag.plano_id ?? null;
    const p = ok(await supabase.from("pacientes").select("convenio_id, plano_id").eq("id", ag.paciente_id).single()) as { convenio_id: string | null; plano_id: string | null };
    return p.convenio_id === ag.convenio_id ? p.plano_id : null;
  }, [ag.id]);
  const dados = useCarregar(async () => {
    if (plano.dados === undefined) return null;
    const [procs, guias] = await Promise.all([
      supabase.rpc("procedimentos_com_preco", { p_convenio: ag.convenio_id, p_plano: plano.dados, p_data: ag.inicio.slice(0, 10) })
        .then((r) => ok(r) as { id: string; codigo: string | null; descricao: string; tipo: string; valor: number | null }[]),
      carregarGuias(ag.id),
    ]);
    const atuais = new Map<string, number>();
    const conferidos = new Set<string>();
    for (const g of guias) for (const i of g.conta_itens) if (i.procedimento_id) {
      atuais.set(i.procedimento_id, Number(i.quantidade));
      if (g.status !== "aberta") conferidos.add(i.procedimento_id);
    }
    if (!marcados) setMarcados(new Map(atuais));
    return { procs, conferidos };
  }, [plano.dados]);

  const lista = useMemo(() => {
    const t = semAcento(busca.trim());
    const m = marcados ?? new Map();
    return (dados.dados?.procs ?? []).filter((p) => m.has(p.id) ||
      ((!soComPreco || p.valor !== null) && (!t || semAcento(p.descricao).includes(t) || (p.codigo ?? "").includes(t))))
      .sort((a, b) => Number(m.has(b.id)) - Number(m.has(a.id)) || a.descricao.localeCompare(b.descricao));
  }, [dados.dados, busca, soComPreco, marcados]);

  function alterna(id: string) {
    const m = new Map(marcados ?? []);
    if (m.has(id)) m.delete(id); else m.set(id, 1);
    setMarcados(m);
  }
  function qtd(id: string, v: string) {
    const n = Math.max(1, Math.round(Number(v) || 1));
    setMarcados(new Map(marcados ?? []).set(id, n));
  }
  const total = (dados.dados?.procs ?? []).reduce((s, p) => s + (marcados?.has(p.id) ? (p.valor ?? 0) * (marcados.get(p.id) ?? 1) : 0), 0);
  const conv = convenios.find((c) => c.id === ag.convenio_id);

  async function gravar() {
    setErro(""); setSalvando(true);
    const itens = [...(marcados ?? new Map()).entries()].map(([procedimento_id, quantidade]) => ({ procedimento_id, quantidade }));
    const { error } = await supabase.rpc("agenda_procedimentos", { p_agendamento: ag.id, p_itens: itens, p_abreviar: abreviar });
    setSalvando(false);
    if (error) return setErro(msgErro(error));
    aoSalvar();
  }

  return (
    <Modal largo titulo={`📋 Procedimentos — ${nomeExibicao(ag.pacientes!)} (${fmtData(ag.inicio)} ${fmtHora(ag.inicio)})`} aoFechar={aoFechar}
      rodape={<><button onClick={aoFechar}>Cancelar</button><button className="primario" disabled={salvando || !marcados} onClick={gravar}>{salvando ? "Gravando…" : "💾 Gravar"}</button></>}>
      <Aviso>{erro || plano.erro || dados.erro}</Aviso>
      <p className="muted" style={{ margin: "0 0 8px" }}>
        Convênio: <b>{conv?.nome ?? "Particular"}</b>{plano.dados ? "" : conv ? " (sem plano: preços gerais do convênio)" : ""}. Marque a consulta e os exames que o paciente fez.
      </p>
      <div className="linha" style={{ flexWrap: "wrap", gap: 12, marginBottom: 8 }}>
        <input autoFocus placeholder="🔎 Buscar (nome ou código)" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ flex: 1, minWidth: 220 }} />
        <label className="check"><input type="checkbox" checked={soComPreco} onChange={(e) => setSoComPreco(e.target.checked)} /> Só com preço neste convênio</label>
      </div>
      {!dados.dados ? <Carregando /> : (
        <div style={{ maxHeight: 380, overflowY: "auto" }}>
          <table className="tabela">
            <thead><tr><th style={{ width: 30 }}></th><th>Procedimento</th><th>Código</th><th style={{ width: 70 }}>Qt</th><th style={{ textAlign: "right" }}>Valor</th></tr></thead>
            <tbody>
              {lista.map((p) => {
                const m = marcados?.has(p.id) ?? false;
                const travado = dados.dados!.conferidos.has(p.id);
                return (
                  <tr key={p.id} className={m ? "sel" : ""} onClick={() => !travado && alterna(p.id)} style={{ cursor: travado ? "default" : "pointer" }}>
                    <td><input type="checkbox" checked={m} disabled={travado} readOnly /></td>
                    <td>{p.descricao}{travado && <> <Etiqueta cor="verde">guia conferida</Etiqueta></>}</td>
                    <td className="pequeno muted">{p.codigo}</td>
                    <td onClick={(e) => e.stopPropagation()}>{m && <input type="number" min={1} value={marcados!.get(p.id)} disabled={travado} onChange={(e) => qtd(p.id, e.target.value)} style={{ width: 56 }} />}</td>
                    <td style={{ textAlign: "right" }}>{p.valor !== null ? fmtMoeda(p.valor) : <span className="muted pequeno">sem preço</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {lista.length === 0 && <div className="vazio">Nada encontrado{soComPreco ? " com preço neste convênio (desmarque “Só com preço” para ver todos)" : ""}.</div>}
        </div>
      )}
      <div className="linha entre" style={{ marginTop: 10, flexWrap: "wrap", gap: 8 }}>
        <label className="check"><input type="checkbox" checked={abreviar} onChange={(e) => setAbreviar(e.target.checked)} /> Colocar as abreviaturas nas notas da agenda</label>
        <span>Marcados: <b>{marcados?.size ?? 0}</b> · Total da tabela: <b>{fmtMoeda(total)}</b></span>
      </div>
    </Modal>
  );
}

// ============================================================ Conta do paciente (guias)
export function ContaPacienteAgenda({ ag, convenios, aoFechar, aoMudar, aoProcedim }: {
  ag: Agendamento; convenios: Convenio[]; aoFechar: () => void; aoMudar: () => void; aoProcedim: () => void;
}) {
  const { dados, erro, carregando, recarregar } = useCarregar(() => carregarGuias(ag.id), [ag.id]);
  const exclui = podeExcluirFaturamento(useAuth().eu);
  const [e2, setE2] = useState("");
  const [tiss, setTiss] = useState<Guia | null>(null);
  const [caixa, setCaixa] = useState<Guia | null>(null);
  const conv = convenios.find((c) => c.id === ag.convenio_id);
  const guias = dados ?? [];
  const total = guias.reduce((s, g) => s + Number(g.valor_total ?? 0), 0);

  async function feito(p: PromiseLike<{ error: unknown }>) {
    setE2("");
    const { error } = await p;
    if (error) return setE2(msgErro(error));
    recarregar(); aoMudar();
  }
  const mover = (item: string, destino: string) =>
    feito(supabase.rpc("conta_mover_item", { p_item: item, p_conta: destino === "nova" ? null : destino }));
  function conferir(g: Guia) {
    const pend = g.pendencias ?? pendencias({ ...g, conta_itens: g.conta_itens } as never, conv);
    if (pend.length) return setE2(`Falta para conferir a guia nº ${g.numero_guia_prestador}: ${pend.join("; ")}. Abra o TISS da guia.`);
    feito(supabase.from("contas").update({ status: "pronta" }).eq("id", g.id));
  }
  const desconferir = (g: Guia) => feito(supabase.from("contas").update({ status: "aberta" }).eq("id", g.id));
  function desfazerParticular(g: Guia) {
    const motivo = prompt("Desfazer o faturamento particular: o lançamento sai do caixa da recepção. Qual o motivo?");
    if (motivo?.trim()) feito(supabase.rpc("conta_particular_desfazer", { p_conta: g.id, p_motivo: motivo.trim() }));
  }

  return (
    <Modal largo titulo={`🧾 Conta do paciente — ${nomeExibicao(ag.pacientes!)}`} aoFechar={aoFechar}
      rodape={<><button onClick={aoProcedim}>📋 Procedim.</button><button onClick={aoFechar}>Fechar</button></>}>
      <Aviso>{erro || e2}</Aviso>
      <p className="muted" style={{ margin: "0 0 10px" }}>
        {conv?.nome ?? "Particular"} · {fmtData(ag.inicio)} {fmtHora(ag.inicio)} · Total da conta: <b>{fmtMoeda(total)}</b>.
        Junte ou separe os itens nas guias conforme a autorização do convênio. <b>Conferir (verde) = faturado.</b>
      </p>
      {carregando && !dados ? <Carregando /> : guias.length === 0 ? (
        <div className="vazio">Sem itens ainda. Use <b>📋 Procedim.</b> para lançar a consulta e os exames.</div>
      ) : guias.map((g, n) => {
        const aberta = g.status === "aberta";
        const particular = !g.convenio_id;
        const outras = guias.filter((x) => x.id !== g.id && x.status === "aberta");
        return (
          <div key={g.id} className="secao" style={{ marginBottom: 12, borderLeft: `4px solid ${aberta ? "var(--borda, #ccc)" : "#2e7d32"}` }}>
            <div className="linha entre" style={{ flexWrap: "wrap", gap: 8 }}>
              <div>
                <b>Guia {n + 1} · {TIPO_GUIA[g.tipo_guia] ?? g.tipo_guia}</b> <span className="muted pequeno">nº {g.numero_guia_prestador}{g.numero_guia_operadora ? ` · operadora ${g.numero_guia_operadora}` : ""}{g.senha_autorizacao ? ` · senha ${g.senha_autorizacao}` : ""}</span>
                {" "}{aberta ? <Etiqueta cor="amarelo">{particular ? "a faturar" : "a conferir"}</Etiqueta>
                  : particular ? <Etiqueta cor="verde">💵 faturado · no caixa</Etiqueta> : <Etiqueta cor="verde">✅ TISS conferido</Etiqueta>}
              </div>
              <div className="linha" style={{ gap: 6 }}>
                {particular ? (aberta
                  ? <button className="mini primario" onClick={() => setCaixa(g)}>💵 Faturar e mandar ao caixa</button>
                  : g.status === "paga" && (exclui ? <button className="mini" onClick={() => desfazerParticular(g)}>↩ Desfazer</button> : <span className="muted pequeno" title="Só Soraline, Luciano e a administração desfazem">desfazer: pedir autorização</span>)
                ) : <>
                  <button className="mini" onClick={() => setTiss(g)}>TISS</button>
                  {aberta
                    ? <button className="mini primario" onClick={() => conferir(g)}>✅ Conferir TISS</button>
                    : !g.lote_id && g.status === "pronta" && <button className="mini" onClick={() => desconferir(g)}>↩ Des-conferir</button>}
                </>}
                {g.convenio_id && <Link className="botao mini-l" to={`/imprimir/guia/${g.id}`} target="_blank">🖨️ Guia</Link>}
              </div>
            </div>
            {aberta && !particular && (g.pendencias?.length
              ? <div className="pequeno" style={{ color: "#c62828", marginTop: 4 }}>🔴 Falta: {g.pendencias.join(" · ")}</div>
              : <div className="pequeno" style={{ color: "#2e7d32", marginTop: 4 }}>🟢 Pronta para conferir</div>)}
            <table className="tabela" style={{ marginTop: 6 }}>
              <tbody>
                {g.conta_itens.map((i) => (
                  <tr key={i.id}>
                    <td className="pequeno muted" style={{ width: 90 }}>{i.codigo}</td>
                    <td>{i.descricao}</td>
                    <td style={{ width: 50 }}>x{Number(i.quantidade)}</td>
                    <td style={{ textAlign: "right", width: 100 }}>{i.valor_total !== null ? fmtMoeda(i.valor_total) : <span className="muted pequeno">sem preço</span>}</td>
                    <td style={{ width: 190 }}>
                      {aberta && (
                        <select value="" onChange={(e) => e.target.value && mover(i.id, e.target.value)}>
                          <option value="">Mover para…</option>
                          {outras.map((o) => <option key={o.id} value={o.id}>Guia {guias.indexOf(o) + 1} ({TIPO_GUIA[o.tipo_guia] ?? o.tipo_guia})</option>)}
                          {g.conta_itens.length > 1 && <option value="nova">➕ Separar em guia nova</option>}
                        </select>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="pequeno" style={{ textAlign: "right" }}>Total da guia: <b>{fmtMoeda(g.valor_total ?? 0)}</b></div>
          </div>
        );
      })}
      {caixa && <FaturarParticular g={caixa} aoFechar={() => setCaixa(null)} aoSalvar={() => { setCaixa(null); recarregar(); aoMudar(); }} />}
      {tiss && <TissGuia g={tiss} ag={ag} conv={conv} aoFechar={() => setTiss(null)} aoSalvar={() => { setTiss(null); recarregar(); aoMudar(); }} />}
    </Modal>
  );
}

// ============================================================ Particular: faturar e mandar ao caixa (migração 0231)
const FORMAS: [string, string][] = [["pix", "PIX"], ["dinheiro", "Dinheiro"], ["debito", "Cartão de débito"], ["credito_vista", "Cartão de crédito à vista"], ["credito_parcelado", "Cartão de crédito parcelado"]];
function FaturarParticular({ g, aoFechar, aoSalvar }: { g: Guia; aoFechar: () => void; aoSalvar: () => void }) {
  const total = Number(g.valor_total ?? 0);
  // sugestão pela consulta escolhida na chegada ("Consulta Dinheiro/pix" ou "Consulta Cartao")
  const texto = g.conta_itens.map((i) => i.descricao).join(" ").toLowerCase();
  const [forma, setForma] = useState(/pix|dinheiro/.test(texto) ? "pix" : "");
  const [parcelas, setParcelas] = useState("2");
  const [pagador, setPagador] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function faturar() {
    setErro(""); setSalvando(true);
    const { error } = await supabase.rpc("conta_particular_faturar", { p_conta: g.id, p_forma: total > 0 ? forma : null, p_parcelas: Number(parcelas) || 2, p_pagador: pagador || null });
    setSalvando(false);
    if (error) return setErro(msgErro(error));
    aoSalvar();
  }
  return (
    <Modal titulo="💵 Faturar particular e mandar ao caixa" aoFechar={aoFechar}
      rodape={<><button onClick={aoFechar}>Cancelar</button><button className="primario" disabled={salvando || (total > 0 && !forma)} onClick={faturar}>{salvando ? "Faturando…" : "💵 Faturar"}</button></>}>
      <Aviso>{erro}</Aviso>
      <p style={{ marginTop: 0 }}>{g.conta_itens.map((i) => i.descricao).join(" + ")} · <b>{fmtMoeda(total)}</b></p>
      {total > 0 ? (
        <div className="grade g2">
          <Campo rotulo="Como o paciente pagou?" className="inteiro">
            <select value={forma} onChange={(e) => setForma(e.target.value)} autoFocus>
              <option value="">Escolha…</option>{FORMAS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Campo>
          {forma === "credito_parcelado" && <Campo rotulo="Parcelas"><input type="number" min={2} max={24} value={parcelas} onChange={(e) => setParcelas(e.target.value)} /></Campo>}
          {forma === "pix" && <Campo rotulo="Quem pagou o PIX (nome no extrato)"><input value={pagador} onChange={(e) => setPagador(e.target.value)} placeholder="se não foi o paciente" /></Campo>}
        </div>
      ) : <Aviso tipo="info">Sem cobrança (valor R$ 0,00): entra no caixa como cortesia.</Aviso>}
      <p className="muted pequeno" style={{ marginBottom: 0 }}>Entra sozinho no caixa da recepção que estiver aberto, já com o pagamento. A recepção só confere o caixa no fim do dia.</p>
    </Modal>
  );
}

// ============================================================ TISS da guia (3 abas, como na Micrologos)
function TissGuia({ g, ag, conv, aoFechar, aoSalvar }: { g: Guia; ag: Agendamento; conv?: Convenio; aoFechar: () => void; aoSalvar: () => void }) {
  const [aba, setAba] = useState<"padrao" | "executante" | "atendimento">("padrao");
  const travada = g.status !== "aberta";
  const [f, setF] = useState({
    tipo_guia: g.tipo_guia, numero_guia_operadora: g.numero_guia_operadora ?? "", senha_autorizacao: g.senha_autorizacao ?? "",
    data_autorizacao: g.data_autorizacao ?? "", validade_senha: g.validade_senha ?? "", carteirinha: g.carteirinha ?? "",
    validade_carteirinha: g.validade_carteirinha ?? "", plano_id: g.plano_id ?? "", profissional_id: g.profissional_id ?? "",
    solicitante_id: g.solicitante_id ?? "", cid10: g.cid10 ?? "", indicacao_clinica: g.indicacao_clinica ?? "", observacoes: g.observacoes ?? "",
  });
  const [erro, setErro] = useState("");
  const base = useCarregar(async () => {
    const [planos, medicos, cv] = await Promise.all([
      g.convenio_id ? supabase.from("convenio_planos").select("id, nome").eq("convenio_id", g.convenio_id).order("nome").then((r) => ok(r) as { id: string; nome: string }[]) : Promise.resolve([]),
      supabase.from("profissionais").select("id, nome, conselho, numero_conselho, uf_conselho, cbo").eq("funcao", "medico").order("nome")
        .then((r) => (r.error ? [] : (r.data as { id: string; nome: string; conselho: string | null; numero_conselho: string | null; uf_conselho: string | null; cbo: string | null }[]))),
      g.convenio_id ? supabase.from("convenios").select("*").eq("id", g.convenio_id).single().then((r) => (r.data ?? {}) as Record<string, unknown>) : Promise.resolve({} as Record<string, unknown>),
    ]);
    return { planos, medicos, cv };
  }, [g.id]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const exec = base.dados?.medicos.find((m) => m.id === f.profissional_id);

  async function salvar() {
    setErro("");
    const v: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(f)) v[k] = typeof val === "string" && val.trim() === "" ? null : typeof val === "string" ? val.trim() : val;
    if (!g.convenio_id) delete v.tipo_guia;
    const mudouCart = (f.carteirinha.trim() || null) !== (g.carteirinha || null) || (f.validade_carteirinha || null) !== (g.validade_carteirinha || null);
    if (g.convenio_id && mudouCart) {
      const err = await conferirCarteirinha(g.convenio_id, f.carteirinha);
      if (err) return setErro(err);
      // "Mudou?": carteirinha diferente da última guia deste paciente neste convênio
      const ant = await supabase.from("contas").select("carteirinha").eq("paciente_id", ag.paciente_id).eq("convenio_id", g.convenio_id)
        .neq("agendamento_id", ag.id).not("carteirinha", "is", null).order("data_atendimento", { ascending: false }).limit(1);
      const ultima = (ant.data?.[0] as { carteirinha: string } | undefined)?.carteirinha;
      const so = (t: string | null | undefined) => (t ?? "").replace(/\D/g, "");
      if (ultima && f.carteirinha.trim() && so(ultima) !== so(f.carteirinha) &&
          !confirm(`A última guia deste paciente neste convênio usou a carteirinha ${ultima}.\nO paciente trocou de carteirinha?\n\nOK = sim, usar a nova (${f.carteirinha.trim()})`)) return;
    }
    const { error } = await supabase.from("contas").update(v).eq("id", g.id);
    if (error) return setErro(msgErro(error));
    if (g.convenio_id && mudouCart) {
      // a correção vale para as outras guias abertas deste atendimento e para o cadastro do paciente
      const cart = { carteirinha: v.carteirinha ?? null, validade_carteirinha: v.validade_carteirinha ?? null };
      await supabase.from("contas").update(cart).eq("agendamento_id", ag.id).eq("convenio_id", g.convenio_id).eq("status", "aberta");
      const pac = await supabase.from("pacientes").select("convenio_id").eq("id", ag.paciente_id).single();
      if ((pac.data as { convenio_id: string | null } | null)?.convenio_id === g.convenio_id) {
        await supabase.from("pacientes").update({ convenio_carteirinha: cart.carteirinha, convenio_validade: cart.validade_carteirinha }).eq("id", ag.paciente_id);
      }
    }
    aoSalvar();
  }

  const ro = { disabled: travada };
  return (
    <Modal largo titulo={`TISS da guia nº ${g.numero_guia_prestador} — ${nomeExibicao(ag.pacientes!)}`} aoFechar={aoFechar}
      rodape={<><button onClick={aoFechar}>Fechar</button>{!travada && <button className="primario" onClick={salvar}>💾 Salvar TISS</button>}</>}>
      <Aviso>{erro || base.erro}</Aviso>
      {travada && <Aviso tipo="info">TISS conferido: para alterar, feche e use <b>↩ Des-conferir</b> na guia.</Aviso>}
      <div className="abas" style={{ marginBottom: 12 }}>
        <button className={aba === "padrao" ? "ativa" : ""} onClick={() => setAba("padrao")}>Bloco Padrão</button>
        <button className={aba === "executante" ? "ativa" : ""} onClick={() => setAba("executante")}>Executante</button>
        <button className={aba === "atendimento" ? "ativa" : ""} onClick={() => setAba("atendimento")}>Atendimento</button>
      </div>
      {aba === "padrao" && (
        <div className="grade g3">
          {g.convenio_id && (
            <Campo rotulo="Tipo da guia"><select {...ro} value={f.tipo_guia} onChange={set("tipo_guia")}>
              <option value="consulta">Consulta</option><option value="sadt">SP/SADT</option>
            </select></Campo>
          )}
          <Campo rotulo="Nº guia (prestador)"><input disabled value={g.numero_guia_prestador} /></Campo>
          <Campo rotulo="Nº guia na operadora"><input {...ro} value={f.numero_guia_operadora} onChange={set("numero_guia_operadora")} /></Campo>
          <Campo rotulo={`Senha de autorização${conv?.exige_senha ? " *" : ""}`}><input {...ro} value={f.senha_autorizacao} onChange={set("senha_autorizacao")} /></Campo>
          <Campo rotulo="Data da autorização"><input {...ro} type="date" value={f.data_autorizacao} onChange={set("data_autorizacao")} /></Campo>
          <Campo rotulo="Validade da senha"><input {...ro} type="date" value={f.validade_senha} onChange={set("validade_senha")} /></Campo>
          {g.convenio_id && <>
            <Campo rotulo="Nº da carteirinha * (corrigir aqui corrige o cadastro)"><input {...ro} value={f.carteirinha} onChange={set("carteirinha")} /></Campo>
            <Campo rotulo="Validade da carteirinha"><input {...ro} type="date" value={f.validade_carteirinha} onChange={set("validade_carteirinha")} /></Campo>
            <Campo rotulo="Plano"><select {...ro} value={f.plano_id} onChange={set("plano_id")}>
              <option value="">—</option>{(base.dados?.planos ?? []).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select></Campo>
          </>}
          <Campo rotulo="Observação (até 1.000 caracteres)" className="inteiro"><textarea {...ro} maxLength={1000} rows={3} value={f.observacoes} onChange={set("observacoes")} /></Campo>
        </div>
      )}
      {aba === "executante" && (
        <div className="grade g3">
          <Campo rotulo="Contratado executante" className="span2"><input disabled value={`${CLINICA.razaoSocial}${CLINICA.cnpj ? ` · CNPJ ${CLINICA.cnpj}` : ""}`} /></Campo>
          <Campo rotulo="Código na operadora"><input disabled value={String(base.dados?.cv.codigo_prestador ?? "")} /></Campo>
          <Campo rotulo="Registro ANS"><input disabled value={String(base.dados?.cv.registro_ans ?? "")} /></Campo>
          <Campo rotulo="Profissional executante"><select {...ro} value={f.profissional_id} onChange={set("profissional_id")}>
            <option value="">—</option>{(base.dados?.medicos ?? []).map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select></Campo>
          <Campo rotulo="Conselho / nº / UF"><input disabled value={exec ? `${exec.conselho ?? "CRM"} ${exec.numero_conselho ?? ""} ${exec.uf_conselho ?? ""}` : ""} /></Campo>
          <Campo rotulo="CBO"><input disabled value={exec?.cbo ?? ""} /></Campo>
          {f.tipo_guia === "sadt" && (
            <Campo rotulo="Médico solicitante"><select {...ro} value={f.solicitante_id} onChange={set("solicitante_id")}>
              <option value="">— o mesmo executante —</option>{(base.dados?.medicos ?? []).map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select></Campo>
          )}
          <p className="muted pequeno inteiro" style={{ margin: 0 }}>Dados da clínica, CNES e endereço vêm do cadastro do convênio (Cadastros → Convênios) e saem sozinhos na guia e no XML.</p>
        </div>
      )}
      {aba === "atendimento" && (
        <div className="grade g3">
          <Campo rotulo="Data do atendimento"><input disabled value={fmtData(g.data_atendimento)} /></Campo>
          <Campo rotulo="Tipo de consulta"><input disabled value={ag.primeira_vez ? "Primeira consulta" : "Seguimento"} /></Campo>
          <Campo rotulo="CID-10"><input {...ro} value={f.cid10} onChange={set("cid10")} placeholder="Ex.: H25.1" /></Campo>
          <Campo rotulo="Indicação clínica" className="inteiro"><input {...ro} value={f.indicacao_clinica} onChange={set("indicacao_clinica")} /></Campo>
          <table className="tabela inteiro">
            <thead><tr><th>Código</th><th>Procedimento</th><th>Qt</th><th style={{ textAlign: "right" }}>Valor</th></tr></thead>
            <tbody>{g.conta_itens.map((i) => <tr key={i.id}><td>{i.codigo}</td><td>{i.descricao}</td><td>{Number(i.quantidade)}</td><td style={{ textAlign: "right" }}>{i.valor_total !== null ? fmtMoeda(i.valor_total) : "—"}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}
