// CRM · Anúncios (aba "Site e Google Ads", 04/12/2026, pedido do Dr. Gelson; migração 0357): quanto cada campanha do Google
// Ads gastou, por cidade, e quanto custou cada contato e cada paciente que marcou. O gasto chega 1x por dia por um script
// dentro do Google Ads; os contatos vêm do código "(cód. …)" que o site põe na mensagem do WhatsApp (0343).
import { useState } from "react";
import { supabase } from "../lib/supabase";
import { useCarregar, ok, Carregando, Aviso } from "./ui";

type Linha = {
  campanha: string; cidade: string; custo: number; cliques: number; impressoes: number;
  conversas: number; marcadas: number; vieram: number; custo_por_conversa: number | null; custo_por_marcada: number | null;
  custo_por_veio: number | null; atualizado_em: string | null; valor_marcado: number; retorno: number | null;
};

const hoje = () => new Date().toLocaleDateString("sv-SE");
const somaDias = (d: string, n: number) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toLocaleDateString("sv-SE"); };
const inicioSemana = () => { const x = new Date(); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toLocaleDateString("sv-SE"); };
const br = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("pt-BR");
const reais = (v: number | null) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const num = (v: number) => Number(v).toLocaleString("pt-BR");

export default function CrmAnuncios() {
  const [periodo, setPeriodo] = useState<"ontem" | "semana" | "mes" | "30" | "outro">("mes");
  const [de, setDe] = useState(hoje().slice(0, 8) + "01");
  const [ate, setAte] = useState(hoje());

  function escolher(p: typeof periodo) {
    setPeriodo(p);
    if (p === "ontem") { setDe(somaDias(hoje(), -1)); setAte(somaDias(hoje(), -1)); }
    if (p === "semana") { setDe(inicioSemana()); setAte(hoje()); }
    if (p === "mes") { setDe(hoje().slice(0, 8) + "01"); setAte(hoje()); }
    if (p === "30") { setDe(somaDias(hoje(), -30)); setAte(hoje()); }
  }

  const r = useCarregar(async () => ok(await supabase.rpc("crm_anuncios", { p_de: de, p_ate: ate })) as Linha[], [de, ate]);
  const linhas = r.dados ?? [];
  const totais = linhas.filter((l) => l.cidade === "Total da campanha");
  const soma = (f: (l: Linha) => number) => totais.reduce((s, l) => s + Number(f(l) || 0), 0);
  const valor = soma((l) => l.valor_marcado);
  const custo = soma((l) => l.custo), conversas = soma((l) => l.conversas), marcadas = soma((l) => l.marcadas), vieram = soma((l) => l.vieram);
  const atualizado = linhas.map((l) => l.atualizado_em).filter(Boolean).sort().pop();
  const campanhas = [...new Set(linhas.map((l) => l.campanha))];

  return (
    <>
      <div className="painel nao-imprimir linha" style={{ flexWrap: "wrap", gap: 8, marginTop: 12, alignItems: "center" }}>
        {(["ontem", "semana", "mes", "30", "outro"] as const).map((p) => (
          <button key={p} className={"mini" + (periodo === p ? " primario" : "")} onClick={() => escolher(p)}>
            {{ ontem: "Ontem", semana: "Esta semana", mes: "Este mês", "30": "Últimos 30 dias", outro: "Escolher datas" }[p]}
          </button>
        ))}
        {periodo === "outro" && (
          <>
            <input type="date" value={de} max={ate} onChange={(e) => e.target.value && setDe(e.target.value)} />
            <span>a</span>
            <input type="date" value={ate} min={de} max={somaDias(de, 400)} onChange={(e) => e.target.value && setAte(e.target.value)} />
          </>
        )}
        <span style={{ flex: 1 }} />
        <button className="mini" onClick={() => window.print()}>🖨️ Imprimir</button>
      </div>

      <h2 style={{ marginBottom: 4 }}>Anúncios do Google · {de === ate ? br(de) : `${br(de)} a ${br(ate)}`}</h2>
      <Aviso>{r.erro}</Aviso>
      {r.carregando ? <Carregando /> : (
        <>
          <div className="cartoes">
            <div className="cartao"><div className="num">{reais(custo)}</div><div className="rot">Gasto no Google Ads</div></div>
            <div className="cartao"><div className="num">{num(conversas)}</div><div className="rot">Contatos no WhatsApp vindos do anúncio</div></div>
            <div className="cartao"><div className="num">{num(marcadas)}</div><div className="rot">Desses, marcaram</div></div>
            <div className="cartao"><div className="num">{conversas ? reais(custo / conversas) : "—"}</div><div className="rot">Custo por contato</div></div>
            <div className="cartao"><div className="num">{marcadas ? reais(custo / marcadas) : "—"}</div><div className="rot">Custo por paciente que marcou</div></div>
            <div className="cartao"><div className="num">{num(vieram)}</div><div className="rot">Vieram (conferido pela telefonia)</div></div>
            <div className="cartao"><div className="num">{vieram ? reais(custo / vieram) : "—"}</div><div className="rot">Custo por paciente que veio</div></div>
            <div className="cartao"><div className="num">{reais(valor)}</div><div className="rot">Valor marcado (estimado)</div></div>
            <div className="cartao"><div className="num">{custo ? reais(valor / custo) : "—"}</div><div className="rot">Volta para cada R$ 1 gasto</div></div>
          </div>
          <p className="muted pequeno">
            O gasto vem do Google Ads uma vez por dia{atualizado ? ` (última atualização: ${new Date(atualizado).toLocaleString("pt-BR")})` : " (ainda não chegou nenhuma atualização)"};
            o dia de hoje só entra amanhã. <b>Contatos</b> = conversas na Central que chegaram com o código do anúncio
            (“cód. …” no fim da mensagem, começou em 03/12/2026). <b>Marcaram</b> = a telefonia lançou com “📅 Marquei” ou a IA
            viu a consulta combinada na conversa. <b>Valor marcado</b> = estimativa pela tabela de preços (vinda da Micrologos),
            pelo convênio e pelo tipo de cada “📅 Marquei” (consulta, exame, cirurgia…); o que a IA viu sem lançamento não tem valor. <b>Vieram</b> = a telefonia conferiu na Micrologos (tela 📣 Pacientes do anúncio).
            Quem ligou pelo botão de telefone do anúncio não entra aqui.
          </p>

          {!linhas.length && <p className="muted">Ainda não há dados neste período.</p>}
          {campanhas.map((c) => {
            const ls = linhas.filter((l) => l.campanha === c);
            return (
              <div key={c} className="painel" style={{ marginTop: 12, overflowX: "auto" }}>
                <h2 style={{ marginTop: 0 }}>{c}</h2>
                <table>
                  <thead>
                    <tr><th>Cidade</th><th>Gasto</th><th>Cliques</th><th>Contatos</th><th>Marcaram</th><th>Vieram</th><th>Custo por contato</th><th>Custo por marcado</th><th>Custo por quem veio</th><th>Valor marcado</th><th>Volta por R$ 1</th></tr>
                  </thead>
                  <tbody>
                    {ls.map((l, i) => (
                      <tr key={i} style={l.cidade === "Total da campanha" ? { fontWeight: 600 } : undefined}>
                        <td>{l.cidade}</td><td>{reais(l.custo)}</td><td>{num(l.cliques)}</td><td>{num(l.conversas)}</td>
                        <td>{num(l.marcadas)}</td><td>{num(l.vieram)}</td><td>{reais(l.custo_por_conversa)}</td><td>{reais(l.custo_por_marcada)}</td><td>{reais(l.custo_por_veio)}</td><td>{reais(l.valor_marcado)}</td><td>{reais(l.retorno)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })}
        </>
      )}
    </>
  );
}
