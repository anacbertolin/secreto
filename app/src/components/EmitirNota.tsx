// Emitir nota fiscal de serviço (NFS-e) — migração 0220, função Edge `notas-emitir` (pedido do Dr. Gelson, 29/11/2026).
// Usado no Caixa (atendimento pago), nas Vendas da Orientação e na tela Notas fiscais (nota avulsa / convênio).
import { useEffect, useState } from "react";
import { supabase, msgErro } from "../lib/supabase";
import { Aviso, Campo, Etiqueta, Modal, BuscaPaciente } from "./ui";
import { fmtMoeda, soNumeros, cpfValido, fmtCPF } from "../lib/util";

export interface NotaFiscal {
  id: string; ambiente: string; origem: string; origem_id: string | null; paciente_id: string | null;
  tomador_documento: string; tomador_nome: string; tomador_email: string | null; descricao: string; valor: number;
  retem_federais: boolean; valor_irrf: number; valor_csrf: number; valor_iss: number;
  status: "processando" | "autorizada" | "erro" | "cancelada"; numero_nfse: string | null; url: string | null; url_pdf: string | null;
  mensagem: string | null; emitida_por: string | null; criado_em: string; cancelada_em: string | null; motivo_cancelamento: string | null;
  numero_dps: number;
}

export const STATUS_NOTA: Record<string, { rotulo: string; cor: string }> = {
  processando: { rotulo: "⏳ processando", cor: "amarelo" },
  autorizada: { rotulo: "✔ autorizada", cor: "verde" },
  erro: { rotulo: "⚠ erro", cor: "vermelho" },
  cancelada: { rotulo: "cancelada", cor: "cinza" },
};

export function fmtDocumento(t: string): string {
  const d = soNumeros(t).slice(0, 14);
  if (d.length <= 11) return fmtCPF(d);
  return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{0,2})$/, "$1.$2.$3/$4-$5");
}

/** Valor em reais enquanto digita: os números entram pela direita e a vírgula aparece sozinha (1000 → 10,00). */
export function mascaraValor(t: string): string {
  const d = soNumeros(t).replace(/^0+/, "").slice(0, 11);
  if (!d) return "";
  return (Number(d) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export async function chamarNotas(corpo: Record<string, unknown>): Promise<{ status?: string; erro?: string; mensagem?: string }> {
  const { data, error } = await supabase.functions.invoke("notas-emitir", { body: corpo });
  if (error) {
    let t: string | undefined;
    if ("context" in error) t = (await (error as { context: Response }).context.json().catch(() => ({})))?.erro;
    return { erro: t ?? msgErro(error) };
  }
  return data ?? {};
}

/** Envia e acompanha até ~1 minuto (NFS-e pode levar alguns minutos; depois disso o sistema confere sozinho). */
export async function emitirEAcompanhar(id: string, aoMudar: (s: string, msg?: string) => void) {
  const r = await chamarNotas({ acao: "emitir", id });
  if (r.erro) return aoMudar("erro", r.erro);
  if (r.status !== "processando") return aoMudar(r.status ?? "erro", r.mensagem);
  for (let i = 0; i < 15; i++) {
    await new Promise((ok) => setTimeout(ok, 4000));
    const c = await chamarNotas({ acao: "consultar", id });
    if (c.erro) return aoMudar("processando", c.erro);
    if (c.status && c.status !== "processando") return aoMudar(c.status);
  }
  aoMudar("processando");
}

interface Dados {
  origem: "caixa" | "venda" | "avulsa"; origemId?: string | null; pacienteId?: string | null;
  nome?: string; documento?: string | null; email?: string | null; descricao?: string; valor?: number;
}

export function EmitirNota(props: Dados & { aoFechar: () => void; aoEmitir?: () => void }) {
  const [f, setF] = useState({
    nome: props.nome ?? "", doc: props.documento ? fmtDocumento(props.documento) : "", email: props.email ?? "",
    descricao: props.descricao ?? "", valor: props.valor ? mascaraValor(String(Math.round(props.valor * 100))) : "", retem: false,
  });
  const [pac, setPac] = useState<string | null>(props.pacienteId ?? null);
  const [existente, setExistente] = useState<NotaFiscal | null>(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<{ status: string; msg?: string; nota?: NotaFiscal } | null>(null);
  const [amb, setAmb] = useState<string>("");

  useEffect(() => {
    void supabase.rpc("notas_situacao").then(({ data }) => setAmb((data as { ambiente?: string } | null)?.ambiente ?? ""));
    if (props.origemId) {
      void supabase.from("notas_fiscais").select("*").eq("origem", props.origem).eq("origem_id", props.origemId)
        .in("status", ["processando", "autorizada"]).order("criado_em", { ascending: false }).limit(1)
        .then(({ data }) => setExistente((data?.[0] as NotaFiscal) ?? null));
    }
    // dados do paciente (CPF, e-mail) quando a nota é no nome dele
    if (props.pacienteId && !props.documento) {
      void supabase.from("pacientes").select("nome, cpf, email").eq("id", props.pacienteId).maybeSingle().then(({ data }) => {
        if (!data) return;
        setF((x) => ({ ...x, nome: x.nome || data.nome, doc: x.doc || (data.cpf ? fmtDocumento(data.cpf) : ""), email: x.email || data.email || "" }));
      });
    }
  }, [props.origem, props.origemId, props.pacienteId, props.documento]);

  const doc = soNumeros(f.doc);
  const valor = Number(soNumeros(f.valor)) / 100;
  const ehEmpresa = doc.length === 14;

  async function emitir() {
    setErro("");
    if (!f.nome.trim()) return setErro("Informe o nome de quem recebe a nota.");
    if (doc.length !== 11 && doc.length !== 14) return setErro("Informe o CPF (11 números) ou o CNPJ (14 números).");
    if (doc.length === 11 && !cpfValido(doc)) return setErro("Este CPF não é válido. Confira os números.");
    if (!(valor > 0)) return setErro("Informe o valor.");
    if (!f.descricao.trim()) return setErro("Escreva o que foi feito (ex.: Consulta oftalmológica).");
    setEnviando(true);
    const { data: id, error } = await supabase.rpc("nota_criar", { p: {
      origem: props.origem, origem_id: props.origemId ?? null, paciente_id: pac, tomador_documento: doc, tomador_nome: f.nome.trim(),
      tomador_email: f.email.trim() || null, descricao: f.descricao.trim(), valor, retem_federais: ehEmpresa && f.retem,
    } });
    if (error) { setEnviando(false); return setErro(msgErro(error)); }
    await emitirEAcompanhar(String(id), async (status, msg) => {
      const { data } = await supabase.from("notas_fiscais").select("*").eq("id", String(id)).maybeSingle();
      setResultado({ status, msg, nota: (data as NotaFiscal) ?? undefined });
      setEnviando(false);
      props.aoEmitir?.();
    });
  }

  const ret = ehEmpresa && f.retem && valor > 0 ? { irrf: Math.round(valor * 1.5) / 100, csrf: Math.round(valor * 4.65) / 100 } : null;

  return (
    <Modal titulo="🧾 Emitir nota fiscal de serviço" aoFechar={props.aoFechar}
      rodape={resultado || existente ? <button onClick={props.aoFechar}>Fechar</button> : <>
        <button onClick={props.aoFechar}>Cancelar</button>
        <button className="primario" disabled={enviando} onClick={emitir}>{enviando ? "Emitindo… (pode levar até 1 minuto)" : "Emitir nota"}</button>
      </>}>
      {amb === "homologacao" && <Aviso tipo="alerta">🧪 MODO DE TESTE: esta nota NÃO vale de verdade (ambiente de homologação). Serve para conferir.</Aviso>}
      <Aviso>{erro}</Aviso>
      {existente && !resultado && (
        <div>
          <Aviso tipo="info">Este pagamento já tem nota fiscal.</Aviso>
          <ResumoNota n={existente} />
        </div>
      )}
      {resultado && (
        <div>
          {resultado.status === "autorizada" && <Aviso tipo="ok">✔ Nota emitida{resultado.nota?.numero_nfse ? ` — nº ${resultado.nota.numero_nfse}` : ""}.</Aviso>}
          {resultado.status === "processando" && <Aviso tipo="info">⏳ A prefeitura ainda está processando. O sistema confere sozinho a cada 5 minutos — acompanhe na tela 🧾 Notas fiscais.</Aviso>}
          {resultado.status === "erro" && <Aviso>A nota não foi aceita: {resultado.msg ?? resultado.nota?.mensagem}. Corrija e emita de novo (ou avise o Luciano/Soraline).</Aviso>}
          {resultado.nota && <ResumoNota n={resultado.nota} />}
        </div>
      )}
      {!existente && !resultado && (
        <fieldset disabled={enviando} style={{ border: 0, padding: 0, margin: 0 }}>
          {props.origem === "avulsa" && !pac && (
            <div className="campo">Paciente (opcional — preenche nome e CPF)
              <BuscaPaciente aoEscolher={(p) => { setPac(p.id); setF((x) => ({ ...x, nome: p.nome })); void supabase.from("pacientes").select("cpf, email").eq("id", p.id).maybeSingle()
                .then(({ data }) => data && setF((x) => ({ ...x, doc: data.cpf ? fmtDocumento(data.cpf) : x.doc, email: data.email ?? x.email }))); }} />
            </div>
          )}
          <div className="grade g3">
            <Campo rotulo="Nome de quem recebe a nota" className="span2"><input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Campo>
            <Campo rotulo="CPF ou CNPJ"><input inputMode="numeric" value={f.doc} onChange={(e) => setF({ ...f, doc: fmtDocumento(e.target.value) })} /></Campo>
            <Campo rotulo="O que foi feito (aparece na nota)" className="span2"><input value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Campo>
            <Campo rotulo="Valor (R$)"><input inputMode="numeric" value={f.valor} placeholder="0,00" onChange={(e) => setF({ ...f, valor: mascaraValor(e.target.value) })} /></Campo>
            <Campo rotulo="E-mail para receber a nota (opcional)" className="span2"><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Campo>
          </div>
          {ehEmpresa && (
            <label className="check"><input type="checkbox" checked={f.retem} onChange={(e) => setF({ ...f, retem: e.target.checked })} />
              Empresa/convênio que <b>retém impostos</b> (IR 1,5% + PIS/COFINS/CSLL 4,65%)</label>
          )}
          {valor > 0 && <p className="pequeno muted">ISS 3%: {fmtMoeda(Math.round(valor * 3) / 100)} (pago pela clínica, não retido).
            {ret && <> Retidos pelo tomador: IR {fmtMoeda(ret.irrf)} + PIS/COFINS/CSLL {fmtMoeda(ret.csrf)} → líquido {fmtMoeda(valor - ret.irrf - ret.csrf)}.</>}</p>}
        </fieldset>
      )}
    </Modal>
  );
}

export function ResumoNota({ n }: { n: NotaFiscal }) {
  return (
    <div className="painel" style={{ marginTop: 8 }}>
      <div className="linha" style={{ justifyContent: "space-between" }}>
        <b>{n.tomador_nome}</b> <Etiqueta cor={STATUS_NOTA[n.status].cor}>{STATUS_NOTA[n.status].rotulo}</Etiqueta>
      </div>
      <div className="pequeno">{fmtDocumento(n.tomador_documento)} · {n.descricao} · <b>{fmtMoeda(n.valor)}</b>
        {n.numero_nfse && <> · NFS-e nº <b>{n.numero_nfse}</b></>}{n.ambiente === "homologacao" && <> · <Etiqueta cor="amarelo">teste</Etiqueta></>}</div>
      {n.mensagem && n.status === "erro" && <div className="pequeno" style={{ color: "var(--perigo)" }}>{n.mensagem}</div>}
      <div className="linha" style={{ marginTop: 6 }}>
        {n.url_pdf && <a className="botao mini" href={n.url_pdf} target="_blank" rel="noreferrer">📄 Abrir a nota (PDF)</a>}
        {n.url && <a className="botao mini" href={n.url} target="_blank" rel="noreferrer">🔎 Consultar no portal nacional</a>}
      </div>
    </div>
  );
}
