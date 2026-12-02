// Boletos com o código (linha digitável) — migração 0278 (pedido da dona, 02/12/2026).
// Os boletos em PDF que chegam no e-mail Financeiro entram sozinhos (função Edge "boletos"); aqui também dá para
// colar a linha digitável ou anexar o PDF (ex.: Alcon, que só dá o boleto no portal deles).
import { useState } from "react";
import { supabase, msgErro } from "../lib/supabase";
import { Aviso, Modal, Campo } from "./ui";
import { fmtData, fmtMoeda } from "../lib/util";

export interface Boleto {
  id: string; linha: string; tipo: "bancario" | "arrecadacao" | "avulsa"; banco: string | null; valor: number | null; vencimento: string | null;
  beneficiario: string | null; origem: "email" | "manual"; arquivo: string | null; pago_em: string | null; ignorado: boolean;
  beneficiario_doc: string | null; itau_remessa_id: string | null; itau_enviado_em: string | null;
  descricao: string | null; forma: string | null; referencia: string | null;
  /** Por que pode ser golpe (0295); nulo = sem suspeita ou já confirmada. */
  suspeita?: string | null;
}

export const fmtDoc = (d: string | null) => !d ? "" : d.length === 14
  ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");

const BANCOS: Record<string, string> = { "001": "Banco do Brasil", "033": "Santander", "104": "Caixa", "237": "Bradesco", "341": "Itaú",
  "745": "Citibank", "077": "Inter", "260": "Nubank", "748": "Sicredi", "756": "Sicoob", "422": "Safra", "208": "BTG", "212": "Original" };
export const nomeBanco = (b: string | null) => (b ? BANCOS[b] ?? `banco ${b}` : "conta/tributo");

export function fmtLinha(l: string): string {
  if (l.length === 47) return `${l.slice(0, 5)}.${l.slice(5, 10)} ${l.slice(10, 15)}.${l.slice(15, 21)} ${l.slice(21, 26)}.${l.slice(26, 32)} ${l[32]} ${l.slice(33)}`;
  if (l.length === 48) return [0, 12, 24, 36].map((i) => `${l.slice(i, i + 11)}-${l[i + 11]}`).join(" ");
  return l;
}

/** Linha digitável (47 ou 48 números) → os 44 números do código de barras. */
export function codigoDeBarras(l: string): string | null {
  const d = l.replace(/\D/g, "");
  if (d.length === 47) return d.slice(0, 4) + d[32] + d.slice(33, 47) + d.slice(4, 9) + d.slice(10, 20) + d.slice(21, 31);
  if (d.length === 48) return [0, 12, 24, 36].map((i) => d.slice(i, i + 11)).join("");
  if (d.length === 44) return d;
  return null;
}

// "Intercalado 2 de 5" (padrão FEBRABAN dos boletos): N = barra fina, W = barra larga (3x)
const ITF = ["NNWWN", "WNNNW", "NWNNW", "WWNNN", "NNWNW", "WNWNN", "NWWNN", "NNNWW", "WNNWN", "NWNWN"];

/** Desenha o código de barras (SVG) para ler com a câmera do celular, como num boleto de papel. */
export function BarrasBoleto({ codigo, altura = 120 }: { codigo: string; altura?: number }) {
  const n = 2, w = 6, margem = 30; // tamanhos em "pontos"; o SVG estica para a largura da tela
  const larguras: number[] = [n, n, n, n]; // início: barra, espaço, barra, espaço (finos)
  for (let i = 0; i + 1 < codigo.length; i += 2) {
    const a = ITF[Number(codigo[i])], b = ITF[Number(codigo[i + 1])];
    for (let k = 0; k < 5; k++) larguras.push(a[k] === "W" ? w : n, b[k] === "W" ? w : n);
  }
  larguras.push(w, n, n); // fim: barra larga, espaço fino, barra fina
  let x = margem;
  const barras: { x: number; l: number }[] = [];
  larguras.forEach((l, i) => { if (i % 2 === 0) barras.push({ x, l }); x += l; });
  const total = x + margem;
  return (
    <svg viewBox={`0 0 ${total} ${altura}`} width="100%" preserveAspectRatio="none" role="img" aria-label="Código de barras do boleto"
      style={{ background: "#fff", display: "block", maxHeight: 220 }}>
      <rect x={0} y={0} width={total} height={altura} fill="#fff" />
      {barras.map((b, i) => <rect key={i} x={b.x} y={0} width={b.l} height={altura} fill="#000" />)}
    </svg>
  );
}

function VerBarras({ b, aoFechar }: { b: Boleto; aoFechar: () => void }) {
  const codigo = codigoDeBarras(b.linha);
  return (
    <Modal titulo="📷 Código de barras" aoFechar={aoFechar} largo rodape={<button onClick={aoFechar}>Fechar</button>}>
      <p className="sub">Abra o app do banco no celular, escolha <b>pagar com código de barras</b> e aponte a câmera para a tela.
        Se não ler, aumente o brilho da tela ou deite o celular.</p>
      {codigo ? <div style={{ background: "#fff", padding: "24px 12px" }}><BarrasBoleto codigo={codigo} /></div>
        : <Aviso>Não consegui montar o código de barras deste boleto. Use o 📋 Copiar.</Aviso>}
      <p className="pequeno" style={{ marginTop: 8 }}>{b.beneficiario ?? ""} · {valorBoleto(b)}{b.vencimento ? ` · vence ${fmtData(b.vencimento)}` : ""}</p>
      <code className="pequeno" style={{ wordBreak: "break-all" }}>{fmtLinha(b.linha)}</code>
    </Modal>
  );
}

/** Código do boleto com 📋 Copiar, 📷 Código de barras e 📄 Ver boleto. */
export function CodigoBoleto({ b, aoMudar, docNota }: { b: Boleto; aoMudar?: () => void; docNota?: string | null }) {
  const [copiado, setCopiado] = useState(false);
  const [barras, setBarras] = useState(false);
  async function definirDoc() {
    const d = window.prompt(`CNPJ (ou CPF) de quem recebe este boleto — está no PDF, perto de "Beneficiário":`, docNota ?? "");
    if (!d) return;
    const { error } = await supabase.rpc("boleto_definir_doc", { p_id: b.id, p_doc: d, p_beneficiario: null });
    if (error) return alert(msgErro(error));
    aoMudar?.();
  }
  async function copiar() {
    try { await navigator.clipboard.writeText(b.linha); setCopiado(true); setTimeout(() => setCopiado(false), 2000); }
    catch { window.prompt("Copie o código:", b.linha); }
  }
  async function ver() {
    if (!b.arquivo) return;
    const { data, error } = await supabase.storage.from("boletos").createSignedUrl(b.arquivo, 120);
    if (error || !data) return alert(msgErro(error));
    window.open(data.signedUrl, "_blank", "noopener");
  }
  return (
    <div>
      <code className="pequeno" style={{ wordBreak: "break-all" }}>{fmtLinha(b.linha)}</code>
      <div className="linha" style={{ gap: 4, marginTop: 2 }}>
        <button className="mini primario" onClick={copiar}>{copiado ? "✓ Copiado" : "📋 Copiar"}</button>
        {codigoDeBarras(b.linha) && <button className="mini" title="Mostra o código de barras para ler com o celular" onClick={() => setBarras(true)}>📷 Código de barras</button>}
        {b.arquivo && <button className="mini" onClick={ver}>📄 Ver boleto</button>}
        <span className="muted pequeno">{nomeBanco(b.banco)}</span>
        {b.tipo === "bancario" && (b.beneficiario_doc
          ? <span className="muted pequeno">· CNPJ {fmtDoc(b.beneficiario_doc)}</span>
          : docNota ? <span className="muted pequeno">· CNPJ da nota {fmtDoc(docNota)}</span>
          : aoMudar && <button className="mini" title="O Itaú exige o CNPJ de quem recebe" onClick={definirDoc}>⚠️ CNPJ</button>)}
      </div>
      {barras && <VerBarras b={b} aoFechar={() => setBarras(false)} />}
    </div>
  );
}

/** Colar a linha digitável ou anexar o PDF. */
export function AdicionarBoleto(props: { aoFechar: () => void; aoSalvar: () => void; sugestao?: { beneficiario: string; vencimento: string; doc?: string | null } }) {
  const [codigo, setCodigo] = useState("");
  const [benef, setBenef] = useState(props.sugestao?.beneficiario ?? "");
  const [doc, setDoc] = useState(props.sugestao?.doc ?? "");
  const [venc, setVenc] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const digitos = codigo.replace(/\D/g, "");
  const arrecadacao = digitos.startsWith("8");

  async function salvar() {
    setErro(""); setSalvando(true);
    try {
      if (arquivo) {
        const f = new FormData();
        f.append("arquivo", arquivo); f.append("beneficiario", benef); if (venc) f.append("vencimento", venc);
        if (doc.replace(/\D/g, "")) f.append("beneficiario_doc", doc.replace(/\D/g, ""));
        const { data, error } = await supabase.functions.invoke("boletos", { body: f });
        if (error) {
          let m = msgErro(error);
          try { m = (await (error as { context?: Response }).context?.json())?.erro ?? m; } catch { /* segue */ }
          throw new Error(m);
        }
        if (data?.erro) throw new Error(data.erro);
      } else {
        const { error } = await supabase.rpc("boleto_adicionar", { p_codigo: codigo, p_beneficiario: benef, p_vencimento: venc || null, p_doc: doc || null });
        if (error) throw new Error(msgErro(error));
      }
      props.aoSalvar();
    } catch (e) { setErro((e as Error).message); } finally { setSalvando(false); }
  }

  return (
    <Modal titulo="➕ Adicionar boleto" aoFechar={props.aoFechar}
      rodape={<><button onClick={props.aoFechar}>Cancelar</button>
        <button className="primario" disabled={salvando || (!arquivo && digitos.length < 44)} onClick={salvar}>{salvando ? "Lendo…" : "Salvar boleto"}</button></>}>
      <p className="sub">Cole a <b>linha digitável</b> (os números em cima do código de barras) <b>ou</b> escolha o PDF do boleto.
        O sistema confere os números e tira o valor e o vencimento do próprio código.</p>
      <Aviso>{erro}</Aviso>
      <Campo rotulo="Linha digitável">
        <input value={codigo} onChange={(e) => setCodigo(e.target.value)} disabled={!!arquivo} placeholder="34191.79001 01043.510047 91020.150008 1 84230000015000" />
      </Campo>
      <Campo rotulo="…ou o PDF do boleto">
        <input type="file" accept="application/pdf" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
      </Campo>
      <Campo rotulo="De quem é o boleto (fornecedor)">
        <input value={benef} onChange={(e) => setBenef(e.target.value)} placeholder="Ex.: Alcon" />
      </Campo>
      <Campo rotulo="CNPJ de quem recebe (no boleto, perto de “Beneficiário”) — o Itaú exige para pagar por arquivo">
        <input value={doc} onChange={(e) => setDoc(e.target.value)} placeholder="00.000.000/0000-00" />
      </Campo>
      {(arrecadacao || arquivo) && <Campo rotulo="Vencimento (conta de luz, água, imposto: o código não traz a data)">
        <input type="date" value={venc} onChange={(e) => setVenc(e.target.value)} />
      </Campo>}
      {props.sugestao && <p className="muted pequeno">Parcela que falta boleto: {props.sugestao.beneficiario} · vence {fmtData(props.sugestao.vencimento)}.</p>}
    </Modal>
  );
}

/** Junta cada parcela de nota com o boleto do mesmo valor e vencimento próximo (até 5 dias). */
export function juntarBoletos<T extends { valor: number; vencimento: string; pago: boolean }>(parcelas: T[], boletos: Boleto[]) {
  const usados = new Set<string>();
  const par = new Map<T, Boleto>();
  const dias = (a: string, b: string) => Math.abs((new Date(a).getTime() - new Date(b).getTime()) / 86_400_000);
  for (const p of parcelas) {
    let melhor: Boleto | null = null;
    for (const b of boletos) {
      if (usados.has(b.id) || b.ignorado || !!b.pago_em !== p.pago || b.valor == null) continue;
      if (Math.abs(Number(b.valor) - Number(p.valor)) > 0.009) continue;
      if (b.vencimento && dias(b.vencimento, p.vencimento) > 5) continue;
      if (!melhor || (b.vencimento && melhor.vencimento && dias(b.vencimento, p.vencimento) < dias(melhor.vencimento, p.vencimento))) melhor = b;
    }
    if (melhor) { usados.add(melhor.id); par.set(p, melhor); }
  }
  return { par, soltos: boletos.filter((b) => !usados.has(b.id) && !b.ignorado) };
}

export const valorBoleto = (b: Boleto) => (b.valor == null ? "—" : fmtMoeda(b.valor));
