// Boletos com o código (linha digitável) — migração 0278 (pedido da dona, 02/12/2026).
// Os boletos em PDF que chegam no e-mail Financeiro entram sozinhos (função Edge "boletos"); aqui também dá para
// colar a linha digitável ou anexar o PDF (ex.: Alcon, que só dá o boleto no portal deles).
import { useState } from "react";
import { supabase, msgErro } from "../lib/supabase";
import { Aviso, Modal, Campo } from "./ui";
import { fmtData, fmtMoeda } from "../lib/util";

export interface Boleto {
  id: string; linha: string; tipo: "bancario" | "arrecadacao"; banco: string | null; valor: number | null; vencimento: string | null;
  beneficiario: string | null; origem: "email" | "manual"; arquivo: string | null; pago_em: string | null; ignorado: boolean;
}

const BANCOS: Record<string, string> = { "001": "Banco do Brasil", "033": "Santander", "104": "Caixa", "237": "Bradesco", "341": "Itaú",
  "745": "Citibank", "077": "Inter", "260": "Nubank", "748": "Sicredi", "756": "Sicoob", "422": "Safra", "208": "BTG", "212": "Original" };
export const nomeBanco = (b: string | null) => (b ? BANCOS[b] ?? `banco ${b}` : "conta/tributo");

export function fmtLinha(l: string): string {
  if (l.length === 47) return `${l.slice(0, 5)}.${l.slice(5, 10)} ${l.slice(10, 15)}.${l.slice(15, 21)} ${l.slice(21, 26)}.${l.slice(26, 32)} ${l[32]} ${l.slice(33)}`;
  if (l.length === 48) return [0, 12, 24, 36].map((i) => `${l.slice(i, i + 11)}-${l[i + 11]}`).join(" ");
  return l;
}

/** Código do boleto com 📋 Copiar e 📄 Ver boleto. */
export function CodigoBoleto({ b }: { b: Boleto }) {
  const [copiado, setCopiado] = useState(false);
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
        {b.arquivo && <button className="mini" onClick={ver}>📄 Ver boleto</button>}
        <span className="muted pequeno">{nomeBanco(b.banco)}</span>
      </div>
    </div>
  );
}

/** Colar a linha digitável ou anexar o PDF. */
export function AdicionarBoleto(props: { aoFechar: () => void; aoSalvar: () => void; sugestao?: { beneficiario: string; vencimento: string } }) {
  const [codigo, setCodigo] = useState("");
  const [benef, setBenef] = useState(props.sugestao?.beneficiario ?? "");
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
        const { data, error } = await supabase.functions.invoke("boletos", { body: f });
        if (error) {
          let m = msgErro(error);
          try { m = (await (error as { context?: Response }).context?.json())?.erro ?? m; } catch { /* segue */ }
          throw new Error(m);
        }
        if (data?.erro) throw new Error(data.erro);
      } else {
        const { error } = await supabase.rpc("boleto_adicionar", { p_codigo: codigo, p_beneficiario: benef, p_vencimento: venc || null });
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
