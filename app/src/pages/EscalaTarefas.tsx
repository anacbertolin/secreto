import { useEffect, useMemo, useState } from "react";
import { supabase, msgErro } from "../lib/supabase";
import { useCarregar, ok, Aviso, Carregando, Etiqueta, Modal } from "../components/ui";
import { fmtDataHora } from "../lib/util";
import { diaSemana, diasDoMes, NOMES_DIA, type AvisoEscala, type DiaEscala, type MembroEscala, type SetorEscala } from "../lib/escala";
import {
  clinicaAbre, conferirTarefas, gerarTarefas, presentesNoDia, NOMES_TIPO, ICONE_TIPO, TAREFA_DO_TIPO,
  type Tarefa, type TipoExtra,
} from "../lib/escalaTarefas";
import { Moldura, type LayoutEscala } from "../components/EscalaCalendario";

/**
 * Montar as escalas extras (migração 0274): caixa e agenda dos médicos (recepção principal),
 * turnos e conferência do caixa (atendimento ao telefone). Usa a escala de folgas do mesmo mês.
 */

interface EscalaCab {
  id: string; status: "rascunho" | "enviada" | "aprovada"; atualizado_em: string; enviado_em: string | null;
  aprovado_em: string | null; devolvido_motivo: string | null; montado_por: string | null; aprovado_por: string | null;
}
const STATUS: Record<EscalaCab["status"], { rotulo: string; cor: string }> = {
  rascunho: { rotulo: "Rascunho", cor: "cinza" },
  enviada: { rotulo: "Aguardando aprovação", cor: "amarelo" },
  aprovada: { rotulo: "Aprovada", cor: "verde" },
};
const curto = (n: string) => n.split(" ")[0];
const fmtD = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
function somaDias(iso: string, n: number) {
  const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}

export default function MontarTarefas(props: {
  tipo: TipoExtra; setor: SetorEscala; membros: MembroEscala[]; mes: string; gestor: boolean;
  feriados: Set<string>; nomeFeriado: (d: string) => string | undefined; layout: LayoutEscala; aoMudarAlgo: () => void;
}) {
  const { tipo, setor, membros, mes, gestor, feriados } = props;
  const tarefa = TAREFA_DO_TIPO[tipo];
  const dias = diasDoMes(mes);

  const dados = useCarregar(async () => {
    const [folgaCab, cab] = await Promise.all([
      supabase.from("escalas").select("id, status").eq("setor_id", setor.id).eq("mes", `${mes}-01`).eq("tipo", "folgas").maybeSingle(),
      supabase.from("escalas").select("*").eq("setor_id", setor.id).eq("mes", `${mes}-01`).eq("tipo", tipo).maybeSingle(),
    ]);
    const f = ok(folgaCab) as { id: string; status: string } | null;
    const e = ok(cab) as EscalaCab | null;
    const folgas = f ? (ok(await supabase.from("escala_dias").select("profissional_id, data, tipo, inicio, fim").eq("escala_id", f.id)) as DiaEscala[]) : [];
    const tarefas = e ? (ok(await supabase.from("escala_tarefas").select("data, tarefa, profissional_id, medico_id").eq("escala_id", e.id)) as Tarefa[]) : [];
    let medicosDia = new Map<string, string[]>();
    let medicos: { id: string; nome: string }[] = [];
    if (tipo === "agenda") {
      medicos = ok(await supabase.from("profissionais").select("id, nome").eq("funcao", "medico").eq("ativo", true).not("agenda_recurso", "is", true).order("nome")) as { id: string; nome: string }[];
      // médicos de cada dia pela agenda; dia sem agenda marcada ainda: os que costumam atender naquele dia da semana (últimas 8 semanas)
      const r = ok(await supabase.rpc("escala_medicos_dia", { p_de: somaDias(dias[0], -56), p_ate: dias[dias.length - 1] })) as { data: string; medico_id: string }[];
      const porData = new Map<string, Set<string>>();
      for (const x of r) porData.set(x.data, new Set([...(porData.get(x.data) ?? []), x.medico_id]));
      const porDiaSemana = new Map<number, Set<string>>();
      for (const [d, set] of porData) if (d < dias[0]) for (const m of set) porDiaSemana.set(diaSemana(d), new Set([...(porDiaSemana.get(diaSemana(d)) ?? []), m]));
      for (const d of dias.filter((x) => clinicaAbre(x, feriados))) {
        const lista = porData.get(d) ?? porDiaSemana.get(diaSemana(d)) ?? new Set<string>();
        medicosDia.set(d, [...lista].sort((a, b) => (medicos.find((m) => m.id === a)?.nome ?? "").localeCompare(medicos.find((m) => m.id === b)?.nome ?? "")));
      }
    }
    return { folgaStatus: f?.status ?? null, folgas, e, tarefas, medicosDia, medicos };
  }, [setor.id, mes, tipo]);

  const nomesProf = useCarregar(async () => ok(await supabase.from("profissionais").select("id, nome")) as { id: string; nome: string }[], []);
  const nomeDe = (id: string | null) => nomesProf.dados?.find((p) => p.id === id)?.nome ?? "";
  const nomeMedico = (id: string) => {
    const n = dados.dados?.medicos.find((m) => m.id === id)?.nome ?? nomeDe(id);
    return n ? `Dr(a). ${curto(n)}` : "?";
  };

  const [lista, setLista] = useState<Tarefa[]>([]);
  const [mudou, setMudou] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [diaAberto, setDiaAberto] = useState<string | null>(null);
  const [devolver, setDevolver] = useState<string | null>(null);
  useEffect(() => { setLista(dados.dados?.tarefas ?? []); setMudou(false); }, [dados.dados]);

  const esc = dados.dados?.e ?? null;
  const folgas = dados.dados?.folgas ?? [];
  const medicosDia = dados.dados?.medicosDia ?? new Map<string, string[]>();
  const podeEditar = !esc || esc.status === "rascunho" || (esc.status === "enviada" && gestor);
  const avisos: AvisoEscala[] = useMemo(() => (dados.dados ? conferirTarefas(tipo, setor, membros, folgas, lista, mes, feriados, medicosDia, nomeMedico) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dados.dados, lista, membros, setor, mes, tipo]);
  const nomeM = (pid: string) => curto(membros.find((m) => m.profissional_id === pid)?.nome ?? nomeDe(pid) ?? "?");
  const doDia = (d: string) => lista.filter((t) => t.data === d);
  const medicosDoDia = (d: string) => [...new Set([...(medicosDia.get(d) ?? []), ...doDia(d).filter((t) => t.medico_id).map((t) => t.medico_id!)])];
  const medicosDoMes = [...new Set(dias.flatMap(medicosDoDia))].sort((a, b) => nomeMedico(a).localeCompare(nomeMedico(b)));

  function gerar() {
    if (!folgas.length) return setMsg({ tipo: "erro", texto: "Monte primeiro a escala de folgas deste mês (aba Folgas)." });
    if (lista.length && !confirm("Gerar de novo apaga os ajustes feitos à mão neste mês. Continuar?")) return;
    setLista(gerarTarefas(tipo, setor, membros, folgas, mes, feriados, medicosDia));
    setMudou(true); setMsg(null);
  }
  function trocar(data: string, novo: Tarefa[], filtro: (t: Tarefa) => boolean) {
    setLista((l) => [...l.filter((t) => !(t.data === data && filtro(t))), ...novo]);
    setMudou(true);
  }
  async function salvar(): Promise<string | null> {
    const { data, error } = await supabase.rpc("escala_tarefas_salvar", { p_setor: setor.id, p_mes: `${mes}-01`, p_tipo: tipo, p_tarefas: lista, p_avisos: avisos });
    if (error) { setMsg({ tipo: "erro", texto: msgErro(error) }); return null; }
    setMudou(false);
    return data as string;
  }
  async function acao(f: () => Promise<string | null | void>, sucesso: string) {
    setOcupado(true); setMsg(null);
    try { const r = await f(); if (r !== null) { setMsg({ tipo: "ok", texto: sucesso }); dados.recarregar(); props.aoMudarAlgo(); } }
    catch (e) { setMsg({ tipo: "erro", texto: msgErro(e) }); }
    finally { setOcupado(false); }
  }
  const enviar = () => acao(async () => {
    if (avisos.length && !confirm(`A escala tem ${avisos.length} aviso(s). Enviar assim mesmo?`)) return null;
    const id = mudou || !esc ? await salvar() : esc.id;
    if (!id) return null;
    ok(await supabase.rpc("escala_enviar", { p_id: id }));
  }, "Escala enviada para aprovação.");
  const aprovar = () => acao(async () => {
    if (avisos.length && !confirm(`A escala tem ${avisos.length} aviso(s). Aprovar assim mesmo?`)) return null;
    const id = mudou || !esc ? await salvar() : esc.id;
    if (!id) return null;
    ok(await supabase.rpc("escala_aprovar", { p_id: id }));
  }, "Escala aprovada. Cada pessoa já vê a sua em “Minha escala”.");

  if (dados.carregando && !dados.dados) return <Carregando />;
  if (dados.erro) return <Aviso>{dados.erro}</Aviso>;

  // o que aparece num dia (calendário e lista)
  function conteudoDia(d: string) {
    const t = doDia(d);
    if (tipo === "agenda") return medicosDoDia(d).map((med) => {
      const r = t.find((x) => x.medico_id === med);
      return <div key={med} className="escala-cal-linha"><small>{nomeMedico(med)}</small> → <b>{r ? nomeM(r.profissional_id) : "—"}</b></div>;
    });
    if (tipo === "turnos") return diaSemana(d) === 6 ? <small className="muted">sábado 8h–12h</small>
      : <><div className="escala-cal-rotulo hora">das 9h às 18h</div>{t.length ? t.map((x) => <span key={x.profissional_id} className="escala-cal-pessoa">{nomeM(x.profissional_id)}</span>) : <small className="muted">—</small>}</>;
    return t.length ? t.map((x) => <span key={x.profissional_id} className="escala-cal-pessoa"><b>{nomeM(x.profissional_id)}</b></span>) : <small className="muted">—</small>;
  }
  const contagem = membros.map((m) => ({ m, n: lista.filter((t) => t.profissional_id === m.profissional_id).length }));

  return (
    <div>
      <div className="painel nao-imprimir">
        <div className="linha" style={{ gap: 8, flexWrap: "wrap" }}>
          {esc && <Etiqueta cor={STATUS[esc.status].cor}>{STATUS[esc.status].rotulo}</Etiqueta>}
          {mudou && <Etiqueta cor="amarelo">alterações não salvas</Etiqueta>}
          <span className="muted" style={{ fontSize: "0.85rem" }}>
            Escala de folgas deste mês: <b>{dados.dados?.folgaStatus === "aprovada" ? "aprovada" : dados.dados?.folgaStatus ? "ainda não aprovada (pode mudar)" : "não montada"}</b>
          </span>
        </div>
        {esc?.devolvido_motivo && esc.status === "rascunho" && <Aviso tipo="alerta">Devolvida para ajuste: {esc.devolvido_motivo}</Aviso>}
        {esc && (
          <p className="muted" style={{ fontSize: "0.85rem" }}>
            Montada por {nomeDe(esc.montado_por) || "—"} em {fmtDataHora(esc.atualizado_em)}
            {esc.aprovado_em && <> · aprovada por {nomeDe(esc.aprovado_por)} em {fmtDataHora(esc.aprovado_em)}</>}
          </p>
        )}
        {tipo === "agenda" && <p className="muted" style={{ fontSize: "0.85rem", marginTop: 0 }}>Os médicos de cada dia vêm da agenda. Em dia ainda sem agenda marcada, o sistema usa os médicos que costumam atender naquele dia da semana. Dá para incluir ou tirar médico clicando no dia.</p>}
        <div className="linha" style={{ gap: 8, flexWrap: "wrap", marginTop: 8 }}>
          {podeEditar && <button onClick={gerar} disabled={ocupado}>⚙️ Gerar automático</button>}
          {podeEditar && lista.length > 0 && <button onClick={() => acao(salvar, "Rascunho salvo.")} disabled={ocupado || !mudou}>💾 Salvar rascunho</button>}
          {podeEditar && lista.length > 0 && (!esc || esc.status === "rascunho") && <button className="primario" onClick={enviar} disabled={ocupado}>📤 Enviar para aprovação</button>}
          {gestor && lista.length > 0 && esc?.status !== "aprovada" && <button className="primario" onClick={aprovar} disabled={ocupado}>✅ Aprovar</button>}
          {gestor && esc && esc.status !== "rascunho" && <button onClick={() => setDevolver("")} disabled={ocupado}>{esc.status === "aprovada" ? "↩️ Reabrir para ajuste" : "↩️ Devolver para ajuste"}</button>}
          {lista.length > 0 && <button onClick={() => window.print()}>🖨️ Imprimir</button>}
        </div>
        {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}
      </div>

      {!lista.length ? (
        <div className="painel vazio nao-imprimir">Ainda não há escala de {NOMES_TIPO[tipo].toLowerCase()} neste mês. {folgas.length ? "Clique em “Gerar automático”." : "Monte primeiro a escala de folgas (aba Folgas)."}</div>
      ) : (
        <div className="painel escala-folha">
          <h2 style={{ marginTop: 0 }}>{ICONE_TIPO[tipo]} {NOMES_TIPO[tipo]} · {setor.nome}</h2>
          {props.layout === "calendario" ? (
            <>
              {podeEditar && <p className="muted nao-imprimir" style={{ marginTop: -6 }}>Para mudar um dia, clique nele.</p>}
              <Moldura mes={mes}>
                {(d) => {
                  const ds = diaSemana(d);
                  if (ds === 7) return { classe: "dom", corpo: null };
                  if (feriados.has(d)) return { classe: "fer", corpo: <><b>FERIADO</b>{props.nomeFeriado(d) && <small>{props.nomeFeriado(d)}</small>}</> };
                  return { classe: ds === 6 ? "sab" : "", corpo: conteudoDia(d), aoClicar: podeEditar ? () => setDiaAberto(d) : undefined };
                }}
              </Moldura>
            </>
          ) : (
            <div className="escala-grade-rolagem">
              <table className="tabela">
                <thead>
                  <tr>
                    <th>Dia</th>
                    {tipo === "agenda" ? medicosDoMes.map((m) => <th key={m}>{nomeMedico(m)}</th>)
                      : <th>{tipo === "turnos" ? "Das 9h às 18h" : tipo === "caixa" ? "Fica com o caixa" : "Confere o caixa"}</th>}
                    {podeEditar && <th className="nao-imprimir" />}
                  </tr>
                </thead>
                <tbody>
                  {dias.filter((d) => clinicaAbre(d, feriados) && !(tipo === "turnos" && diaSemana(d) === 6)).map((d) => (
                    <tr key={d}>
                      <td>{fmtD(d)} · {NOMES_DIA[diaSemana(d)]}</td>
                      {tipo === "agenda" ? medicosDoMes.map((m) => {
                        const r = doDia(d).find((x) => x.medico_id === m);
                        return <td key={m}>{r ? nomeM(r.profissional_id) : medicosDoDia(d).includes(m) ? "—" : ""}</td>;
                      }) : <td>{doDia(d).map((x) => nomeM(x.profissional_id)).join(", ") || "—"}</td>}
                      {podeEditar && <td className="nao-imprimir"><button className="mini" onClick={() => setDiaAberto(d)}>Mudar</button></td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="muted" style={{ fontSize: "0.82rem" }}>
            No mês: {contagem.map(({ m, n }) => `${curto(m.nome)} ${n}`).join(" · ")}
          </p>
          <div className="nao-imprimir">
            {avisos.length ? (
              <Aviso tipo="alerta"><b>Avisos ({avisos.length}):</b><ul style={{ margin: "6px 0 0 18px" }}>{avisos.map((a, i) => <li key={i}>{a.texto}</li>)}</ul></Aviso>
            ) : <Aviso tipo="ok">Tudo conferido: todos os dias cobertos e ninguém escalado em dia de folga.</Aviso>}
          </div>
        </div>
      )}

      {diaAberto && (
        <DiaModal data={diaAberto} tipo={tipo} membros={membros} folgas={folgas} lista={doDia(diaAberto)} tarefa={tarefa}
          medicos={dados.dados?.medicos ?? []} medicosDoDia={medicosDoDia(diaAberto)} nomeMedico={nomeMedico}
          aoTrocar={(novo, filtro) => trocar(diaAberto, novo, filtro)} aoFechar={() => setDiaAberto(null)} />
      )}
      {devolver !== null && esc && (
        <Modal titulo={esc.status === "aprovada" ? "Reabrir a escala para ajuste" : "Devolver a escala para ajuste"} aoFechar={() => setDevolver(null)}
          rodape={<><button onClick={() => setDevolver(null)}>Cancelar</button>
            <button className="primario" disabled={!devolver.trim()} onClick={() => acao(async () => { ok(await supabase.rpc("escala_devolver", { p_id: esc.id, p_motivo: devolver })); setDevolver(null); }, "Escala devolvida para ajuste.")}>Confirmar</button></>}>
          <label className="campo">Motivo (fica registrado)<textarea rows={3} value={devolver} onChange={(e) => setDevolver(e.target.value)} /></label>
        </Modal>
      )}
    </div>
  );
}

function DiaModal(props: {
  data: string; tipo: TipoExtra; membros: MembroEscala[]; folgas: DiaEscala[]; lista: Tarefa[]; tarefa: Tarefa["tarefa"];
  medicos: { id: string; nome: string }[]; medicosDoDia: string[]; nomeMedico: (id: string) => string;
  aoTrocar: (novo: Tarefa[], filtro: (t: Tarefa) => boolean) => void; aoFechar: () => void;
}) {
  const { data, tipo, membros, tarefa } = props;
  const presentes = new Set(presentesNoDia(membros, props.folgas, data).map((m) => m.profissional_id));
  const [extraMedico, setExtraMedico] = useState("");
  const opcoesPessoa = (atual?: string) => (
    <>
      <option value="">— ninguém —</option>
      {membros.map((m) => (
        <option key={m.profissional_id} value={m.profissional_id} disabled={!presentes.has(m.profissional_id) && m.profissional_id !== atual}>
          {m.nome.split(" ").slice(0, 2).join(" ")}{presentes.has(m.profissional_id) ? "" : " (de folga)"}
        </option>
      ))}
    </>
  );
  return (
    <Modal titulo={`${NOMES_DIA[diaSemana(data)]}, ${fmtD(data)}`} aoFechar={props.aoFechar} rodape={<button className="primario" onClick={props.aoFechar}>Pronto</button>}>
      {(tipo === "caixa" || tipo === "conferencia") && (
        <label className="campo">{tipo === "caixa" ? "Quem fica com o caixa" : "Quem confere o caixa"}
          <select value={props.lista[0]?.profissional_id ?? ""} onChange={(e) => props.aoTrocar(e.target.value ? [{ data, tarefa, profissional_id: e.target.value }] : [], () => true)}>
            {opcoesPessoa(props.lista[0]?.profissional_id)}
          </select>
        </label>
      )}
      {tipo === "turnos" && (
        <div>
          <p style={{ marginTop: 0 }}>Marque quem fica <b>das 9h às 18h</b>. Quem não estiver marcado fica das 8h às 17h.</p>
          {membros.map((m) => {
            const marcado = props.lista.some((t) => t.profissional_id === m.profissional_id);
            return (
              <label key={m.profissional_id} className="linha" style={{ gap: 6, opacity: presentes.has(m.profissional_id) ? 1 : 0.5 }}>
                <input type="checkbox" checked={marcado} disabled={!presentes.has(m.profissional_id) && !marcado}
                  onChange={(e) => props.aoTrocar(e.target.checked ? [{ data, tarefa, profissional_id: m.profissional_id }] : [], (t) => t.profissional_id === m.profissional_id)} />
                {m.nome.split(" ").slice(0, 2).join(" ")}{presentes.has(m.profissional_id) ? "" : " (de folga)"}
              </label>
            );
          })}
        </div>
      )}
      {tipo === "agenda" && (
        <div>
          <table className="tabela">
            <tbody>
              {props.medicosDoDia.map((med) => {
                const r = props.lista.find((t) => t.medico_id === med);
                return (
                  <tr key={med}>
                    <td>{props.nomeMedico(med)}</td>
                    <td>
                      <select value={r?.profissional_id ?? ""} onChange={(e) => props.aoTrocar(e.target.value ? [{ data, tarefa, profissional_id: e.target.value, medico_id: med }] : [], (t) => t.medico_id === med)}>
                        {opcoesPessoa(r?.profissional_id)}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="linha" style={{ gap: 6, marginTop: 8 }}>
            <select value={extraMedico} onChange={(e) => setExtraMedico(e.target.value)}>
              <option value="">Incluir médico neste dia…</option>
              {props.medicos.filter((m) => !props.medicosDoDia.includes(m.id)).map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select>
            <select disabled={!extraMedico} value="" onChange={(e) => { if (e.target.value) { props.aoTrocar([{ data, tarefa, profissional_id: e.target.value, medico_id: extraMedico }], (t) => t.medico_id === extraMedico); setExtraMedico(""); } }}>
              <option value="">…com quem cuida</option>
              {membros.filter((m) => presentes.has(m.profissional_id)).map((m) => <option key={m.profissional_id} value={m.profissional_id}>{m.nome.split(" ").slice(0, 2).join(" ")}</option>)}
            </select>
          </div>
          <p className="muted" style={{ fontSize: "0.82rem" }}>Para tirar um médico do dia, escolha “— ninguém —”.</p>
        </div>
      )}
    </Modal>
  );
}
