// Painel "Acesso só da clínica" (migração 0300) na tela Equipe: liga a trava, marca a internet da clínica e libera/recusa
// computadores. Só administração. Funciona de qualquer lugar (a dona libera de casa pelo celular ou computador).
import { useState } from "react";
import { supabase, msgErro } from "../lib/supabase";
import { useCarregar, ok, Aviso, Etiqueta } from "./ui";
import { fmtDataHora } from "../lib/util";

type Situacao = { ligada: boolean; meu_ip: string | null; redes: { ip: string; descricao: string | null; criado_em: string }[];
  horario_ligado: boolean; horarios: Record<string, [string, string]>; dentro_do_horario: boolean;
  sugestoes: { ip: string; pessoas: number; computadores: number; ultimo: string }[] };
const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

/** Horário de trabalho: fora dele, quem não tem "acesso de fora" não entra em lugar nenhum (migração 0305) */
function Horario({ s, chamar }: { s: Situacao; chamar: (fn: string, args: Record<string, unknown>, confirmar?: string) => void }) {
  const [h, setH] = useState<Record<string, [string, string]>>(s.horarios ?? {});
  const mudou = JSON.stringify(h) !== JSON.stringify(s.horarios ?? {});
  return (
    <div style={{ marginTop: 10 }}>
      <div className="linha" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <h3 style={{ margin: 0 }}>⏰ Só no horário de trabalho {s.horario_ligado ? <Etiqueta cor="verde">LIGADO</Etiqueta> : <Etiqueta cor="cinza">desligado</Etiqueta>}
          {s.horario_ligado && <span className="muted pequeno"> · agora: {s.dentro_do_horario ? "dentro do horário (liberado)" : "fora do horário (travado)"}</span>}</h3>
        {s.horario_ligado
          ? <button onClick={() => chamar("trava_horario", { p_ligado: false, p_horarios: null }, "Desligar a trava por horário? A equipe volta a entrar a qualquer hora.")}>Desligar</button>
          : <button className="primario" onClick={() => chamar("trava_horario", { p_ligado: true, p_horarios: h },
              "Ligar a trava por horário? Fora dos horários abaixo, quem não tem “Pode acessar de fora” não consegue entrar (nem na clínica).")}>Ligar</button>}
      </div>
      <p className="muted pequeno" style={{ margin: "4px 0" }}>Fora destes horários o login da equipe fica travado em qualquer lugar; no horário, destrava sozinho. Dia em branco = fechado.</p>
      <div className="grade" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", gap: 6 }}>
        {DIAS.map((d, i) => {
          const f = h[String(i)];
          return (
            <label key={d} className="pequeno" style={{ display: "flex", gap: 4, alignItems: "center" }}>
              <input type="checkbox" checked={!!f} onChange={(e) => { const n = { ...h }; if (e.target.checked) n[String(i)] = ["06:30", "20:00"]; else delete n[String(i)]; setH(n); }} />
              <span style={{ width: 62 }}>{d}</span>
              {f && <>
                <input type="time" value={f[0]} onChange={(e) => setH({ ...h, [String(i)]: [e.target.value, f[1]] })} style={{ width: 90 }} />
                <input type="time" value={f[1]} onChange={(e) => setH({ ...h, [String(i)]: [f[0], e.target.value] })} style={{ width: 90 }} />
              </>}
            </label>
          );
        })}
      </div>
      {mudou && <button className="mini primario" style={{ marginTop: 6 }} onClick={() => chamar("trava_horario", { p_ligado: null, p_horarios: h })}>Salvar horários</button>}
    </div>
  );
}
type Dispositivo = { id: string; descricao: string | null; ip: string | null; situacao: string; criado_em: string; ultimo_uso: string | null;
  profissionais: { nome: string } | null };

export function TravaAcesso() {
  const [erro, setErro] = useState("");
  const [verTodos, setVerTodos] = useState(false);
  const [pergunta, setPergunta] = useState<{ texto: string; fn: string; args: Record<string, unknown> } | null>(null);
  const [okMsg, setOkMsg] = useState("");
  const sit = useCarregar(async () => ok(await supabase.rpc("trava_situacao")) as Situacao, []);
  const disp = useCarregar(async () => ok(await supabase.from("dispositivos").select("id, descricao, ip, situacao, criado_em, ultimo_uso, profissionais(nome)")
    .order("criado_em", { ascending: false }).limit(300)) as unknown as Dispositivo[], []);
  const s = sit.dados;
  const lista = disp.dados ?? [];
  const pendentes = lista.filter((d) => d.situacao === "pendente");
  const redes = new Set((s?.redes ?? []).map((r) => r.ip));

  async function chamar(fn: string, args: Record<string, unknown>, confirmar?: string) {
    if (confirmar) { setPergunta({ texto: confirmar, fn, args }); return; }
    setErro(""); setOkMsg(""); setPergunta(null);
    const { error } = await supabase.rpc(fn, args);
    if (error) return setErro(msgErro(error));
    setOkMsg("Feito.");
    sit.recarregar(); disp.recarregar();
  }

  return (
    <div className="painel" style={{ marginBottom: 14 }}>
      <div className="linha" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <h2 style={{ margin: 0 }}>🔒 Acesso só da clínica {s && (s.ligada ? <Etiqueta cor="verde">LIGADO</Etiqueta> : <Etiqueta cor="cinza">desligado</Etiqueta>)}</h2>
        {s && (s.ligada
          ? <button onClick={() => chamar("trava_ligar", { p_ligada: false }, "Desligar a trava? Todos voltam a poder entrar de qualquer lugar.")}>Desligar</button>
          : <button className="primario" onClick={() => chamar("trava_ligar", { p_ligada: true },
              "Ligar a trava? Quem não tem “Pode acessar de fora da clínica” só entra em computador liberado.")}>Ligar a trava</button>)}
      </div>
      <p className="muted pequeno" style={{ margin: "6px 0" }}>
        Com a trava ligada, quem <b>não</b> tem a marcação “Pode acessar de fora da clínica” só usa o sistema em computador liberado.
        Computador que entra pela <b>internet da clínica</b> é liberado sozinho; os outros aparecem abaixo para você liberar ou recusar.
      </p>
      <Aviso>{erro || sit.erro || disp.erro}</Aviso>
      <Aviso tipo="ok">{okMsg}</Aviso>
      {pergunta && (
        <div className="painel" style={{ background: "var(--aviso-claro, #fffaeb)", margin: "8px 0" }}>
          <div style={{ marginBottom: 8 }}>{pergunta.texto}</div>
          <div className="linha" style={{ gap: 8 }}>
            <button className="primario" onClick={() => void chamar(pergunta.fn, pergunta.args)}>Sim, confirmar</button>
            <button onClick={() => setPergunta(null)}>Não</button>
          </div>
        </div>
      )}

      {s && <Horario key={JSON.stringify(s.horarios)} s={s} chamar={chamar} />}

      <h3 style={{ marginBottom: 4 }}>Internet da clínica</h3>
      {(s?.sugestoes ?? []).map((g) => (
        <div key={g.ip} className="painel" style={{ padding: 8, margin: "4px 0" }}>
          💡 A equipe está usando a internet <b>{g.ip}</b> ({g.pessoas} pessoas, {g.computadores} computadores, último uso {fmtDataHora(g.ultimo)}). Provavelmente é a da clínica.{" "}
          <button className="mini primario" onClick={() => chamar("rede_clinica_marcar", { p_ip: g.ip, p_descricao: "Internet da clínica" },
            `Confirmar que ${g.ip} é a internet da CLÍNICA? Os computadores dessa internet passam a entrar sem pedir liberação.`)}>É a da clínica</button>
        </div>
      ))}
      {(s?.redes ?? []).length === 0 && <p className="muted pequeno">Nenhuma marcada ainda.</p>}
      {(s?.redes ?? []).map((r) => (
        <div key={r.ip} className="linha" style={{ gap: 8 }}>
          <span>🌐 <b>{r.ip}</b> {r.descricao && <span className="muted">· {r.descricao}</span>}</span>
          <button className="mini sutil" onClick={() => chamar("rede_clinica_remover", { p_ip: r.ip }, `Tirar ${r.ip} da internet da clínica?`)}>remover</button>
        </div>
      ))}
      {s?.meu_ip && !redes.has(s.meu_ip) && (
        <div style={{ marginTop: 6 }}>
          <span className="pequeno">Sua internet agora: <b>{s.meu_ip}</b> </span>
          <button className="mini" onClick={() => chamar("rede_clinica_marcar", { p_ip: s.meu_ip, p_descricao: "Internet da clínica" },
            "Você está NA CLÍNICA agora, usando a internet da clínica? Todos os computadores desta internet vão entrar sem pedir liberação.")}>
            📍 Estou na clínica: esta é a internet da clínica</button>
        </div>
      )}

      <h3 style={{ marginBottom: 4 }}>Computadores aguardando liberação {pendentes.length > 0 && <Etiqueta cor="amarelo">{pendentes.length}</Etiqueta>}</h3>
      {pendentes.length === 0 && <p className="muted pequeno">Nenhum.</p>}
      {pendentes.map((d) => (
        <div key={d.id} className="linha" style={{ gap: 8, flexWrap: "wrap", padding: "4px 0", borderBottom: "1px solid var(--borda)" }}>
          <span style={{ flex: 1, minWidth: 220 }}><b>{d.profissionais?.nome ?? "—"}</b> · {d.descricao} · internet {d.ip ?? "?"} · {fmtDataHora(d.criado_em)}</span>
          <button className="mini primario" onClick={() => chamar("dispositivo_decidir", { p_id: d.id, p_situacao: "aprovado" })}>Liberar este computador</button>
          {d.ip && !redes.has(d.ip) && (
            <button className="mini" onClick={() => chamar("rede_clinica_marcar", { p_ip: d.ip, p_descricao: "Internet da clínica" },
              `A internet ${d.ip} é a da CLÍNICA? Todos os computadores dessa internet passam a entrar sem pedir liberação.`)}>
              É a internet da clínica (liberar todos dessa internet)</button>
          )}
          <button className="mini perigo" onClick={() => chamar("dispositivo_decidir", { p_id: d.id, p_situacao: "recusado" })}>Recusar</button>
        </div>
      ))}

      <button className="sutil pequeno" style={{ marginTop: 6 }} onClick={() => setVerTodos(!verTodos)}>{verTodos ? "Esconder" : "Ver"} computadores já liberados/recusados</button>
      {verTodos && lista.filter((d) => d.situacao !== "pendente").map((d) => (
        <div key={d.id} className="linha pequeno" style={{ gap: 8, padding: "3px 0" }}>
          <span style={{ flex: 1 }}>{d.situacao === "aprovado" ? "✅" : "⛔"} {d.profissionais?.nome ?? "—"} · {d.descricao} · internet {d.ip ?? "?"}
            {d.ultimo_uso && <span className="muted"> · último uso {fmtDataHora(d.ultimo_uso)}</span>}</span>
          {d.situacao === "aprovado"
            ? <button className="mini sutil" onClick={() => chamar("dispositivo_decidir", { p_id: d.id, p_situacao: "recusado" }, "Bloquear este computador?")}>bloquear</button>
            : <button className="mini sutil" onClick={() => chamar("dispositivo_decidir", { p_id: d.id, p_situacao: "aprovado" })}>liberar</button>}
        </div>
      ))}
    </div>
  );
}
