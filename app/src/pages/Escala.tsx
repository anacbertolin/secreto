import { useEffect, useMemo, useState } from "react";
import { supabase, msgErro } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useCarregar, ok, Aviso, Carregando, Campo, Etiqueta, Modal } from "../components/ui";
import { fmtDataHora } from "../lib/util";
import {
  conferirEscala, diaSemana, emLicenca, diasDoMes, gerarEscala, horasDoDia, rotuloDia, NOMES_DIA, SIGLA_DIA, PAPEL,
  type AvisoEscala, type DiaEscala, type MembroEscala, type Papel, type RegrasEscala, type SetorEscala, type TipoDia,
} from "../lib/escala";
import { BotaoLayout, CalendarioPessoa, CalendarioSetor, usePreferenciaEscala } from "../components/EscalaCalendario";
import MontarTarefas from "./EscalaTarefas";
import { NOMES_TIPO, ICONE_TIPO, type TipoEscala, type TipoExtra, type Tarefa } from "../lib/escalaTarefas";

/**
 * Escala de folgas 5x2 (migração 0270). NÃO é ponto: diz quando cada um deve trabalhar.
 * - Minha escala: cada pessoa vê só a própria (depois de aprovada).
 * - Montar e aprovar: a coordenadora gera/ajusta a escala do mês do setor e envia; administração ou Luciano aprova.
 * - Cadastro: setores, quem está em cada setor, feriados e limite de horas (só quem aprova).
 */

interface Escala {
  id: string; setor_id: string; mes: string; status: "rascunho" | "enviada" | "aprovada"; avisos: AvisoEscala[];
  atualizado_em: string; enviado_em: string | null; aprovado_em: string | null; devolvido_motivo: string | null;
  montado_por: string | null; aprovado_por: string | null;
}
interface Feriado { id: string; data: string; nome: string; abrangencia: string }

const STATUS: Record<Escala["status"], { rotulo: string; cor: string }> = {
  rascunho: { rotulo: "Rascunho", cor: "cinza" },
  enviada: { rotulo: "Aguardando aprovação", cor: "amarelo" },
  aprovada: { rotulo: "Aprovada", cor: "verde" },
};

function mesAtual(delta = 0): string {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function nomeMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return new Date(a, m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}
const primeiroNome = (n: string) => n.split(" ").slice(0, 2).join(" ");

async function carregarBase() {
  const [setores, membros, feriados, regras, tipos] = await Promise.all([
    supabase.from("escala_setores").select("*").order("ordem"),
    supabase.from("escala_membros").select("id, setor_id, profissional_id, papel, ordem, licenca_inicio, licenca_fim, licenca_motivo, profissionais(nome)").order("ordem"),
    supabase.from("feriados").select("*").order("data"),
    supabase.from("escala_regras").select("*").maybeSingle(),
    supabase.from("escala_setor_tipos").select("setor_id, tipo, ordem").order("ordem"),
  ]);
  return {
    setores: ok(setores) as SetorEscala[],
    membros: (ok(membros) as unknown as (Omit<MembroEscala, "nome"> & { profissionais: { nome: string } | null })[])
      .map((m) => ({ ...m, nome: m.profissionais?.nome ?? "?" })) as MembroEscala[],
    feriados: ok(feriados) as Feriado[],
    regras: (ok(regras) ?? { horas_semana: 42, horas_semana_depois: 40, data_limite_depois: "2027-12-16" }) as RegrasEscala & { id?: string },
    setorTipos: ok(tipos) as { setor_id: string; tipo: TipoExtra; ordem: number }[],
  };
}

export default function Escala() {
  const { eu } = useAuth();
  const gestor = eu?.funcao === "admin" || !!eu?.escala_aprovar;
  const base = useCarregar(carregarBase, []);
  const coordeno = useMemo(
    () => (base.dados?.membros ?? []).filter((m) => m.papel === "coordenadora" && m.profissional_id === eu?.id).map((m) => m.setor_id),
    [base.dados, eu?.id],
  );
  const monta = gestor || coordeno.length > 0;
  const [aba, setAba] = useState<"minha" | "montar" | "cadastro">("minha");

  if (base.carregando && !base.dados) return <Carregando />;
  if (base.erro) return <Aviso>{base.erro}</Aviso>;
  return (
    <div>
      <h1 className="nao-imprimir">🕒 Ponto e escalas</h1>
      <p className="muted nao-imprimir" style={{ marginTop: -6 }}>
        Escala de folgas 5x2 (cada pessoa trabalha 5 dias e folga 2 por semana) e, conforme o setor, escalas do caixa, da agenda dos médicos, dos turnos e da conferência do caixa. A escala diz <b>quando</b> trabalhar; ela não substitui o ponto.
      </p>
      {monta && (
        <div className="abas nao-imprimir">
          <button className={aba === "minha" ? "ativa" : ""} onClick={() => setAba("minha")}>Minha escala</button>
          <button className={aba === "montar" ? "ativa" : ""} onClick={() => setAba("montar")}>{gestor ? "Montar e aprovar" : "Montar a escala do setor"}</button>
          {gestor && <button className={aba === "cadastro" ? "ativa" : ""} onClick={() => setAba("cadastro")}>Setores, pessoas e feriados</button>}
        </div>
      )}
      {aba === "minha" && <MinhaEscala />}
      {aba === "montar" && monta && base.dados && (
        <Montar base={base.dados} setoresPermitidos={gestor ? base.dados.setores.map((s) => s.id) : coordeno} gestor={gestor} />
      )}
      {aba === "cadastro" && gestor && base.dados && <Cadastro base={base.dados} aoMudar={base.recarregar} />}
    </div>
  );
}

// ---------------------------------------------------------------- Minha escala
function MinhaEscala() {
  const { eu } = useAuth();
  const [mes, setMes] = useState(mesAtual());
  const { dados, erro, carregando } = useCarregar(async () => {
    const dias = diasDoMes(mes);
    const r = await supabase.from("escala_dias").select("data, tipo, inicio, fim, escalas!inner(status, escala_setores(nome))")
      .eq("profissional_id", eu!.id).eq("escalas.status", "aprovada").gte("data", dias[0]).lte("data", dias[dias.length - 1]).order("data");
    const linhas = ok(r) as unknown as (DiaEscala & { escalas: { escala_setores: { nome: string } | null } })[];
    // escalas extras aprovadas (caixa, conferência, agenda, turno das 9h)
    const t = ok(await supabase.from("escala_tarefas").select("data, tarefa, profissional_id, medico_id, escalas!inner(status, escala_setores(turno2_inicio, turno2_fim))")
      .eq("profissional_id", eu!.id).eq("escalas.status", "aprovada").gte("data", dias[0]).lte("data", dias[dias.length - 1])) as unknown as
      (Tarefa & { escalas: { escala_setores: { turno2_inicio: string | null; turno2_fim: string | null } | null } })[];
    const medIds = [...new Set(t.filter((x) => x.medico_id).map((x) => x.medico_id!))];
    const meds = medIds.length ? (ok(await supabase.from("profissionais").select("id, nome").in("id", medIds)) as { id: string; nome: string }[]) : [];
    const extras = new Map<string, string[]>();
    const add = (d: string, x: string) => extras.set(d, [...(extras.get(d) ?? []), x]);
    for (const x of t) {
      if (x.tarefa === "caixa") add(x.data, "💵 Caixa");
      else if (x.tarefa === "conferencia") add(x.data, "🔎 Confere o caixa");
      else if (x.tarefa === "agenda") add(x.data, `📅 Agenda Dr(a). ${(meds.find((m) => m.id === x.medico_id)?.nome ?? "?").split(" ")[0]}`);
    }
    // turno das 9h: troca o horário do dia
    const dias2 = linhas.map((d) => {
      const tt = t.find((x) => x.tarefa === "turno2" && x.data === d.data);
      const st = tt?.escalas?.escala_setores;
      return tt && d.tipo === "trabalho" && st?.turno2_inicio ? { ...d, inicio: st.turno2_inicio, fim: st.turno2_fim } : d;
    });
    return { linhas: dias2, extras };
  }, [mes, eu?.id]);
  const feriados = useCarregar(async () => ok(await supabase.from("feriados").select("data, nome")) as { data: string; nome: string }[], []);
  const nomeFeriado = (d: string) => feriados.dados?.find((f) => f.data === d)?.nome;
  const linhas = dados?.linhas ?? [];
  const sabados = linhas.filter((d) => diaSemana(d.data) === 6 && d.tipo === "trabalho").length;
  const folgas = linhas.filter((d) => d.tipo === "folga" && diaSemana(d.data) !== 7).length;
  const pref = usePreferenciaEscala();

  return (
    <div className="painel escala-folha">
      <div className="linha nao-imprimir" style={{ gap: 10, alignItems: "end", flexWrap: "wrap" }}>
        <Campo rotulo="Mês"><input type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} /></Campo>
        {linhas[0]?.escalas?.escala_setores && <span className="muted">Setor: <b>{linhas[0].escalas.escala_setores.nome}</b></span>}
        <BotaoLayout layout={pref.layout} aoMudar={pref.setLayout} />
        {!!linhas.length && <button onClick={() => window.print()}>🖨️ Imprimir</button>}
      </div>
      <h2 className="so-imprimir-bloco" style={{ marginTop: 0 }}>Escala de {eu?.nome}</h2>
      {carregando ? <Carregando /> : erro ? <Aviso>{erro}</Aviso> : !linhas.length ? (
        <p className="vazio">A escala de {nomeMes(mes)} ainda não foi aprovada.</p>
      ) : (
        <>
          <p className="muted">Em {nomeMes(mes)}: <b>{sabados}</b> sábado(s) de trabalho e <b>{folgas}</b> folga(s) fora do domingo.</p>
          {pref.layout === "calendario" ? <CalendarioPessoa mes={mes} dias={linhas} nomeFeriado={nomeFeriado} extras={dados?.extras} /> : (
          <table className="tabela">
            <thead><tr><th>Dia</th><th>Situação</th><th>Horário</th><th>Tarefas</th></tr></thead>
            <tbody>
              {linhas.map((d) => (
                <tr key={d.data} style={d.tipo !== "trabalho" ? { background: "#f5f7f9" } : undefined}>
                  <td>{d.data.slice(8, 10)}/{d.data.slice(5, 7)} · {NOMES_DIA[diaSemana(d.data)]}</td>
                  <td>
                    {d.tipo === "trabalho" ? "Trabalho" : d.tipo === "licenca" ? <Etiqueta cor="roxo">Licença</Etiqueta> : d.tipo === "feriado" ? <Etiqueta cor="azul">Feriado{nomeFeriado(d.data) ? ` · ${nomeFeriado(d.data)}` : ""}</Etiqueta>
                      : <Etiqueta cor="verde">Folga</Etiqueta>}
                  </td>
                  <td>{d.tipo === "trabalho" ? `${d.inicio?.slice(0, 5)} às ${d.fim?.slice(0, 5)}` : "—"}</td>
                  <td>{(dados?.extras.get(d.data) ?? []).join(" · ")}</td>
                </tr>
              ))}
            </tbody>
          </table>)}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Montar e aprovar
type Base = Awaited<ReturnType<typeof carregarBase>>;

function Montar({ base, setoresPermitidos, gestor }: { base: Base; setoresPermitidos: string[]; gestor: boolean }) {
  const setores = base.setores.filter((s) => s.ativo && setoresPermitidos.includes(s.id));
  const [setorId, setSetorId] = useState(setores[0]?.id ?? "");
  const [mes, setMes] = useState(mesAtual(1));
  const setor = setores.find((s) => s.id === setorId);
  const tiposSetor = base.setorTipos.filter((t) => t.setor_id === setorId).map((t) => t.tipo);
  const temTurnos = tiposSetor.includes("turnos");
  const [tipoEsc, setTipoEsc] = useState<TipoEscala>("folgas");
  useEffect(() => { if (tipoEsc !== "folgas" && !tiposSetor.includes(tipoEsc)) setTipoEsc("folgas"); }, [setorId]); // eslint-disable-line react-hooks/exhaustive-deps
  const membros = useMemo(() => {
    const ordemPapel: Record<Papel, number> = { coordenadora: 0, rodizio: 1, fixo: 2 };
    return base.membros.filter((m) => m.setor_id === setorId).sort((a, b) => ordemPapel[a.papel] - ordemPapel[b.papel] || a.ordem - b.ordem);
  }, [base.membros, setorId]);
  const feriados = useMemo(() => new Set(base.feriados.map((f) => f.data)), [base.feriados]);
  const nomesProf = useCarregar(async () => ok(await supabase.from("profissionais").select("id, nome")) as { id: string; nome: string }[], []);
  const nomeDe = (id: string | null) => nomesProf.dados?.find((p) => p.id === id)?.nome ?? "";

  const pendentes = useCarregar(async () => gestor
    ? ok(await supabase.from("escalas").select("id, setor_id, mes, tipo, enviado_em").eq("status", "enviada").order("mes")) as { id: string; setor_id: string; mes: string; tipo: TipoEscala; enviado_em: string }[]
    : [], [gestor]);

  const atual = useCarregar(async () => {
    if (!setorId) return null;
    const e = ok(await supabase.from("escalas").select("*").eq("setor_id", setorId).eq("mes", `${mes}-01`).eq("tipo", "folgas").maybeSingle()) as Escala | null;
    const dias = e ? (ok(await supabase.from("escala_dias").select("profissional_id, data, tipo, inicio, fim").eq("escala_id", e.id)) as DiaEscala[]) : [];
    return { e, dias: dias.map((d) => ({ ...d, inicio: d.inicio?.slice(0, 5) ?? null, fim: d.fim?.slice(0, 5) ?? null })) };
  }, [setorId, mes]);

  const [grade, setGrade] = useState<DiaEscala[]>([]);
  const [mudou, setMudou] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [devolver, setDevolver] = useState(false);
  const [diaAberto, setDiaAberto] = useState<string | null>(null);
  const pref = usePreferenciaEscala();
  const nomeFeriado = (d: string) => base.feriados.find((f) => f.data === d)?.nome;
  useEffect(() => { setGrade(atual.dados?.dias ?? []); setMudou(false); }, [atual.dados]);

  const esc = atual.dados?.e ?? null;
  const podeEditar = !esc || esc.status === "rascunho" || (esc.status === "enviada" && gestor);
  const avisos = useMemo(() => (setor && grade.length ? conferirEscala(setor, membros, grade, mes, base.regras, { semTurno2: temTurnos }) : []), [setor, membros, grade, mes, base.regras, temTurnos]);
  const dias = diasDoMes(mes);
  const celula = (pid: string, data: string) => grade.find((d) => d.profissional_id === pid && d.data === data);

  function gerar() {
    if (!setor) return;
    if (grade.length && !confirm("Gerar de novo apaga os ajustes feitos à mão neste mês. Continuar?")) return;
    setGrade(gerarEscala(setor, membros, mes, feriados, { semTurno2: temTurnos }));
    setMudou(true);
    setMsg(null);
  }
  function mudarCelula(pid: string, data: string, valor: string) {
    if (!setor) return;
    const [tipo, inicio, fim] = valor.split("|") as [TipoDia, string?, string?];
    const novo: DiaEscala = { profissional_id: pid, data, tipo, inicio: tipo === "trabalho" ? inicio! : null, fim: tipo === "trabalho" ? fim! : null };
    setGrade((g) => [...g.filter((d) => !(d.profissional_id === pid && d.data === data)), novo]);
    setMudou(true);
  }
  function opcoes(data: string, atualD?: DiaEscala): { v: string; r: string }[] {
    if (!setor) return [];
    const ds = diaSemana(data);
    const o: { v: string; r: string }[] = [];
    if (ds === 6) o.push({ v: `trabalho|${setor.inicio_sabado.slice(0, 5)}|${setor.fim_sabado.slice(0, 5)}`, r: `${setor.inicio_sabado.slice(0, 5)}–${setor.fim_sabado.slice(0, 5)}` });
    else if (ds <= 5) {
      o.push({ v: `trabalho|${setor.inicio_semana.slice(0, 5)}|${setor.fim_semana.slice(0, 5)}`, r: `${setor.inicio_semana.slice(0, 5)}–${setor.fim_semana.slice(0, 5)}` });
      if (setor.turno2_inicio && setor.turno2_fim) o.push({ v: `trabalho|${setor.turno2_inicio.slice(0, 5)}|${setor.turno2_fim.slice(0, 5)}`, r: `${setor.turno2_inicio.slice(0, 5)}–${setor.turno2_fim.slice(0, 5)}` });
    }
    o.push({ v: "folga", r: "Folga" }, { v: "feriado", r: "Feriado" }, { v: "licenca", r: "Licença" });
    const cur = valorDe(atualD);
    if (atualD && !o.some((x) => x.v === cur)) o.unshift({ v: cur, r: `${atualD.inicio}–${atualD.fim}` });
    return o;
  }
  const valorDe = (d?: DiaEscala) => (!d ? "" : d.tipo === "trabalho" ? `trabalho|${d.inicio}|${d.fim}` : d.tipo);

  async function salvar(): Promise<string | null> {
    if (!setor) return null;
    const { data, error } = await supabase.rpc("escala_salvar", { p_setor: setor.id, p_mes: `${mes}-01`, p_dias: grade, p_avisos: avisos });
    if (error) { setMsg({ tipo: "erro", texto: msgErro(error) }); return null; }
    setMudou(false);
    return data as string;
  }
  async function acao(f: () => Promise<string | null | void>, sucesso: string) {
    setOcupado(true); setMsg(null);
    try { const r = await f(); if (r !== null) { setMsg({ tipo: "ok", texto: sucesso }); atual.recarregar(); pendentes.recarregar(); } }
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

  if (!setores.length) return <div className="painel vazio">Nenhum setor para você montar.</div>;
  return (
    <div>
      {gestor && (pendentes.dados?.length ?? 0) > 0 && (
        <div className="aviso alerta nao-imprimir">
          <b>Aguardando a sua aprovação:</b>{" "}
          {pendentes.dados!.map((p) => (
            <button key={p.id} className="mini" style={{ marginLeft: 6 }} onClick={() => { setSetorId(p.setor_id); setMes(p.mes.slice(0, 7)); setTipoEsc(p.tipo ?? "folgas"); }}>
              {base.setores.find((s) => s.id === p.setor_id)?.nome} · {NOMES_TIPO[p.tipo ?? "folgas"]} · {nomeMes(p.mes.slice(0, 7))}
            </button>
          ))}
        </div>
      )}
      <div className="painel nao-imprimir" style={{ marginBottom: 12 }}>
        <div className="linha" style={{ gap: 10, alignItems: "end", flexWrap: "wrap" }}>
          <Campo rotulo="Setor">
            <select value={setorId} onChange={(e) => setSetorId(e.target.value)}>
              {setores.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </select>
          </Campo>
          <Campo rotulo="Mês"><input type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} /></Campo>
          <BotaoLayout layout={pref.layout} aoMudar={pref.setLayout} />
        </div>
        {tiposSetor.length > 0 && (
          <div className="abas" style={{ marginTop: 12, marginBottom: 0 }}>
            {(["folgas", ...tiposSetor] as TipoEscala[]).map((t) => (
              <button key={t} className={tipoEsc === t ? "ativa" : ""} onClick={() => setTipoEsc(t)}>{ICONE_TIPO[t]} {NOMES_TIPO[t]}</button>
            ))}
          </div>
        )}
      </div>
      {tipoEsc !== "folgas" && setor ? (
        <MontarTarefas tipo={tipoEsc} setor={setor} membros={membros} mes={mes} gestor={gestor} feriados={feriados}
          nomeFeriado={nomeFeriado} layout={pref.layout} aoMudarAlgo={pendentes.recarregar} />
      ) : <>
      <div className="painel nao-imprimir">
        <div className="linha" style={{ gap: 10, alignItems: "end", flexWrap: "wrap" }}>
          <b>{ICONE_TIPO.folgas} {NOMES_TIPO.folgas}</b>
          {esc && <Etiqueta cor={STATUS[esc.status].cor}>{STATUS[esc.status].rotulo}</Etiqueta>}
          {mudou && <Etiqueta cor="amarelo">alterações não salvas</Etiqueta>}
          {pref.layout === "calendario" && (
            <label className="linha" style={{ gap: 4 }}>
              <input type="checkbox" checked={pref.mostrarTodos} onChange={(e) => pref.setMostrarTodos(e.target.checked)} /> mostrar todos com o horário
            </label>
          )}
        </div>
        {esc?.devolvido_motivo && esc.status === "rascunho" && <Aviso tipo="alerta">Devolvida para ajuste: {esc.devolvido_motivo}</Aviso>}
        {esc && (
          <p className="muted" style={{ fontSize: "0.85rem" }}>
            Montada por {nomeDe(esc.montado_por) || "—"} em {fmtDataHora(esc.atualizado_em)}
            {esc.enviado_em && <> · enviada em {fmtDataHora(esc.enviado_em)}</>}
            {esc.aprovado_em && <> · aprovada por {nomeDe(esc.aprovado_por)} em {fmtDataHora(esc.aprovado_em)}</>}
          </p>
        )}
        <div className="linha" style={{ gap: 8, flexWrap: "wrap", marginTop: 8 }}>
          {podeEditar && <button onClick={gerar} disabled={ocupado || !membros.length}>⚙️ Gerar escala automática</button>}
          {podeEditar && grade.length > 0 && <button onClick={() => acao(salvar, "Rascunho salvo.")} disabled={ocupado || !mudou}>💾 Salvar rascunho</button>}
          {podeEditar && grade.length > 0 && (!esc || esc.status === "rascunho") && <button className="primario" onClick={enviar} disabled={ocupado}>📤 Enviar para aprovação</button>}
          {gestor && grade.length > 0 && esc?.status !== "aprovada" && <button className="primario" onClick={aprovar} disabled={ocupado}>✅ Aprovar</button>}
          {gestor && esc && esc.status !== "rascunho" && <button onClick={() => setDevolver(true)} disabled={ocupado}>{esc.status === "aprovada" ? "↩️ Reabrir para ajuste" : "↩️ Devolver para ajuste"}</button>}
          {grade.length > 0 && <button onClick={() => window.print()}>🖨️ Imprimir</button>}
        </div>
        {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}
      </div>

      {atual.carregando ? <Carregando /> : atual.erro ? <Aviso>{atual.erro}</Aviso> : !grade.length ? (
        <div className="painel vazio nao-imprimir">Ainda não há escala de {nomeMes(mes)} para este setor. Clique em “Gerar escala automática”.</div>
      ) : setor && (
        <div className="painel escala-folha">
          <h2 style={{ marginTop: 0 }}>Escala · {setor.nome} · <span style={{ textTransform: "capitalize" }}>{nomeMes(mes)}</span></h2>
          {pref.layout === "calendario" ? (
            <>
              {podeEditar && <p className="muted nao-imprimir" style={{ marginTop: -6 }}>Para mudar um dia, clique nele.</p>}
              <CalendarioSetor mes={mes} setor={setor} membros={membros} grade={grade} nomeFeriado={nomeFeriado}
                mostrarTodos={pref.mostrarTodos} aoClicarDia={podeEditar ? setDiaAberto : undefined} />
            </>
          ) : (
          <div className="escala-grade-rolagem">
            <table className="escala-grade">
              <thead>
                <tr>
                  <th className="escala-nome">Pessoa</th>
                  {dias.map((d) => {
                    const ds = diaSemana(d);
                    return <th key={d} className={feriados.has(d) ? "fer" : ds >= 6 ? "fds" : ""} title={NOMES_DIA[ds]}>{Number(d.slice(8))}<br />{SIGLA_DIA[ds]}</th>;
                  })}
                  <th>Sáb.</th>
                </tr>
              </thead>
              <tbody>
                {membros.map((m) => (
                  <tr key={m.profissional_id}>
                    <td className="escala-nome">{primeiroNome(m.nome)}{m.papel === "coordenadora" && <span className="muted"> (coord.)</span>}{m.licenca_inicio && emLicenca(m, dias[dias.length - 1]) && <span className="muted"> (licença)</span>}</td>
                    {dias.map((d) => {
                      const c = celula(m.profissional_id, d);
                      const cls = !c ? "" : c.tipo === "folga" ? "folga" : c.tipo === "feriado" ? "fer" : c.tipo === "licenca" ? "lic" : c.inicio !== setor.inicio_semana.slice(0, 5) && diaSemana(d) <= 5 ? "t2" : "";
                      return (
                        <td key={d} className={cls}>
                          {podeEditar ? (
                            <select className="escala-cel nao-imprimir" value={valorDe(c)} onChange={(e) => mudarCelula(m.profissional_id, d, e.target.value)} title={`${primeiroNome(m.nome)} · ${NOMES_DIA[diaSemana(d)]} ${d.slice(8)}/${d.slice(5, 7)}`}>
                              {!c && <option value="">—</option>}
                              {opcoes(d, c).map((o) => <option key={o.v} value={o.v}>{o.r}</option>)}
                            </select>
                          ) : null}
                          <span className={podeEditar ? "so-imprimir" : ""}>{rotuloDia(c)}</span>
                        </td>
                      );
                    })}
                    <td style={{ textAlign: "center" }}>{grade.filter((d) => d.profissional_id === m.profissional_id && d.tipo === "trabalho" && diaSemana(d.data) === 6).length}</td>
                  </tr>
                ))}
                <tr className="escala-total">
                  <td className="escala-nome">Trabalhando</td>
                  {dias.map((d) => <td key={d}>{diaSemana(d) === 7 || feriados.has(d) ? "" : grade.filter((x) => x.data === d && x.tipo === "trabalho").length}</td>)}
                  <td />
                </tr>
              </tbody>
            </table>
          </div>)}
          {pref.layout === "tabela" && <p className="muted" style={{ fontSize: "0.82rem" }}>
            Legenda: “8–17” = trabalha das 8h às 17h (1 h de almoço) · “8–12” = sábado · F = folga · Fer = feriado (clínica fechada) · Lic = licença.
            {setor.turno2_inicio && <> Células destacadas: turno das {setor.turno2_inicio.slice(0, 5)} às {setor.turno2_fim?.slice(0, 5)}.</>}
          </p>}
          <Horas setor={setor} membros={membros} grade={grade} />
          <div className="nao-imprimir">
            {avisos.length ? (
              <Aviso tipo="alerta"><b>Avisos ({avisos.length}):</b><ul style={{ margin: "6px 0 0 18px" }}>{avisos.map((a, i) => <li key={i}>{a.texto}</li>)}</ul></Aviso>
            ) : <Aviso tipo="ok">Todas as regras conferidas: mínimo de pessoas, 2 descansos por semana e limite de horas.</Aviso>}
          </div>
        </div>
      )}
      </>}
      {diaAberto && setor && (
        <Modal titulo={`${NOMES_DIA[diaSemana(diaAberto)]}, ${diaAberto.slice(8)}/${diaAberto.slice(5, 7)}`} aoFechar={() => setDiaAberto(null)}
          rodape={<button className="primario" onClick={() => setDiaAberto(null)}>Pronto</button>}>
          <table className="tabela">
            <tbody>
              {membros.map((m) => {
                const c = celula(m.profissional_id, diaAberto);
                return (
                  <tr key={m.profissional_id}>
                    <td>{m.nome.split(" ").slice(0, 2).join(" ")}{m.papel === "coordenadora" && <span className="muted"> (coord.)</span>}</td>
                    <td>
                      <select value={valorDe(c)} onChange={(e) => mudarCelula(m.profissional_id, diaAberto, e.target.value)}>
                        {!c && <option value="">—</option>}
                        {opcoes(diaAberto, c).map((o) => <option key={o.v} value={o.v}>{o.v.startsWith("trabalho") ? `Trabalha ${o.r}` : o.r}</option>)}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="muted" style={{ fontSize: "0.85rem" }}>As mudanças entram na hora na escala. Depois clique em “💾 Salvar rascunho”.</p>
        </Modal>
      )}
      {devolver && esc && (
        <DevolverModal aoFechar={() => setDevolver(false)} reabrir={esc.status === "aprovada"}
          aoConfirmar={(motivo) => acao(async () => { ok(await supabase.rpc("escala_devolver", { p_id: esc.id, p_motivo: motivo })); setDevolver(false); }, "Escala devolvida para ajuste.")} />
      )}
    </div>
  );
}

function Horas({ setor, membros, grade }: { setor: SetorEscala; membros: MembroEscala[]; grade: DiaEscala[] }) {
  const total = (pid: string) => grade.filter((d) => d.profissional_id === pid).reduce((s, d) => s + horasDoDia(d, setor), 0);
  return (
    <p className="muted" style={{ fontSize: "0.82rem" }}>
      Horas no mês: {membros.map((m) => `${primeiroNome(m.nome)} ${total(m.profissional_id).toLocaleString("pt-BR")} h`).join(" · ")}
    </p>
  );
}

function DevolverModal({ aoFechar, aoConfirmar, reabrir }: { aoFechar: () => void; aoConfirmar: (motivo: string) => void; reabrir: boolean }) {
  const [motivo, setMotivo] = useState("");
  return (
    <Modal titulo={reabrir ? "Reabrir a escala para ajuste" : "Devolver a escala para ajuste"} aoFechar={aoFechar}
      rodape={<><button onClick={aoFechar}>Cancelar</button><button className="primario" disabled={!motivo.trim()} onClick={() => aoConfirmar(motivo)}>Confirmar</button></>}>
      {reabrir && <p>Enquanto estiver reaberta, a escala some de “Minha escala” dos funcionários até ser aprovada de novo.</p>}
      <Campo rotulo="Motivo (fica registrado)"><textarea rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo>
    </Modal>
  );
}

// ---------------------------------------------------------------- Cadastro (quem aprova)
function Cadastro({ base, aoMudar }: { base: Base; aoMudar: () => void }) {
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const profs = useCarregar(async () => ok(await supabase.from("profissionais").select("id, nome, funcao, escala_aprovar, agenda_recurso, ativo").eq("ativo", true).order("nome")) as
    { id: string; nome: string; funcao: string; escala_aprovar: boolean; agenda_recurso: boolean | null }[], []);
  async function feito(p: PromiseLike<{ error: unknown }>, texto = "Salvo.") {
    const { error } = await p;
    if (error) setMsg({ tipo: "erro", texto: msgErro(error) });
    else { setMsg({ tipo: "ok", texto }); aoMudar(); }
  }
  const semSetor = (profs.dados ?? []).filter((p) => !p.agenda_recurso && p.funcao !== "medico" && !base.membros.some((m) => m.profissional_id === p.id));
  const aprovadores = (profs.dados ?? []).filter((p) => p.funcao === "admin" || p.escala_aprovar).map((p) => p.nome);

  return (
    <div className="grade" style={{ gap: 16 }}>
      {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}
      <div className="painel">
        <h2 style={{ marginTop: 0 }}>Regras gerais</h2>
        <p className="muted">Quem aprova a escala: <b>{aprovadores.join(", ") || "—"}</b>. Cada coordenadora monta a do seu setor.</p>
        <RegrasForm regras={base.regras} aoSalvar={(v) => feito(supabase.from("escala_regras").update(v).eq("id", base.regras.id!))} />
      </div>
      {base.setores.map((s) => (
        <SetorForm key={s.id} setor={s} membros={base.membros.filter((m) => m.setor_id === s.id)} semSetor={semSetor}
          aoSalvar={(v) => feito(supabase.from("escala_setores").update({ ...v, atualizado_em: new Date().toISOString() }).eq("id", s.id))}
          aoMembro={(id, v) => feito(supabase.from("escala_membros").update(v).eq("id", id))}
          aoIncluir={(pid, papel) => feito(supabase.from("escala_membros").insert({ setor_id: s.id, profissional_id: pid, papel, ordem: 99 }), "Pessoa incluída.")}
          aoTirar={(id) => confirm("Tirar esta pessoa do setor? As escalas já salvas continuam como estão.") && feito(supabase.from("escala_membros").delete().eq("id", id), "Pessoa retirada do setor.")} />
      ))}
      <Feriados feriados={base.feriados}
        aoIncluir={(f) => feito(supabase.from("feriados").insert(f), "Feriado incluído.")}
        aoTirar={(id) => confirm("Apagar este feriado?") && feito(supabase.from("feriados").delete().eq("id", id), "Feriado apagado.")} />
    </div>
  );
}

function RegrasForm({ regras, aoSalvar }: { regras: RegrasEscala; aoSalvar: (v: Partial<RegrasEscala>) => void }) {
  const [f, setF] = useState({ ...regras });
  return (
    <div className="linha" style={{ gap: 10, alignItems: "end", flexWrap: "wrap" }}>
      <Campo rotulo="Limite de horas por semana (transição)"><input type="number" step="0.5" value={f.horas_semana} onChange={(e) => setF({ ...f, horas_semana: Number(e.target.value) })} style={{ width: 90 }} /></Campo>
      <Campo rotulo="Limite definitivo"><input type="number" step="0.5" value={f.horas_semana_depois} onChange={(e) => setF({ ...f, horas_semana_depois: Number(e.target.value) })} style={{ width: 90 }} /></Campo>
      <Campo rotulo="Vale a partir de"><input type="date" value={f.data_limite_depois} onChange={(e) => setF({ ...f, data_limite_depois: e.target.value })} /></Campo>
      <button onClick={() => aoSalvar({ horas_semana: f.horas_semana, horas_semana_depois: f.horas_semana_depois, data_limite_depois: f.data_limite_depois })}>Salvar</button>
    </div>
  );
}

function SetorForm(props: {
  setor: SetorEscala; membros: MembroEscala[]; semSetor: { id: string; nome: string }[];
  aoSalvar: (v: Partial<SetorEscala>) => void; aoMembro: (id: string, v: Partial<MembroEscala>) => void;
  aoIncluir: (pid: string, papel: Papel) => void; aoTirar: (id: string) => void;
}) {
  const { setor } = props;
  const [f, setF] = useState({ ...setor });
  const [novo, setNovo] = useState("");
  const t = (v: string | null) => (v ?? "").slice(0, 5);
  const ordenados = [...props.membros].sort((a, b) => a.papel.localeCompare(b.papel) || a.ordem - b.ordem);
  return (
    <div className="painel">
      <h2 style={{ marginTop: 0 }}>{setor.nome}</h2>
      <div className="linha" style={{ gap: 10, alignItems: "end", flexWrap: "wrap" }}>
        <Campo rotulo="Nome"><input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Campo>
        <Campo rotulo="Trabalha no sábado?">
          <select value={f.trabalha_sabado ? "s" : "n"} onChange={(e) => setF({ ...f, trabalha_sabado: e.target.value === "s" })}><option value="s">Sim</option><option value="n">Não</option></select>
        </Campo>
        <Campo rotulo="Mínimo no sábado"><input type="number" min={0} value={f.min_sabado} onChange={(e) => setF({ ...f, min_sabado: Number(e.target.value) })} style={{ width: 70 }} /></Campo>
        <Campo rotulo="Mínimo seg a sex"><input type="number" min={0} value={f.min_semana} onChange={(e) => setF({ ...f, min_semana: Number(e.target.value) })} style={{ width: 70 }} /></Campo>
        <Campo rotulo="Quem trabalha no sábado folga na">
          <span className="linha" style={{ gap: 6 }}>
            {[1, 2, 3, 4, 5].map((d) => (
              <label key={d} style={{ display: "inline-flex", gap: 3, alignItems: "center" }}>
                <input type="checkbox" checked={f.folga_dias.includes(d)} onChange={(e) => setF({ ...f, folga_dias: e.target.checked ? [...f.folga_dias, d].sort() : f.folga_dias.filter((x) => x !== d) })} />
                {NOMES_DIA[d].slice(0, 3)}
              </label>
            ))}
          </span>
        </Campo>
      </div>
      <div className="linha" style={{ gap: 10, alignItems: "end", flexWrap: "wrap", marginTop: 8 }}>
        <Campo rotulo="Seg a sex: entra"><input type="time" value={t(f.inicio_semana)} onChange={(e) => setF({ ...f, inicio_semana: e.target.value })} /></Campo>
        <Campo rotulo="sai"><input type="time" value={t(f.fim_semana)} onChange={(e) => setF({ ...f, fim_semana: e.target.value })} /></Campo>
        <Campo rotulo="Almoço (min)"><input type="number" min={0} value={f.almoco_min} onChange={(e) => setF({ ...f, almoco_min: Number(e.target.value) })} style={{ width: 70 }} /></Campo>
        <Campo rotulo="Sábado: entra"><input type="time" value={t(f.inicio_sabado)} onChange={(e) => setF({ ...f, inicio_sabado: e.target.value })} /></Campo>
        <Campo rotulo="sai"><input type="time" value={t(f.fim_sabado)} onChange={(e) => setF({ ...f, fim_sabado: e.target.value })} /></Campo>
        <Campo rotulo="2º turno: entra"><input type="time" value={t(f.turno2_inicio)} onChange={(e) => setF({ ...f, turno2_inicio: e.target.value || null })} /></Campo>
        <Campo rotulo="sai"><input type="time" value={t(f.turno2_fim)} onChange={(e) => setF({ ...f, turno2_fim: e.target.value || null })} /></Campo>
        <Campo rotulo="Mínimo no 2º turno"><input type="number" min={0} value={f.turno2_min} onChange={(e) => setF({ ...f, turno2_min: Number(e.target.value) })} style={{ width: 70 }} /></Campo>
        <button onClick={() => props.aoSalvar({
          nome: f.nome.trim(), trabalha_sabado: f.trabalha_sabado, min_sabado: f.min_sabado, min_semana: f.min_semana, folga_dias: f.folga_dias,
          inicio_semana: f.inicio_semana, fim_semana: f.fim_semana, almoco_min: f.almoco_min, inicio_sabado: f.inicio_sabado, fim_sabado: f.fim_sabado,
          turno2_inicio: f.turno2_inicio || null, turno2_fim: f.turno2_fim || null, turno2_min: f.turno2_min,
        })}>Salvar regras do setor</button>
      </div>
      <table className="tabela" style={{ marginTop: 12 }}>
        <thead><tr><th>Pessoa</th><th>Papel</th><th>Ordem no rodízio</th><th>Licença / afastamento</th><th /></tr></thead>
        <tbody>
          {ordenados.map((m) => (
            <tr key={m.id}>
              <td>{m.nome}</td>
              <td>
                <select value={m.papel} onChange={(e) => props.aoMembro(m.id!, { papel: e.target.value as Papel })}>
                  {(Object.keys(PAPEL) as Papel[]).map((p) => <option key={p} value={p}>{PAPEL[p]}</option>)}
                </select>
              </td>
              <td><input type="number" defaultValue={m.ordem} style={{ width: 70 }} onBlur={(e) => Number(e.target.value) !== m.ordem && props.aoMembro(m.id!, { ordem: Number(e.target.value) })} /></td>
              <td>
                <span className="linha" style={{ gap: 4, flexWrap: "nowrap" }}>
                  <input type="date" title="Começa em" defaultValue={m.licenca_inicio ?? ""} onBlur={(e) => (e.target.value || null) !== (m.licenca_inicio ?? null) && props.aoMembro(m.id!, { licenca_inicio: e.target.value || null, ...(e.target.value ? {} : { licenca_fim: null }) })} />
                  <span className="muted">até</span>
                  <input type="date" title="Volta (vazio = sem data)" defaultValue={m.licenca_fim ?? ""} disabled={!m.licenca_inicio} onBlur={(e) => (e.target.value || null) !== (m.licenca_fim ?? null) && props.aoMembro(m.id!, { licenca_fim: e.target.value || null })} />
                </span>
                {m.licenca_inicio && <span className="muted" style={{ fontSize: "0.78rem" }}>{m.licenca_fim ? "" : "sem data de volta · "}apague a data de início quando voltar</span>}
              </td>
              <td><button className="mini" onClick={() => props.aoTirar(m.id!)}>Tirar do setor</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {props.semSetor.length > 0 && (
        <div className="linha" style={{ gap: 8, marginTop: 8, alignItems: "center", flexWrap: "wrap" }}>
          <select value={novo} onChange={(e) => setNovo(e.target.value)}>
            <option value="">Incluir pessoa…</option>
            {props.semSetor.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
          <button className="mini" disabled={!novo} onClick={() => { props.aoIncluir(novo, setor.trabalha_sabado ? "rodizio" : "fixo"); setNovo(""); }}>Incluir</button>
        </div>
      )}
    </div>
  );
}

function Feriados({ feriados, aoIncluir, aoTirar }: { feriados: Feriado[]; aoIncluir: (f: Omit<Feriado, "id">) => void; aoTirar: (id: string) => void }) {
  const [f, setF] = useState({ data: "", nome: "", abrangencia: "municipal" });
  const hoje = new Date().toISOString().slice(0, 10);
  return (
    <div className="painel">
      <h2 style={{ marginTop: 0 }}>Feriados (clínica fechada)</h2>
      <p className="muted">No feriado a clínica fecha para todos. Se cair na folga de alguém, a folga não muda (decisão da administração).</p>
      <table className="tabela">
        <thead><tr><th>Data</th><th>Feriado</th><th>Tipo</th><th /></tr></thead>
        <tbody>
          {feriados.filter((x) => x.data >= hoje.slice(0, 7) + "-01").map((x) => (
            <tr key={x.id}>
              <td>{x.data.slice(8, 10)}/{x.data.slice(5, 7)}/{x.data.slice(0, 4)} · {NOMES_DIA[diaSemana(x.data)]}</td>
              <td>{x.nome}</td><td>{x.abrangencia}</td>
              <td><button className="mini" onClick={() => aoTirar(x.id)}>Apagar</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="linha" style={{ gap: 8, marginTop: 8, alignItems: "end", flexWrap: "wrap" }}>
        <Campo rotulo="Data"><input type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></Campo>
        <Campo rotulo="Nome"><input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="ex.: Aniversário de Nova Iguaçu" /></Campo>
        <Campo rotulo="Tipo">
          <select value={f.abrangencia} onChange={(e) => setF({ ...f, abrangencia: e.target.value })}>
            <option value="nacional">nacional</option><option value="estadual">estadual (RJ)</option><option value="municipal">municipal (Nova Iguaçu)</option><option value="clinica">só da clínica</option>
          </select>
        </Campo>
        <button disabled={!f.data || !f.nome.trim()} onClick={() => { aoIncluir({ ...f, nome: f.nome.trim() }); setF({ data: "", nome: "", abrangencia: "municipal" }); }}>Incluir feriado</button>
      </div>
    </div>
  );
}
