// CRM · Conversões (pedido da dona, 03/12/2026; migração 0315): o que cada conversa do WhatsApp virou — marcou, não marcou
// e por quê, só dúvida, já era paciente —, quem atendeu e de onde a pessoa veio. A IA do assistente lê cada conversa e
// anota o resultado; a atendente não digita nada. As marcações ainda são feitas na Micrologos, por isso "marcou" vem do
// que ficou combinado na conversa (não da agenda do sistema).
import { useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { useCarregar, ok, Carregando, Aviso, Etiqueta } from "./ui";

type Conv = {
  conversa_id: string; setor: string; contato: string; paciente_id: string | null; origem: string; campanha: string | null;
  cidade: string | null; inicio: string; atendente_id: string | null; atendente: string | null; desfecho: string;
  tipo: string | null; data_marcada: string | null; medico: string | null; motivo: string | null; detalhe: string | null;
  resumo: string | null; nota: number | null; estimado: boolean; veio: boolean | null;
};

export const DESFECHOS: Record<string, [string, string]> = {
  marcou: ["Marcou", "verde"],
  nao_marcou: ["Não marcou", "vermelho"],
  so_duvida: ["Só dúvida", "amarelo"],
  remarcou: ["Remarcou", "azul"],
  ja_paciente: ["Já era paciente", "roxo"],
  em_andamento: ["Em andamento", "cinza"],
  outro: ["Outro assunto / teste", "cinza"],
  sem_classificacao: ["Sem classificação", "cinza"],
};
export const MOTIVOS: Record<string, string> = {
  preco: "Achou caro",
  convenio_nao_atendido: "Convênio não atendido",
  sem_horario: "Sem horário que servisse",
  vai_pensar: "Vai pensar / falar depois",
  parou_de_responder: "Parou de responder",
  clinica_nao_respondeu: "A clínica não respondeu",
  nao_fazemos: "A clínica não faz",
  outro: "Outro motivo",
};
const TIPOS: Record<string, string> = { consulta: "Consulta", retorno: "Retorno", exame: "Exame", procedimento: "Procedimento", cirurgia: "Cirurgia" };

const hoje = () => new Date().toLocaleDateString("sv-SE");
const somaDias = (d: string, n: number) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toLocaleDateString("sv-SE"); };
const inicioSemana = () => { const x = new Date(); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toLocaleDateString("sv-SE"); };
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
const br = (d: string | null) => (d ? new Date(d.length === 10 ? d + "T12:00:00" : d).toLocaleDateString("pt-BR") : "");
const dataHora = (d: string) => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Quem procurou a clínica querendo atendimento novo (entra na taxa de conversão) */
const interessado = (c: Conv) => ["marcou", "nao_marcou", "so_duvida", "em_andamento"].includes(c.desfecho);

function baixarCsv(nome: string, cab: string[], linhas: (string | number | null)[][]) {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const txt = [cab.map(esc).join(";"), ...linhas.map((l) => l.map(esc).join(";"))].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + txt], { type: "text/csv;charset=utf-8" }));
  a.download = nome;
  a.click();
}

export default function CrmConversoes() {
  const [periodo, setPeriodo] = useState<"hoje" | "semana" | "mes" | "outro">("mes");
  const [de, setDe] = useState(hoje().slice(0, 8) + "01");
  const [ate, setAte] = useState(hoje());
  const [setor, setSetor] = useState<"clinica" | "orientacao" | "todos">("clinica");
  const [filtro, setFiltro] = useState<string>("");

  function escolher(p: typeof periodo) {
    setPeriodo(p);
    if (p === "hoje") { setDe(hoje()); setAte(hoje()); }
    if (p === "semana") { setDe(inicioSemana()); setAte(hoje()); }
    if (p === "mes") { setDe(hoje().slice(0, 8) + "01"); setAte(hoje()); }
  }

  const r = useCarregar(async () => ok(await supabase.rpc("crm_conversoes", { p_de: de, p_ate: ate })) as Conv[], [de, ate]);
  const todas = useMemo(() => (r.dados ?? []).filter((c) => setor === "todos" || c.setor === setor), [r.dados, setor]);
  const lista = filtro ? todas.filter((c) => c.desfecho === filtro || c.motivo === filtro) : todas;

  const conta = (f: (c: Conv) => boolean) => todas.filter(f).length;
  const interessados = conta(interessado);
  const marcaram = conta((c) => c.desfecho === "marcou");
  const naoMarcaram = conta((c) => c.desfecho === "nao_marcou");

  const porAtendente = useMemo(() => {
    const m = new Map<string, { nome: string; conversas: number; interessados: number; marcou: number; nao: number; notas: number[] }>();
    for (const c of todas) {
      const k = c.atendente ?? "Sem resposta da equipe";
      const x = m.get(k) ?? { nome: k, conversas: 0, interessados: 0, marcou: 0, nao: 0, notas: [] };
      x.conversas++;
      if (interessado(c)) x.interessados++;
      if (c.desfecho === "marcou") x.marcou++;
      if (c.desfecho === "nao_marcou") x.nao++;
      if (c.nota != null) x.notas.push(Number(c.nota));
      m.set(k, x);
    }
    return [...m.values()].sort((a, b) => b.conversas - a.conversas);
  }, [todas]);

  const porOrigem = useMemo(() => {
    const m = new Map<string, { origem: string; interessados: number; marcou: number }>();
    for (const c of todas.filter(interessado)) {
      const x = m.get(c.origem) ?? { origem: c.origem, interessados: 0, marcou: 0 };
      x.interessados++;
      if (c.desfecho === "marcou") x.marcou++;
      m.set(c.origem, x);
    }
    return [...m.values()].sort((a, b) => b.interessados - a.interessados);
  }, [todas]);

  const motivos = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of todas) if (c.desfecho === "nao_marcou") m.set(c.motivo ?? "outro", (m.get(c.motivo ?? "outro") ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [todas]);

  const tiposMarcados = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of todas) if (c.desfecho === "marcou") m.set(c.tipo ?? "consulta", (m.get(c.tipo ?? "consulta") ?? 0) + 1);
    return [...m.entries()];
  }, [todas]);

  const nomePeriodo = de === ate ? br(de) : `${br(de)} a ${br(ate)}`;
  const nomeSetor = setor === "clinica" ? "Central" : setor === "orientacao" ? "Orientação cirúrgica" : "Central e Orientação";

  function planilha() {
    baixarCsv(`crm-conversoes-${de}-a-${ate}.csv`,
      ["Início", "Número", "Contato", "Origem", "Campanha", "Atendente", "Resultado", "Tipo", "Data marcada", "Médico", "Motivo", "Detalhe", "Nota", "Resumo"],
      lista.map((c) => [dataHora(c.inicio), c.setor === "clinica" ? "Central" : "Orientação", c.contato, c.origem, c.campanha, c.atendente,
        DESFECHOS[c.desfecho]?.[0] ?? c.desfecho, c.tipo ? TIPOS[c.tipo] : "", br(c.data_marcada), c.medico,
        c.motivo ? MOTIVOS[c.motivo] : "", c.detalhe, c.nota != null ? String(c.nota).replace(".", ",") : "", c.resumo]));
  }

  return (
    <>
      <div className="painel nao-imprimir linha" style={{ flexWrap: "wrap", gap: 8, marginTop: 12, alignItems: "center" }}>
        {(["hoje", "semana", "mes", "outro"] as const).map((p) => (
          <button key={p} className={"mini" + (periodo === p ? " primario" : "")} onClick={() => escolher(p)}>
            {{ hoje: "Hoje", semana: "Esta semana", mes: "Este mês", outro: "Escolher datas" }[p]}
          </button>
        ))}
        {periodo === "outro" && (
          <>
            <input type="date" value={de} max={ate} onChange={(e) => e.target.value && setDe(e.target.value)} />
            <span>a</span>
            <input type="date" value={ate} min={de} max={somaDias(de, 400)} onChange={(e) => e.target.value && setAte(e.target.value)} />
          </>
        )}
        <select value={setor} onChange={(e) => setSetor(e.target.value as typeof setor)}>
          <option value="clinica">WhatsApp da Central</option>
          <option value="orientacao">WhatsApp da Orientação cirúrgica</option>
          <option value="todos">Os dois números</option>
        </select>
        <span style={{ flex: 1 }} />
        <button className="mini" onClick={() => window.print()}>🖨️ Imprimir</button>
        <button className="mini" onClick={planilha} disabled={!lista.length}>⬇️ Planilha</button>
      </div>

      <h2 style={{ marginBottom: 4 }}>Conversões · {nomeSetor} · {nomePeriodo}</h2>
      <Aviso>{r.erro}</Aviso>
      {r.carregando ? <Carregando /> : (
        <>
          <div className="cartoes">
            <div className="cartao"><div className="num">{todas.length}</div><div className="rot">Conversas</div></div>
            <div className="cartao"><div className="num">{interessados}</div><div className="rot">Queriam atendimento novo</div></div>
            <div className="cartao"><div className="num">{marcaram}</div><div className="rot">Marcaram{tiposMarcados.length > 0 && <><br /><span className="pequeno">{tiposMarcados.map(([t, n]) => `${n} ${(TIPOS[t] ?? t).toLowerCase()}`).join(" · ")}</span></>}</div></div>
            <div className="cartao"><div className="num">{naoMarcaram}</div><div className="rot">Não marcaram</div></div>
            <div className="cartao"><div className="num">{pct(marcaram, interessados)}</div><div className="rot">Conversão</div></div>
          </div>
          <p className="muted pequeno">
            A IA lê cada conversa (de hora em hora) e anota o resultado; ninguém precisa digitar. Como as marcações ainda são feitas na
            Micrologos, “Marcou” quer dizer que ficou combinado na conversa. <b>Conversão</b> = marcaram ÷ quem queria atendimento novo
            (marcou, não marcou, só dúvida e em andamento; não conta quem já era paciente tratando de outro assunto).
            Na Central, a origem é “Google Ads” quando a pessoa não diz outra coisa; “Site” = chegou pelo botão do site
            (que também recebe quem clicou no anúncio).
          </p>

          <div className="painel" style={{ marginTop: 12, overflowX: "auto" }}>
            <h2 style={{ marginTop: 0 }}>Por atendente</h2>
            <table>
              <thead><tr><th>Quem atendeu</th><th>Conversas</th><th>Queriam atendimento</th><th>Marcaram</th><th>Não marcaram</th><th>Conversão</th><th>Nota média</th></tr></thead>
              <tbody>
                {porAtendente.map((a) => (
                  <tr key={a.nome}>
                    <td><b>{a.nome}</b></td><td>{a.conversas}</td><td>{a.interessados}</td><td>{a.marcou}</td><td>{a.nao}</td>
                    <td>{pct(a.marcou, a.interessados)}</td>
                    <td>{a.notas.length ? (a.notas.reduce((s, n) => s + n, 0) / a.notas.length).toFixed(1).replace(".", ",") : "—"}</td>
                  </tr>
                ))}
                {porAtendente.length === 0 && <tr><td colSpan={7} className="muted">Nenhuma conversa analisada neste período.</td></tr>}
              </tbody>
            </table>
            <p className="muted pequeno">A conversa conta para a última pessoa da equipe que respondeu.</p>
          </div>

          <div className="linha" style={{ gap: 12, flexWrap: "wrap", alignItems: "stretch" }}>
            <div className="painel" style={{ marginTop: 12, flex: "1 1 280px", overflowX: "auto" }}>
              <h2 style={{ marginTop: 0 }}>Por que não marcaram</h2>
              <table>
                <thead><tr><th>Motivo</th><th>Conversas</th></tr></thead>
                <tbody>
                  {motivos.map(([m, n]) => (
                    <tr key={m}><td>{MOTIVOS[m] ?? m}</td><td>{n}</td></tr>
                  ))}
                  {motivos.length === 0 && <tr><td colSpan={2} className="muted">Nenhum.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="painel" style={{ marginTop: 12, flex: "1 1 280px", overflowX: "auto" }}>
              <h2 style={{ marginTop: 0 }}>Por origem</h2>
              <table>
                <thead><tr><th>Origem</th><th>Queriam atendimento</th><th>Marcaram</th><th>Conversão</th></tr></thead>
                <tbody>
                  {porOrigem.map((o) => <tr key={o.origem}><td>{o.origem}</td><td>{o.interessados}</td><td>{o.marcou}</td><td>{pct(o.marcou, o.interessados)}</td></tr>)}
                  {porOrigem.length === 0 && <tr><td colSpan={4} className="muted">Nenhuma.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          <div className="painel" style={{ marginTop: 12, overflowX: "auto" }}>
            <div className="linha" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <h2 style={{ margin: 0 }}>Conversa por conversa</h2>
              <select className="nao-imprimir" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
                <option value="">Todos os resultados</option>
                {Object.entries(DESFECHOS).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}
                {Object.entries(MOTIVOS).map(([k, t]) => <option key={k} value={k}>Não marcou: {t}</option>)}
              </select>
            </div>
            <table>
              <thead><tr><th>Início</th><th>Contato</th><th>Origem</th><th>Atendeu</th><th>Resultado</th><th>O que aconteceu</th></tr></thead>
              <tbody>
                {lista.map((c) => {
                  const [rot, cor] = DESFECHOS[c.desfecho] ?? [c.desfecho, "cinza"];
                  return (
                    <tr key={c.conversa_id}>
                      <td style={{ whiteSpace: "nowrap" }}>{dataHora(c.inicio)}</td>
                      <td>{c.contato}{setor === "todos" && <div className="muted pequeno">{c.setor === "clinica" ? "Central" : "Orientação"}</div>}</td>
                      <td>{c.origem}{c.campanha && <div className="muted pequeno">{c.campanha}</div>}</td>
                      <td>{c.atendente ?? <span className="muted">—</span>}</td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        <Etiqueta cor={cor}>{rot}</Etiqueta>
                        {c.desfecho === "marcou" || c.desfecho === "remarcou" ? (
                          <div className="pequeno">{[c.tipo && TIPOS[c.tipo], br(c.data_marcada), c.medico].filter(Boolean).join(" · ")}</div>
                        ) : c.motivo ? <div className="pequeno">{MOTIVOS[c.motivo] ?? c.motivo}</div> : null}
                        {c.veio && <div className="pequeno">✔ veio</div>}
                      </td>
                      <td className="pequeno" style={{ minWidth: 260 }}>
                        {c.resumo}
                        {c.estimado && <span className="muted" title="Conversa analisada antes de 03/12: resultado estimado pelo resumo da IA."> (estimado)</span>}
                      </td>
                    </tr>
                  );
                })}
                {lista.length === 0 && <tr><td colSpan={6} className="muted">Nenhuma conversa.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
