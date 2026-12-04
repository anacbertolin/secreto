// Pacientes do anúncio (Central / WhatsApp do Google Ads) — aba "Site e Google Ads", 04/12/2026, migração 0362.
// Enquanto a agenda é a da Micrologos, a telefonia marca lá E aperta "📅 Marquei" aqui (janelinha já preenchida),
// só para o sistema contar quem marcou e, no dia seguinte, quem veio. Não entra na agenda do sistema.
// A IA do assistente (de hora em hora) avisa em amarelo quando viu uma marcação combinada que ninguém lançou.
import { useState } from "react";
import { supabase, msgErro } from "../lib/supabase";
import { useCarregar, ok, Aviso, Modal, Campo } from "./ui";
import { fmtData, fmtHora } from "../lib/util";
import type { Conversa } from "../lib/whatsapp";

type Marcacao = { id: string; paciente_nome: string; inicio: string; situacao: string; tipo: string; profissionais: { nome: string } | null };
type Sugestao = { analise_id: string; data_marcada: string | null; profissional_id: string | null; tipo: string; evidencia: string | null };
type Medico = { id: string; nome: string };

export const TIPOS_ANUNCIO: Record<string, string> = {
  consulta: "Consulta", exame: "Exame", retorno: "Retorno", procedimento: "Procedimento", cirurgia: "Cirurgia",
};
export const SITUACOES_ANUNCIO: Record<string, string> = {
  marcado: "Marcado", veio: "✅ Veio", faltou: "❌ Faltou", desmarcou: "↩ Desmarcou",
};

const chaveDispensa = (id: string) => `anuncio-dispensada-${id}`;
function dispensada(id: string) { try { return localStorage.getItem(chaveDispensa(id)) === "1"; } catch { return false; } }
function dispensar(id: string) { try { localStorage.setItem(chaveDispensa(id), "1"); } catch { /* sem localStorage */ } }

export default function AnuncioMarcacao({ conversa: c, podeMarcar }: { conversa: Conversa; podeMarcar: boolean }) {
  const [aberta, setAberta] = useState<Partial<Sugestao> | null>(null);
  const [, setVersao] = useState(0);
  const marcacoes = useCarregar(async () => ok(await supabase.from("anuncio_marcacoes")
    .select("id, paciente_nome, inicio, situacao, tipo, profissionais:profissional_id(nome)")
    .eq("conversa_id", c.id).order("inicio", { ascending: false })) as unknown as Marcacao[], [c.id]);
  const sugestao = useCarregar(async () => podeMarcar
    ? ((ok(await supabase.rpc("anuncio_sugestao", { p_conversa: c.id })) as Sugestao[])[0] ?? null)
    : null, [c.id, podeMarcar]);
  if (c.setor !== "clinica") return null;

  const lista = marcacoes.dados ?? [];
  const sug = sugestao.dados;
  const mostrarSug = podeMarcar && !!sug && !dispensada(sug.analise_id);

  return (
    <div className="nao-imprimir" style={{ margin: "4px 0" }}>
      {lista.length > 0 && (
        <div className="pequeno" style={{ background: "#ecfdf3", border: "1px solid #abefc6", borderRadius: 6, padding: "4px 8px", marginBottom: 4 }}>
          📅 <b>Lançado no sistema:</b>{" "}
          {lista.map((m, i) => (
            <span key={m.id}>{i > 0 && " · "}{TIPOS_ANUNCIO[m.tipo] ?? m.tipo} {fmtData(m.inicio)} às {fmtHora(m.inicio)}
              {m.profissionais?.nome ? ` com ${m.profissionais.nome.split(" ").slice(0, 2).join(" ")}` : ""}
              {m.situacao !== "marcado" && <> ({SITUACOES_ANUNCIO[m.situacao]})</>}</span>
          ))}
        </div>
      )}
      {mostrarSug && sug && (
        <div className="aviso alerta" style={{ margin: "0 0 4px" }}>
          🤖 A IA viu nesta conversa uma {(TIPOS_ANUNCIO[sug.tipo] ?? "consulta").toLowerCase()} combinada
          {sug.data_marcada ? ` para ${fmtData(sug.data_marcada + "T12:00:00")}` : ""} que ainda não foi lançada aqui.
          {sug.evidencia && <div className="muted pequeno">“{sug.evidencia}”</div>}
          <div className="linha" style={{ gap: 6, marginTop: 4 }}>
            <button className="mini primario" onClick={() => setAberta(sug)}>✔ Lançar agora</button>
            <button className="mini" onClick={() => { dispensar(sug.analise_id); setVersao((v) => v + 1); }}>✖ Não marcou</button>
          </div>
        </div>
      )}
      {podeMarcar && (
        <button className="mini" title="Paciente do anúncio: depois de marcar na Micrologos, lance aqui para o sistema contar"
          onClick={() => setAberta({})}>📅 Marquei (anúncio)</button>
      )}
      {aberta && (
        <FormMarcacao conversa={c} sugestao={aberta} aoFechar={() => setAberta(null)}
          aoSalvar={() => { setAberta(null); marcacoes.recarregar(); sugestao.recarregar(); }} />
      )}
    </div>
  );
}

function FormMarcacao(props: { conversa: Conversa; sugestao: Partial<Sugestao>; aoFechar: () => void; aoSalvar: () => void }) {
  const c = props.conversa, s = props.sugestao;
  const medicos = useCarregar(async () => ok(await supabase.from("profissionais").select("id, nome")
    .eq("funcao", "medico").eq("ativo", true).order("nome")) as Medico[], []);
  const [nome, setNome] = useState(((c.pacientes ? (c.pacientes.nome_social || c.pacientes.nome) : c.nome_salvo || c.nome_contato) ?? "").trim());
  const [convenio, setConvenio] = useState("");
  const convenios = useCarregar(async () => ok(await supabase.from("convenios").select("id, nome")
    .eq("ativo", true).order("nome")) as { id: string; nome: string }[], []);
  const [medico, setMedico] = useState(s.profissional_id ?? "");
  const [dia, setDia] = useState(s.data_marcada ?? "");
  const [hora, setHora] = useState("");
  const [tipo, setTipo] = useState(s.tipo && TIPOS_ANUNCIO[s.tipo] ? s.tipo : "consulta");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    if (nome.trim().length < 2) return setErro("Escreva o nome do paciente.");
    if (!dia || !hora) return setErro("Escolha o dia e a hora.");
    if (!convenio) return setErro("Escolha o convênio (ou Particular).");
    setSalvando(true); setErro("");
    const { error } = await supabase.from("anuncio_marcacoes").insert({
      conversa_id: c.id, paciente_nome: nome.trim(), telefone: c.telefone, convenio: convenio === "particular" ? "Particular" : (convenios.dados ?? []).find((x) => x.id === convenio)?.nome ?? null,
      convenio_id: convenio === "particular" ? null : convenio,
      profissional_id: medico || null, inicio: new Date(`${dia}T${hora}:00-03:00`).toISOString(), tipo,
    });
    setSalvando(false);
    if (error) return setErro(msgErro(error));
    props.aoSalvar();
  }

  return (
    <Modal titulo="📅 Paciente do anúncio marcado" aoFechar={props.aoFechar}
      rodape={<><button onClick={props.aoFechar}>Cancelar</button><button className="primario" disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : "Salvar"}</button></>}>
      <p className="muted pequeno" style={{ marginTop: 0 }}>
        Marque normalmente na <b>Micrologos</b> e lance aqui também, só para o sistema contar os pacientes do anúncio.
        Isto <b>não</b> entra na agenda do sistema.
      </p>
      <Campo rotulo="Paciente"><input value={nome} onChange={(e) => setNome(e.target.value)} autoFocus={!nome} /></Campo>
      <div className="linha" style={{ gap: 8 }}>
        <Campo rotulo="Médico">
          <select value={medico} onChange={(e) => setMedico(e.target.value)}>
            <option value="">— escolha —</option>
            {(medicos.dados ?? []).map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Tipo">
          <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
            {Object.entries(TIPOS_ANUNCIO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Campo>
      </div>
      <div className="linha" style={{ gap: 8 }}>
        <Campo rotulo="Dia"><input type="date" value={dia} onChange={(e) => setDia(e.target.value)} /></Campo>
        <Campo rotulo="Hora"><input type="time" value={hora} step={300} onChange={(e) => setHora(e.target.value)} autoFocus={!!nome} /></Campo>
      </div>
      <Campo rotulo="Convênio (ou Particular)">
        <select value={convenio} onChange={(e) => setConvenio(e.target.value)}>
          <option value="">— escolha —</option>
          <option value="particular">Particular</option>
          {(convenios.dados ?? []).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
        </select>
      </Campo>
      <Aviso>{erro}</Aviso>
    </Modal>
  );
}
