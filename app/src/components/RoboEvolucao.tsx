// Robô sombra do WhatsApp (migração 0340; pedido do Dr. Gelson, 03/12/2026).
//  • Evolução: o robô escreve em segredo a resposta que daria a cada mensagem real e uma IA compara com a da equipe,
//    pelo manual do número. Notas semana a semana + casos para a gestão conferir ("concordo/discordo").
//  • Manual: o texto que o robô segue em cada número (versões; a gestão edita e aprova).
// Só a gestão (interno.pode_ver_crm: administração e médico com acesso de gestão) vê estas abas.
import { useState, type ReactNode } from "react";
import { supabase, msgErro } from "../lib/supabase";
import { useCarregar, ok, Aviso, Carregando, Etiqueta } from "./ui";
import { fmtData, fmtDataHora } from "../lib/util";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Linha = Record<string, any>;

const SETORES: Record<string, string> = { clinica: "💬 Central (anúncios)", orientacao: "🩹 Orientação Cirúrgica", casa: "🏠 Pacientes da casa" };
const ERROS: Record<string, string> = {
  informacao_errada: "Informação errada", inventou: "Inventou", nao_tratou_urgencia: "Não tratou urgência",
  prometeu_resultado: "Prometeu resultado", nao_respondeu: "Não respondeu", nao_conduziu: "Não ofereceu horário/próximo passo",
  sem_valor: "Preço sem dizer o que inclui", encerrou_cedo: "Encerrou cedo", tom: "Tom/clareza", longo_demais: "Longo demais",
  pressao: "Pressão", dado_desnecessario: "Pediu dado à toa", passou_sem_precisar: "Passou sem precisar", deveria_passar: "Deveria passar a uma pessoa",
};
const GRAVES = ["informacao_errada", "inventou", "nao_tratou_urgencia", "prometeu_resultado"];
const ACAO: Record<string, [string, string]> = {
  responder: ["respondeu", "azul"], passar_pessoa: ["passou para pessoa", "amarelo"],
  urgencia: ["⚠️ urgência", "vermelho"], aguardar: ["só aguardou", "cinza"],
};
const FALTOU: Record<string, string> = {
  agenda: "agenda", preco: "preço", convenio: "convênio", autorizacao: "autorização", agenda_cirurgica: "agenda cirúrgica",
  cadastro: "cadastro", medico: "médico", documento: "documento", outro: "outro",
};

const num = (v: unknown, suf = "") => (v == null ? "—" : `${v}${suf}`);

function Cartao({ num: n, rot }: { num: ReactNode; rot: string }) {
  return <div className="cartao"><div className="num">{n}</div><div className="rot">{rot}</div></div>;
}

// Meta para a Fase 2 (sugestões na tela das atendentes): critérios combinados no plano de 03/12.
function Prontidao({ l }: { l: Linha[] }) {
  const tot = l.reduce((a, x) => a + Number(x.sombra || 0), 0);
  const peso = (k: string) => {
    const v = l.filter((x) => x[k] != null && Number(x.sombra) > 0);
    const n = v.reduce((a, x) => a + Number(x.sombra), 0);
    return n ? Math.round(v.reduce((a, x) => a + Number(x[k]) * Number(x.sombra), 0) / n) : null;
  };
  const nota = peso("nota_robo");
  const graves = l.reduce((a, x) => a + Number(x.erros_graves || 0), 0);
  const al = l.reduce((a, x) => a + Number(x.alertas || 0), 0);
  const alok = l.reduce((a, x) => a + Number(x.alertas_certos || 0), 0);
  const rev = l.reduce((a, x) => a + Number(x.revisadas || 0), 0);
  const conc = l.reduce((a, x) => a + Number(x.concordou || 0), 0);
  const itens: [string, boolean, string][] = [
    ["Pelo menos 300 respostas avaliadas", tot >= 300, `${tot}`],
    ["Nota média do robô 85 ou mais", (nota ?? 0) >= 85, num(nota)],
    ["Erros graves em menos de 2% dos casos", tot > 0 && graves / tot < 0.02, tot ? `${((100 * graves) / tot).toFixed(1).replace(".", ",")}%` : "—"],
    ["Todos os sinais de alerta passados para uma pessoa", al > 0 && alok === al, `${alok} de ${al}`],
    ["Gestão conferiu 50 casos e concorda com a nota em 80% ou mais", rev >= 50 && conc / rev >= 0.8, rev ? `${conc} de ${rev}` : "0"],
  ];
  const feitos = itens.filter((i) => i[1]).length;
  return (
    <div className="painel" style={{ marginTop: 12 }}>
      <b>Pronto para a Fase 2 (sugestões na tela das atendentes)?</b> {feitos} de {itens.length} metas
      <div className="muted pequeno">Mesmo com as metas cumpridas, a Fase 2 só começa com o "ok" da Ana Carolina e do Dr. Gelson.</div>
      <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
        {itens.map(([t, okk, v]) => <li key={t}>{okk ? "✅" : "⬜"} {t} <span className="muted">({v})</span></li>)}
      </ul>
    </div>
  );
}

export function RoboEvolucao() {
  const [setor, setSetor] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [erro, setErro] = useState("");
  const d = useCarregar(async () => {
    let q = supabase.from("bot_sombra").select("*").in("situacao", ["avaliada", "sem_resposta_equipe", "escrita"])
      .order("ate", { ascending: false }).limit(150);
    if (setor) q = q.eq("setor", setor);
    if (filtro === "graves") q = q.overlaps("erros", GRAVES);
    if (filtro === "alerta") q = q.eq("alerta", true);
    if (filtro === "equipe") q = q.eq("vencedor", "equipe");
    if (filtro === "revisar") q = q.is("revisao", null).neq("situacao", "escrita");
    const [ev, casos, estado] = await Promise.all([
      supabase.rpc("robo_evolucao", { p_semanas: 8 }).then(ok),
      q.then(ok),
      supabase.rpc("robo_sombra_estado").then(ok),
    ]);
    return { ev: ev as Linha[], casos: casos as Linha[], estado: estado as Linha };
  }, [setor, filtro]);

  async function revisar(id: string, revisao: string | null) {
    setErro("");
    let obs: string | null = null;
    if (revisao === "discordo") obs = window.prompt("O que está errado na nota ou na resposta? (ajuda a calibrar o robô)") ?? "";
    const { error } = await supabase.rpc("robo_sombra_revisar", { p_id: id, p_revisao: revisao, p_obs: obs });
    if (error) setErro(msgErro(error));
    d.recarregar();
  }
  async function ligar(v: boolean) {
    const { error } = await supabase.rpc("robo_sombra_ligar", { p_ligada: v });
    if (error) setErro(msgErro(error));
    d.recarregar();
  }

  if (d.carregando && !d.dados) return <Carregando />;
  const { ev = [], casos = [], estado = {} } = d.dados ?? {};
  const linhas = ev.filter((x) => !setor || x.setor === setor);
  const semanaAtual = linhas.length ? linhas[0].semana : null;
  const atual = linhas.filter((x) => x.semana === semanaAtual);
  const soma = (l: Linha[], k: string) => l.reduce((a, x) => a + Number(x[k] || 0), 0);
  const media = (l: Linha[], k: string) => {
    const v = l.filter((x) => x[k] != null && Number(x.sombra) > 0);
    const n = soma(v, "sombra");
    return n ? Math.round(v.reduce((a, x) => a + Number(x[k]) * Number(x.sombra), 0) / n) : null;
  };
  // erros mais comuns do robô e da equipe (nos casos carregados)
  const conta = (k: string) => {
    const m: Record<string, number> = {};
    casos.forEach((c) => (c[k] as string[] | null)?.forEach((e) => { m[e] = (m[e] || 0) + 1; }));
    return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 6);
  };
  const faltou: Record<string, number> = {};
  casos.forEach((c) => (c.faltou as string[] | null)?.forEach((e) => { faltou[e] = (faltou[e] || 0) + 1; }));

  return (
    <div className="painel rolagem">
      <div className="linha entre">
        <div className="linha">
          <select value={setor} onChange={(e) => setSetor(e.target.value)}>
            <option value="">Os dois números</option>
            <option value="clinica">{SETORES.clinica}</option>
            <option value="orientacao">{SETORES.orientacao}</option>
          </select>
          <button className="mini" onClick={d.recarregar}>↻ Atualizar</button>
        </div>
        <div className="muted pequeno">
          Robô sombra {estado.ligada ? "ligado" : "desligado"}
          {estado.ultima && <> · última rodada {fmtDataHora(estado.ultima)}: {estado.resumo}</>}
          {" "}<button className="mini" onClick={() => ligar(!estado.ligada)}>{estado.ligada ? "Desligar" : "Ligar"}</button>
        </div>
      </div>
      <Aviso>{d.erro || erro}</Aviso>
      <p className="muted pequeno" style={{ marginTop: 6 }}>
        O robô escreve <b>em segredo</b> a resposta que daria a cada mensagem real (sem ver o que a atendente respondeu); depois a IA
        compara as duas pelo <b>manual</b> do número. Nada é enviado aos pacientes. Notas de 0 a 100.
      </p>

      <div className="cartoes" style={{ marginTop: 10 }}>
        <Cartao num={num(media(atual, "nota_robo"))} rot="Nota do robô (esta semana)" />
        <Cartao num={num(media(atual, "nota_equipe"))} rot="Nota da equipe, mesma régua" />
        <Cartao num={num(media(atual, "parecido"), "%")} rot="Parecido com a equipe" />
        <Cartao num={num(media(atual, "robo_igual_ou_melhor_pct"), "%")} rot="Robô igual ou melhor" />
        <Cartao num={soma(atual, "sombra")} rot="Respostas avaliadas" />
        <Cartao num={soma(atual, "erros_graves")} rot="Erros graves do robô" />
      </div>

      <Prontidao l={linhas} />

      <h3 style={{ marginTop: 16 }}>Semana a semana</h3>
      <div className="muted pequeno">A primeira semana (03/12) é o ponto de partida. "Marcou" vem da leitura das conversas (CRM → Conversões).</div>
      <table className="tabela" style={{ marginTop: 6 }}>
        <thead><tr>
          <th>Semana</th><th>Número</th><th>Conversas</th><th>Marcou</th><th>Convênio não atendido</th><th>"Vai pensar"</th>
          <th>1ª resposta (mediana)</th><th>Até 5 min</th><th>Sem resposta</th><th>Avaliadas</th><th>Robô</th><th>Equipe</th><th>Parecido</th>
        </tr></thead>
        <tbody>
          {linhas.filter((x) => Number(x.conversas) || Number(x.turnos) || Number(x.sombra)).map((x) => (
            <tr key={x.semana + x.setor}>
              <td>{fmtData(x.semana)}</td><td>{SETORES[x.setor] ?? x.setor}</td><td>{x.conversas}</td>
              <td>{x.marcou}{Number(x.analisadas) ? <span className="muted"> ({Math.round((100 * x.marcou) / x.analisadas)}%)</span> : null}</td>
              <td>{x.convenio_nao_atendido}</td><td>{x.vai_pensar}</td>
              <td>{num(x.resposta_mediana_min, " min")}</td><td>{num(x.resposta_ate5_pct, "%")}</td><td>{x.sem_resposta}</td>
              <td>{x.sombra}</td><td><b>{num(x.nota_robo)}</b></td><td>{num(x.nota_equipe)}</td><td>{num(x.parecido, "%")}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="grade g2" style={{ marginTop: 14 }}>
        <div>
          <b>Onde o robô mais erra</b>
          <ul className="pequeno">{conta("erros").map(([e, n]) => <li key={e}>{ERROS[e] ?? e}: {n}</li>)}</ul>
          <b>O que faltou ao robô (informação ao vivo)</b>
          <ul className="pequeno">{Object.entries(faltou).sort((a, b) => b[1] - a[1]).map(([e, n]) => <li key={e}>{FALTOU[e] ?? e}: {n}</li>)}</ul>
        </div>
        <div>
          <b>Onde a equipe mais perde (para treinar as meninas)</b>
          <ul className="pequeno">{conta("erros_equipe").map(([e, n]) => <li key={e}>{ERROS[e] ?? e}: {n}</li>)}</ul>
        </div>
      </div>

      <h3 style={{ marginTop: 16 }}>Casos</h3>
      <div className="linha">
        {[["todos", "Todos"], ["revisar", "Para eu conferir"], ["graves", "Erros graves"], ["alerta", "⚠️ Alertas"], ["equipe", "Equipe foi melhor"]].map(([k, r]) => (
          <button key={k} className={"mini" + (filtro === k ? " primario" : "")} onClick={() => setFiltro(k)}>{r}</button>
        ))}
      </div>
      {casos.length === 0 ? <div className="vazio">Nada por aqui ainda.</div> : casos.map((c) => {
        const [ar, ac] = ACAO[c.acao_robo] ?? [c.acao_robo, "cinza"];
        return (
          <div key={c.id} className="painel" style={{ marginTop: 8 }}>
            <div className="linha entre pequeno">
              <span>{SETORES[c.setor] ?? c.setor} · {fmtDataHora(c.ate)} · <Etiqueta cor={ac}>{ar}</Etiqueta>
                {c.situacao === "escrita" && <> <Etiqueta cor="cinza">esperando avaliação</Etiqueta></>}</span>
              <span>Robô <b>{num(c.nota_robo)}</b> · Equipe <b>{num(c.nota_equipe)}</b> · Parecido {num(c.parecido, "%")}</span>
            </div>
            <div className="pequeno" style={{ marginTop: 6 }}><b>Paciente:</b> <span style={{ whiteSpace: "pre-wrap" }}>{c.pergunta}</span></div>
            <div className="grade g2" style={{ marginTop: 6 }}>
              <div className="pequeno"><b>🤖 Robô:</b><div style={{ whiteSpace: "pre-wrap" }}>{c.resposta_robo || "(não responderia)"}</div></div>
              <div className="pequeno"><b>👩 Equipe:</b><div style={{ whiteSpace: "pre-wrap" }}>{c.resposta_equipe ?? (c.situacao === "escrita" ? "…" : "(ninguém respondeu)")}</div></div>
            </div>
            {(c.erros?.length > 0 || c.erros_equipe?.length > 0) && (
              <div className="pequeno" style={{ marginTop: 4 }}>
                {c.erros?.map((e: string) => <Etiqueta key={"r" + e} cor={GRAVES.includes(e) ? "vermelho" : "amarelo"}>robô: {ERROS[e] ?? e}</Etiqueta>)}{" "}
                {c.erros_equipe?.map((e: string) => <Etiqueta key={"e" + e} cor="cinza">equipe: {ERROS[e] ?? e}</Etiqueta>)}
              </div>
            )}
            {c.comentario && <div className="muted pequeno" style={{ marginTop: 4 }}>{c.comentario}</div>}
            {c.aprendizado && <div className="pequeno" style={{ marginTop: 4 }}>📚 Aprender: {c.aprendizado}</div>}
            {c.situacao !== "escrita" && (
              <div className="linha pequeno" style={{ marginTop: 6 }}>
                {c.revisao ? <span>Você: {c.revisao === "concordo" ? "👍 concordo" : "👎 discordo"}{c.revisao_obs ? ` — ${c.revisao_obs}` : ""}</span>
                  : <span className="muted">A nota está certa?</span>}
                <button className="mini" onClick={() => revisar(c.id, "concordo")}>👍 Concordo</button>
                <button className="mini" onClick={() => revisar(c.id, "discordo")}>👎 Discordo</button>
                {c.revisao && <button className="mini" onClick={() => revisar(c.id, null)}>Limpar</button>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function RoboManual() {
  const [setor, setSetor] = useState("clinica");
  const [texto, setTexto] = useState<string | null>(null);
  const [obs, setObs] = useState("");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const d = useCarregar(async () =>
    (await supabase.from("bot_manual").select("*").eq("setor", setor).order("versao", { ascending: false }).then(ok)) as Linha[], [setor]);
  const versoes = d.dados ?? [];
  const vale = versoes.find((v) => v.situacao === "aprovado") ?? versoes.find((v) => v.situacao === "rascunho");

  async function salvar() {
    setErro(""); setAviso("");
    const { error } = await supabase.rpc("robo_manual_salvar", { p_setor: setor, p_texto: texto, p_obs: obs || null });
    if (error) return setErro(msgErro(error));
    setTexto(null); setObs(""); setAviso("Nova versão salva como rascunho. Aprove quando estiver bom.");
    d.recarregar();
  }
  async function aprovar(id: string) {
    setErro(""); setAviso("");
    if (!window.confirm("Aprovar esta versão? Ela passa a ser a régua do robô neste número.")) return;
    const { error } = await supabase.rpc("robo_manual_aprovar", { p_id: id });
    if (error) return setErro(msgErro(error));
    setAviso("Versão aprovada.");
    d.recarregar();
  }

  return (
    <div className="painel rolagem">
      <div className="linha">
        {["clinica", "orientacao"].map((s) => (
          <button key={s} className={"mini" + (setor === s ? " primario" : "")} onClick={() => { setSetor(s); setTexto(null); }}>{SETORES[s]}</button>
        ))}
      </div>
      <p className="muted pequeno" style={{ marginTop: 6 }}>
        O manual é o "jeito da casa" que o robô segue e a régua das notas. Enquanto não houver versão aprovada, vale o rascunho mais novo.
        Conteúdo clínico da Orientação: revisão dos médicos.
      </p>
      <Aviso>{d.erro || erro}</Aviso>
      {aviso && <Aviso tipo="ok">{aviso}</Aviso>}
      {d.carregando && !d.dados ? <Carregando /> : (
        <>
          {texto === null ? (
            <>
              {vale && (
                <div className="linha entre" style={{ marginTop: 8 }}>
                  <span>Versão {vale.versao} · <Etiqueta cor={vale.situacao === "aprovado" ? "verde" : "amarelo"}>{vale.situacao}</Etiqueta>
                    {vale.observacao && <span className="muted pequeno"> · {vale.observacao}</span>}</span>
                  <span className="linha">
                    {vale.situacao !== "aprovado" && <button className="mini primario" onClick={() => aprovar(vale.id)}>✔ Aprovar esta versão</button>}
                    <button className="mini" onClick={() => setTexto(vale.texto)}>✏️ Editar (cria nova versão)</button>
                  </span>
                </div>
              )}
              <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", marginTop: 8 }}>{vale?.texto ?? "Sem manual ainda."}</pre>
            </>
          ) : (
            <div style={{ marginTop: 8 }}>
              <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={28} style={{ width: "100%" }} />
              <input placeholder="O que mudou? (opcional)" value={obs} onChange={(e) => setObs(e.target.value)} style={{ width: "100%", marginTop: 6 }} />
              <div className="linha" style={{ marginTop: 6 }}>
                <button className="primario" onClick={salvar}>Salvar nova versão</button>
                <button onClick={() => setTexto(null)}>Cancelar</button>
              </div>
            </div>
          )}
          {versoes.length > 1 && (
            <details style={{ marginTop: 12 }}>
              <summary>Versões anteriores</summary>
              <ul className="pequeno">
                {versoes.map((v) => (
                  <li key={v.id}>v{v.versao} · {v.situacao} · {fmtDataHora(v.criado_em)}{v.observacao ? ` · ${v.observacao}` : ""}
                    {v.situacao === "rascunho" && v.id !== vale?.id && <> <button className="mini" onClick={() => aprovar(v.id)}>Aprovar</button></>}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}
