// 💼 Caixa do Administrativo ("cofre do Luciano") — migração 0291 (pedido da dona, 02/12/2026).
// O dinheiro em espécie dos caixas da recepção e da Orientação Cirúrgica entra sozinho quando o caixa é APROVADO.
// Daqui saem os pagamentos feitos com esse dinheiro e os depósitos no banco. Não deixa pagar mais que o saldo.
// Quem vê: visão completa do caixa (Luciano, Soraline, Andrea e administração).
import { useState } from "react";
import { Link } from "react-router-dom";
import { supabase, msgErro } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useCarregar, ok, Aviso, Carregando, Etiqueta, Modal, Campo } from "../components/ui";
import { fmtData, fmtDataHora, fmtMoeda, isoDia } from "../lib/util";
import { lerValor, mascaraValor } from "./Caixa";

interface Mov {
  id: string; data: string; tipo: "saldo_inicial" | "entrada_caixa" | "pagamento" | "deposito"; valor: number; caixa_id: string | null;
  descricao: string; beneficiario: string | null; comprovante_path: string | null; cancelado: boolean; motivo_cancelamento: string | null;
  criado_em: string; profissionais: { nome: string } | null;
}
interface CaixaPend {
  id: string; data: string; setor: string; status: string; fundo_troco: number; contado_dinheiro: number | null; dinheiro_recebido: number | null;
  caixa_saidas: { valor: number; tipo: string; cancelado: boolean }[];
}
const TIPOS: Record<Mov["tipo"], { rotulo: string; entra: boolean }> = {
  saldo_inicial: { rotulo: "🏁 Saldo inicial", entra: true },
  entrada_caixa: { rotulo: "➕ Entrada de caixa aprovado", entra: true },
  pagamento: { rotulo: "➖ Retirada", entra: false }, // nome na tela: "Retirada do caixa" (pedido da dona, 03/12)
  deposito: { rotulo: "🏦 Depósito no banco", entra: false },
};
const num = { textAlign: "right" as const, fontVariantNumeric: "tabular-nums" as const };
const n2 = (v: number) => Math.round(v * 100) / 100;

/** dinheiro que entra quando o caixa for aprovado (mesma conta do banco: contado − fundo que ficou + entregas do dia) */
function valorDoCaixa(c: CaixaPend) {
  const s = (t: string) => c.caixa_saidas.filter((x) => !x.cancelado && x.tipo === t).reduce((a, x) => a + Number(x.valor), 0);
  return Math.max(0, n2(Number(c.dinheiro_recebido ?? c.contado_dinheiro ?? 0) - (Number(c.fundo_troco) - s("entrega_fundo")) + s("entrega_adm")));
}

export default function CaixaAdministrativo() {
  const { eu } = useAuth();
  const [versao, setVersao] = useState(0);
  const recarregar = () => setVersao((v) => v + 1);
  const { dados, erro, carregando } = useCarregar(async () => {
    const [movs, saldo, pend] = await Promise.all([
      supabase.from("adm_caixa_movimentos").select("*, profissionais:criado_por(nome)").order("data", { ascending: false }).order("criado_em", { ascending: false }).limit(500)
        .then((r) => ok(r) as unknown as Mov[]),
      supabase.rpc("adm_caixa_saldo").then((r) => (r.error ? 0 : Number(r.data ?? 0))),
      supabase.from("caixas").select("id, data, setor, status, fundo_troco, contado_dinheiro, dinheiro_recebido, caixa_saidas(valor, tipo, cancelado)")
        .in("status", ["fechado", "dinheiro_conferido", "conferido"]).gte("data", "2026-12-02").order("data")
        .then((r) => (r.error ? [] : (r.data as unknown as CaixaPend[]))),
    ]);
    return { movs, saldo, pend };
  }, [versao]);
  const [modal, setModal] = useState<"" | "pagamento" | "deposito">("");
  const [erroAcao, setErroAcao] = useState("");
  const [busca, setBusca] = useState("");

  if (carregando && !dados) return <Carregando />;
  if (erro || !dados) return <Aviso>{erro || "Sem acesso."}</Aviso>;
  const { movs, saldo, pend } = dados;
  const temInicial = movs.some((m) => m.tipo === "saldo_inicial" && !m.cancelado);
  const aEntrar = n2(pend.reduce((a, c) => a + valorDoCaixa(c), 0));
  const visiveis = movs.filter((m) => !busca.trim() || `${m.descricao} ${m.beneficiario ?? ""}`.toLowerCase().includes(busca.trim().toLowerCase()));

  async function cancelar(m: Mov) {
    setErroAcao("");
    const motivo = window.prompt(`Cancelar "${m.descricao}" (${fmtMoeda(m.valor)})? Escreva o motivo:`);
    if (motivo === null) return;
    const { error } = await supabase.rpc("adm_caixa_cancelar", { p_id: m.id, p_motivo: motivo });
    if (error) setErroAcao(msgErro(error)); else recarregar();
  }
  async function verComprovante(path: string) {
    const { data, error } = await supabase.storage.from("adm-comprovantes").createSignedUrl(path, 600);
    if (error || !data) return setErroAcao("Não consegui abrir o comprovante.");
    window.open(data.signedUrl, "_blank");
  }

  return (
    <div>
      <div className="cabecalho">
        <div>
          <h1>💼 Caixa do Administrativo</h1>
          <p className="sub" style={{ margin: 0 }}>Dinheiro em espécie dos caixas aprovados (recepção e Orientação Cirúrgica) e as retiradas feitas com ele.</p>
        </div>
        <div className="linha nao-imprimir">
          <Link to="/caixa"><button>← Caixas</button></Link>
          <button onClick={() => window.print()}>🖨️ Imprimir</button>
        </div>
      </div>
      <Aviso>{erroAcao}</Aviso>

      {!temInicial && <SaldoInicial pagamentosHoje={movs.filter((m) => !m.cancelado && !TIPOS[m.tipo].entra).reduce((a, m) => a + Number(m.valor), 0)} aoSalvar={recarregar} />}

      <div className="cartoes">
        <div className="cartao"><div className="rot">💰 Saldo em dinheiro agora</div><div className="num" style={{ color: saldo < 0 ? "#c62828" : undefined }}>{fmtMoeda(saldo)}</div>
          <div className="pequeno muted">é o que deve estar guardado</div></div>
        <div className="cartao"><div className="rot">⏳ A entrar quando aprovar</div><div className="num" style={{ fontSize: "1.5rem" }}>{fmtMoeda(aEntrar)}</div>
          <div className="pequeno muted">{pend.length} caixa(s) ainda não aprovado(s)</div></div>
      </div>

      {pend.length > 0 && (
        <div className="painel nao-imprimir" style={{ marginBottom: 16 }}>
          <h3 style={{ marginTop: 0 }}>Caixas esperando aprovação</h3>
          <p className="pequeno muted" style={{ marginTop: 0 }}>O dinheiro só entra aqui depois que o caixa é <b>aprovado</b>. Aprove antes de fazer a retirada.</p>
          <ul className="lista-simples">
            {pend.map((c) => (
              <li key={c.id}><Link to={`/caixa/${c.id}`}>Caixa {c.setor === "orientacao" ? "da Orientação" : "da recepção"} de {fmtData(c.data)}</Link>
                {" "}· {c.status === "conferido" ? <Etiqueta cor="roxo">conferido · falta aprovar</Etiqueta> : <Etiqueta cor="amarelo">em conferência</Etiqueta>}
                {" "}· entra <b>{fmtMoeda(valorDoCaixa(c))}</b></li>
            ))}
          </ul>
        </div>
      )}

      <div className="linha nao-imprimir" style={{ marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
        <button className="primario" style={{ fontSize: "1.05rem", padding: "10px 18px" }} disabled={!temInicial} onClick={() => setModal("pagamento")}>➖ Retirada do caixa</button>
        <button style={{ fontSize: "1.05rem", padding: "10px 18px" }} disabled={!temInicial} onClick={() => setModal("deposito")}>🏦 Depósito no banco</button>
        <input placeholder="🔎 Procurar" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ marginLeft: "auto", minWidth: 200 }} />
      </div>

      <div className="painel rolagem">
        <h3 style={{ marginTop: 0 }}>Movimentos</h3>
        {visiveis.length === 0 ? <div className="vazio">Nenhum movimento ainda.</div> : (
          <table className="tabela">
            <thead><tr><th>Data</th><th>Tipo</th><th>Descrição</th><th style={num}>Valor</th><th>Lançou</th><th className="nao-imprimir"></th></tr></thead>
            <tbody>
              {visiveis.map((m) => (
                <tr key={m.id} style={{ opacity: m.cancelado ? 0.5 : 1 }}>
                  <td>{fmtData(m.data)}<div className="pequeno muted">{fmtDataHora(m.criado_em)}</div></td>
                  <td>{TIPOS[m.tipo].rotulo}</td>
                  <td style={{ textDecoration: m.cancelado ? "line-through" : undefined }}>
                    {m.caixa_id ? <Link to={`/caixa/${m.caixa_id}`}>{m.descricao}</Link> : m.descricao}
                    {m.beneficiario && <div className="pequeno muted">para: {m.beneficiario}</div>}
                    {m.cancelado && <div className="pequeno"><Etiqueta cor="cinza">cancelado</Etiqueta> {m.motivo_cancelamento}</div>}
                  </td>
                  <td style={{ ...num, color: TIPOS[m.tipo].entra ? "var(--verde, #1a7f37)" : "#c62828" }}><b>{TIPOS[m.tipo].entra ? "+" : "−"} {fmtMoeda(m.valor)}</b></td>
                  <td>{m.profissionais?.nome?.split(" ")[0] ?? "—"}</td>
                  <td className="nao-imprimir" style={{ whiteSpace: "nowrap" }}>
                    {m.comprovante_path && <button className="mini" onClick={() => verComprovante(m.comprovante_path!)}>📎 Comprovante</button>}
                    {!m.cancelado && m.tipo !== "entrada_caixa" && <button className="mini" onClick={() => cancelar(m)}>Cancelar</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {modal && <NovoMovimento tipo={modal} saldo={saldo} eu={eu?.id ?? ""} aoFechar={() => setModal("")} aoSalvar={() => { setModal(""); recarregar(); }} />}
    </div>
  );
}

function SaldoInicial({ pagamentosHoje, aoSalvar }: { pagamentosHoje: number; aoSalvar: () => void }) {
  const [v, setV] = useState("");
  const [erro, setErro] = useState("");
  async function salvar() {
    const x = lerValor(v);
    if (x === null) return setErro("Digite quanto dinheiro está guardado agora.");
    if (!window.confirm(`Confirma: agora há ${fmtMoeda(x)} em dinheiro guardado no administrativo?`)) return;
    const { error } = await supabase.rpc("adm_caixa_saldo_inicial", { p_agora: x });
    if (error) setErro(msgErro(error)); else aoSalvar();
  }
  return (
    <div className="painel" style={{ marginBottom: 16, borderLeft: "4px solid #b26a00" }}>
      <h3 style={{ marginTop: 0 }}>🏁 Primeiro passo: quanto dinheiro está guardado agora?</h3>
      <p style={{ marginTop: 0 }}>Conte o dinheiro que está com o administrativo <b>neste momento</b> e digite abaixo.
        {pagamentosHoje > 0 && <> As retiradas já registradas aqui ({fmtMoeda(pagamentosHoje)}) são considerados sozinhos — digite só o que tem <b>agora</b>.</>}</p>
      <Aviso>{erro}</Aviso>
      <div className="linha" style={{ gap: 8 }}>
        <input inputMode="decimal" value={v} onChange={(e) => setV(mascaraValor(e.target.value))} placeholder="0,00" style={{ maxWidth: 180 }} />
        <button className="primario" onClick={salvar}>Salvar saldo inicial</button>
      </div>
    </div>
  );
}

function NovoMovimento({ tipo, saldo, aoFechar, aoSalvar }: { tipo: "pagamento" | "deposito"; saldo: number; eu: string; aoFechar: () => void; aoSalvar: () => void }) {
  const [f, setF] = useState({ valor: "", descricao: tipo === "deposito" ? "Depósito no banco" : "", beneficiario: "", data: isoDia(new Date()) });
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    setErro("");
    const v = lerValor(f.valor);
    if (v === null || v <= 0) return setErro("Informe o valor.");
    if (v > saldo + 0.004) return setErro(`O Caixa do Administrativo só tem ${fmtMoeda(saldo)}. Aprove o caixa antes de retirar.`);
    if (f.descricao.trim().length < 2) return setErro(tipo === "deposito" ? "Escreva o banco/conta." : "Escreva o que foi feito com o dinheiro.");
    setSalvando(true);
    let caminho: string | null = null;
    if (arquivo) {
      caminho = `${f.data.slice(0, 7)}/${crypto.randomUUID()}-${arquivo.name.replace(/[^\w.-]+/g, "_")}`;
      const up = await supabase.storage.from("adm-comprovantes").upload(caminho, arquivo, { contentType: arquivo.type || undefined });
      if (up.error) { setSalvando(false); return setErro("Não consegui enviar o comprovante: " + msgErro(up.error)); }
    }
    const { error } = await supabase.rpc("adm_caixa_lancar", {
      p_tipo: tipo, p_valor: v, p_descricao: f.descricao, p_beneficiario: f.beneficiario, p_comprovante: caminho, p_data: f.data,
    });
    setSalvando(false);
    if (error) return setErro(msgErro(error));
    aoSalvar();
  }
  return (
    <Modal titulo={tipo === "deposito" ? "🏦 Depósito no banco" : "➖ Retirada do caixa"} aoFechar={aoFechar}
      rodape={<><button onClick={aoFechar}>Cancelar</button><button className="primario" disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : "Salvar"}</button></>}>
      <Aviso>{erro}</Aviso>
      <p className="pequeno muted" style={{ marginTop: 0 }}>Saldo agora: <b>{fmtMoeda(saldo)}</b></p>
      <div className="grade g2">
        <Campo rotulo="Valor (R$)"><input inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: mascaraValor(e.target.value) })} autoFocus /></Campo>
        <Campo rotulo="Data"><input type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></Campo>
        <Campo rotulo={tipo === "deposito" ? "Banco / conta" : "O que foi feito com o dinheiro"} className="inteiro">
          <input value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder={tipo === "deposito" ? "Ex.: Itaú — conta da clínica" : "Ex.: pagamento do segurança, água, lanche pedido pelo médico, suco para o centro cirúrgico"} /></Campo>
        {tipo === "pagamento" && <Campo rotulo="Para quem / onde (opcional)" className="inteiro"><input value={f.beneficiario} onChange={(e) => setF({ ...f, beneficiario: e.target.value })} placeholder="Ex.: Segurança Leitão, padaria, mercado" /></Campo>}
        <Campo rotulo={tipo === "deposito" ? "Foto do comprovante do depósito (opcional)" : "Foto do recibo ou da nota (recomendado)"} className="inteiro">
          <input type="file" accept="image/*,application/pdf" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} /></Campo>
      </div>
      {tipo === "pagamento" && <p className="pequeno muted">Guarde sempre o recibo ou a nota (tire a foto acima) — principalmente de médicos e da empresa de segurança.</p>}
    </Modal>
  );
}
