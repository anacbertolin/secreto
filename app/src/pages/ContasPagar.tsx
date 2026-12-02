// 💸 Contas a pagar (pedido da dona, 02/12/2026 — migrações 0277–0280). Antes ficava no Estoque.
// * A pagar: parcelas das notas de fornecedor + boletos lidos do e-mail Financeiro + contas lançadas à mão, numa lista só.
// * No Itaú: o que já foi no arquivo de pagamentos (SISPAG) e espera a aprovação da Ana Carolina no app do Itaú.
// * Pagas: histórico com pesquisa.
import { useState } from "react";
import { supabase, msgErro } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useCarregar, ok, Aviso, Carregando, Etiqueta, Modal, Campo } from "../components/ui";
import { fmtData, fmtDataHora, fmtMoeda, isoDia, somaDias } from "../lib/util";
import { AdicionarBoleto, CodigoBoleto, juntarBoletos, valorBoleto, type Boleto } from "../components/Boletos";
import type { Duplicata, NotaSalva } from "../components/NotasEntrada";

type Nota = NotaSalva & { pendente?: boolean };
type Parcela = { n: Nota; d: Duplicata; valor: number; vencimento: string; pago: boolean };
type Linha = { venc: string | null; pago: string | null; valor: number | null; p?: Parcela; b?: Boleto };
interface Remessa { id: string; numero: number; nome_arquivo: string; quantidade: number; total: number; criado_em: string; desfeita_em: string | null; conteudo: string; profissionais: { nome: string } | null }

const FORMAS: Record<string, string> = { pix: "PIX", transferencia: "Transferência", debito_automatico: "Débito automático", dinheiro: "Dinheiro", cartao: "Cartão", outro: "Outro" };
const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function baixar(nome: string, conteudo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: "text/plain" }));
  const a = document.createElement("a"); a.href = url; a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export default function ContasPagar() {
  const { pode } = useAuth();
  const paga = pode("faturamento", "admin");
  const [aba, setAba] = useState<"apagar" | "itau" | "pagas">("apagar");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [versao, setVersao] = useState(0);
  const recarregar = () => setVersao((v) => v + 1);

  const notas = useCarregar(async () => ok(await supabase.from("notas_entrada")
    .select("id, chave, numero, emitida_em, emitente_nome, emitente_cnpj, valor_total, autorizada, itens, duplicatas, importada_em, profissionais:importada_por(nome)")
    .order("emitida_em", { ascending: false }).limit(400)) as unknown as NotaSalva[], [versao]);
  // notas que chegaram e ainda esperam a conferência dos produtos no Estoque (0277)
  const pendentes = useCarregar(async () => ok(await supabase.from("notas_recebidas")
    .select("chave, numero, emitente_nome, emitente_cnpj, duplicatas").is("nota_entrada_id", null)
    .in("situacao", ["conferir", "erro", "aguardando_xml"])) as { chave: string; numero: string | null; emitente_nome: string | null; emitente_cnpj: string | null; duplicatas: Duplicata[] }[], [versao]);
  const bols = useCarregar(async () => ok(await supabase.from("boletos").select("*").order("vencimento")) as Boleto[], [versao]);
  const remessas = useCarregar(async () => ok(await supabase.from("itau_remessas")
    .select("id, numero, nome_arquivo, quantidade, total, criado_em, desfeita_em, conteudo, profissionais:criado_por(nome)")
    .order("criado_em", { ascending: false }).limit(20)) as unknown as Remessa[], [versao]);

  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [gerando, setGerando] = useState(false);
  const [adicionar, setAdicionar] = useState<{ beneficiario: string; vencimento: string; doc?: string | null } | null | false>(false);
  const [avulsa, setAvulsa] = useState(false);
  const [portal, setPortal] = useState(false);
  const [busca, setBusca] = useState("");
  const [mes, setMes] = useState("");

  // ---------- junta tudo numa lista ----------
  const notasPend: Nota[] = (pendentes.dados ?? []).map((r) => ({ id: r.chave, chave: r.chave, numero: r.numero ?? "?", emitente_nome: r.emitente_nome ?? "Fornecedor",
    emitente_cnpj: r.emitente_cnpj, duplicatas: r.duplicatas ?? [], pendente: true } as unknown as Nota));
  const parcelas: Parcela[] = [...(notas.dados ?? []) as Nota[], ...notasPend]
    .flatMap((n) => (n.duplicatas ?? []).map((d) => ({ n, d, valor: Number(d.valor), vencimento: d.vencimento, pago: !!d.pago_em })));
  const aguardando = (b: Boleto) => b.tipo === "avulsa" && !!b.referencia; // título da Alcon esperando o código (0282)
  const { par, soltos } = juntarBoletos(parcelas, (bols.dados ?? []).filter((b) => b.tipo !== "avulsa" || aguardando(b)));
  const avulsas = (bols.dados ?? []).filter((b) => b.tipo === "avulsa" && !aguardando(b) && !b.ignorado);
  const todas: Linha[] = [
    ...parcelas.map((p) => ({ venc: p.d.vencimento, pago: p.d.pago_em, valor: p.valor, p, b: par.get(p) })),
    ...soltos.map((b) => ({ venc: b.vencimento, pago: b.pago_em, valor: b.valor, b })),
    ...avulsas.map((b) => ({ venc: b.vencimento, pago: b.pago_em, valor: b.valor, b })),
  ];
  const abertas = todas.filter((l) => !l.pago).sort((x, y) => (x.venc ?? "9999").localeCompare(y.venc ?? "9999"));
  const aPagar = abertas.filter((l) => !l.b?.itau_enviado_em);
  const noItau = abertas.filter((l) => !!l.b?.itau_enviado_em);
  const pagas = todas.filter((l) => !!l.pago).sort((x, y) => (y.pago ?? "").localeCompare(x.pago ?? ""));

  const hoje = isoDia(new Date());
  const em7 = isoDia(somaDias(new Date(), 7));
  const fimMes = isoDia(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0));
  const soma = (ls: Linha[]) => ls.reduce((s, l) => s + Number(l.valor ?? 0), 0);
  const vencidas = abertas.filter((l) => l.venc && l.venc < hoje);
  const semana = abertas.filter((l) => l.venc && l.venc >= hoje && l.venc <= em7);
  const noMes = abertas.filter((l) => l.venc && l.venc >= hoje && l.venc <= fimMes);

  // ---------- ações ----------
  async function marcarBoleto(b: Boleto, acao: "pago" | "desfazer" | "ignorar") {
    const { error } = await supabase.rpc("boleto_marcar", { p_id: b.id, p_acao: acao });
    if (error) throw new Error(msgErro(error));
  }
  async function marcarPago(l: Linha, pago: boolean) {
    setErro(""); setAviso("");
    try {
      if (l.p) {
        const { error } = l.p.n.pendente
          ? await supabase.rpc("nota_recebida_boleto", { p_chave: l.p.n.chave, p_numero: l.p.d.numero, p_pago: pago })
          : await supabase.rpc("nota_entrada_boleto", { p_nota: l.p.n.id, p_numero: l.p.d.numero, p_pago: pago });
        if (error) throw new Error(msgErro(error));
      }
      if (l.b) await marcarBoleto(l.b, pago ? "pago" : "desfazer");
    } catch (e) { setErro((e as Error).message); }
    recarregar();
  }
  async function tirar(b: Boleto) {
    if (!confirm("Tirar esta conta da lista? (use quando não é conta da clínica ou já foi paga por fora)")) return;
    try { await marcarBoleto(b, "ignorar"); } catch (e) { setErro((e as Error).message); }
    recarregar();
  }
  const podeIrItau = (b?: Boleto) => !!b && b.tipo !== "avulsa" && !b.pago_em && !b.itau_enviado_em && Number(b.valor ?? 0) > 0 && !b.suspeita;
  const totalMarcado = aPagar.filter((l) => l.b && marcados.has(l.b.id)).reduce((s, l) => s + Number(l.b!.valor ?? 0), 0);
  async function gerarItau() {
    setErro(""); setAviso(""); setGerando(true);
    const itens = aPagar.filter((l) => l.b && marcados.has(l.b.id)).map((l) => ({ id: l.b!.id, beneficiario_doc: l.p?.n.emitente_cnpj ?? null }));
    const { data, error } = await supabase.rpc("itau_gerar_remessa", { p_itens: itens });
    setGerando(false);
    if (error) return setErro(msgErro(error));
    baixar(data.nome, data.conteudo);
    setMarcados(new Set());
    setAviso(`✔ Arquivo ${data.nome} baixado (${data.quantidade} conta(s), ${fmtMoeda(data.total)}). Agora envie no Itaú Empresas → Transmissão de arquivos. Os pagamentos ficam esperando a aprovação da Ana Carolina no app do Itaú — veja a aba "No Itaú".`);
    recarregar();
  }
  async function desfazerItau(id: string) {
    if (!confirm("Desfazer este arquivo? Use só se ele NÃO foi enviado ao Itaú (ou se o Itaú recusou). As contas voltam para \"A pagar\".")) return;
    const { error } = await supabase.rpc("itau_desfazer_remessa", { p_id: id });
    if (error) return setErro(msgErro(error));
    recarregar();
  }

  // ---------- uma linha da tabela ----------
  async function confirmarVerdadeira(b: Boleto) {
    if (!confirm("Confirmou (por telefone ou com quem já conhece) que esta cobrança é verdadeira? O aviso de golpe sai.")) return;
    const { error } = await supabase.rpc("boleto_confirmar_verdadeira", { p_id: b.id });
    if (error) setErro(msgErro(error));
    recarregar();
  }
  function alertaGolpe(b?: Boleto) {
    if (!b?.suspeita || b.pago_em) return null;
    return <div style={{ marginTop: 4, padding: "4px 6px", borderRadius: 6, background: "var(--perigo-claro)", color: "var(--perigo)" }}
      className="pequeno">
      <b>⚠️ Possível golpe:</b> {b.suspeita}
      <div>Antes de pagar, confirme por telefone (no número que vocês já têm, não no do e-mail).
        {paga && <> <button className="mini" onClick={() => confirmarVerdadeira(b)}>✔ É verdadeira</button></>}</div>
    </div>;
  }
  function quem(l: Linha) {
    return <>{quemTexto(l)}{alertaGolpe(l.b)}</>;
  }
  function quemTexto(l: Linha) {
    if (l.p) return <>{l.p.n.emitente_nome}<div className="muted pequeno">nota {l.p.n.numero} · parcela {l.p.d.numero}</div>
      {l.p.n.pendente && <Etiqueta cor="amarelo">nota ainda não conferida no Estoque</Etiqueta>}</>;
    const b = l.b!;
    if (aguardando(b)) return <>{b.beneficiario}<div className="muted pequeno">título {b.referencia} · do e-mail “Demonstrativo de títulos”</div></>;
    if (b.tipo === "avulsa") return <>{b.descricao}<div className="muted pequeno">{[b.beneficiario, b.forma && FORMAS[b.forma]].filter(Boolean).join(" · ")}</div></>;
    return <>{b.beneficiario ?? "Boleto"}<div className="muted pequeno">{b.origem === "email" ? "boleto do e-mail Financeiro" : "boleto cadastrado à mão"}</div></>;
  }
  function codigo(l: Linha) {
    const b = l.b;
    if (b && aguardando(b)) return <span className="pequeno"><Etiqueta cor="amarelo">⏳ boleto no site da Alcon</Etiqueta>
      <div className="muted">o robô traz o código sozinho{paga ? " — ou anexe em ➕ Boleto" : ""}</div></span>;
    if (b?.tipo === "avulsa") return <span className="muted pequeno">sem código — pague pelo app e marque ✔ Pago</span>;
    if (b) return <CodigoBoleto b={b} docNota={l.p?.n.emitente_cnpj} aoMudar={paga ? recarregar : undefined} />;
    if (l.pago) return null;
    return <span className="pequeno"><Etiqueta cor="amarelo">⚠️ boleto ainda não chegou</Etiqueta>{" "}
      {paga && <button className="mini" onClick={() => setAdicionar({ beneficiario: l.p!.n.emitente_nome, vencimento: l.p!.d.vencimento, doc: l.p!.n.emitente_cnpj })}>➕ Boleto</button>}</span>;
  }
  function dataCel(l: Linha) {
    return <td style={{ whiteSpace: "nowrap" }}>{l.venc ? fmtData(l.venc) : "—"}
      {!l.pago && l.venc && l.venc < hoje && <div><Etiqueta cor="vermelho">vencida</Etiqueta></div>}
      {!l.pago && l.venc && l.venc >= hoje && l.venc <= em7 && <div><Etiqueta cor="amarelo">esta semana</Etiqueta></div>}</td>;
  }
  const chave = (l: Linha) => (l.p ? l.p.n.id + l.p.d.numero : "") + (l.b?.id ?? "");

  const carregando = (notas.carregando && !notas.dados) || (bols.carregando && !bols.dados);
  const filtroPagas = pagas.filter((l) => (!mes || (l.pago ?? "").startsWith(mes))
    && (!busca.trim() || semAcento(`${l.p?.n.emitente_nome ?? ""} ${l.b?.beneficiario ?? ""} ${l.b?.descricao ?? ""}`).includes(semAcento(busca.trim()))));

  return (
    <div>
      <div className="cabecalho">
        <div>
          <h1>💸 Contas a pagar</h1>
          <p className="sub" style={{ margin: 0 }}>Boletos do e-mail Financeiro, parcelas das notas de fornecedor e contas lançadas à mão. O pagamento vai por arquivo
            para o Itaú e só sai com a aprovação da Ana Carolina no app do banco.</p>
        </div>
        {paga && <div className="linha">
          <button onClick={() => setPortal(true)}>🔑 Boletos da Alcon</button>
          <button onClick={() => setAvulsa(true)}>➕ Conta sem boleto</button>
          <button onClick={() => setAdicionar(null)}>➕ Boleto</button>
        </div>}
      </div>
      <div className="cartoes">
        <div className="cartao"><div className="num" style={{ color: vencidas.length ? "var(--perigo)" : undefined }}>{fmtMoeda(soma(vencidas))}</div><div className="rot">Vencidas ({vencidas.length})</div></div>
        <div className="cartao"><div className="num">{fmtMoeda(soma(semana))}</div><div className="rot">Vencem nos próximos 7 dias ({semana.length})</div></div>
        <div className="cartao"><div className="num">{fmtMoeda(soma(noMes))}</div><div className="rot">Vencem até o fim do mês ({noMes.length})</div></div>
        <div className="cartao"><div className="num">{fmtMoeda(soma(noItau))}</div><div className="rot">No Itaú, esperando aprovação ({noItau.length})</div></div>
      </div>
      <div className="abas">
        <button className={aba === "apagar" ? "ativa" : ""} onClick={() => setAba("apagar")}>A pagar ({aPagar.length})</button>
        <button className={aba === "itau" ? "ativa" : ""} onClick={() => setAba("itau")}>🏦 No Itaú ({noItau.length})</button>
        <button className={aba === "pagas" ? "ativa" : ""} onClick={() => setAba("pagas")}>✔ Pagas</button>
      </div>
      <Aviso>{erro || notas.erro || bols.erro || pendentes.erro || remessas.erro}</Aviso>
      {aviso && <Aviso tipo="ok">{aviso}</Aviso>}

      {carregando ? <Carregando /> : <>
        {aba === "apagar" && <div className="painel rolagem">
          {paga && <div className="linha" style={{ justifyContent: "space-between", marginBottom: 8 }}>
            <span className="muted pequeno">Marque ☑ as contas com código e gere o arquivo. Depois envie no Itaú Empresas → <b>Transmissão de arquivos</b>.</span>
            <button className="primario" disabled={!marcados.size || gerando} onClick={gerarItau}>
              {gerando ? "Gerando…" : `🏦 Gerar arquivo para o Itaú${marcados.size ? ` (${marcados.size} · ${fmtMoeda(totalMarcado)})` : ""}`}</button>
          </div>}
          {aPagar.length === 0 ? <div className="vazio">Nenhuma conta em aberto. 🎉</div> : (
            <table className="tabela">
              <thead><tr>{paga && <th>☑</th>}<th>Vencimento</th><th>De quem / o quê</th><th style={{ textAlign: "right" }}>Valor</th><th>Código para pagar</th><th></th></tr></thead>
              <tbody>{aPagar.map((l) => (
                <tr key={chave(l)}>
                  {paga && <td>{podeIrItau(l.b) && <input type="checkbox" checked={marcados.has(l.b!.id)}
                    onChange={(e) => setMarcados((m) => { const n = new Set(m); if (e.target.checked) n.add(l.b!.id); else n.delete(l.b!.id); return n; })} />}</td>}
                  {dataCel(l)}
                  <td>{quem(l)}</td>
                  <td style={{ textAlign: "right" }}><b>{l.p ? fmtMoeda(l.p.d.valor) : valorBoleto(l.b!)}</b></td>
                  <td style={{ minWidth: 260 }}>{codigo(l)}</td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{paga && <>
                    <button className="mini" onClick={() => marcarPago(l, true)}>✔ Pago</button>
                    {!l.p && l.b && <> <button className="mini" title="Não é conta da clínica ou já foi paga por fora" onClick={() => tirar(l.b!)}>🗑</button></>}</>}</td>
                </tr>))}</tbody>
            </table>
          )}
        </div>}

        {aba === "itau" && <>
          <div className="painel rolagem">
            <p className="muted pequeno" style={{ marginTop: 0 }}>Estas contas já foram no arquivo para o Itaú. Elas só são pagas depois que a <b>Ana Carolina aprova no app do Itaú</b>.
              Quando o banco pagar, marque <b>✔ Pago</b>.</p>
            {noItau.length === 0 ? <div className="vazio">Nada esperando aprovação no Itaú.</div> : (
              <table className="tabela">
                <thead><tr><th>Vencimento</th><th>De quem</th><th style={{ textAlign: "right" }}>Valor</th><th>Foi no arquivo</th><th></th></tr></thead>
                <tbody>{noItau.map((l) => (
                  <tr key={chave(l)}>
                    {dataCel(l)}
                    <td>{quem(l)}</td>
                    <td style={{ textAlign: "right" }}><b>{l.p ? fmtMoeda(l.p.d.valor) : valorBoleto(l.b!)}</b></td>
                    <td className="pequeno">{fmtDataHora(l.b!.itau_enviado_em!)}</td>
                    <td style={{ textAlign: "right" }}>{paga && <button className="mini" onClick={() => marcarPago(l, true)}>✔ Pago</button>}</td>
                  </tr>))}</tbody>
              </table>
            )}
          </div>
          <div className="painel" style={{ marginTop: 12 }}>
            <h3 style={{ marginTop: 0 }}>Arquivos gerados</h3>
            {(remessas.dados ?? []).length === 0 ? <div className="vazio">Nenhum arquivo gerado ainda.</div> : (
              <table className="tabela">
                <thead><tr><th>Gerado</th><th>Arquivo</th><th style={{ textAlign: "right" }}>Contas · total</th><th></th></tr></thead>
                <tbody>{(remessas.dados ?? []).map((r) => (
                  <tr key={r.id} style={r.desfeita_em ? { opacity: 0.5 } : undefined}>
                    <td className="pequeno">{fmtDataHora(r.criado_em)}<div className="muted">{r.profissionais?.nome}</div></td>
                    <td className="pequeno">{r.nome_arquivo}{r.desfeita_em && <> <Etiqueta cor="cinza">desfeito</Etiqueta></>}</td>
                    <td style={{ textAlign: "right" }}>{r.quantidade} · <b>{fmtMoeda(r.total)}</b></td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{!r.desfeita_em && paga && <>
                      <button className="mini" onClick={() => baixar(r.nome_arquivo, r.conteudo)}>⬇ Baixar de novo</button>{" "}
                      <button className="mini" onClick={() => desfazerItau(r.id)}>Desfazer</button></>}</td>
                  </tr>))}</tbody>
              </table>
            )}
          </div>
        </>}

        {aba === "pagas" && <div className="painel rolagem">
          <div className="linha" style={{ marginBottom: 8 }}>
            <input style={{ flex: 1, minWidth: 200 }} placeholder="🔎 Pesquisar fornecedor ou conta" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <input type="month" value={mes} onChange={(e) => setMes(e.target.value)} title="Mês do pagamento" />
            {(busca || mes) && <button onClick={() => { setBusca(""); setMes(""); }}>✕ Limpar</button>}
          </div>
          <p className="muted pequeno" style={{ marginTop: 0 }}>{filtroPagas.length} conta(s) · total {fmtMoeda(soma(filtroPagas))}</p>
          {filtroPagas.length === 0 ? <div className="vazio">Nenhuma conta paga encontrada.</div> : (
            <table className="tabela">
              <thead><tr><th>Pago em</th><th>Vencimento</th><th>De quem / o quê</th><th style={{ textAlign: "right" }}>Valor</th><th></th></tr></thead>
              <tbody>{filtroPagas.map((l) => (
                <tr key={chave(l)}>
                  <td><Etiqueta cor="verde">{fmtData(l.pago!)}</Etiqueta></td>
                  <td>{l.venc ? fmtData(l.venc) : "—"}</td>
                  <td>{quem(l)}</td>
                  <td style={{ textAlign: "right" }}><b>{l.p ? fmtMoeda(l.p.d.valor) : valorBoleto(l.b!)}</b></td>
                  <td style={{ textAlign: "right" }}>{paga && <button className="mini" onClick={() => marcarPago(l, false)}>Desfazer</button>}</td>
                </tr>))}</tbody>
            </table>
          )}
        </div>}
      </>}

      {adicionar !== false && <AdicionarBoleto sugestao={adicionar ?? undefined} aoFechar={() => setAdicionar(false)}
        aoSalvar={() => { setAdicionar(false); recarregar(); }} />}
      {portal && <PortalAlcon aoFechar={() => setPortal(false)} />}
      {avulsa && <NovaContaAvulsa aoFechar={() => setAvulsa(false)} aoSalvar={() => { setAvulsa(false); recarregar(); }} />}
    </div>
  );
}

function NovaContaAvulsa(props: { aoFechar: () => void; aoSalvar: () => void }) {
  const [f, setF] = useState({ descricao: "", beneficiario: "", valor: "", vencimento: "", forma: "pix" });
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const muda = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  async function salvar() {
    setErro(""); setSalvando(true);
    const valor = Number(f.valor.replace(/\./g, "").replace(",", "."));
    const { error } = await supabase.rpc("conta_avulsa_adicionar", { p_descricao: f.descricao, p_beneficiario: f.beneficiario,
      p_valor: valor, p_vencimento: f.vencimento || null, p_forma: f.forma });
    setSalvando(false);
    if (error) return setErro(msgErro(error));
    props.aoSalvar();
  }
  return (
    <Modal titulo="➕ Conta sem boleto" aoFechar={props.aoFechar}
      rodape={<><button onClick={props.aoFechar}>Cancelar</button><button className="primario" disabled={salvando} onClick={salvar}>Salvar</button></>}>
      <p className="sub">Para contas sem código de barras (aluguel, PIX, transferência, débito automático). Elas aparecem na lista para ninguém esquecer;
        paga-se pelo app do banco e marca ✔ Pago.</p>
      <Aviso>{erro}</Aviso>
      <Campo rotulo="O que é"><input value={f.descricao} onChange={muda("descricao")} placeholder="Ex.: Aluguel de dezembro" /></Campo>
      <Campo rotulo="Para quem"><input value={f.beneficiario} onChange={muda("beneficiario")} placeholder="Ex.: Imobiliária X" /></Campo>
      <div className="linha">
        <Campo rotulo="Valor (R$)"><input value={f.valor} onChange={muda("valor")} placeholder="0,00" inputMode="decimal" /></Campo>
        <Campo rotulo="Vencimento"><input type="date" value={f.vencimento} onChange={muda("vencimento")} /></Campo>
        <Campo rotulo="Como paga">
          <select value={f.forma} onChange={muda("forma")}>{Object.entries(FORMAS).map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select>
        </Campo>
      </div>
    </Modal>
  );
}

// 🔑 boletos da Alcon (0281/0285): o sistema entra sozinho no portal de cobrança do Citi 3x por dia e traz os boletos com código.
// A senha do portal foi criada pelo próprio sistema e ninguém precisa digitá-la.
function PortalAlcon(props: { aoFechar: () => void }) {
  const sit = useCarregar(async () => ok(await supabase.rpc("alcon_situacao")) as {
    tem_senha: boolean; ultima_sinc: string | null; ultimo_erro: string | null;
    resumo: { em_aberto?: number; com_codigo?: number } | null } | null, []);
  const s = sit.dados;
  return (
    <Modal titulo="🔑 Boletos da Alcon" aoFechar={props.aoFechar} rodape={<button onClick={props.aoFechar}>Fechar</button>}>
      <p className="sub">A Alcon deixa os boletos no portal de cobrança do Citi. <b>O sistema entra sozinho nesse portal 3 vezes por dia</b>
        (7h, 12h e 17h), abre a 2ª via de cada boleto em aberto e ele aparece aqui em Contas a pagar com o código — sem ninguém baixar nada.</p>
      <Aviso>{sit.erro}</Aviso>
      {s && <p className="pequeno">Situação: {s.tem_senha ? "✔ acesso ao portal funcionando" : "⚠️ sem acesso ao portal — avise o Claude"}
        {s.ultima_sinc && <> · última busca {fmtDataHora(s.ultima_sinc)}</>}
        {s.resumo?.em_aberto != null && <> · {s.resumo.em_aberto} boleto(s) em aberto no portal</>}
        {s.ultimo_erro && <><br /><span style={{ color: "var(--perigo)" }}>Último problema: {s.ultimo_erro}</span></>}</p>}
    </Modal>
  );
}
