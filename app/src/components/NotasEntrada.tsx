// Entrada de nota fiscal de fornecedor pelo XML (migração 0196, pedido do Dr. Gelson, 28/11/2026).
// O banco lê o XML (nota_entrada_ler); a tela só mostra e deixa classificar os itens novos.
import { useEffect, useState } from "react";
import { supabase, msgErro } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useCarregar, ok, Aviso, Carregando, Modal, Etiqueta } from "./ui";
import { fmtData, fmtDataHora, fmtMoeda, isoDia, somaDias } from "../lib/util";
import { AdicionarBoleto, CodigoBoleto, juntarBoletos, valorBoleto, type Boleto } from "./Boletos";

interface Rastro { lote: string | null; quantidade: number; fabricacao: string | null; validade: string | null }
interface ItemNota {
  n: number; codigo: string; descricao: string; ncm: string | null; unidade: string | null; quantidade: number;
  valor_total: number; custo_unitario: number | null; anvisa: string | null; rastros: Rastro[];
  item_id: string | null; item_tipo: string | null; item_descricao: string | null; item_dioptria: number | null;
}
interface Duplicata { numero: string; vencimento: string; valor: number; pago_em: string | null; pago_por: string | null }
interface NotaLida {
  chave: string; numero: string; serie: string | null; emitida_em: string | null; emitente_nome: string; emitente_razao: string | null;
  valor_total: number; autorizada: boolean; itens: ItemNota[]; duplicatas: Duplicata[]; ja_importada: { em: string; por: string | null } | null;
}
interface NotaSalva {
  id: string; chave: string; numero: string; emitida_em: string | null; emitente_nome: string; valor_total: number; autorizada: boolean;
  itens: ItemNota[]; duplicatas: Duplicata[]; importada_em: string; profissionais: { nome: string } | null; emitente_cnpj?: string | null;
}
interface ItemEstoque { id: string; tipo: string; descricao: string; modelo: string | null; dioptria: number | null }

const TIPOS: Record<string, string> = { lio: "Lente intraocular", medicamento: "Medicamento", material: "Material" };

export function tipoPeloNcm(ncm: string | null): string {
  if (ncm === "90213920") return "lio";
  if (ncm && ["3003", "3004"].includes(ncm.slice(0, 4))) return "medicamento";
  return "material";
}
// "HOYA ISERT 151 ESFERICA D 20.5", "SN60WF +21.5D", "DIOPTRIA 22,0"
export function dioptriaDoTexto(t: string): string {
  const m = t.match(/(?:\bD(?:IOPTRIA)?\s*:?\s*)([+-]?\d{1,2}(?:[.,]\d{1,2})?)\b/i) ?? t.match(/([+-]?\d{1,2}[.,]\d{1,2})\s*D\b/i);
  return m ? m[1].replace(",", ".").replace(/^\+/, "") : "";
}

interface Escolha { ignorar: boolean; item_id: string; tipo: string; descricao: string; dioptria: string }

export function ImportarNota(props: { aoFechar: () => void; aoSalvar: () => void; chaveRecebida?: string }) {
  const [xml, setXml] = useState("");
  const [nota, setNota] = useState<NotaLida | null>(null);
  const [esc, setEsc] = useState<Record<number, Escolha>>({});
  const [erro, setErro] = useState("");
  const [lendo, setLendo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const itensEstoque = useCarregar(async () => ok(await supabase.from("estoque_itens").select("id, tipo, descricao, modelo, dioptria")
    .eq("ativo", true).order("tipo").order("descricao")) as ItemEstoque[], []);

  // nota que chegou pelo Focus NFe: o XML já está guardado no sistema
  useEffect(() => {
    if (!props.chaveRecebida) return;
    void (async () => {
      const { data, error } = await supabase.rpc("nota_recebida_xml", { p_chave: props.chaveRecebida });
      if (error || !data) return setErro(error ? msgErro(error) : "O arquivo desta nota ainda não chegou.");
      await lerTexto(String(data));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.chaveRecebida]);

  async function ler(arquivo: File | undefined) {
    setErro(""); setNota(null);
    if (!arquivo) return;
    if (!/\.xml$/i.test(arquivo.name)) return setErro("Escolha o arquivo .xml da nota (não o PDF).");
    await lerTexto(await arquivo.text());
  }
  async function lerTexto(texto: string) {
    setErro(""); setNota(null);
    setLendo(true);
    try {
      const { data, error } = await supabase.rpc("nota_entrada_ler", { p_xml: texto });
      if (error) throw error;
      const n = data as NotaLida;
      const e: Record<number, Escolha> = {};
      for (const i of n.itens) {
        const tipo = i.item_tipo ?? tipoPeloNcm(i.ncm);
        e[i.n] = { ignorar: false, item_id: i.item_id ?? "", tipo, descricao: i.item_descricao ?? i.descricao,
          dioptria: tipo === "lio" ? dioptriaDoTexto(i.descricao) : "" };
      }
      setXml(texto); setEsc(e); setNota(n);
    } catch (x) { setErro(msgErro(x)); } finally { setLendo(false); }
  }

  async function importar() {
    if (!nota) return;
    for (const i of nota.itens) {
      const e = esc[i.n];
      if (!e.ignorar && !e.item_id && !i.item_id && !e.descricao.trim()) return setErro(`Item ${i.n}: informe a descrição.`);
    }
    setSalvando(true); setErro("");
    const p_itens = nota.itens.map((i) => ({ n: i.n, ignorar: esc[i.n].ignorar, item_id: esc[i.n].item_id || null, tipo: esc[i.n].tipo,
      descricao: esc[i.n].descricao.trim(), dioptria: esc[i.n].dioptria || null }));
    const { error } = await supabase.rpc("nota_entrada_importar", { p_xml: xml, p_itens });
    setSalvando(false);
    if (error) return setErro(msgErro(error));
    props.aoSalvar();
  }

  const muda = (n: number, k: keyof Escolha, v: string | boolean) => setEsc({ ...esc, [n]: { ...esc[n], [k]: v } });
  const novos = nota?.itens.filter((i) => !i.item_id).length ?? 0;

  return (
    <Modal titulo="📄 Entrada de nota fiscal (XML)" aoFechar={props.aoFechar} largo
      rodape={<><button onClick={props.aoFechar}>Cancelar</button>
        {nota && !nota.ja_importada && <button className="primario" disabled={salvando} onClick={importar}>{salvando ? "Dando entrada…" : "✔ Dar entrada no estoque"}</button>}</>}>
      <Aviso>{erro}</Aviso>
      {!props.chaveRecebida && <>
        <p style={{ marginTop: 0 }}>Escolha o arquivo <b>.xml</b> da nota do fornecedor (o mesmo que hoje vai para o Invistto).
          O sistema lê os produtos, lotes, validades e boletos sozinho.</p>
        <input type="file" accept=".xml,text/xml,application/xml" onChange={(e) => ler(e.target.files?.[0])} />
      </>}
      {lendo && <Carregando />}
      {nota && (
        <div style={{ marginTop: 12 }}>
          {nota.ja_importada && <Aviso>Esta nota já foi importada em {fmtDataHora(nota.ja_importada.em)}{nota.ja_importada.por && ` por ${nota.ja_importada.por}`}. Não precisa fazer de novo.</Aviso>}
          {!nota.autorizada && <Aviso tipo="alerta">Este XML não traz a autorização da Sefaz. Confira se é o arquivo final da nota (o "procNFe").</Aviso>}
          <div className="cartoes">
            <div className="cartao"><div className="num" style={{ fontSize: 18 }}>{nota.emitente_nome}</div><div className="rot">Fornecedor</div></div>
            <div className="cartao"><div className="num" style={{ fontSize: 18 }}>nº {nota.numero}</div><div className="rot">emitida em {fmtData(nota.emitida_em)}</div></div>
            <div className="cartao"><div className="num" style={{ fontSize: 18 }}>{fmtMoeda(nota.valor_total)}</div><div className="rot">Valor da nota</div></div>
          </div>
          {novos > 0 && !nota.ja_importada && <Aviso tipo="info">
            {novos === 1 ? "1 produto aparece" : `${novos} produtos aparecem`} pela primeira vez. Confira o tipo e o nome (só desta vez — nas próximas notas o sistema já reconhece).
            Se o produto já estiver cadastrado à mão no estoque, escolha-o em "É o item".</Aviso>}
          <table className="tabela">
            <thead><tr><th>Produto</th><th>Lote · validade</th><th style={{ textAlign: "right" }}>Qtd.</th><th style={{ textAlign: "right" }}>Custo un.</th><th>No estoque</th></tr></thead>
            <tbody>
              {nota.itens.map((i) => {
                const e = esc[i.n];
                return (
                  <tr key={i.n} style={e.ignorar ? { opacity: 0.5 } : undefined}>
                    <td><b>{i.descricao}</b><div className="muted pequeno">cód. {i.codigo}{i.ncm && ` · NCM ${i.ncm}`}{i.anvisa && ` · ANVISA ${i.anvisa}`}</div></td>
                    <td>{i.rastros.length === 0 ? <span className="muted">sem lote na nota</span> : i.rastros.map((r, k) => (
                      <div key={k}>{r.lote}{r.validade && ` · val. ${fmtData(r.validade)}`}{i.rastros.length > 1 && ` (${Number(r.quantidade)})`}</div>))}</td>
                    <td style={{ textAlign: "right" }}>{Number(i.quantidade)} {i.unidade}</td>
                    <td style={{ textAlign: "right" }}>{fmtMoeda(i.custo_unitario)}</td>
                    <td style={{ minWidth: 260 }}>
                      {i.item_id ? <><Etiqueta cor="verde">reconhecido</Etiqueta> <span className="pequeno">{i.item_descricao}</span></> : nota.ja_importada ? null : (
                        <div className="grade" style={{ gap: 6 }}>
                          <label className="check"><input type="checkbox" checked={e.ignorar} onChange={(x) => muda(i.n, "ignorar", x.target.checked)} /> Não entra no estoque</label>
                          {!e.ignorar && <>
                            <select value={e.item_id} onChange={(x) => muda(i.n, "item_id", x.target.value)}>
                              <option value="">➕ Produto novo</option>
                              {(itensEstoque.dados ?? []).map((t) => <option key={t.id} value={t.id}>É o item: {TIPOS[t.tipo]} · {t.descricao}{t.dioptria != null ? ` ${t.dioptria}` : ""}</option>)}
                            </select>
                            {!e.item_id && <>
                              <select value={e.tipo} onChange={(x) => muda(i.n, "tipo", x.target.value)}>
                                {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                              </select>
                              <input value={e.descricao} onChange={(x) => muda(i.n, "descricao", x.target.value)} placeholder="Nome no estoque" />
                              {e.tipo === "lio" && <input value={e.dioptria} inputMode="decimal" onChange={(x) => muda(i.n, "dioptria", x.target.value)} placeholder="Dioptria (ex.: 21.5)" />}
                            </>}
                          </>}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {nota.duplicatas.length > 0 && <p className="pequeno"><b>Boletos desta nota:</b> {nota.duplicatas.map((d) => `${fmtData(d.vencimento)} · ${fmtMoeda(d.valor)}`).join("  |  ")}
            <br /><span className="muted">Vão para a lista "Boletos a pagar" (aba Notas de fornecedor).</span></p>}
        </div>
      )}
    </Modal>
  );
}

interface Recebida { chave: string; emitente_nome: string | null; valor_total: number | null; emitida_em: string | null; situacao: string; motivo: string | null; recebida_em: string }
interface SituacaoFocus { configurado: boolean; ultima_sinc: string | null; ultimo_erro: string | null; conferir: number; aguardando: number }

function PainelFocus(props: { aoMudar: () => void; versao: number }) {
  const { pode } = useAuth();
  const admin = pode("admin");
  const busca = pode("faturamento", "admin");
  const [token, setToken] = useState("");
  const [msg, setMsg] = useState<{ tipo: "erro" | "ok" | "info"; t: string } | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [conferir, setConferir] = useState<string | null>(null);
  const sit = useCarregar(async () => ok(await supabase.rpc("focus_situacao")) as SituacaoFocus | null, [props.versao]);
  const fila = useCarregar(async () => ok(await supabase.from("notas_recebidas")
    .select("chave, emitente_nome, valor_total, emitida_em, situacao, motivo, recebida_em")
    .in("situacao", ["conferir", "erro", "aguardando_xml"]).order("recebida_em")) as Recebida[], [props.versao]);

  async function salvarToken() {
    setMsg(null);
    const { error } = await supabase.rpc("focus_definir_token", { p_token: token });
    if (error) return setMsg({ tipo: "erro", t: msgErro(error) });
    setToken(""); setMsg({ tipo: "ok", t: "Token guardado. Agora clique em “Buscar agora” para testar." }); sit.recarregar();
  }
  async function buscarAgora() {
    setMsg(null); setBuscando(true);
    const { data, error } = await supabase.functions.invoke("focus-nfe", { body: { acao: "sincronizar" } });
    setBuscando(false);
    if (error || data?.erro) {
      let t = data?.erro as string | undefined;
      if (!t && error && "context" in error) t = (await (error as { context: Response }).context.json().catch(() => ({})))?.erro;
      setMsg({ tipo: "erro", t: t ?? msgErro(error) });
    } else {
      const n = (data?.importada ?? 0) as number, c = (data?.conferir ?? 0) as number;
      setMsg({ tipo: "ok", t: n || c ? `Pronto: ${n} nota(s) entraram sozinhas${c ? `, ${c} esperando conferência` : ""}.` : "Pronto: nenhuma nota nova." });
    }
    sit.recarregar(); fila.recarregar(); props.aoMudar();
  }

  const s = sit.dados;
  return (
    <div className="painel" style={{ marginBottom: 12 }}>
      <div className="linha" style={{ justifyContent: "space-between" }}>
        <h3 style={{ margin: 0 }}>🔄 Notas que chegam sozinhas (Focus NFe)</h3>
        {busca && s?.configurado && <button className="mini" disabled={buscando} onClick={buscarAgora}>{buscando ? "Buscando…" : "Buscar agora"}</button>}
      </div>
      {msg && <Aviso tipo={msg.tipo}>{msg.t}</Aviso>}
      {!s?.configurado ? (
        <p className="pequeno">Ainda não ligado. Quando a conta do Focus NFe estiver pronta, a administração cola aqui o <b>token de produção</b>
          (painel do Focus → sua empresa → Tokens). Depois disso o sistema busca as notas da clínica <b>de hora em hora</b>.</p>
      ) : (
        <p className="pequeno muted">Busca automática de hora em hora. Última busca: {s.ultima_sinc ? fmtDataHora(s.ultima_sinc) : "ainda não"}.
          {s.ultimo_erro && <><br /><span style={{ color: "var(--perigo)" }}>⚠️ Último problema: {s.ultimo_erro}</span></>}</p>
      )}
      {admin && (
        <div className="linha" style={{ gap: 8 }}>
          <input type="password" autoComplete="off" placeholder={s?.configurado ? "Trocar o token (cole o novo)" : "Cole o token de produção do Focus NFe"}
            value={token} onChange={(e) => setToken(e.target.value)} style={{ maxWidth: 380 }} />
          <button className="mini" disabled={!token.trim()} onClick={salvarToken}>Guardar token</button>
        </div>
      )}
      {(fila.dados ?? []).length > 0 && (
        <table className="tabela" style={{ marginTop: 10 }}>
          <thead><tr><th>Chegou</th><th>Fornecedor</th><th style={{ textAlign: "right" }}>Valor</th><th>Situação</th><th></th></tr></thead>
          <tbody>
            {(fila.dados ?? []).map((r) => (
              <tr key={r.chave}>
                <td>{fmtData(r.emitida_em ?? r.recebida_em)}</td>
                <td>{r.emitente_nome ?? "—"}</td>
                <td style={{ textAlign: "right" }}>{fmtMoeda(r.valor_total)}</td>
                <td>{r.situacao === "aguardando_xml" ? <Etiqueta cor="cinza">esperando o arquivo da Receita</Etiqueta>
                  : <Etiqueta cor={r.situacao === "erro" ? "vermelho" : "amarelo"}>{r.situacao === "erro" ? "atenção" : "conferir"}</Etiqueta>}
                  {r.motivo && <div className="muted pequeno">{r.motivo}</div>}</td>
                <td style={{ textAlign: "right" }}>{r.situacao === "conferir" && <button className="mini primario" onClick={() => setConferir(r.chave)}>Conferir</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {conferir && <ImportarNota chaveRecebida={conferir} aoFechar={() => setConferir(null)}
        aoSalvar={() => { setConferir(null); fila.recarregar(); sit.recarregar(); props.aoMudar(); }} />}
    </div>
  );
}

export function NotasFornecedor(props: { versao: number; aoMudar?: () => void }) {
  const { pode } = useAuth();
  const paga = pode("faturamento", "admin");
  const [erro, setErro] = useState("");
  const [verPagos, setVerPagos] = useState(false);
  const notas = useCarregar(async () => ok(await supabase.from("notas_entrada")
    .select("id, chave, numero, emitida_em, emitente_nome, emitente_cnpj, valor_total, autorizada, itens, duplicatas, importada_em, profissionais:importada_por(nome)")
    .order("emitida_em", { ascending: false }).limit(300)) as unknown as NotaSalva[], [props.versao]);
  // 0277: boletos das notas que chegaram e ainda esperam a conferência dos produtos (aparecem logo, para não perder vencimento)
  const pendentes = useCarregar(async () => ok(await supabase.from("notas_recebidas")
    .select("chave, numero, emitente_nome, emitente_cnpj, duplicatas").is("nota_entrada_id", null)
    .in("situacao", ["conferir", "erro", "aguardando_xml"])) as { chave: string; numero: string | null; emitente_nome: string | null; emitente_cnpj: string | null; duplicatas: Duplicata[] }[], [props.versao]);

  // 0278: boletos com o código (lidos do e-mail Financeiro ou colados/anexados na tela)
  const bols = useCarregar(async () => paga ? ok(await supabase.from("boletos").select("*")
    .or(`pago_em.is.null,pago_em.gte.${isoDia(somaDias(new Date(), -90))}`).order("vencimento")) as Boleto[] : [], [props.versao, paga]);
  // 0279: arquivo de pagamentos para o Itaú (SISPAG) — o Luciano envia no Itaú Empresas e a Ana Carolina aprova no app
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [gerando, setGerando] = useState(false);
  const [aviso, setAviso] = useState("");
  const remessas = useCarregar(async () => paga ? ok(await supabase.from("itau_remessas").select("id, numero, nome_arquivo, quantidade, total, criado_em, desfeita_em, conteudo, profissionais:criado_por(nome)")
    .order("criado_em", { ascending: false }).limit(8)) as unknown as { id: string; numero: number; nome_arquivo: string; quantidade: number; total: number; criado_em: string; desfeita_em: string | null; conteudo: string; profissionais: { nome: string } | null }[] : [], [props.versao, paga]);
  function baixar(nome: string, conteudo: string) {
    const url = URL.createObjectURL(new Blob([conteudo], { type: "text/plain" }));
    const a = document.createElement("a"); a.href = url; a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  async function gerarItau() {
    setErro(""); setAviso(""); setGerando(true);
    const itens = linhas.filter((l) => l.b && marcados.has(l.b.id)).map((l) => ({ id: l.b!.id, beneficiario_doc: l.p?.n.emitente_cnpj ?? null }));
    const { data, error } = await supabase.rpc("itau_gerar_remessa", { p_itens: itens });
    setGerando(false);
    if (error) return setErro(msgErro(error));
    baixar(data.nome, data.conteudo);
    setMarcados(new Set());
    setAviso(`Arquivo ${data.nome} baixado: ${data.quantidade} boleto(s), total ${fmtMoeda(data.total)}. Agora envie no Itaú Empresas (Transmissão de arquivos) — os pagamentos ficam esperando a aprovação da Ana Carolina no app.`);
    bols.recarregar(); remessas.recarregar();
  }
  async function desfazerItau(id: string) {
    if (!confirm("Desfazer este arquivo? Use só se ele NÃO foi enviado ao Itaú (ou se o Itaú recusou). Os boletos voltam a poder ir em outro arquivo.")) return;
    const { error } = await supabase.rpc("itau_desfazer_remessa", { p_id: id });
    if (error) return setErro(msgErro(error));
    bols.recarregar(); remessas.recarregar();
  }
  const [adicionar, setAdicionar] = useState<{ beneficiario: string; vencimento: string; doc?: string | null } | null | false>(false);

  async function marcarBoleto(b: Boleto, acao: "pago" | "desfazer" | "ignorar") {
    const { error } = await supabase.rpc("boleto_marcar", { p_id: b.id, p_acao: acao });
    if (error) throw new Error(msgErro(error));
  }
  async function marcar(n: NotaSalva & { pendente?: boolean }, d: Duplicata, pago: boolean, b?: Boleto) {
    setErro("");
    const { error } = n.pendente
      ? await supabase.rpc("nota_recebida_boleto", { p_chave: n.chave, p_numero: d.numero, p_pago: pago })
      : await supabase.rpc("nota_entrada_boleto", { p_nota: n.id, p_numero: d.numero, p_pago: pago });
    if (error) return setErro(msgErro(error));
    try { if (b) await marcarBoleto(b, pago ? "pago" : "desfazer"); } catch (e) { setErro((e as Error).message); }
    notas.recarregar(); pendentes.recarregar(); bols.recarregar();
  }
  async function marcarSolto(b: Boleto, acao: "pago" | "desfazer" | "ignorar") {
    setErro("");
    if (acao === "ignorar" && !confirm("Tirar este boleto da lista? (use quando não é conta da clínica ou já foi pago por fora)")) return;
    try { await marcarBoleto(b, acao); } catch (e) { setErro((e as Error).message); }
    bols.recarregar();
  }

  const hoje = isoDia(new Date());
  const em7 = isoDia(somaDias(new Date(), 7));
  const notasPend = (pendentes.dados ?? []).map((r) => ({ id: r.chave, chave: r.chave, numero: r.numero ?? "?", emitente_nome: r.emitente_nome ?? "Fornecedor", emitente_cnpj: r.emitente_cnpj,
    duplicatas: r.duplicatas ?? [], pendente: true } as unknown as NotaSalva & { pendente?: boolean }));
  const parcelas = [...(notas.dados ?? []) as (NotaSalva & { pendente?: boolean })[], ...notasPend]
    .flatMap((n) => n.duplicatas.map((d) => ({ n, d, valor: Number(d.valor), vencimento: d.vencimento, pago: !!d.pago_em })));
  const { par, soltos } = juntarBoletos(parcelas, bols.dados ?? []);
  type Linha = { venc: string | null; pago: string | null; valor: number | null; p?: typeof parcelas[number]; b?: Boleto };
  const linhas: Linha[] = [
    ...parcelas.map((p) => ({ venc: p.d.vencimento, pago: p.d.pago_em, valor: p.valor, p, b: par.get(p) })),
    ...soltos.map((b) => ({ venc: b.vencimento, pago: b.pago_em, valor: b.valor, b })),
  ].filter((l) => verPagos || !l.pago).sort((x, y) => (x.venc ?? "9999").localeCompare(y.venc ?? "9999"));
  const aPagar = linhas.filter((l) => !l.pago).reduce((s, l) => s + Number(l.valor ?? 0), 0);
  const podeIrItau = (b?: Boleto) => !!b && !b.pago_em && !b.itau_enviado_em && Number(b.valor ?? 0) > 0;
  const totalMarcado = linhas.filter((l) => l.b && marcados.has(l.b.id)).reduce((s, l) => s + Number(l.b!.valor ?? 0), 0);

  if (notas.carregando && !notas.dados) return <Carregando />;
  return (
    <div>
      <PainelFocus versao={props.versao} aoMudar={() => { notas.recarregar(); pendentes.recarregar(); props.aoMudar?.(); }} />
      <Aviso>{erro || notas.erro || bols.erro}</Aviso>
      {aviso && <Aviso tipo="ok">{aviso}</Aviso>}
      <div className="painel rolagem">
        <div className="linha" style={{ justifyContent: "space-between", marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>🧾 Boletos a pagar {aPagar > 0 && <span className="muted pequeno">· total {fmtMoeda(aPagar)}</span>}</h3>
          <div className="linha">
            <label className="check"><input type="checkbox" checked={verPagos} onChange={(e) => setVerPagos(e.target.checked)} /> Mostrar os já pagos</label>
            {paga && <button className="mini" onClick={() => setAdicionar(null)}>➕ Adicionar boleto</button>}
            {paga && <button className="mini primario" disabled={!marcados.size || gerando} onClick={gerarItau}
              title="Marque os boletos na primeira coluna">{gerando ? "Gerando…" : `🏦 Gerar arquivo para o Itaú${marcados.size ? ` (${marcados.size} · ${fmtMoeda(totalMarcado)})` : ""}`}</button>}
          </div>
        </div>
        {paga && <p className="muted pequeno" style={{ marginTop: 0 }}>Os boletos em PDF que chegam no e-mail <b>Financeiro</b> entram sozinhos com o código.
          Boleto que não veio por e-mail (ex.: Alcon, que fica no portal deles): clique em “➕ Boleto” na parcela e cole o código ou anexe o PDF.</p>}
        {linhas.length === 0 ? <div className="vazio">Nenhum boleto em aberto.</div> : (
          <table className="tabela">
            <thead><tr>{paga && <th title="Marque para mandar ao Itaú">🏦</th>}<th>Vencimento</th><th>Fornecedor · nota</th><th style={{ textAlign: "right" }}>Valor</th><th>Código para pagar</th><th></th></tr></thead>
            <tbody>
              {linhas.map(({ venc, pago, p, b }) => (
                <tr key={(p ? p.n.id + p.d.numero : "") + (b?.id ?? "")} style={pago ? { opacity: 0.55 } : undefined}>
                  {paga && <td>{podeIrItau(b) && <input type="checkbox" checked={marcados.has(b!.id)}
                    onChange={(e) => setMarcados((m) => { const n = new Set(m); if (e.target.checked) n.add(b!.id); else n.delete(b!.id); return n; })} />}</td>}
                  <td>{venc ? fmtData(venc) : "—"}{" "}
                    {b?.itau_enviado_em && !pago && <Etiqueta cor="azul">no arquivo do Itaú {fmtData(b.itau_enviado_em)}</Etiqueta>}{" "}
                    {!pago && venc && venc < hoje && <Etiqueta cor="vermelho">vencido</Etiqueta>}
                    {!pago && venc && venc >= hoje && venc <= em7 && <Etiqueta cor="amarelo">vence esta semana</Etiqueta>}
                    {pago && <Etiqueta cor="verde">pago {fmtData(pago)}</Etiqueta>}</td>
                  {p ? <td>{p.n.emitente_nome}<div className="muted pequeno">nota {p.n.numero} · parcela {p.d.numero}</div>
                      {p.n.pendente && <Etiqueta cor="amarelo">nota ainda não conferida no estoque</Etiqueta>}</td>
                    : <td>{b!.beneficiario ?? "Boleto"}<div className="muted pequeno">{b!.origem === "email" ? "boleto recebido no e-mail Financeiro" : "boleto cadastrado à mão"} · sem nota de fornecedor</div></td>}
                  <td style={{ textAlign: "right" }}><b>{p ? fmtMoeda(p.d.valor) : valorBoleto(b!)}</b></td>
                  <td style={{ minWidth: 260 }}>{b ? <CodigoBoleto b={b} docNota={p?.n.emitente_cnpj} aoMudar={paga ? () => bols.recarregar() : undefined} />
                    : !pago && <span className="pequeno"><Etiqueta cor="amarelo">⚠️ boleto ainda não chegou</Etiqueta>{" "}
                      {paga && <button className="mini" onClick={() => setAdicionar({ beneficiario: p!.n.emitente_nome, vencimento: p!.d.vencimento, doc: p!.n.emitente_cnpj })}>➕ Boleto</button>}</span>}</td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{paga && (p
                    ? (pago ? <button className="mini" onClick={() => marcar(p.n, p.d, false, b)}>Desfazer</button>
                      : <button className="mini" onClick={() => marcar(p.n, p.d, true, b)}>✔ Pago</button>)
                    : (pago ? <button className="mini" onClick={() => marcarSolto(b!, "desfazer")}>Desfazer</button>
                      : <><button className="mini" onClick={() => marcarSolto(b!, "pago")}>✔ Pago</button>{" "}
                        <button className="mini" title="Não é conta da clínica ou já foi pago por fora" onClick={() => marcarSolto(b!, "ignorar")}>🗑</button></>))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {paga && (remessas.dados ?? []).length > 0 && <div className="painel" style={{ marginTop: 12 }}>
        <h3 style={{ marginTop: 0 }}>🏦 Arquivos gerados para o Itaú</h3>
        <p className="muted pequeno" style={{ marginTop: 0 }}>Envie em Itaú Empresas → Transmissão de arquivos. Os pagamentos só saem depois da aprovação da Ana Carolina no app do Itaú.
          Depois que o banco pagar, marque ✔ Pago nos boletos.</p>
        <table className="tabela">
          <thead><tr><th>Gerado</th><th>Arquivo</th><th style={{ textAlign: "right" }}>Boletos · total</th><th></th></tr></thead>
          <tbody>{(remessas.dados ?? []).map((r) => (
            <tr key={r.id} style={r.desfeita_em ? { opacity: 0.5 } : undefined}>
              <td className="pequeno">{fmtDataHora(r.criado_em)}<div className="muted">{r.profissionais?.nome}</div></td>
              <td className="pequeno">{r.nome_arquivo}{r.desfeita_em && <> <Etiqueta cor="cinza">desfeito</Etiqueta></>}</td>
              <td style={{ textAlign: "right" }}>{r.quantidade} · <b>{fmtMoeda(r.total)}</b></td>
              <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{!r.desfeita_em && <>
                <button className="mini" onClick={() => baixar(r.nome_arquivo, r.conteudo)}>⬇ Baixar de novo</button>{" "}
                <button className="mini" onClick={() => desfazerItau(r.id)}>Desfazer</button></>}</td>
            </tr>))}</tbody>
        </table>
      </div>}
      {adicionar !== false && <AdicionarBoleto sugestao={adicionar ?? undefined} aoFechar={() => setAdicionar(false)}
        aoSalvar={() => { setAdicionar(false); bols.recarregar(); }} />}
      <div className="painel rolagem" style={{ marginTop: 12 }}>
        <h3 style={{ marginTop: 0 }}>Notas recebidas</h3>
        {(notas.dados ?? []).length === 0 ? <div className="vazio">Nenhuma nota importada ainda. Use o botão "📄 Entrada por nota (XML)".</div> : (
          <table className="tabela">
            <thead><tr><th>Emitida</th><th>Fornecedor · nota</th><th>Produtos</th><th style={{ textAlign: "right" }}>Valor</th><th>Entrada</th></tr></thead>
            <tbody>
              {(notas.dados ?? []).map((n) => (
                <tr key={n.id}>
                  <td>{fmtData(n.emitida_em)}</td>
                  <td>{n.emitente_nome}<div className="muted pequeno">nº {n.numero}{!n.autorizada && " · sem autorização da Sefaz no XML"}</div></td>
                  <td className="pequeno">{n.itens.map((i) => `${Number(i.quantidade)}× ${i.descricao}`).join(" · ")}</td>
                  <td style={{ textAlign: "right" }}>{fmtMoeda(n.valor_total)}</td>
                  <td className="pequeno">{fmtDataHora(n.importada_em)}<div className="muted">{n.profissionais?.nome}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
