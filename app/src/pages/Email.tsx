// E-mail da clínica dentro do sistema (migração 0190). Cada endereço @cmdolhos.com.br é uma caixa;
// cada pessoa vê só as caixas dela (a administração vê todas). Lê, responde, encaminha e envia com anexos.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { supabase, msgErro } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { BotaoLigar } from "../components/Telefone";
import { useTelefone, fmtNumeroTel } from "../lib/telefone";
import { Aviso, Carregando, Campo, Modal, Etiqueta } from "../components/ui";
import EditorRico, { textoParaHtml } from "../components/EditorRico";
import {
  email, enviarEmail, abrirAnexo, lerAnexo, tipoPrevia, nomeContato, emailsDe, anexoComoDataUrl, imagensEmbutidas,
  type CaixaEmail, type ConversaEmail, type MensagemEmail, type Contagem, type SpamEmail,
} from "../lib/email";

type Filtro = "entrada" | "enviados" | "rascunhos" | "sem_resposta" | "arquivadas" | "spam" | "lixeira";
interface Pessoa { id: string; nome: string }
interface Situacao { credenciais: boolean; conectado: boolean; conta: string | null; ultima_sinc: string | null; ultimo_erro: string | null }

const fmtQuando = (s: string | null) => {
  if (!s) return "";
  const d = new Date(s), hoje = new Date();
  return d.toDateString() === hoje.toDateString()
    ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: d.getFullYear() === hoje.getFullYear() ? undefined : "2-digit" });
};
const fmtCompleto = (s: string) => new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const semResposta = (c: ConversaEmail) => !!c.ultima_recebida_em && (!c.ultima_enviada_em || c.ultima_enviada_em < c.ultima_recebida_em);
const primeiroNome = (n: string) => n.split(/\s+/)[0];

export default function Email() {
  const { eu, pode } = useAuth();
  const [caixas, setCaixas] = useState<CaixaEmail[] | null>(null);
  const [contagem, setContagem] = useState<Record<string, Contagem>>({});
  const [situacao, setSituacao] = useState<Situacao | null>(null);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [caixaId, setCaixaId] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("entrada");
  const [busca, setBusca] = useState("");
  const [conversas, setConversas] = useState<ConversaEmail[] | null>(null);
  const [aberta, setAberta] = useState<ConversaEmail | null>(null);
  // "📤 Passar" direto na lista (pedido do Dr. Gelson, 30/11), sem precisar abrir o e-mail
  const [destinosLista, setDestinosLista] = useState<{ id: string; nome: string }[]>([]);
  const [passarDe, setPassarDe] = useState<ConversaEmail | null>(null);
  useEffect(() => { supabase.rpc("email_caixas_destino").then(({ data }) => setDestinosLista((data ?? []) as { id: string; nome: string }[])); }, []);
  const [erroPassar, setErroPassar] = useState("");
  const [escrever, setEscrever] = useState<Rascunho | null>(null);
  const [versaoRasc, setVersaoRasc] = useState(0); // recarrega a aba Rascunhos quando um e-mail é fechado
  const [erro, setErro] = useState("");
  const [buscando, setBuscando] = useState(false);

  async function lerCaixas() {
    const [{ data: cx, error }, { data: ct }, { data: st }] = await Promise.all([
      supabase.from("email_caixas").select("*").eq("ativo", true).order("ordem").order("nome"),
      supabase.rpc("email_contagem"),
      supabase.rpc("email_situacao"),
    ]);
    if (error) return setErro(msgErro(error));
    setCaixas((cx ?? []) as CaixaEmail[]);
    setContagem(Object.fromEntries(((ct ?? []) as Contagem[]).map((c) => [c.caixa_id, c])));
    setSituacao(st as Situacao);
    if (!caixaId && cx?.length) setCaixaId(cx[0].id);
  }
  useEffect(() => {
    lerCaixas();
    supabase.from("profissionais").select("id, nome").then(({ data }) => setPessoas((data ?? []) as Pessoa[]));
    const t = setInterval(lerCaixas, 60_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function lerConversas() {
    if (!caixaId || filtro === "spam" || filtro === "rascunhos") return;
    // Entrada: só conversas que receberam e-mail. Enviados: tudo que a clínica mandou (ordenado pelo último envio).
    let q = supabase.from("email_conversas").select("*").eq("caixa_id", caixaId).limit(300);
    // Lixeira (04/12): excluídos ficam 30 dias e podem ser restaurados; nas outras listas não aparecem
    q = filtro === "lixeira" ? q.not("excluida_em", "is", null) : q.is("excluida_em", null);
    if (filtro === "lixeira") q = q.order("excluida_em", { ascending: false });
    else if (filtro === "enviados") q = q.not("ultima_enviada_em", "is", null).order("ultima_enviada_em", { ascending: false });
    else {
      q = q.eq("arquivada", filtro === "arquivadas").order("ultima_mensagem_em", { ascending: false, nullsFirst: false });
      if (filtro !== "arquivadas") q = q.not("ultima_recebida_em", "is", null);
    }
    const b = busca.trim().replace(/[%,()]/g, " ");
    if (b) q = q.or(`assunto.ilike.%${b}%,contato.ilike.%${b}%,previa.ilike.%${b}%`);
    const { data, error } = await q;
    if (error) return setErro(msgErro(error));
    let lista = (data ?? []) as ConversaEmail[];
    if (filtro === "sem_resposta") lista = lista.filter(semResposta);
    setConversas(lista);
  }
  useEffect(() => {
    setConversas(null);
    lerConversas();
    const t = setInterval(lerConversas, 30_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caixaId, filtro, busca]);

  async function buscarAgora() {
    setBuscando(true); setErro("");
    try { await email("sincronizar"); await Promise.all([lerCaixas(), lerConversas()]); }
    catch (e) { setErro((e as Error).message); }
    setBuscando(false);
  }

  const nomePessoa = (id: string | null) => pessoas.find((p) => p.id === id)?.nome ?? "";
  const caixa = caixas?.find((c) => c.id === caixaId) ?? null;

  if (!caixas) return erro ? <Aviso>{erro}</Aviso> : <Carregando />;
  if (!caixas.length) {
    return <div className="painel vazio">Você ainda não tem nenhuma caixa de e-mail. Peça à administração para liberar.</div>;
  }

  return (
    <div>
      <div className="cabecalho">
        <div>
          <h1>E-mail</h1>
          <p className="sub" style={{ margin: 0 }}>E-mails da clínica (@cmdolhos.com.br), sem precisar abrir o Gmail.</p>
        </div>
        <div className="linha">
          <button onClick={buscarAgora} disabled={buscando || !situacao?.conectado}>{buscando ? "Buscando…" : "↻ Buscar novos"}</button>
          <button className="primario" disabled={!situacao?.conectado}
            onClick={() => setEscrever({ modo: "novo", caixa_id: caixaId ?? caixas[0].id, para: "", cc: "", assunto: "", texto: "" })}>
            ✉️ Novo e-mail
          </button>
        </div>
      </div>
      <Aviso>{erro}</Aviso>
      {situacao && !situacao.conectado && (
        <Aviso tipo="alerta">
          O e-mail ainda não foi ligado ao Google.{" "}
          {pode("admin") ? <Link to="/cadastros/email">Ligar agora em Cadastros → E-mail</Link> : "A administração precisa ligar em Cadastros → E-mail."}
        </Aviso>
      )}
      {situacao?.conectado && situacao.ultimo_erro && pode("admin") && (
        <Aviso tipo="alerta">Última busca deu erro: {situacao.ultimo_erro}</Aviso>
      )}

      {/* Lista: caixas + e-mails. Ao abrir um e-mail, ele ocupa a tela toda (pedido da dona, 29/11), com "← Voltar". */}
      <div className="email-grade" style={{ display: "grid", gridTemplateColumns: aberta ? "minmax(0, 1fr)" : "minmax(170px, 240px) minmax(0, 1fr)", gap: 12, alignItems: "start" }}>
        {/* Caixas */}
        {!aberta && <div className="painel" style={{ padding: 8, minWidth: 0 }}>
          {caixas.map((c) => {
            const ct = contagem[c.id];
            return (
              <button key={c.id} className={c.id === caixaId ? "primario" : "sutil"}
                style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 4, textAlign: "left", whiteSpace: "normal", height: "auto", minHeight: 36, lineHeight: 1.25 }}
                onClick={() => { setCaixaId(c.id); setAberta(null); }} title={c.endereco}>
                <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{c.tipo === "medico" ? "🩺 " : c.tipo === "geral" ? "📁 " : c.tipo === "triagem" ? "🧺 " : "📥 "}{c.nome}</span>
                {!!ct?.nao_lidas && <b>{ct.nao_lidas}</b>}
              </button>
            );
          })}
        </div>}

        {/* Lista de conversas */}
        {!aberta && <div className="painel" style={{ padding: 8, minWidth: 0 }}>
          {caixa && <div className="muted pequeno" style={{ marginBottom: 6 }}>{caixa.endereco}{caixa.descricao ? ` · ${caixa.descricao}` : ""}</div>}
          <div className="linha" style={{ gap: 4, flexWrap: "wrap", marginBottom: 6 }}>
            {(["entrada", "enviados", "rascunhos", "sem_resposta", "arquivadas", "spam", "lixeira"] as Filtro[]).map((f) => (
              <button key={f} className={"mini " + (filtro === f ? "primario" : "")} onClick={() => setFiltro(f)}>
                {f === "entrada" ? "Entrada" : f === "enviados" ? "📤 Enviados" : f === "rascunhos" ? "📝 Rascunhos" : f === "sem_resposta" ? `Sem resposta${contagem[caixaId ?? ""]?.sem_resposta ? ` (${contagem[caixaId ?? ""].sem_resposta} há +2 dias)` : ""}` : f === "arquivadas" ? "Arquivados" : f === "spam" ? "🚫 Spam" : "🗑️ Lixeira"}
              </button>
            ))}
          </div>
          <Aviso>{erroPassar}</Aviso>
          {passarDe && <PassarSetor destinos={destinosLista.filter((d) => d.id !== passarDe.caixa_id)} remetente={nomeContato(passarDe.contato)}
            sugerirRegra={!!passarDe.origem} aoFechar={() => setPassarDe(null)}
            aoPassar={async (destino, aprender, nota) => {
              const { error } = await supabase.rpc("email_mover", { p_conversa: passarDe.id, p_caixa: destino, p_aprender: aprender, p_nota: nota || null });
              if (error) { setErroPassar(msgErro(error)); return; }
              setPassarDe(null); lerConversas(); lerCaixas();
            }} />}
          {filtro === "rascunhos" ? <ListaRascunhos caixaId={caixaId} aoAbrir={setEscrever} versao={versaoRasc} /> :
           filtro === "spam" ? <ListaSpam aoMudar={() => { lerCaixas(); }} /> : <>
          {filtro === "lixeira" && <p className="muted pequeno" style={{ margin: "0 0 6px" }}>E-mails excluídos ficam aqui por 30 dias e depois são apagados de vez. Para recuperar, abra e clique em "Restaurar".</p>}
          <input placeholder="Procurar por assunto ou pessoa…" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ width: "100%", marginBottom: 6 }} />
          {!conversas ? <Carregando /> : conversas.length === 0 ? <p className="muted">Nenhum e-mail aqui.</p> : (
            <div style={{ maxHeight: "70vh", overflowY: "auto" }}>
              {conversas.map((c) => (
                <div key={c.id} onClick={() => setAberta(c)}
                  style={{ padding: "8px 6px", borderBottom: "1px solid var(--borda, #ddd)", cursor: "pointer" }}>
                  <div className="linha entre">
                    <span style={{ fontWeight: c.nao_lida ? 700 : 400, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {c.nao_lida && "● "}{nomeContato(c.contato)}
                    </span>
                    <span className="muted pequeno" style={{ whiteSpace: "nowrap" }}>{fmtQuando(c.ultima_mensagem_em)}</span>
                  </div>
                  <div style={{ fontWeight: c.nao_lida ? 600 : 400, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {c.tem_anexo && "📎 "}{c.assunto || "(sem assunto)"}{c.qtd_mensagens > 1 && <span className="muted"> ({c.qtd_mensagens})</span>}
                  </div>
                  <div className="muted pequeno" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.previa}</div>
                  <div className="linha" style={{ gap: 4, marginTop: 2, alignItems: "center" }}>
                    {filtro !== "lixeira" && (
                      <button className="mini" style={{ order: 100 }} title="Excluir (vai para a Lixeira por 30 dias)"
                        onClick={async (e) => {
                          e.stopPropagation();
                          const { error } = await supabase.rpc("email_excluir", { p_conversa: c.id, p_excluir: true });
                          if (error) { setErro(msgErro(error)); return; }
                          lerConversas(); lerCaixas();
                        }}>🗑️</button>
                    )}
                    {destinosLista.length > 0 && (
                      <button className="mini" style={{ marginLeft: "auto", order: 99 }} title="Não é com você? Passe para o setor certo"
                        onClick={(e) => { e.stopPropagation(); setErroPassar(""); setPassarDe(c); }}>📤 Passar</button>
                    )}
                    {c.responsavel_id && <Etiqueta cor="azul">👤 {primeiroNome(nomePessoa(c.responsavel_id))}</Etiqueta>}
                    {semResposta(c) && c.ultima_recebida_em! < new Date(Date.now() - 2 * 864e5).toISOString() && <Etiqueta cor="amarelo">sem resposta</Etiqueta>}
                    {c.alerta === "alto" && <Etiqueta cor="vermelho">🚩 possível golpe</Etiqueta>}
                    {c.alerta === "atencao" && <Etiqueta cor="amarelo">⚠️ cuidado</Etiqueta>}
                  </div>
                </div>
              ))}
            </div>
          )}
          </>}
        </div>}

        {/* Conversa aberta (tela inteira) */}
        {aberta && <div className="painel" style={{ padding: "14px 20px" }}>
          <button className="mini" style={{ marginBottom: 10 }} onClick={() => setAberta(null)}>← Voltar para {caixa?.nome ?? "a lista"}</button>
          {(
            <Conversa key={aberta.id} conversa={aberta} caixa={caixa} caixas={caixas} pessoas={pessoas} euId={eu?.id ?? null}
              conectado={!!situacao?.conectado}
              aoMudar={() => { lerConversas(); lerCaixas(); }}
              aoFechar={() => setAberta(null)}
              aoEscrever={setEscrever} />
          )}
        </div>}
      </div>

      {escrever && (
        <Escrever r={escrever} caixas={caixas}
          aoFechar={(conversaId) => {
            setEscrever(null); setVersaoRasc((x) => x + 1);
            if (conversaId) { lerConversas(); lerCaixas(); }
          }} />
      )}
    </div>
  );
}

// ---------- Uma conversa ----------
function Conversa(props: {
  conversa: ConversaEmail; caixa: CaixaEmail | null; caixas: CaixaEmail[]; pessoas: Pessoa[]; euId: string | null; conectado: boolean;
  aoMudar: () => void; aoEscrever: (r: Rascunho) => void; aoFechar?: () => void;
}) {
  const { conversa: c, caixa, pessoas, euId } = props;
  // "Mover para…" (0246): todas as caixas de setor, mesmo as que a pessoa não vê; vira regra para os e-mails antigos
  const [destinos, setDestinos] = useState<{ id: string; nome: string }[]>([]);
  useEffect(() => {
    supabase.rpc("email_caixas_destino").then(({ data }) => setDestinos((data ?? []) as { id: string; nome: string }[]));
  }, []);
  // "📤 Passar para outro setor" (0254): escolhe o setor, recado opcional e, se quiser, vale para os próximos do remetente
  const [passar, setPassar] = useState(false);
  async function mover(destino: string, aprender: boolean, nota: string) {
    setErro("");
    const { error } = await supabase.rpc("email_mover", { p_conversa: c.id, p_caixa: destino, p_aprender: aprender, p_nota: nota || null });
    if (error) return setErro(msgErro(error));
    setPassar(false);
    props.aoMudar();
    props.aoFechar?.();
  }
  const [msgs, setMsgs] = useState<MensagemEmail[] | null>(null);
  const [leituras, setLeituras] = useState<{ profissional_id: string; lida_em: string }[]>([]);
  const [erro, setErro] = useState("");

  async function ler() {
    const [{ data, error }, { data: l }] = await Promise.all([
      supabase.from("email_mensagens").select("id, conversa_id, direcao, de, para, cc, assunto, texto, html, anexos, quando, enviado_por, alerta")
        .eq("conversa_id", c.id).order("quando"),
      supabase.from("email_leituras").select("profissional_id, lida_em").eq("conversa_id", c.id).order("lida_em", { ascending: false }),
    ]);
    if (error) return setErro(msgErro(error));
    setMsgs((data ?? []) as MensagemEmail[]);
    setLeituras((l ?? []) as { profissional_id: string; lida_em: string }[]);
  }
  useEffect(() => {
    ler();
    supabase.rpc("email_marcar_lida", { p_conversa: c.id, p_lida: true }).then(() => props.aoMudar());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.id]);

  const nome = (id: string | null) => pessoas.find((p) => p.id === id)?.nome ?? "";
  // endereços da própria clínica (caixas + e-mails antigos que só encaminham) não entram na resposta
  const nossos = new Set([...props.caixas.map((x) => x.endereco),
    "consumedclinicadeolhos@hotmail.com", "consumedclinicadeolhos@gmail.com", "clinica@cmdolhos.com.br"]);
  const daClinica = (e: string) => nossos.has(e) || /^clinica\+.*@cmdolhos\.com\.br$/i.test(e);

  async function acao(fn: string, args: Record<string, unknown>) {
    setErro("");
    const { error } = await supabase.rpc(fn, args);
    if (error) return setErro(msgErro(error));
    props.aoMudar();
  }

  function responder(m: MensagemEmail, todos: boolean) {
    const para = m.direcao === "recebida" ? emailsDe(m.de) : emailsDe(m.para);
    const cc = todos ? [...emailsDe(m.para), ...emailsDe(m.cc)].filter((e) => !daClinica(e) && !para.includes(e)) : [];
    const assunto = /^(re|res):/i.test(m.assunto ?? "") ? m.assunto! : `Re: ${m.assunto ?? ""}`;
    props.aoEscrever({
      modo: "responder", caixa_id: caixa?.id ?? c.caixa_id, conversa_id: c.id, responde_a: m.id,
      para: para.join(", "), cc: [...new Set(cc)].join(", "), assunto,
      texto: `\n\n\nEm ${fmtCompleto(m.quando)}, ${m.de ?? ""} escreveu:\n` + (m.texto ?? "").split("\n").map((l) => "> " + l).join("\n"),
    });
  }
  function encaminhar(m: MensagemEmail) {
    const assunto = /^(enc|fwd?):/i.test(m.assunto ?? "") ? m.assunto! : `Enc: ${m.assunto ?? ""}`;
    props.aoEscrever({
      modo: "encaminhar", caixa_id: caixa?.id ?? c.caixa_id, responde_a: m.id, para: "", cc: "", assunto,
      encaminhar_anexos: m.anexos.length > 0, anexos_originais: m.anexos.map((a) => a.nome),
      texto: `\n\n\n---------- Mensagem encaminhada ----------\nDe: ${m.de ?? ""}\nData: ${fmtCompleto(m.quando)}\nAssunto: ${m.assunto ?? ""}\nPara: ${m.para ?? ""}\n\n${m.texto ?? ""}`,
    });
  }

  const ultima = msgs?.[msgs.length - 1];
  // botões de responder também no topo (02/12: e-mail comprido escondia os de baixo)
  const alvo = [...(msgs ?? [])].reverse().find((m) => m.direcao === "recebida") ?? ultima;
  return (
    <div>
      {passar && <PassarSetor destinos={destinos.filter((d) => d.id !== c.caixa_id)} remetente={nomeContato(c.contato)}
        sugerirRegra={!!c.origem} aoFechar={() => setPassar(false)} aoPassar={mover} />}
      <div className="linha entre" style={{ flexWrap: "wrap", gap: 6 }}>
        <h2 style={{ margin: 0 }}>{c.assunto || "(sem assunto)"}</h2>
        <div className="linha" style={{ gap: 4, flexWrap: "wrap" }}>
          {c.responsavel_id === euId
            ? <button className="mini" onClick={() => acao("email_responsavel", { p_conversa: c.id, p_profissional: null })}>Deixar de cuidar</button>
            : <button className="mini" onClick={() => acao("email_responsavel", { p_conversa: c.id, p_profissional: euId })}>🙋 Eu cuido deste</button>}
          {props.conectado && alvo && <>
            <button className="mini primario" onClick={() => responder(alvo, false)}>↩️ Responder</button>
            <button className="mini" onClick={() => responder(alvo, true)}>↩️ Responder a todos</button>
            <button className="mini" onClick={() => encaminhar(alvo)}>➡️ Encaminhar</button>
          </>}
          <button className="mini" onClick={() => acao("email_marcar_lida", { p_conversa: c.id, p_lida: false })}>Marcar não lido</button>
          <button className="mini" onClick={() => acao("email_arquivar", { p_conversa: c.id, p_arquivar: !c.arquivada })}>
            {c.arquivada ? "Voltar para a entrada" : "🗄️ Arquivar"}
          </button>
          {c.excluida_em
            ? <button className="mini primario" onClick={async () => { await acao("email_excluir", { p_conversa: c.id, p_excluir: false }); props.aoFechar?.(); }}>♻️ Restaurar</button>
            : <button className="mini" title="Vai para a Lixeira por 30 dias; dá para recuperar" onClick={async () => {
                setErro("");
                const { error } = await supabase.rpc("email_excluir", { p_conversa: c.id, p_excluir: true });
                if (error) return setErro(msgErro(error));
                props.aoMudar(); props.aoFechar?.();
              }}>🗑️ Excluir</button>}
          {props.conectado && <button className="mini" onClick={async () => {
            if (!confirm("Mandar este e-mail para o spam? Ele sai da caixa e o Google aprende a barrar e-mails parecidos.")) return;
            setErro("");
            try { await email("marcar_spam", { conversa_id: c.id }); props.aoMudar(); } catch (e) { setErro((e as Error).message); }
          }}>🚫 É spam</button>}
          {destinos.length > 0 && (
            <button className="mini" onClick={() => setPassar(true)} title="Não é com você? Passe para o setor certo">📤 Passar para outro setor</button>
          )}
        </div>
      </div>
      {c.origem && (
        <div className="muted pequeno" style={{ marginTop: 4 }}>
          📨 {c.origem === "principal" ? "Chegou no e-mail principal (consumedolhos@)" : `Veio do e-mail antigo (${c.origem === "hotmail" ? "Hotmail" : "Gmail"})`}
          {c.triagem === "claude" ? " · separado pelo Claude" : c.triagem === "regra" ? " · separado pela regra aprendida" : c.triagem === "manual" ? " · movido por alguém da equipe" : " · aguardando separação"}
          {c.triagem_motivo ? ` — ${c.triagem_motivo}` : ""}
        </div>
      )}
      <div className="muted pequeno" style={{ margin: "4px 0 10px" }}>
        {c.responsavel_id && <>Quem está cuidando: <b>{nome(c.responsavel_id)}</b> · </>}
        Lido por: {leituras.length ? leituras.map((l) => `${primeiroNome(nome(l.profissional_id))} (${fmtQuando(l.lida_em)})`).join(", ") : "ninguém ainda"}
      </div>
      <Aviso>{erro}</Aviso>
      {!msgs ? <Carregando /> : msgs.map((m) => (
        <Mensagem key={m.id} m={m} enviadoPor={nome(m.enviado_por)} aberta={m.id === ultima?.id}
          conectado={props.conectado} aoResponder={responder} aoEncaminhar={encaminhar} />
      ))}
    </div>
  );
}

/** Lê os dados do e-mail "Nova mensagem pelo site" (formulário do site → contato@). */
function dadosDoSite(texto: string | null | undefined) {
  if (!texto || !/mensagem pelo site/i.test(texto)) return null;
  const campo = (rotulo: string) => texto.match(new RegExp(`^\\s*${rotulo}:\\s*(.+)$`, "im"))?.[1].trim() ?? "";
  const tel = campo("Telefone(?:/WhatsApp)?").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  return { nome: campo("Nome"), telefone: tel.length >= 10 ? tel : "", prefere: campo("Prefere resposta por") };
}

/** Botões de resposta de um e-mail do site, na ordem da preferência do paciente (WhatsApp, ligação ou e-mail). */
function RespostaDoSite({ site }: { site: NonNullable<ReturnType<typeof dadosDoSite>> }) {
  const [copiado, setCopiado] = useState(false);
  const tel = useTelefone();
  const ramal = !!tel && (tel.estado === "pronto" || tel.estado === "pausa");
  const quer = /whats/i.test(site.prefere) ? "whats" : /liga|telefon/i.test(site.prefere) ? "ligacao" : /e-?mail/i.test(site.prefere) ? "email" : "";
  const fone = site.telefone ? fmtNumeroTel(site.telefone) : "";
  const whats = site.telefone && (
    <Link key="w" className={"botao mini-l" + (quer === "whats" ? " primario" : "")}
      to={`/central?whats=55${site.telefone}&nome=${encodeURIComponent(site.nome)}`}>💬 Responder pelo WhatsApp</Link>
  );
  const ligar = site.telefone && (
    <span key="l" className="linha" style={{ gap: 6, alignItems: "center" }}>
      {ramal
        ? <BotaoLigar numero={site.telefone} rotulo={`📞 Ligar para ${fone}`} className={"mini" + (quer === "ligacao" ? " primario" : "")} />
        : <span className={quer === "ligacao" ? "" : "pequeno"} style={quer === "ligacao" ? { fontSize: "1.1rem" } : undefined}>📞 Ligar para <b>{fone}</b></span>}
      <button className="mini" onClick={() => { void navigator.clipboard?.writeText(fone).then(() => setCopiado(true)); }}>{copiado ? "✅ Copiado" : "Copiar número"}</button>
    </span>
  );
  const ordem = quer === "ligacao" ? [ligar, whats] : [whats, ligar];
  return (
    <div className="linha" style={{ gap: 8, marginTop: 10, flexWrap: "wrap", alignItems: "center" }}>
      {site.prefere && <span className="pequeno">Prefere resposta por: <b>{site.prefere}</b>{quer === "email" ? " (use ↩️ Responder por e-mail abaixo)" : ""} ·</span>}
      {ordem}
    </div>
  );
}

function Mensagem(props: {
  m: MensagemEmail; enviadoPor: string; aberta: boolean; conectado: boolean;
  aoResponder: (m: MensagemEmail, todos: boolean) => void; aoEncaminhar: (m: MensagemEmail) => void;
}) {
  // Mensagem do formulário do site: nome, celular e como o paciente prefere a resposta (botão de WhatsApp/ligar)
  const site = useMemo(() => dadosDoSite(props.m.texto), [props.m.texto]);
  const { m } = props;
  const [aberta, setAberta] = useState(props.aberta);
  const [comImagens, setComImagens] = useState(false);
  const [verTexto, setVerTexto] = useState(!m.html);
  // Pré-visualização de PDF/foto sem baixar, como no Gmail (04/12)
  const [previa, setPrevia] = useState<{ indice: number; nome: string; url: string | null; tipo: string } | null>(null);
  async function abrirAnexoOuPrevia(i: number, nome: string, tipo: string) {
    const t = tipoPrevia(nome, tipo);
    if (!t) return abrirAnexo(m.id, i, nome).catch((e) => setErro((e as Error).message));
    setPrevia({ indice: i, nome, url: null, tipo: t });
    try {
      const url = URL.createObjectURL(await lerAnexo(m.id, i, nome));
      setPrevia((p) => p && p.indice === i ? { ...p, url } : (URL.revokeObjectURL(url), p));
    } catch (e) { setPrevia(null); setErro((e as Error).message); }
  }
  // Imagens "grudadas" no e-mail (logos, ícones: cid:...): troca pelo arquivo de verdade e esconde da lista de anexos
  const embutidas = useMemo(() => imagensEmbutidas(m.html, m.anexos), [m.html, m.anexos]);
  const [htmlFinal, setHtmlFinal] = useState<string | null>(null);
  useEffect(() => {
    if (!aberta || !m.html || !embutidas.size || htmlFinal) return;
    let vivo = true;
    (async () => {
      let h = m.html!;
      for (const [cid, i] of embutidas) {
        try {
          const url = await anexoComoDataUrl(m.id, i);
          h = h.split(`cid:${cid}`).join(url);
        } catch { /* fica sem essa imagem */ }
      }
      if (vivo) setHtmlFinal(h);
    })();
    return () => { vivo = false; };
  }, [aberta, m.id, m.html, embutidas, htmlFinal]);
  const [erro, setErro] = useState("");
  return (
    <div style={{ border: "1px solid var(--borda, #ddd)", borderRadius: 8, padding: 10, marginBottom: 10,
      background: m.direcao === "enviada" ? "var(--fundo-suave, rgba(0,150,80,.05))" : undefined }}>
      <div className="linha entre" style={{ cursor: "pointer" }} onClick={() => setAberta(!aberta)}>
        <div>
          <b>{nomeContato(m.de)}</b>{" "}
          {m.direcao === "enviada" && <Etiqueta cor="verde">enviado{props.enviadoPor ? ` por ${primeiroNome(props.enviadoPor)}` : ""}</Etiqueta>}
          <div className="muted pequeno">de {m.de} · para {m.para}{m.cc ? ` · cc ${m.cc}` : ""}</div>
        </div>
        <span className="muted pequeno" style={{ whiteSpace: "nowrap" }}>{fmtCompleto(m.quando)}</span>
      </div>
      {aberta && (
        <>
          <Aviso>{erro}</Aviso>
          {m.alerta?.length > 0 && (
            <Aviso tipo={m.alerta.some((a) => a.nivel === "alto") ? "erro" : "alerta"}>
              <b>{m.alerta.some((a) => a.nivel === "alto") ? "🚩 Cuidado: este e-mail pode ser golpe." : "⚠️ Atenção com este e-mail."}</b>
              <ul style={{ margin: "4px 0 4px 18px", padding: 0 }}>{m.alerta.map((a, i) => <li key={i}>{a.motivo}</li>)}</ul>
              <span className="pequeno">Pedido de pagamento, boleto ou troca de conta: <b>confirme por telefone</b>, no número que vocês já têm (nunca no que veio no e-mail).</span>
            </Aviso>
          )}
          {m.html && !verTexto ? (
            <>
              <div className="linha" style={{ gap: 6, margin: "6px 0" }}>
                {!comImagens && <button className="mini" onClick={() => setComImagens(true)}>Mostrar imagens</button>}
                <button className="mini" onClick={() => setVerTexto(true)}>Ver só o texto</button>
              </div>
              <CorpoHtml html={htmlFinal ?? m.html} imagens={comImagens} />
            </>
          ) : (
            <>
              {m.html && <button className="mini" style={{ margin: "6px 0" }} onClick={() => setVerTexto(false)}>Ver formatado</button>}
              <div style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", marginTop: 8, fontSize: 16, lineHeight: 1.55, maxWidth: 900 }}>{m.texto}</div>
            </>
          )}
          {m.anexos.length > embutidas.size && (
            <div className="linha" style={{ gap: 6, flexWrap: "wrap", marginTop: 8 }}>
              {m.anexos.map((a, i) => [...embutidas.values()].includes(i) ? null : (
                <button key={i} className="mini" title={tipoPrevia(a.nome, a.tipo) ? "Ver sem baixar" : "Baixar"}
                  onClick={() => abrirAnexoOuPrevia(i, a.nome, a.tipo)}>
                  {tipoPrevia(a.nome, a.tipo) ? "👁️" : "📎"} {a.nome} <span className="muted">({Math.max(1, Math.round(a.tamanho / 1024))} KB)</span>
                </button>
              ))}
            </div>
          )}
          {previa && <PreviaAnexo {...previa} aoFechar={() => { if (previa.url) URL.revokeObjectURL(previa.url); setPrevia(null); }} />}
          {site && <RespostaDoSite site={site} />}
          {props.conectado && (
            <div className="linha" style={{ gap: 6, marginTop: 10 }}>
              <button className={"mini" + (site && /e-?mail/i.test(site.prefere) ? " primario" : "")} onClick={() => props.aoResponder(m, false)}>↩️ Responder{site && /e-?mail/i.test(site.prefere) ? " por e-mail" : ""}</button>
              <button className="mini" onClick={() => props.aoResponder(m, true)}>↩️ Responder a todos</button>
              <button className="mini" onClick={() => props.aoEncaminhar(m)}>➡️ Encaminhar</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Mostra o e-mail formatado numa moldura isolada: sem scripts e, até pedir, sem imagens de fora (proteção contra rastreio e golpes). */
function CorpoHtml({ html, imagens }: { html: string; imagens: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [altura, setAltura] = useState(300);
  const doc = useMemo(() => {
    const csp = `default-src 'none'; style-src 'unsafe-inline'; img-src data: ${imagens ? "https: http:" : ""}; font-src data:`;
    return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}">
<base target="_blank"><style>body{font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;margin:0;word-break:break-word}img{max-width:100%;height:auto}</style></head><body>${html}</body></html>`;
  }, [html, imagens]);
  return (
    <iframe ref={ref} title="Conteúdo do e-mail" sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin" srcDoc={doc}
      style={{ width: "100%", height: altura, border: "1px solid var(--borda, #eee)", borderRadius: 6, background: "#fff" }}
      onLoad={() => { const h = ref.current?.contentDocument?.body?.scrollHeight; if (h) setAltura(Math.min(Math.max(h + 24, 120), 2000)); }} />
  );
}

// ---------- "📤 Passar para outro setor" (0254) ----------
function PassarSetor({ destinos, remetente, sugerirRegra, aoFechar, aoPassar }: {
  destinos: { id: string; nome: string }[]; remetente: string; sugerirRegra: boolean;
  aoFechar: () => void; aoPassar: (destino: string, aprender: boolean, nota: string) => Promise<void>;
}) {
  const [destino, setDestino] = useState("");
  const [nota, setNota] = useState("");
  const [aprender, setAprender] = useState(sugerirRegra);
  const [indo, setIndo] = useState(false);
  return (
    <Modal titulo="📤 Passar para outro setor" aoFechar={() => !indo && aoFechar()}
      rodape={<>
        <button onClick={aoFechar} disabled={indo}>Cancelar</button>
        <button className="primario" disabled={!destino || indo}
          onClick={async () => { setIndo(true); await aoPassar(destino, aprender, nota.trim()); setIndo(false); }}>
          {indo ? "Passando…" : "Passar"}
        </button>
      </>}>
      <p className="muted pequeno" style={{ marginTop: 0 }}>
        O e-mail sai desta caixa e aparece como novo na caixa escolhida. Quem responder, responde pelo endereço daquele setor.
      </p>
      <Campo rotulo="Para qual setor?">
        <select value={destino} onChange={(e) => setDestino(e.target.value)}>
          <option value="">Escolha…</option>
          {destinos.map((d) => <option key={d.id} value={d.id}>{d.nome}</option>)}
        </select>
      </Campo>
      <Campo rotulo="Recado para o setor (opcional)">
        <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={200} placeholder="Ex.: é sobre o plano dos funcionários" />
      </Campo>
      <label className="linha" style={{ gap: 6, marginTop: 8 }}>
        <input type="checkbox" checked={aprender} onChange={(e) => setAprender(e.target.checked)} />
        <span>Os próximos e-mails de <b>{remetente}</b> também vão direto para esse setor</span>
      </label>
    </Modal>
  );
}

// ---------- Aba "📝 Rascunhos" (0256): só os rascunhos de quem está usando, desta caixa ----------
function ListaRascunhos({ caixaId, aoAbrir, versao }: { caixaId: string | null; aoAbrir: (r: Rascunho) => void; versao: number }) {
  type Linha = { id: string; caixa_id: string; modo: Rascunho["modo"]; conversa_id: string | null; responde_a: string | null;
    para: string; cc: string; assunto: string; texto: string; html: string | null; encaminhar_anexos: boolean; anexos_originais: string[]; anexos: AnexoRascunho[] | null; atualizado_em: string };
  const [lista, setLista] = useState<Linha[] | null>(null);
  useEffect(() => {
    if (!caixaId) return;
    setLista(null);
    supabase.from("email_rascunhos").select("*").eq("caixa_id", caixaId).order("atualizado_em", { ascending: false })
      .then(({ data }) => setLista((data ?? []) as Linha[]));
  }, [caixaId, versao]);
  if (!lista) return <Carregando />;
  if (!lista.length) return <p className="muted">Nenhum rascunho. O que você escrever e não enviar fica guardado aqui sozinho.</p>;
  return (
    <div style={{ maxHeight: "70vh", overflowY: "auto" }}>
      {lista.map((x) => (
        <div key={x.id} style={{ padding: "8px 6px", borderBottom: "1px solid var(--borda, #ddd)", cursor: "pointer" }}
          onClick={() => aoAbrir({ rascunho_id: x.id, modo: x.modo, caixa_id: x.caixa_id, conversa_id: x.conversa_id ?? undefined,
            responde_a: x.responde_a ?? undefined, para: x.para, cc: x.cc, assunto: x.assunto, texto: x.texto, html: x.html ?? undefined,
            encaminhar_anexos: x.encaminhar_anexos, anexos_originais: x.anexos_originais, anexos: x.anexos ?? [] })}>
          <div className="linha entre">
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              <Etiqueta cor="amarelo">📝 rascunho</Etiqueta> {x.para ? nomeContato(x.para) : <span className="muted">(sem destinatário)</span>}
            </span>
            <span className="muted pequeno" style={{ whiteSpace: "nowrap" }}>{fmtQuando(x.atualizado_em)}</span>
          </div>
          <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.anexos?.length ? "📎 " : ""}{x.assunto || "(sem assunto)"}</div>
          <div className="muted pequeno" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.texto.slice(0, 160)}</div>
        </div>
      ))}
    </div>
  );
}

// ---------- Sugestão de endereços (0251, pedido do Dr. Gelson): quem já trocou e-mail com as caixas que a pessoa vê ----------
interface Contato { nome: string | null; email: string; vezes: number }
let contatosCache: Promise<Contato[]> | null = null;
function carregarContatos(): Promise<Contato[]> {
  if (!contatosCache) {
    contatosCache = Promise.resolve(supabase.rpc("email_contatos")).then(({ data }) => (data ?? []) as Contato[]).catch(() => []);
    setTimeout(() => { contatosCache = null; }, 5 * 60_000); // recarrega depois de 5 min
  }
  return contatosCache;
}
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function CampoEnderecos({ valor, aoMudar, placeholder }: { valor: string; aoMudar: (v: string) => void; placeholder?: string }) {
  const [contatos, setContatos] = useState<Contato[]>([]);
  const [aberto, setAberto] = useState(false);
  const [marcado, setMarcado] = useState(0);
  useEffect(() => { carregarContatos().then(setContatos); }, []);
  const partes = valor.split(",");
  const termo = semAcento(partes[partes.length - 1].trim());
  const jaTem = new Set(emailsDe(valor));
  const sugestoes = termo.length < 2 ? [] : contatos.filter((c) => !jaTem.has(c.email) &&
    (semAcento(c.email).includes(termo) || semAcento(c.nome ?? "").split(/\s+/).some((p) => p.startsWith(termo)) || semAcento(c.nome ?? "").startsWith(termo))).slice(0, 8);
  function escolher(c: Contato) {
    const antes = partes.slice(0, -1).map((x) => x.trim()).filter(Boolean);
    const novo = c.nome ? `${c.nome.replace(/[",<>]/g, "")} <${c.email}>` : c.email;
    aoMudar([...antes, novo].join(", ") + ", ");
    setAberto(false); setMarcado(0);
  }
  return (
    <div style={{ position: "relative" }}>
      <input value={valor} placeholder={placeholder} autoComplete="off"
        onChange={(e) => { aoMudar(e.target.value); setAberto(true); setMarcado(0); }}
        onFocus={() => setAberto(true)} onBlur={() => setTimeout(() => setAberto(false), 150)}
        onKeyDown={(e) => {
          if (!aberto || !sugestoes.length) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setMarcado((m) => Math.min(m + 1, sugestoes.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setMarcado((m) => Math.max(m - 1, 0)); }
          else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); escolher(sugestoes[marcado]); }
          else if (e.key === "Escape") setAberto(false);
        }} />
      {aberto && sugestoes.length > 0 && (
        <div style={{ position: "absolute", zIndex: 20, left: 0, right: 0, top: "100%", background: "var(--fundo, #fff)",
          border: "1px solid var(--borda, #ddd)", borderRadius: 6, boxShadow: "0 4px 12px rgba(0,0,0,.12)", maxHeight: 260, overflowY: "auto" }}>
          {sugestoes.map((c, i) => (
            <div key={c.email} onMouseDown={(e) => { e.preventDefault(); escolher(c); }} onMouseEnter={() => setMarcado(i)}
              style={{ padding: "8px 10px", cursor: "pointer", background: i === marcado ? "var(--destaque-suave, #eef4ff)" : undefined }}>
              <div style={{ fontWeight: 600 }}>{c.nome ?? c.email}</div>
              {c.nome && <div className="muted pequeno">{c.email}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- Escrever / responder / encaminhar ----------
interface Rascunho {
  rascunho_id?: string;
  modo: "novo" | "responder" | "encaminhar"; caixa_id: string; conversa_id?: string; responde_a?: string;
  para: string; cc: string; assunto: string; texto: string; encaminhar_anexos?: boolean; anexos_originais?: string[];
  /** Mensagem com formatação (negrito, cores…), feita no editor. `texto` é a mesma mensagem sem formatação. */
  html?: string;
  /** Anexos guardados com o rascunho (0402, pasta privada email-rascunhos) */
  anexos?: AnexoRascunho[];
}
interface AnexoRascunho { nome: string; tipo: string; tamanho: number; caminho: string }

function Escrever({ r, caixas, aoFechar }: { r: Rascunho; caixas: CaixaEmail[]; aoFechar: (conversaId?: string) => void }) {
  const [v, setV] = useState<Rascunho>(r);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [anexando, setAnexando] = useState(false);
  const caixa = caixas.find((c) => c.id === v.caixa_id);
  const anexos = v.anexos ?? [];
  const total = anexos.reduce((s, f) => s + f.tamanho, 0);

  // Rascunho automático (0256): salva 1,5 s depois de cada mudança e ao fechar, se algo foi escrito
  const rascId = useRef<string | undefined>(r.rascunho_id);
  const inicial = useRef(JSON.stringify(r));
  const ultimoSalvo = useRef(JSON.stringify(r));
  const profId = useRef<string | undefined>();
  // um salvamento por vez (o anexo pode pedir para criar o rascunho junto com o salvamento automático)
  const fila = useRef<Promise<void>>(Promise.resolve());
  function salvarRascunho(atual: Rascunho, forcar = false): Promise<void> {
    fila.current = fila.current.then(() => salvarAgora(atual, forcar)).catch(() => {});
    return fila.current;
  }
  async function salvarAgora(atual: Rascunho, forcar: boolean) {
    const json = JSON.stringify(atual);
    if (json === ultimoSalvo.current && (rascId.current || !forcar)) return;
    if (!forcar) {
      if (!rascId.current && json === inicial.current) return; // nada escrito ainda
      if (!rascId.current && !atual.para.trim() && !atual.assunto.trim() && !atual.texto.trim() && !atual.anexos?.length) return;
    }
    ultimoSalvo.current = json;
    const dados = {
      caixa_id: atual.caixa_id, modo: atual.modo, conversa_id: atual.conversa_id ?? null, responde_a: atual.responde_a ?? null,
      para: atual.para, cc: atual.cc, assunto: atual.assunto, texto: atual.texto, html: atual.html ?? null, encaminhar_anexos: !!atual.encaminhar_anexos,
      anexos_originais: atual.anexos_originais ?? [], anexos: atual.anexos ?? [], atualizado_em: new Date().toISOString(),
    };
    if (rascId.current) await supabase.from("email_rascunhos").update(dados).eq("id", rascId.current);
    else {
      const { data, error } = await supabase.from("email_rascunhos").insert(dados).select("id, profissional_id").single();
      if (error) throw error;
      rascId.current = data.id; profId.current = data.profissional_id;
    }
  }

  // Anexos (0402): o arquivo vai na hora para a pasta privada do rascunho, para não sumir ao fechar
  async function anexar(lista: File[]) {
    if (!lista.length) return;
    setErro(""); setAnexando(true);
    try {
      await salvarRascunho(v, true);
      if (!rascId.current) throw new Error("Não foi possível guardar o rascunho. Tente de novo.");
      if (!profId.current) {
        const { data } = await supabase.from("email_rascunhos").select("profissional_id").eq("id", rascId.current).single();
        profId.current = data?.profissional_id;
      }
      const novos: AnexoRascunho[] = [];
      for (const f of lista) {
        const nomeSeguro = f.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]+/g, "_").slice(-120);
        const caminho = `${profId.current}/${rascId.current}/${crypto.randomUUID()}-${nomeSeguro}`;
        const { error } = await supabase.storage.from("email-rascunhos").upload(caminho, f, { contentType: f.type || "application/octet-stream" });
        if (error) throw new Error(`Não deu para guardar “${f.name}”: ${error.message}`);
        novos.push({ nome: f.name, tipo: f.type || "application/octet-stream", tamanho: f.size, caminho });
      }
      setV((x) => ({ ...x, anexos: [...(x.anexos ?? []), ...novos] }));
    } catch (e) { setErro((e as Error).message); }
    setAnexando(false);
  }
  async function tirarAnexo(a: AnexoRascunho) {
    await supabase.storage.from("email-rascunhos").remove([a.caminho]);
    setV((x) => ({ ...x, anexos: (x.anexos ?? []).filter((y) => y.caminho !== a.caminho) }));
  }
  async function apagarArquivosGuardados() {
    const caminhos = (v.anexos ?? []).map((a) => a.caminho);
    if (caminhos.length) await supabase.storage.from("email-rascunhos").remove(caminhos);
  }
  useEffect(() => {
    if (enviando) return;
    const t = setTimeout(() => { salvarRascunho(v); }, 1500);
    return () => clearTimeout(t);
  }, [v, enviando]); // eslint-disable-line react-hooks/exhaustive-deps
  async function fechar() { if (!enviando) { await salvarRascunho(v); aoFechar(); } }
  async function descartar() {
    if (rascId.current && !confirm("Apagar este rascunho?")) return;
    await apagarArquivosGuardados();
    if (rascId.current) await supabase.from("email_rascunhos").delete().eq("id", rascId.current);
    ultimoSalvo.current = JSON.stringify(v); rascId.current = undefined;
    aoFechar();
  }

  async function enviar() {
    setErro("");
    if (!emailsDe(v.para).length) return setErro("Coloque pelo menos um e-mail no campo “Para”.");
    if (!v.assunto.trim()) return setErro("Escreva o assunto.");
    if (total > 18 * 1024 * 1024) return setErro("Os anexos passam de 18 MB. Mande em mais de um e-mail.");
    if (anexando) return setErro("Espere o anexo terminar de carregar.");
    setEnviando(true);
    try {
      const arquivos: File[] = [];
      for (const a of anexos) {
        const { data, error } = await supabase.storage.from("email-rascunhos").download(a.caminho);
        if (error || !data) throw new Error(`Não deu para pegar o anexo “${a.nome}”. Tire e anexe de novo.`);
        arquivos.push(new File([data], a.nome, { type: a.tipo }));
      }
      const res = await enviarEmail({
        caixa_id: v.caixa_id, modo: v.modo, para: v.para, cc: v.cc, assunto: v.assunto, texto: v.texto,
        ...(v.html ? { html: v.html } : {}),
        ...(v.conversa_id ? { conversa_id: v.conversa_id } : {}), ...(v.responde_a ? { responde_a: v.responde_a } : {}),
        ...(v.encaminhar_anexos ? { encaminhar_anexos: "1" } : {}),
      }, arquivos);
      await apagarArquivosGuardados();
      if (rascId.current) await supabase.from("email_rascunhos").delete().eq("id", rascId.current);
      aoFechar(res.conversa_id);
    } catch (e) {
      setErro((e as Error).message);
      setEnviando(false);
    }
  }

  const titulo = v.modo === "responder" ? "Responder" : v.modo === "encaminhar" ? "Encaminhar" : "Novo e-mail";
  return (
    <Modal titulo={titulo} largo aoFechar={fechar}
      rodape={<>
        <button onClick={descartar} disabled={enviando} title="Fecha sem guardar">🗑️ Descartar</button>
        <button onClick={fechar} disabled={enviando} title="Fecha e guarda em Rascunhos">Fechar (fica em Rascunhos)</button>
        <button className="primario" onClick={enviar} disabled={enviando}>{enviando ? "Enviando…" : "Enviar"}</button>
      </>}>
      <Aviso>{erro}</Aviso>
      <div className="grade g2">
        <Campo rotulo="Enviar como">
          <select value={v.caixa_id} disabled={v.modo === "responder"} onChange={(e) => setV({ ...v, caixa_id: e.target.value })}>
            {caixas.filter((c) => c.tipo !== "geral" && c.tipo !== "triagem").map((c) => <option key={c.id} value={c.id}>{c.nome} &lt;{c.endereco}&gt;</option>)}
          </select>
        </Campo>
        <Campo rotulo="Para (separe vários com vírgula)"><CampoEnderecos valor={v.para} aoMudar={(para) => setV({ ...v, para })} placeholder="comece a digitar o nome ou o e-mail" /></Campo>
        <Campo rotulo="Cópia (cc)"><CampoEnderecos valor={v.cc} aoMudar={(cc) => setV({ ...v, cc })} /></Campo>
        <Campo rotulo="Assunto"><input value={v.assunto} onChange={(e) => setV({ ...v, assunto: e.target.value })} /></Campo>
      </div>
      <div className="campo">Mensagem
        <EditorRico htmlInicial={r.html ?? textoParaHtml(r.texto)} autoFocus
          aoMudar={(html, texto) => setV((x) => ({ ...x, html, texto }))} />
      </div>
      {caixa?.assinatura && <div className="muted pequeno" style={{ whiteSpace: "pre-wrap" }}>Assinatura colocada no final:{"\n"}--{"\n"}{caixa.assinatura}</div>}
      {v.modo === "encaminhar" && !!v.anexos_originais?.length && (
        <label className="linha" style={{ gap: 6, marginTop: 8 }}>
          <input type="checkbox" checked={!!v.encaminhar_anexos} onChange={(e) => setV({ ...v, encaminhar_anexos: e.target.checked })} />
          Levar os anexos originais ({v.anexos_originais.join(", ")})
        </label>
      )}
      <div style={{ marginTop: 10 }}>
        <label className="botao mini" style={{ cursor: "pointer" }}>
          📎 Anexar arquivos
          <input type="file" multiple hidden disabled={anexando || enviando}
            onChange={(e) => { const l = Array.from(e.target.files ?? []); e.target.value = ""; anexar(l); }} />
        </label>
        {anexando && <span className="muted pequeno" style={{ marginLeft: 6 }}>guardando o anexo…</span>}
        {anexos.map((f) => (
          <span key={f.caminho} className="etiqueta" style={{ marginLeft: 6 }}>
            {f.nome} ({Math.max(1, Math.round(f.tamanho / 1024))} KB){" "}
            <button className="sutil" disabled={enviando} onClick={() => tirarAnexo(f)} aria-label="Tirar">✕</button>
          </span>
        ))}
      </div>
    </Modal>
  );
}

// ---------- Spam: o que o Google segurou (últimos 30 dias, só das caixas da pessoa) ----------
function ListaSpam({ aoMudar }: { aoMudar: () => void }) {
  const [itens, setItens] = useState<SpamEmail[] | null>(null);
  const [erro, setErro] = useState("");
  const [tirando, setTirando] = useState<string | null>(null);
  async function ler() {
    setErro("");
    try { setItens((await email<{ itens: SpamEmail[] }>("spam_listar")).itens); }
    catch (e) { setErro((e as Error).message); setItens([]); }
  }
  useEffect(() => { ler(); }, []);
  async function naoESpam(id: string) {
    setTirando(id); setErro("");
    try { await email("nao_e_spam", { gmail_id: id }); setItens((l) => (l ?? []).filter((x) => x.gmail_id !== id)); aoMudar(); }
    catch (e) { setErro((e as Error).message); }
    setTirando(null);
  }
  return (
    <div>
      <p className="muted pequeno" style={{ margin: "0 0 6px" }}>
        E-mails que o Google desconfiou e segurou (últimos 30 dias). Se algum for bom, clique em <b>Não é spam</b>: ele vai para a caixa certa.
        Na dúvida, não clique em links nem abra anexos.
      </p>
      <Aviso>{erro}</Aviso>
      {!itens ? <Carregando /> : itens.length === 0 ? <p className="muted">Nada no spam. 🎉</p> : (
        <div style={{ maxHeight: "65vh", overflowY: "auto" }}>
          {itens.map((x) => (
            <div key={x.gmail_id} style={{ padding: "8px 6px", borderBottom: "1px solid var(--borda, #ddd)" }}>
              <div className="linha entre">
                <b style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nomeContato(x.de)}</b>
                <span className="muted pequeno">{fmtQuando(x.quando)}</span>
              </div>
              <div className="muted pequeno">{x.de}</div>
              <div>{x.assunto || "(sem assunto)"}</div>
              <div className="muted pequeno" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.previa}</div>
              <div className="linha entre" style={{ marginTop: 4 }}>
                <span className="muted pequeno">para {x.caixas.join(", ")}</span>
                <button className="mini" disabled={tirando === x.gmail_id} onClick={() => naoESpam(x.gmail_id)}>
                  {tirando === x.gmail_id ? "Trazendo…" : "✅ Não é spam"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- Pré-visualização de anexo (PDF ou foto) por cima do e-mail, sem baixar (04/12) ----------
function PreviaAnexo({ nome, url, tipo, aoFechar }: { nome: string; url: string | null; tipo: string; aoFechar: () => void }) {
  const quadro = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") aoFechar(); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [aoFechar]);
  const pdf = tipo === "application/pdf";
  function baixar() {
    if (!url) return;
    const a = document.createElement("a");
    a.href = url; a.download = nome;
    document.body.appendChild(a); a.click(); a.remove();
  }
  function imprimir() {
    if (!url) return;
    if (pdf && quadro.current?.contentWindow) { quadro.current.contentWindow.focus(); quadro.current.contentWindow.print(); return; }
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(`<img src="${url}" style="max-width:100%" onload="window.print()">`);
    w.document.close();
  }
  return (
    <div onClick={aoFechar} style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,.6)",
      display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "var(--fundo, #fff)", borderRadius: 10, width: "min(1100px, 100%)",
        height: "min(92vh, 100%)", display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 10px 40px rgba(0,0,0,.4)" }}>
        <div className="linha entre" style={{ padding: "8px 12px", borderBottom: "1px solid var(--borda, #ddd)", gap: 8 }}>
          <b style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{pdf ? "📄" : "🖼️"} {nome}</b>
          <div className="linha" style={{ gap: 6, flexShrink: 0 }}>
            <button className="mini" disabled={!url} onClick={imprimir}>🖨️ Imprimir</button>
            <button className="mini" disabled={!url} onClick={baixar}>⬇️ Baixar</button>
            {url && <a className="botao mini" href={url} target="_blank" rel="noopener" title="Abrir em outra aba (útil no celular)">↗️</a>}
            <button className="mini" onClick={aoFechar} title="Fechar (Esc)">✕ Fechar</button>
          </div>
        </div>
        <div style={{ flex: 1, minHeight: 0, background: "#525659", display: "flex", alignItems: "center", justifyContent: "center" }}>
          {!url ? <span style={{ color: "#fff" }}>Abrindo…</span>
            : pdf ? <iframe ref={quadro} src={url} title={nome} style={{ width: "100%", height: "100%", border: 0, background: "#fff" }} />
            : <img src={url} alt={nome} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />}
        </div>
      </div>
    </div>
  );
}
