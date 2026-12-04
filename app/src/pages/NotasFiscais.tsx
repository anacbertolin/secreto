// Notas fiscais de serviço emitidas pela clínica (migração 0220). Lista única de todos os setores, nota avulsa/convênio,
// cancelamento (SÓ Luciano e Soraline — decisão do Dr. Gelson) e configuração do Focus NFe (administração).
import { useState } from "react";
import { supabase, msgErro } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useCarregar, ok, Aviso, Carregando, Etiqueta, Modal, Campo } from "../components/ui";
import { fmtData, fmtDataHora, fmtMoeda, isoDia, somaDias } from "../lib/util";
import { ResumoFiscal } from "../components/ResumoFiscal";
import { NovidadesFiscais } from "../components/NovidadesFiscais";
import { EmitirNota, ResumoNota, STATUS_NOTA, chamarNotas, emitirEAcompanhar, fmtDocumento, mascaraValor, type NotaFiscal } from "../components/EmitirNota";

interface Situacao { ambiente: string; token_producao: boolean; token_homologacao: boolean; altera: boolean; processando: number }

type NotaLista = NotaFiscal & { profissionais: { nome: string } | null };
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Pesquisa em todas as datas. Só números → CPF/CNPJ (inteiro ou pedaço) ou nº da nota. Texto → nome, sem ligar para acento
// (no banco as letras que podem ter acento viram curinga "_"; aqui conferimos de verdade sem acento).
async function buscarNotas(q: string): Promise<NotaLista[]> {
  const sel = supabase.from("notas_fiscais").select("*, profissionais:emitida_por(nome)").order("criado_em", { ascending: false });
  const dig = q.replace(/\D/g, "");
  if (dig && /^[\d\s.\/-]+$/.test(q)) {
    const filtro = dig.length === 11 || dig.length === 14 ? `tomador_documento.eq.${dig}` : `tomador_documento.like.*${dig}*,numero_nfse.eq.${dig}`;
    return ok(await sel.or(filtro).limit(300)) as NotaLista[];
  }
  const alvo = semAcento(q).replace(/\s+/g, " ").trim();
  const padrao = alvo.replace(/[aeiouc]/g, "_").replace(/[^a-z0-9_]/g, "_");
  const r = ok(await sel.ilike("tomador_nome", `%${padrao}%`).limit(1000)) as NotaLista[];
  return r.filter((n) => semAcento(n.tomador_nome ?? "").replace(/\s+/g, " ").includes(alvo)).slice(0, 300);
}

export default function NotasFiscais() {
  const { pode } = useAuth();
  const admin = pode("admin");
  const [periodo, setPeriodo] = useState("hoje");
  const [nova, setNova] = useState(false);
  const [abrir, setAbrir] = useState<NotaFiscal | null>(null);
  const [config, setConfig] = useState(false);
  const [fiscal, setFiscal] = useState(false);
  const [versao, setVersao] = useState(0);
  const sit = useCarregar(async () => ok(await supabase.rpc("notas_situacao")) as Situacao | null, [versao]);
  const desde = periodo === "hoje" ? isoDia(new Date()) : periodo === "7" ? isoDia(somaDias(new Date(), -7)) : isoDia(somaDias(new Date(), -90));
  const notas = useCarregar(async () => ok(await supabase.from("notas_fiscais")
    .select("*, profissionais:emitida_por(nome)").gte("criado_em", desde + "T00:00:00-03:00")
    .order("criado_em", { ascending: false }).limit(500)) as (NotaFiscal & { profissionais: { nome: string } | null })[], [desde, versao]);
  // pesquisa (01/12/2026): CPF/CNPJ, nome (sem ligar para acento) ou nº da nota, em TODAS as datas
  const [busca, setBusca] = useState("");
  const [termo, setTermo] = useState("");
  const achadas = useCarregar(async () => termo ? buscarNotas(termo) : null, [termo, versao]);
  const buscando = termo !== "";

  const s = sit.dados;
  const lista = (buscando ? achadas.dados : notas.dados) ?? [];
  const autorizadas = lista.filter((n) => n.status === "autorizada");
  const total = autorizadas.reduce((a, n) => a + Number(n.valor), 0);

  return (
    <div>
      <div className="cabecalho">
        <div>
          <h1>🧾 Notas fiscais</h1>
          <p className="sub" style={{ margin: 0 }}>Notas de serviço (NFS-e) e da lente (NF-e) emitidas pela clínica, de todos os setores. Cancelar: só Ana Carolina, Luciano, Soraline e Dr. Gelson.</p>
        </div>
        <div className="linha">
          {(admin || pode("faturamento") || sit.dados?.altera) && <button onClick={() => setFiscal(true)}>📊 Resumo fiscal do mês</button>}
          {admin && <button onClick={() => setConfig(true)}>⚙️ Configuração</button>}
          <button className="primario" onClick={() => setNova(true)}>➕ Nova nota (avulsa / convênio)</button>
        </div>
      </div>
      {s?.ambiente === "homologacao" && <Aviso tipo="alerta">🧪 <b>MODO DE TESTE (homologação):</b> as notas emitidas aqui NÃO valem de verdade. Quando os testes
        estiverem certos, a administração muda para "valendo" em ⚙️ Configuração.</Aviso>}
      {s && !(s.ambiente === "producao" ? s.token_producao : s.token_homologacao) && <Aviso>Falta o token do Focus NFe para {s.ambiente === "producao" ? "produção" : "teste"}. {admin ? "Cole em ⚙️ Configuração." : "Avise a administração."}</Aviso>}
      {(admin || pode("faturamento") || sit.dados?.altera) && <NovidadesFiscais />}
      <div className="cartoes">
        <div className="cartao"><div className="num">{autorizadas.length}</div><div className="rot">Notas autorizadas no período</div></div>
        <div className="cartao"><div className="num">{fmtMoeda(total)}</div><div className="rot">Valor das autorizadas</div></div>
        <div className="cartao"><div className="num" style={{ color: lista.some((n) => n.status === "erro") ? "var(--perigo)" : undefined }}>{lista.filter((n) => n.status === "erro").length}</div><div className="rot">Com erro (corrigir)</div></div>
        <div className="cartao"><div className="num">{lista.filter((n) => n.status === "processando").length}</div><div className="rot">Processando</div></div>
      </div>
      <form className="linha" style={{ marginBottom: 8 }} onSubmit={(e) => { e.preventDefault(); setTermo(busca.trim()); }}>
        <input style={{ flex: 1, minWidth: 220 }} placeholder="🔎 Pesquisar nota por CPF/CNPJ, nome ou nº da nota (todas as datas)" value={busca}
          onChange={(e) => { setBusca(e.target.value); if (!e.target.value.trim()) setTermo(""); }} />
        <button type="submit" className="primario">Pesquisar</button>
        {buscando && <button type="button" onClick={() => { setBusca(""); setTermo(""); }}>✕ Limpar</button>}
      </form>
      {!buscando && <div className="abas">
        {([["hoje", "Hoje"], ["7", "Últimos 7 dias"], ["90", "Últimos 90 dias"]] as const).map(([k, r]) => (
          <button key={k} className={periodo === k ? "ativa" : ""} onClick={() => setPeriodo(k)}>{r}</button>
        ))}
      </div>}
      {buscando && !achadas.carregando && <p className="sub">Resultado da pesquisa por <b>"{termo}"</b>: {lista.length} nota(s){lista.length >= 300 ? " (mostrando as 300 mais recentes — refine a pesquisa)" : ""}. Os quadros acima contam só estas notas.</p>}
      <Aviso>{(buscando ? achadas.erro : notas.erro) || sit.erro}</Aviso>
      <div className="painel rolagem">
        {(buscando ? achadas.carregando && !achadas.dados : notas.carregando && !notas.dados) ? <Carregando /> : lista.length === 0 ? <div className="vazio">{buscando ? "Nenhuma nota encontrada. Confira o CPF/CNPJ, o nome ou o número." : "Nenhuma nota no período."}</div> : (
          <table className="tabela">
            <thead><tr><th>Quando</th><th>Para quem</th><th>O que</th><th style={{ textAlign: "right" }}>Valor</th><th>Situação</th><th>Emitiu</th><th></th></tr></thead>
            <tbody>
              {lista.map((n) => (
                <tr key={n.id} className="clicavel" onClick={() => setAbrir(n)}>
                  <td>{fmtDataHora(n.criado_em)}{n.data_competencia && n.data_competencia !== new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(n.criado_em))
                    && <div className="pequeno" title={n.competencia_motivo ?? ""}>📅 atendimento {fmtData(n.data_competencia)}</div>}{n.impostos_ajustados && <div className="pequeno" title="Impostos retidos ajustados à mão ao demonstrativo do convênio">✏️ impostos ajustados ao demonstrativo</div>}{n.ambiente === "homologacao" && <div><Etiqueta cor="amarelo">teste</Etiqueta></div>}</td>
                  <td><b>{n.tomador_nome}</b><div className="muted pequeno">{fmtDocumento(n.tomador_documento)}</div></td>
                  <td>{n.tipo === "nfe" && <Etiqueta cor="roxo">NF-e lente</Etiqueta>} {n.descricao}<div className="muted pequeno">{n.origem === "caixa" ? "Caixa" : n.origem === "venda" ? "Venda da Orientação" : "Avulsa"}{n.retem_federais ? " · com retenção" : ""}</div></td>
                  <td style={{ textAlign: "right" }}>{fmtMoeda(n.valor)}</td>
                  <td><Etiqueta cor={STATUS_NOTA[n.status].cor}>{STATUS_NOTA[n.status].rotulo}</Etiqueta>{n.numero_nfse && <div className="pequeno">nº {n.numero_nfse}</div>}</td>
                  <td className="pequeno">{n.profissionais?.nome}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{n.url_pdf && <a className="botao mini" href={n.url_pdf} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>📄 PDF</a>}
                    {n.status === "autorizada" && <button className="mini perigo" style={{ marginLeft: 4 }} onClick={(e) => { e.stopPropagation(); setAbrir({ ...n, _cancelar: true } as NotaFiscal); }}>✕ Cancelar</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {nova && <EmitirNota origem="avulsa" aoFechar={() => { setNova(false); setVersao((v) => v + 1); }} aoEmitir={() => setVersao((v) => v + 1)} />}
      {abrir && <DetalheNota n={abrir} altera={!!s?.altera} aoFechar={() => setAbrir(null)} aoMudar={() => { setAbrir(null); setVersao((v) => v + 1); }} />}
      {fiscal && <ResumoFiscal aoFechar={() => setFiscal(false)} />}
      {config && <Configuracao s={s} aoFechar={() => { setConfig(false); setVersao((v) => v + 1); }} />}
    </div>
  );
}

function DetalheNota({ n, altera, aoFechar, aoMudar }: { n: NotaFiscal; altera: boolean; aoFechar: () => void; aoMudar: () => void }) {
  const [cancelar, setCancelar] = useState(!!(n as NotaFiscal & { _cancelar?: boolean })._cancelar);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [trab, setTrab] = useState(false);
  const [substituir, setSubstituir] = useState(false);
  async function conferir() {
    setTrab(true); const r = await chamarNotas({ acao: "consultar", id: n.id }); setTrab(false);
    if (r.erro) return setErro(r.erro);
    aoMudar();
  }
  async function confirmarCancelamento() {
    setErro(""); setTrab(true);
    const r = await chamarNotas({ acao: "cancelar", id: n.id, motivo });
    setTrab(false);
    if (r.erro) return setErro(r.erro);
    aoMudar();
  }
  return (
    <Modal titulo="Nota fiscal" aoFechar={aoFechar} rodape={<>
      {n.status === "processando" && <button disabled={trab} onClick={conferir}>🔄 Conferir agora</button>}
      {n.status === "autorizada" && n.tipo !== "nfe" && <button onClick={() => setSubstituir(true)}>🔁 Substituir nota</button>}
      {n.status === "autorizada" && <button className="perigo" onClick={() => setCancelar(true)}>✕ Cancelar nota</button>}
      <span style={{ marginLeft: "auto" }} /><button onClick={aoFechar}>Fechar</button>
    </>}>
      <Aviso>{erro}</Aviso>
      <ResumoNota n={n} />
      <p className="pequeno muted">Emitida em {fmtDataHora(n.criado_em)}{n.data_competencia ? ` · atendimento em ${fmtData(n.data_competencia)}${n.competencia_motivo ? ` (${n.competencia_motivo})` : ""}` : ""} · ISS {fmtMoeda(n.valor_iss)}
        {n.retem_federais && <> · retidos IR {fmtMoeda(n.valor_irrf)} + PIS/COFINS/CSLL {fmtMoeda(n.valor_csrf)}</>}
        {n.status === "cancelada" && <><br />Cancelada em {fmtDataHora(n.cancelada_em)}: {n.motivo_cancelamento}</>}
        {n.status === "substituida" && <><br />🔁 Substituída por outra nota em {fmtDataHora(n.cancelada_em)}: {n.motivo_cancelamento}</>}
        {n.substitui_id && <><br />🔁 Esta nota substitui uma nota anterior ({n.motivo_substituicao}).</>}</p>
      {n.status === "erro" && <Aviso tipo="info">Nota com erro não vale e não precisa cancelar. Corrija os dados e emita de novo pelo mesmo lugar.</Aviso>}
      {substituir && <SubstituirNota n={n} altera={altera} aoFechar={() => setSubstituir(false)} aoMudar={aoMudar} />}
      {cancelar && (
        <Modal titulo="Cancelar nota fiscal" aoFechar={() => setCancelar(false)}
          rodape={<><button onClick={() => setCancelar(false)}>Voltar</button>{altera && <button className="perigo" disabled={trab} onClick={() => motivo.trim().length < 15
            ? setErro(`Escreva o motivo do cancelamento com pelo menos 15 letras (faltam ${15 - motivo.trim().length}).`) : confirmarCancelamento()}>{trab ? "Cancelando…" : "Cancelar a nota"}</button>}</>}>
          {!altera ? <Aviso tipo="info">Só <b>Ana Carolina, Luciano, Soraline e Dr. Gelson</b> podem cancelar nota fiscal. Peça a um deles: é só abrir esta nota em 🧾 Notas fiscais e clicar em “✕ Cancelar”.</Aviso> : <>
          <Aviso tipo="alerta">O cancelamento vai para a prefeitura e <b>não tem volta</b>.</Aviso>
          <Aviso>{erro}</Aviso>
          <Campo rotulo="Motivo (vai na nota; pelo menos 15 letras)"><input autoFocus value={motivo} onChange={(e) => { setMotivo(e.target.value); setErro(""); }} placeholder="ex.: nota emitida com o valor errado" /></Campo>
          <p className="pequeno muted">{motivo.trim().length < 15 ? `Faltam ${15 - motivo.trim().length} letras.` : "✔ Motivo ok."}</p>
          </>}
        </Modal>
      )}
    </Modal>
  );
}

function Configuracao({ s, aoFechar }: { s: Situacao | null; aoFechar: () => void }) {
  const [token, setToken] = useState("");
  const [erro, setErro] = useState("");
  const [okMsg, setOkMsg] = useState("");
  async function salvar(ambiente: string | null) {
    setErro(""); setOkMsg("");
    if (ambiente === "producao" && !confirm("A partir de agora as notas VALEM DE VERDADE (vão para a prefeitura). Confirma?")) return;
    const { error } = await supabase.rpc("notas_configurar", { p_token_homologacao: token || null, p_ambiente: ambiente });
    if (error) return setErro(msgErro(error));
    setToken(""); setOkMsg("Guardado.");
  }
  return (
    <Modal titulo="⚙️ Configuração das notas fiscais" aoFechar={aoFechar} rodape={<button onClick={aoFechar}>Fechar</button>}>
      <Aviso>{erro}</Aviso>{okMsg && <Aviso tipo="ok">{okMsg}</Aviso>}
      <p>Ambiente atual: <b>{s?.ambiente === "producao" ? "VALENDO (produção)" : "TESTE (homologação)"}</b></p>
      <p className="pequeno">Token de produção: {s?.token_producao ? "✔ guardado" : "falta"} (o mesmo das notas que chegam, em Estoque).
        Token de teste: {s?.token_homologacao ? "✔ guardado" : "falta"}.</p>
      <div className="linha" style={{ gap: 8 }}>
        <input type="password" autoComplete="off" placeholder="Cole o token de HOMOLOGAÇÃO do Focus NFe" value={token} onChange={(e) => setToken(e.target.value)} style={{ maxWidth: 380 }} />
        <button disabled={!token.trim()} onClick={() => salvar(null)}>Guardar token de teste</button>
      </div>
      <div className="linha" style={{ marginTop: 14, gap: 8 }}>
        {s?.ambiente === "producao"
          ? <button onClick={() => salvar("homologacao")}>Voltar para o modo de TESTE</button>
          : <button className="perigo" disabled={!s?.token_producao} onClick={() => salvar("producao")}>Passar a emitir VALENDO (produção)</button>}
      </div>
    </Modal>
  );
}

// Substituir nota de serviço (0242): a nova leva a chave da antiga; a pessoa (CPF/CNPJ) não pode mudar (regra nacional)
function SubstituirNota({ n, altera, aoFechar, aoMudar }: { n: NotaFiscal; altera: boolean; aoFechar: () => void; aoMudar: () => void }) {
  const [f, setF] = useState({ nome: n.tomador_nome, email: n.tomador_email ?? "", descricao: n.descricao,
    valor: mascaraValor(String(Math.round(Number(n.valor) * 100))), retem: n.retem_federais, codigo: "99", motivo: "" });
  const [erro, setErro] = useState("");
  const [trab, setTrab] = useState(false);
  const [fim, setFim] = useState<string | null>(null);
  const empresa = n.tomador_documento.length === 14;
  async function enviar() {
    setErro("");
    if (f.motivo.trim().length < 15) return setErro(`Escreva o motivo com pelo menos 15 letras (faltam ${15 - f.motivo.trim().length}).`);
    const valor = Number(f.valor.replace(/\D/g, "")) / 100;
    if (!(valor > 0)) return setErro("Informe o valor.");
    setTrab(true);
    const { data: id, error } = await supabase.rpc("nota_substituir", { p_id: n.id, p: { tomador_nome: f.nome, tomador_email: f.email || null,
      descricao: f.descricao, valor, retem_federais: empresa && f.retem, motivo_codigo: f.codigo, motivo: f.motivo } });
    if (error) { setTrab(false); return setErro(msgErro(error)); }
    await emitirEAcompanhar(String(id), (status, msg) => {
      setTrab(false);
      if (status === "autorizada") setFim("✔ Nota substituída. A nota antiga ficou marcada como “substituída”.");
      else if (status === "processando") setFim("⏳ A prefeitura ainda está processando. O sistema confere sozinho; acompanhe na lista.");
      else setErro(`A prefeitura não aceitou a substituição: ${msg ?? "veja a nota nova na lista"}`);
      aoMudar();
    });
  }
  return (
    <Modal titulo="🔁 Substituir nota fiscal" aoFechar={aoFechar} rodape={fim ? <button onClick={aoFechar}>Fechar</button> : <>
      <button onClick={aoFechar}>Voltar</button>
      {altera && <button className="primario" disabled={trab} onClick={enviar}>{trab ? "Enviando… (até 1 minuto)" : "Substituir a nota"}</button>}</>}>
      {!altera ? <Aviso tipo="info">Só <b>Ana Carolina, Luciano, Soraline e Dr. Gelson</b> podem substituir nota fiscal.</Aviso> : fim ? <Aviso tipo="ok">{fim}</Aviso> : <>
        <Aviso tipo="info">A nota nova <b>substitui</b> esta (não precisa cancelar). Dá para corrigir valor, descrição, nome, e-mail e retenção.
          <b> A pessoa (CPF/CNPJ) não pode mudar</b> — para trocar a pessoa, cancele e emita outra nota.</Aviso>
        <Aviso>{erro}</Aviso>
        <p className="pequeno"><b>CPF/CNPJ:</b> {fmtDocumento(n.tomador_documento)} (fixo)</p>
        <div className="grade g3">
          <Campo rotulo="Nome" className="span2"><input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Campo>
          <Campo rotulo="Valor (R$)"><input inputMode="numeric" value={f.valor} onChange={(e) => setF({ ...f, valor: mascaraValor(e.target.value) })} /></Campo>
          <Campo rotulo="O que foi feito" className="span2"><input value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Campo>
          <Campo rotulo="E-mail (opcional)"><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Campo>
        </div>
        {empresa && <label className="check"><input type="checkbox" checked={f.retem} onChange={(e) => setF({ ...f, retem: e.target.checked })} /> Empresa/convênio que <b>retém impostos</b></label>}
        <Campo rotulo="Por que está substituindo">
          <select value={f.codigo} onChange={(e) => setF({ ...f, codigo: e.target.value })}>
            <option value="99">Correção de dados (valor, descrição, etc.)</option>
            <option value="05">O convênio/paciente recusou a nota</option>
          </select>
        </Campo>
        <Campo rotulo="Explique em poucas palavras (vai na nota; pelo menos 15 letras)"><input value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} placeholder="ex.: valor da consulta estava errado" /></Campo>
        <p className="pequeno muted">{f.motivo.trim().length < 15 ? `Faltam ${15 - f.motivo.trim().length} letras.` : "✔ Motivo ok."} Prazo: a prefeitura de Nova Iguaçu aceita
          substituir/cancelar por pouco tempo depois da emissão — quanto antes, melhor.</p>
      </>}
    </Modal>
  );
}
