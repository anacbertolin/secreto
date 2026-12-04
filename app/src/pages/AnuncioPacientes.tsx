// 📣 Pacientes do anúncio — tela da telefonia (aba "Site e Google Ads", 04/12/2026, migração 0362).
// No dia seguinte, a telefonia confere na Micrologos se cada paciente do anúncio veio e clica "Veio" / "Faltou".
// Também lista as conversas em que a IA viu uma marcação combinada que ninguém lançou.
import { useState } from "react";
import { Link } from "react-router-dom";
import { supabase, msgErro } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useCarregar, ok, Aviso, Carregando } from "../components/ui";
import { fmtData, fmtHora } from "../lib/util";
import { SITUACOES_ANUNCIO, TIPOS_ANUNCIO } from "../components/AnuncioMarcacao";

type Linha = {
  id: string; conversa_id: string; paciente_nome: string; telefone: string | null; convenio: string | null; medico: string | null;
  inicio: string; tipo: string; situacao: string; conferido_por: string | null; conferido_como: string | null; lancado_por: string | null;
  origem: string | null; campanha: string | null; cidade: string | null;
};
type Esquecida = { conversa_id: string; contato: string; data_marcada: string | null; medico: string | null; visto_em: string };
type Retomar = { conversa_id: string; contato: string; catarata: boolean; ultima_do_paciente: string | null; ultima_da_clinica: string | null;
  situacao: "sem_resposta_da_clinica" | "paciente_parou"; sugestao: string; passou_24h: boolean;
  pagamento: "convenio" | "particular" | "nao_disse"; plano: string | null; aviso: string | null };

const hojeIso = () => new Date().toLocaleDateString("sv-SE");
const somaDias = (d: string, n: number) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toLocaleDateString("sv-SE"); };
const curto = (n: string | null) => (n ?? "").split(" ").slice(0, 2).join(" ");

export default function AnuncioPacientes() {
  const { eu } = useAuth();
  const podeConferir = eu?.funcao === "recepcao" || eu?.funcao === "admin";
  const [dia, setDia] = useState(somaDias(hojeIso(), -1));
  const [erro, setErro] = useState("");
  const lista = useCarregar(async () => ok(await supabase.rpc("anuncio_lista", { p_dia: dia })) as Linha[], [dia]);
  const esquecidas = useCarregar(async () => podeConferir ? ok(await supabase.rpc("anuncio_esquecidas")) as Esquecida[] : [], [podeConferir]);
  // Retomar hoje (0364): conversas de cirurgia da Central dos últimos 3 dias que estão se perdendo
  const retomar = useCarregar(async () => ok(await supabase.rpc("anuncio_retomar")) as Retomar[], []);
  const [copiado, setCopiado] = useState("");

  async function tirar(conversa: string) {
    setErro("");
    const { error } = await supabase.rpc("anuncio_retomar_tirar", { p_conversa: conversa });
    if (error) setErro(msgErro(error)); else retomar.recarregar();
  }

  async function marcar(l: Linha, situacao: string) {
    setErro("");
    const { error } = await supabase.from("anuncio_marcacoes").update({ situacao, conferido_como: situacao === "marcado" ? null : "manual" }).eq("id", l.id);
    if (error) setErro(msgErro(error)); else lista.recarregar();
  }

  const linhas = lista.dados ?? [];
  const faltam = linhas.filter((l) => l.situacao === "marcado").length;
  const nomeDia = dia === hojeIso() ? "hoje" : dia === somaDias(hojeIso(), -1) ? "ontem" : dia === somaDias(hojeIso(), 1) ? "amanhã" : fmtData(dia + "T12:00:00");

  return (
    <div className="pagina">
      <div className="cabecalho">
        <div>
          <h1>📣 Pacientes do anúncio</h1>
          <p className="sub">Pacientes do WhatsApp da Central (Google Ads) lançados com “📅 Marquei”. Confira na Micrologos e marque se vieram.</p>
        </div>
      </div>

      {(retomar.dados ?? []).length > 0 && (
        <div className="painel" style={{ borderColor: "#f04438", marginBottom: 12 }}>
          <h2 style={{ marginTop: 0 }}>🔁 Retomar hoje — pacientes de cirurgia se perdendo ({(retomar.dados ?? []).length})</h2>
          <p className="muted pequeno" style={{ marginTop: 0 }}>
            Conversas de <b>cirurgia</b> (catarata primeiro) dos últimos 3 dias que ainda não marcaram. Cada uma vale muito: abra e retome hoje.
            Se passou de 24 h da última mensagem do paciente, use “Chamar o paciente de novo” na conversa.
          </p>
          <table>
            <tbody>
              {(retomar.dados ?? []).map((r) => (
                <tr key={r.conversa_id}>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {r.situacao === "sem_resposta_da_clinica" ? <b style={{ color: "#b42318" }}>⏰ Esperando a clínica</b> : "💤 Parou de responder"}
                    <div className="muted pequeno">{r.catarata ? "catarata" : "cirurgia"}</div>
                    <div className="pequeno">{r.pagamento === "convenio" ? `💳 Convênio${r.plano ? `: ${r.plano}` : ""}` : r.pagamento === "particular" ? "💵 Particular" : "❔ Não disse"}</div>
                    {r.aviso && <div className="pequeno" style={{ color: "#b54708", fontWeight: 600 }}>{r.aviso}</div>}
                  </td>
                  <td><b>{r.contato}</b><div className="muted pequeno">
                    {r.ultima_do_paciente ? `paciente: ${fmtData(r.ultima_do_paciente)} ${fmtHora(r.ultima_do_paciente)}` : ""}
                    {r.ultima_da_clinica ? ` · clínica: ${fmtData(r.ultima_da_clinica)} ${fmtHora(r.ultima_da_clinica)}` : ""}</div></td>
                  <td className="pequeno">
                    {r.passou_24h && <div style={{ color: "#b42318", fontWeight: 600 }}>⚠️ Passou de 24 h: use primeiro “Chamar o paciente de novo” na conversa. A sugestão abaixo é para depois que o paciente responder.</div>}
                    {r.sugestao}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {r.situacao === "paciente_parou" && !r.passou_24h && (
                      <button className="mini" onClick={() => { void navigator.clipboard?.writeText(r.sugestao); setCopiado(r.conversa_id); }}>
                        {copiado === r.conversa_id ? "✔ Copiado" : "📋 Copiar sugestão"}
                      </button>
                    )}{" "}
                    <Link className="mini" to={`/central?conversa=${r.conversa_id}`}>💬 Abrir</Link>
                    {podeConferir && <>{" "}<button className="mini" title="Some da lista; volta se o paciente escrever de novo" onClick={() => tirar(r.conversa_id)}>✖ Tirar da lista</button></>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="painel linha" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button className="mini" onClick={() => setDia(somaDias(dia, -1))}>◀</button>
        {[-1, 0, 1].map((n) => {
          const d = somaDias(hojeIso(), n);
          return <button key={n} className={"mini" + (dia === d ? " primario" : "")} onClick={() => setDia(d)}>{n === -1 ? "Ontem" : n === 0 ? "Hoje" : "Amanhã"}</button>;
        })}
        <input type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} />
        <button className="mini" onClick={() => setDia(somaDias(dia, 1))}>▶</button>
      </div>

      <Aviso>{erro || lista.erro}</Aviso>
      <h2>Consultas de {nomeDia} {linhas.length > 0 && <span className="muted pequeno">· {linhas.length} paciente(s){faltam > 0 && dia < hojeIso() ? ` · faltam ${faltam} conferir` : ""}</span>}</h2>
      {lista.carregando ? <Carregando /> : !linhas.length ? <p className="muted">Nenhum paciente do anúncio lançado para {nomeDia}.</p> : (
        <div className="painel" style={{ overflowX: "auto" }}>
          <table>
            <thead><tr><th>Hora</th><th>Paciente</th><th>Médico</th><th>Tipo</th><th>Convênio</th><th>Veio?</th><th></th></tr></thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.id}>
                  <td>{fmtHora(l.inicio)}</td>
                  <td><b>{l.paciente_nome}</b>{l.cidade && <div className="muted pequeno">{l.cidade}{l.campanha ? ` · ${l.campanha}` : ""}</div>}</td>
                  <td>{curto(l.medico) || "—"}</td>
                  <td>{TIPOS_ANUNCIO[l.tipo] ?? l.tipo}</td>
                  <td>{l.convenio ?? "—"}</td>
                  <td>
                    {podeConferir ? (
                      <div className="linha" style={{ gap: 4, flexWrap: "nowrap" }}>
                        {(["veio", "faltou", "desmarcou"] as const).map((s) => (
                          <button key={s} className={"mini" + (l.situacao === s ? " primario" : "")} onClick={() => marcar(l, l.situacao === s ? "marcado" : s)}>
                            {SITUACOES_ANUNCIO[s]}
                          </button>
                        ))}
                      </div>
                    ) : SITUACOES_ANUNCIO[l.situacao]}
                    {l.conferido_por && <div className="muted pequeno">por {curto(l.conferido_por)}{l.conferido_como === "micrologos" ? " (Micrologos)" : ""}</div>}
                  </td>
                  <td><Link className="mini" to={`/central?conversa=${l.conversa_id}`}>💬 conversa</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {podeConferir && (esquecidas.dados ?? []).length > 0 && (
        <div className="painel" style={{ marginTop: 16, borderColor: "#fec84b" }}>
          <h2 style={{ marginTop: 0 }}>🤖 A IA viu marcação combinada que ninguém lançou</h2>
          <p className="muted pequeno">Abra a conversa e use o aviso amarelo (“✔ Lançar agora”) ou “✖ Não marcou”.</p>
          <ul>
            {(esquecidas.dados ?? []).map((e) => (
              <li key={e.conversa_id}>
                <Link to={`/central?conversa=${e.conversa_id}`}>{e.contato}</Link>
                {e.data_marcada && <> · para {fmtData(e.data_marcada + "T12:00:00")}</>}
                {e.medico && <> · {curto(e.medico)}</>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
