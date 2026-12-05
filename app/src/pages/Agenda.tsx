import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useCarregar, ok, Aviso, Carregando } from "../components/ui";
import { NovoAgendamento, DetalheAgendamento, type ModoAgendamento } from "../components/AgendamentoModais";
import { BuscaPaciente, type PacienteResumo } from "../components/ui";
import { Lembretes } from "./WhatsApp";
import { FormPaciente } from "./Pacientes";
import { Link } from "react-router-dom";
import { CirurgiaVendidaAgenda } from "./VendasOrientacao";
import { whatsapp } from "../lib/whatsapp";
import { MiniCalendario, ResumoAgendamento, NOTAS_RAPIDAS } from "../components/AgendaTopo";
import { WhatsAppRapido, type PacienteWA } from "../components/WhatsAppRapido";
import { podeResponderSetor } from "../lib/whatsapp";
import { Modal } from "../components/ui";
import {
  listaAgendas, listaConvenios, listaLocais, nomeAgenda, ehAgendaOrientacao, colunaDoAgendamento, SELECT_AGENDA,
  type Agendamento, type Horario, type Bloqueio,
} from "../lib/dados";
import { STATUS_AGENDA, TIPOS_AGENDA, fmtData, fmtDataLonga, fmtHora, inicioDoDia, isoDia, somaDias, nomeExibicao } from "../lib/util";
import { msgErro } from "../lib/supabase";
import { AvisoCaixaOrientacao } from "../components/AvisoCaixaOrientacao";
import { ProcedimAgenda, ContaPacienteAgenda } from "../components/ContaAgenda";

// minutos por linha da grade: 15 (médicos); 10 quando só a agenda da Orientação Cirúrgica está na tela
const PASSO_PADRAO = 15;

// Filtro de período (pedido da dona, 23/11): manhã até 12h, tarde 12h–18h, noite depois das 18h
const PERIODOS: Record<string, { rotulo: string; de: number; ate: number }> = {
  dia: { rotulo: "Dia todo", de: 0, ate: 24 * 60 },
  manha: { rotulo: "Manhã", de: 0, ate: 12 * 60 },
  tarde: { rotulo: "Tarde", de: 12 * 60, ate: 18 * 60 },
  noite: { rotulo: "Noite", de: 18 * 60, ate: 24 * 60 },
};

function lerPreferencia(chave: string, padrao: string) {
  try { return localStorage.getItem("agenda." + chave) ?? padrao; } catch { return padrao; }
}
function gravarPreferencia(chave: string, valor: string) {
  try { localStorage.setItem("agenda." + chave, valor); } catch { /* sem armazenamento */ }
}

function minutosDoDia(t: string) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export default function Agenda() {
  const { eu } = useAuth();
  const [dia, setDia] = useState(() => inicioDoDia(new Date()));
  // Médico abre na própria agenda; quem atende a orientação abre na agenda da Orientação Cirúrgica
  const [filtro, setFiltro] = useState<string>(eu?.funcao === "medico" ? eu.id : ehAgendaOrientacao(eu) ? "orientacao" : "todos");
  const [novo, setNovo] = useState<null | { profissional_id?: string; inicio?: Date; duracao?: number; local_id?: string | null; encaixe?: boolean; paciente?: PacienteResumo; tipo?: string }>(null);
  const [aberto, setAberto] = useState<Agendamento | null>(null);
  // WhatsApp do paciente numa janela por cima (pedido da Alessandra, 26/11)
  const [waPaciente, setWaPaciente] = useState<PacienteWA | null>(null);
  const podeWA = podeResponderSetor(eu, "orientacao") || podeResponderSetor(eu, "clinica");
  const [modoAbrir, setModoAbrir] = useState<ModoAgendamento>("");
  // Lista com abas (estilo Micrologos) é o padrão desde 03/12/2026 (pedido da dona); a grade continua num botão
  const [visao, setVisaoBruta] = useState<"grade" | "lista">(() => (lerPreferencia("visao2", "lista") === "grade" ? "grade" : "lista"));
  const setVisao = (v: "grade" | "lista") => { setVisaoBruta(v); gravarPreferencia("visao2", v); };
  const [soDoDia, setSoDoDia] = useState(true);
  // Busca rápida dentro da lista e ordem (hora ou A–Z) — pedido da dona, 03/12/2026
  const [filtroTexto, setFiltroTexto] = useState("");
  const [ordem, setOrdem] = useState<"hora" | "nome">("hora");
  // Tamanho da letra da lista: cada pessoa escolhe (A− A A+), guardado no login (migração 0320; pedido da dona, 03/12/2026)
  const [fonte, setFonteBruta] = useState<"p" | "m" | "g">(() => (lerPreferencia("fonte", "m") as "p" | "m" | "g"));
  useEffect(() => {
    if (!eu?.id) return;
    supabase.from("agenda_preferencias").select("tamanho_fonte").eq("profissional_id", eu.id).maybeSingle()
      .then(({ data }) => { if (data?.tamanho_fonte) { setFonteBruta(data.tamanho_fonte as "p" | "m" | "g"); gravarPreferencia("fonte", data.tamanho_fonte); } });
  }, [eu?.id]);
  function setFonte(v: "p" | "m" | "g") {
    setFonteBruta(v);
    gravarPreferencia("fonte", v);
    if (eu?.id) supabase.from("agenda_preferencias").upsert({ profissional_id: eu.id, tamanho_fonte: v, atualizado_em: new Date().toISOString() }, { onConflict: "profissional_id" }).then(() => undefined);
  }
  const [periodo, setPeriodo] = useState("dia");
  const [mostrarVagos, setMostrarVagos] = useState(false);
  const [confirmacoes, setConfirmacoes] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [busca, setBusca] = useState<{ paciente: PacienteResumo; ags: Agendamento[] } | null>(null);
  const { pode } = useAuth();
  const podeWhats = pode("recepcao", "admin") && (eu?.funcao === "admin" || eu?.atende_central !== false);
  // Procedim. e Fatura: funcionários que faturam (médicos não) — migração 0230
  const podeFaturar = pode("recepcao", "faturamento", "admin");
  const [janelaConta, setJanelaConta] = useState<"" | "procedim" | "conta">("");
  // coluna $ da Micrologos: particular que já chegou → ✓ pago no caixa / ✗ ainda não faturado (migração 0231)
  const marcaPagamento = (a: Agendamento) => {
    if (!podeFaturar || a.convenio_id || a.tipo === "orientacao" || !["chegou", "em_atendimento", "atendido"].includes(a.status)) return null;
    return doDia.dados?.pagos.has(a.id)
      ? <span title="Particular faturado e pago no caixa" style={{ color: "#2e7d32", fontWeight: 700 }}> ✓$</span>
      : <span title="Particular ainda não faturado no caixa" style={{ color: "#c62828", fontWeight: 700 }}> ✗$</span>;
  };
  const [selecionado, setSelecionado] = useState<Agendamento | null>(null);
  const [versao, setVersao] = useState(0); // força o calendário de 3 meses a recontar a ocupação
  const [editObs, setEditObs] = useState<{ profissional_id: string; nome: string; texto: string } | null>(null);

  const base = useCarregar(async () => {
    const [medicos, convenios, locais, equipe] = await Promise.all([
      listaAgendas(), listaConvenios(), listaLocais(),
      supabase.from("profissionais").select("id, nome").then((r) => ok(r) as { id: string; nome: string }[]),
    ]);
    return { medicos, convenios, locais, equipe };
  }, []);

  const doDia = useCarregar(async () => {
    const fimDia = somaDias(dia, 1);
    const [ags, hors, blqs, obs] = await Promise.all([
      supabase.from("agendamentos").select(SELECT_AGENDA).gte("inicio", dia.toISOString()).lt("inicio", fimDia.toISOString()).order("inicio"),
      supabase.from("horarios_profissional").select("*").eq("ativo", true).eq("dia_semana", dia.getDay()),
      supabase.from("bloqueios_agenda").select("*").eq("ativo", true).lt("inicio", fimDia.toISOString()).gt("fim", dia.toISOString()),
      supabase.from("agenda_obs_dia").select("profissional_id, texto").eq("dia", isoDia(dia)),
    ]);
    const d = isoDia(dia);
    const horarios = (ok(hors) as Horario[]).filter((h) => (!h.vigente_de || h.vigente_de <= d) && (!h.vigente_ate || h.vigente_ate >= d));
    const obsDia = new Map((ok(obs) as { profissional_id: string; texto: string }[]).map((o) => [o.profissional_id, o.texto]));
    const lista = ok(ags) as Agendamento[];
    // faturado = alguma guia da conta conferida (TISS verde) → nome sublinhado na agenda, como na Micrologos
    const faturados = new Set<string>();
    const pagos = new Set<string>(); // particular já faturado no caixa (coluna $ ✓)
    if (podeFaturar && lista.length) {
      const ids = lista.map((a) => a.id);
      for (let i = 0; i < ids.length; i += 150) {
        const r = await supabase.from("contas").select("agendamento_id, status, convenio_id").in("agendamento_id", ids.slice(i, i + 150)).in("status", ["pronta", "faturada", "paga", "glosada"]);
        for (const c of (r.data ?? []) as { agendamento_id: string; status: string; convenio_id: string | null }[]) {
          faturados.add(c.agendamento_id);
          if (c.status === "paga" && !c.convenio_id) pagos.add(c.agendamento_id);
        }
      }
    }
    return { ags: lista, horarios, bloqueios: ok(blqs) as Bloqueio[], obsDia, faturados, pagos };
  }, [dia.getTime()]);

  const medicos = base.dados?.medicos ?? [];
  const colunas = filtro === "todos" ? medicos
    : filtro === "orientacao" ? medicos.filter((m) => ehAgendaOrientacao(m))
    : medicos.filter((m) => m.id === filtro);
  // agendamento de qualquer pessoa da orientação aparece na coluna única da Orientação Cirúrgica
  const colDe = (profissionalId: string) => colunaDoAgendamento(medicos, profissionalId);
  const PASSO = colunas.length > 0 && colunas.every((c) => ehAgendaOrientacao(c)) ? 10 : PASSO_PADRAO;
  // o resumo acompanha as alterações do dia (ex.: depois de marcar a chegada)
  const sel = selecionado ? (doDia.dados?.ags.find((a) => a.id === selecionado.id) ?? null) : null;
  const nomeDe = (id?: string | null) => base.dados?.equipe.find((x) => x.id === id)?.nome ?? "";
  function recarregar() {
    doDia.recarregar();
    setVersao((v) => v + 1);
  }
  async function salvarObs() {
    if (!editObs) return;
    const t = editObs.texto.trim();
    const r = t
      ? await supabase.from("agenda_obs_dia").upsert({ profissional_id: editObs.profissional_id, dia: isoDia(dia), texto: t }, { onConflict: "profissional_id,dia" })
      : await supabase.from("agenda_obs_dia").delete().eq("profissional_id", editObs.profissional_id).eq("dia", isoDia(dia));
    if (r.error) return alert(msgErro(r.error));
    setEditObs(null);
    doDia.recarregar();
  }
  const [mostrarCancelados, setMostrarCancelados] = useState(false);

  // Dois cliques no paciente = cadastro do paciente numa janela (pedido da dona, 02/12/2026), em qualquer status
  const [cadastro, setCadastro] = useState<Agendamento | null>(null);

  function abrir(a: Agendamento, modo: ModoAgendamento = "") {
    setModoAbrir(modo);
    setAberto(a);
  }

  // ---------- Botões rápidos (agem no paciente selecionado, sem abrir o agendamento) ----------
  async function mudar(campos: Record<string, unknown>, textoOk: string, alvo: Agendamento | null = sel) {
    if (!alvo) return;
    setAviso(null);
    setOcupado(true);
    const { error } = await supabase.from("agendamentos").update(campos).eq("id", alvo.id);
    setOcupado(false);
    if (error) return setAviso({ tipo: "erro", texto: msgErro(error) });
    setAviso({ tipo: "ok", texto: textoOk });
    // deu chegada → abre o cadastro do paciente para conferir/completar (pedido da dona, 02/12/2026)
    if (campos.status === "chegou") setCadastro(alvo);
    recarregar();
  }
  const consultaParticular = (a: Agendamento) => !a.convenio_id && a.tipo === "consulta";
  function chegada(alvo: Agendamento | null = sel) {
    if (!alvo) return;
    // consulta particular: pergunta cartão ou dinheiro/Pix antes (migração 0087)
    if (consultaParticular(alvo)) return abrir(alvo, "chegada");
    mudar({ status: "chegou" }, `Chegada de ${nomeExibicao(alvo.pacientes!)} às ${fmtHora(new Date().toISOString())}.`, alvo);
  }
  function mudarStatus(v: string) {
    if (!sel || !v) return;
    const nome = nomeExibicao(sel.pacientes!);
    if (v === "cancelado") return abrir(sel, "cancelar");
    if (v === "chegou") return chegada();
    if (v.startsWith("confirmado:")) return mudar({ status: "confirmado", canal_confirmacao: v.split(":")[1] }, `${nome}: confirmado.`);
    if (v === "agendado") return mudar({ status: "agendado", chegada_em: null }, `${nome}: voltou para Agendado.`);
    mudar({ status: v }, `${nome}: ${STATUS_AGENDA[v]?.rotulo ?? v}.`);
  }
  function retorno() {
    if (!sel) return;
    const p = sel.pacientes!;
    setNovo({
      profissional_id: sel.profissional_id,
      inicio: new Date(sel.inicio),
      duracao: 15,
      tipo: "retorno",
      paciente: { ...p, cpf: null, plano_id: null } as unknown as PacienteResumo,
    });
  }
  async function pedirConfirmacao() {
    if (!sel) return;
    const nome = nomeExibicao(sel.pacientes!);
    if (!confirm(`Mandar pelo WhatsApp o pedido de confirmação para ${nome}?\n(${fmtData(sel.inicio)} às ${fmtHora(sel.inicio)})`)) return;
    setAviso(null);
    setOcupado(true);
    try {
      const r = await whatsapp<{ enviados: number; sem_autorizacao: number; nao_perguntado: number; sem_celular: number; falhas: string[]; total: number }>(
        "lembretes", { agendamento_id: sel.id });
      if (r.enviados) setAviso({ tipo: "ok", texto: `Pedido de confirmação enviado para ${nome}. Quando tocar em “Confirmar presença”, fica confirmado sozinho.` });
      else if (!r.total) setAviso({ tipo: "erro", texto: "Só dá para pedir confirmação de agendamento que ainda está “Agendado”." });
      else if (r.nao_perguntado) setAviso({ tipo: "erro", texto: `${nome} ainda não disse se aceita mensagens no WhatsApp. Marque no cadastro do paciente.` });
      else if (r.sem_autorizacao) setAviso({ tipo: "erro", texto: `${nome} não aceita mensagens no WhatsApp.` });
      else if (r.sem_celular) setAviso({ tipo: "erro", texto: `${nome} não tem celular válido no cadastro.` });
      else setAviso({ tipo: "erro", texto: r.falhas.join(" ") || "Não foi possível enviar." });
    } catch (e) {
      setAviso({ tipo: "erro", texto: msgErro(e) });
    }
    setOcupado(false);
  }

  // ---------- Busca de paciente na agenda ----------
  async function buscarPaciente(p: PacienteResumo) {
    setAviso(null);
    const desde = somaDias(inicioDoDia(new Date()), -90);
    const r = await supabase.from("agendamentos").select(SELECT_AGENDA).eq("paciente_id", p.id)
      .gte("inicio", desde.toISOString()).order("inicio").limit(40);
    if (r.error) return setAviso({ tipo: "erro", texto: msgErro(r.error) });
    setBusca({ paciente: p, ags: (r.data ?? []) as Agendamento[] });
  }
  function irPara(a: Agendamento) {
    setDia(inicioDoDia(new Date(a.inicio)));
    if (!colunas.some((c) => c.id === colDe(a.profissional_id))) setFiltro("todos");
    setPeriodo("dia");
    setSelecionado(a);
    setBusca(null);
  }
  const diaConfirmacoes = isoDia(dia > inicioDoDia(new Date()) ? dia : somaDias(inicioDoDia(new Date()), 1));

  // Faixa de horas exibida: do primeiro ao último horário de atendimento (padrão 7h–19h)
  const { iniMin, fimMin } = useMemo(() => {
    const hs = (doDia.dados?.horarios ?? []).filter((h) => colunas.some((c) => c.id === h.profissional_id));
    let a = 7 * 60, b = 19 * 60;
    // só encolhe para o horário cadastrado se TODAS as colunas mostradas tiverem horário (senão fica 7h–19h)
    if (hs.length && colunas.every((c) => hs.some((h) => h.profissional_id === c.id))) {
      a = Math.min(...hs.map((h) => minutosDoDia(h.hora_inicio)));
      b = Math.max(...hs.map((h) => minutosDoDia(h.hora_fim)));
    }
    for (const ag of doDia.dados?.ags ?? []) {
      const i = new Date(ag.inicio);
      a = Math.min(a, i.getHours() * 60 + i.getMinutes());
      b = Math.max(b, i.getHours() * 60 + i.getMinutes() + PASSO);
    }
    return { iniMin: Math.floor(a / PASSO) * PASSO, fimMin: Math.ceil(b / PASSO) * PASSO };
  }, [doDia.dados, colunas, PASSO]);

  const per = PERIODOS[periodo];
  const linhas: number[] = [];
  for (let m = iniMin; m < fimMin; m += PASSO) if (m >= per.de && m < per.ate) linhas.push(m);
  const minDe = (iso: string) => { const i = new Date(iso); return i.getHours() * 60 + i.getMinutes(); };

  function horarioDe(profId: string, min: number) {
    return doDia.dados?.horarios.find(
      (h) => h.profissional_id === profId && min >= minutosDoDia(h.hora_inicio) && min < minutosDoDia(h.hora_fim),
    );
  }
  function bloqueado(profId: string, min: number) {
    const t = new Date(dia.getTime() + min * 60000);
    return doDia.dados?.bloqueios.find(
      (b) => (!b.profissional_id || b.profissional_id === profId) && new Date(b.inicio) <= t && new Date(b.fim) > t,
    );
  }
  function agsNaCelula(profId: string, min: number) {
    return (doDia.dados?.ags ?? []).filter((a) => {
      if (colDe(a.profissional_id) !== profId) return false;
      if (!mostrarCancelados && a.status === "cancelado") return false;
      const i = new Date(a.inicio);
      const m = i.getHours() * 60 + i.getMinutes();
      return m >= min && m < min + PASSO;
    });
  }

  const ags = (doDia.dados?.ags ?? []).filter((a) => colunas.some((c) => c.id === colDe(a.profissional_id)));
  const total = ags.filter((a) => a.status !== "cancelado").length;

  // Visão em lista (como a grade do Micrologos): agendamentos do período + horários vagos, se pedido
  type LinhaLista = { min: number; col: string; ag?: Agendamento; vago?: { duracao: number; local_id: string | null }; bloqueio?: string };
  const lista: LinhaLista[] = useMemo(() => {
    const r: LinhaLista[] = ags
      .filter((a) => (mostrarCancelados || a.status !== "cancelado") && minDe(a.inicio) >= per.de && minDe(a.inicio) < per.ate)
      .map((a) => ({ min: minDe(a.inicio), col: colDe(a.profissional_id), ag: a }));
    // Na aba de UM médico os horários vagos aparecem sozinhos, como no Micrologos (pedido da dona, 05/12/2026)
    if (mostrarVagos || colunas.length === 1) {
      for (const c of colunas) {
        for (const h of (doDia.dados?.horarios ?? []).filter((x) => x.profissional_id === c.id)) {
          const passo = Math.max(5, h.duracao_min || PASSO);
          for (let m = minutosDoDia(h.hora_inicio); m + passo <= minutosDoDia(h.hora_fim); m += passo) {
            if (m < per.de || m >= per.ate) continue;
            const ocupado = ags.some((a) => a.status !== "cancelado" && colDe(a.profissional_id) === c.id && minDe(a.inicio) >= m && minDe(a.inicio) < m + passo);
            if (ocupado) continue;
            const b = bloqueado(c.id, m);
            // horário bloqueado (ex.: almoço) aparece em vermelho, sem deixar agendar
            if (b) r.push({ min: m, col: c.id, bloqueio: b.motivo || "bloqueado" });
            else r.push({ min: m, col: c.id, vago: { duracao: passo, local_id: h.local_id } });
          }
        }
      }
    }
    const ordemCol = (id: string) => colunas.findIndex((c) => c.id === id);
    const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const termo = semAcento(filtroTexto.trim());
    const nomeDaLinha = (l: LinhaLista) => (l.ag ? semAcento(nomeExibicao(l.ag.pacientes!)) : "");
    const filtradas = termo
      ? r.filter((l) => l.ag && (nomeDaLinha(l).includes(termo) || String(l.ag.pacientes!.numero_prontuario) === termo || semAcento(l.ag.observacoes ?? "").includes(termo)))
      : r;
    if (ordem === "nome") return filtradas.filter((l) => l.ag).sort((a, b) => nomeDaLinha(a).localeCompare(nomeDaLinha(b), "pt-BR") || a.min - b.min);
    return filtradas.sort((a, b) => a.min - b.min || ordemCol(a.col) - ordemCol(b.col));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doDia.dados, colunas, periodo, mostrarVagos, mostrarCancelados, filtroTexto, ordem]);
  const nomeCol = (id: string) => { const m = medicos.find((x) => x.id === id); return m ? nomeAgenda(m) : ""; };
  const nomeColCurto = (id: string) => nomeCurto(nomeCol(id), medicos.map((m) => nomeAgenda(m)));
  const nomeConv = (id?: string | null) => base.dados?.convenios.find((c) => c.id === id)?.nome ?? "";
  const ativoSel = sel && !["cancelado", "faltou", "atendido"].includes(sel.status);

  // ---------- Abas com o nome de cada agenda, embaixo da lista (como no Micrologos; pedido da dona, 03/12/2026) ----------
  const abas = useMemo(() => {
    const vistas = new Set<string>();
    const r: { valor: string; nome: string; n: number; temHorario: boolean }[] = [];
    for (const m of medicos) {
      const valor = ehAgendaOrientacao(m) ? "orientacao" : m.id;
      if (vistas.has(valor)) continue;
      vistas.add(valor);
      const ids = m.membros ?? [m.id];
      const n = (doDia.dados?.ags ?? []).filter((a) => colDe(a.profissional_id) === m.id && a.status !== "cancelado").length;
      const temHorario = (doDia.dados?.horarios ?? []).some((h) => ids.includes(h.profissional_id) || h.profissional_id === m.id);
      r.push({ valor, nome: nomeAgenda(m), n, temHorario });
    }
    return r.map((t) => ({ ...t, nome: nomeCurto(t.nome, r.map((x) => x.nome)) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [medicos, doDia.dados]);
  const abasVisiveis = abas.filter((a) => !soDoDia || a.n > 0 || a.temHorario || a.valor === filtro);
  const totalDia = abas.reduce((s, a) => s + a.n, 0);

  // A lista ocupa o resto da tela: a parte de cima e as abas ficam paradas, só os pacientes rolam
  const listaRef = useRef<HTMLDivElement>(null);
  const [alturaLista, setAlturaLista] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    function medir() {
      const el = listaRef.current;
      if (!el || window.innerWidth < 860) return setAlturaLista(undefined);
      const topo = el.getBoundingClientRect().top + window.scrollY;
      setAlturaLista(Math.max(320, window.innerHeight - topo - 56));
    }
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, [doDia.dados, base.dados, visao, aviso, sel?.id]);

  // Notas: destaca em cor os avisos rápidos (Jejum, Dilatar, Prioridade…) para bater o olho
  const reNotas = useMemo(() => new RegExp(`(${NOTAS_RAPIDAS.join("|")})`, "gi"), []); // são só palavras, sem símbolos
  function notaColorida(t: string) {
    return t.split(reNotas).map((parte, i) => (i % 2 ? <span key={i} className="nota-tag">{parte}</span> : parte));
  }

  return (
    <div>
      <div className="cabecalho">
        <div>
          <h1>Agenda</h1>
          <p className="sub" style={{ margin: 0 }}>{fmtDataLonga(dia)} · {total} agendamento(s)</p>
        </div>
        <div className="linha">
          <button onClick={() => setDia(somaDias(dia, -1))} aria-label="Dia anterior">◀</button>
          <button onClick={() => setDia(inicioDoDia(new Date()))}>Hoje</button>
          <button onClick={() => setDia(somaDias(dia, 1))} aria-label="Próximo dia">▶</button>
          <input type="date" style={{ width: 160 }} value={isoDia(dia)} onChange={(e) => e.target.value && setDia(new Date(e.target.value + "T00:00:00"))} />
          <select style={{ width: 220 }} value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            <option value="todos">Todas as agendas</option>
            {medicos.map((m) => <option key={m.id} value={ehAgendaOrientacao(m) ? "orientacao" : m.id}>{nomeAgenda(m)}</option>)}
          </select>
          <button className="primario" onClick={() => setNovo({ profissional_id: filtro === "todos" ? undefined : filtro === "orientacao" ? colunas[0]?.id : filtro, inicio: new Date(dia.getTime() + 8 * 3600000) })}>➕ Agendar</button>
          {podeWhats && <button onClick={() => setConfirmacoes(true)} title="Manda pelo WhatsApp o pedido de confirmação para todos os agendados do dia">📲 Confirmações do dia</button>}
        </div>
      </div>
      <div className="agenda-busca">
        <BuscaPaciente aoEscolher={buscarPaciente} placeholder="🔎 Buscar paciente na agenda (nome, prontuário, CPF ou telefone)" />
      </div>
      <Aviso>{base.erro || doDia.erro}</Aviso>
      {base.dados && (
        <div className="agenda-topo">
          {/* calendário + botões na mesma coluna: some o vazio embaixo do calendário (pedido da dona, 03/12/2026) */}
          <div className="agenda-topo-esq">
          <div className="painel" style={{ padding: 10 }}>
            <MiniCalendario dia={dia} aoEscolher={(d) => { setDia(inicioDoDia(d)); setSelecionado(null); }} colunas={colunas.flatMap((c) => c.membros ?? [c.id])} versao={versao} />
          </div>
        <div className="painel barra-rapida">
          <span className="pequeno muted barra-rapida-quem">
            {sel ? <><b>{nomeExibicao(sel.pacientes!)}</b> · {fmtHora(sel.inicio)} · {STATUS_AGENDA[sel.status]?.rotulo}</> : "Selecione um paciente na agenda (um clique) para usar os botões"}
          </span>
          <button onClick={() => setNovo({ profissional_id: sel ? sel.profissional_id : filtro === "todos" ? undefined : filtro === "orientacao" ? colunas[0]?.id : filtro, inicio: sel ? new Date(sel.inicio) : new Date(dia.getTime() + 8 * 3600000) })}>➕ Incluir</button>
          <button disabled={!sel} title="Encaixar outro paciente no mesmo horário e médico do selecionado"
            onClick={() => sel && setNovo({ profissional_id: sel.profissional_id, inicio: new Date(sel.inicio), duracao: 15, encaixe: true })}>⤵️ Encaixar</button>
          <button disabled={ocupado || !sel || !["agendado", "confirmado"].includes(sel.status)} onClick={() => chegada()}>🛎️ Chegada</button>
          <button disabled={ocupado || !sel || !["chegou", "em_atendimento"].includes(sel.status)} title="Precisa ter chegado antes" onClick={() => mudar({ status: "atendido" }, `${nomeExibicao(sel!.pacientes!)}: atendido.`)}>✅ Atendido</button>
          <button disabled={!sel} title="Marcar o retorno deste paciente" onClick={retorno}>🔁 Retorno</button>
          {podeFaturar && <button disabled={!sel || ["cancelado", "faltou"].includes(sel.status) || sel.tipo === "orientacao"} title="Lançar a consulta e os exames que o paciente fez" onClick={() => setJanelaConta("procedim")}>📋 Procedim.</button>}
          {podeFaturar && <button disabled={!sel || sel.tipo === "orientacao"} title="Conta do paciente: guias, TISS e conferir (faturar)" onClick={() => setJanelaConta("conta")}>🧾 Fatura</button>}
          <select className="barra-status" disabled={ocupado || !sel} value="" onChange={(e) => mudarStatus(e.target.value)}>
            <option value="">Status…</option>
            <option value="agendado">Agendado</option>
            <option value="confirmado:telefone">Confirmado (telefone)</option>
            <option value="confirmado:whatsapp">Confirmado (WhatsApp)</option>
            <option value="confirmado:presencial">Confirmado (presencial)</option>
            <option value="chegou">Na espera (chegou)</option>
            <option value="atendido">Atendido</option>
            <option value="faltou">Faltou</option>
            <option value="cancelado">Cancelar…</option>
          </select>
          <button disabled={!sel} onClick={() => document.getElementById("resumo-notas")?.focus()}>📝 Nota</button>
          {podeWhats && <button disabled={ocupado || !sel || sel.status !== "agendado" || sel.tipo === "orientacao"} title="Manda pelo WhatsApp o pedido para o paciente confirmar" onClick={pedirConfirmacao}>📲 Pedir confirmação</button>}
          <button disabled={!sel} onClick={() => sel && abrir(sel, ativoSel ? "remarcar" : "")}>🔁 Remarcar</button>
          <button disabled={!sel} title="Cadastro do paciente (também com dois cliques no paciente)" onClick={() => sel && setCadastro(sel)}>👤 Cadastro</button>
          <button disabled={!sel} title="Abre o agendamento (chegada, remarcar, cancelar…)" onClick={() => sel && abrir(sel)}>Abrir agendamento…</button>
        </div>
          </div>
          <div className="painel" style={{ padding: 10 }}>
            <ResumoAgendamento
              ag={sel}
              nomeDe={nomeDe}
              convenio={(id) => base.dados!.convenios.find((c) => c.id === id)?.nome ?? ""}
              agenda={(id) => { const m = medicos.find((x) => x.id === colDe(id)); return m ? nomeAgenda(m) : ""; }}
              aoAbrir={() => sel && setAberto(sel)}
              aoWhatsApp={podeWA && sel?.pacientes ? () => setWaPaciente(sel.pacientes as PacienteWA) : undefined}
              aoSalvarNotas={async (texto) => {
                if (!sel) return "";
                const { error } = await supabase.from("agendamentos").update({ observacoes: texto || null }).eq("id", sel.id);
                if (error) return msgErro(error);
                doDia.recarregar();
                return "";
              }}
            />
          </div>
        </div>
      )}
      <AvisoCaixaOrientacao />
      {sel?.tipo === "orientacao" && sel.paciente_id && <CirurgiaVendidaAgenda pacienteId={sel.paciente_id} />}
      {aviso && <Aviso tipo={aviso.tipo === "ok" ? "ok" : undefined}>{aviso.texto}</Aviso>}
      {base.carregando || (doDia.carregando && !doDia.dados) ? <Carregando /> : medicos.length === 0 ? (
        <div className="painel vazio">
          Nenhum médico cadastrado ainda. A administração cadastra a equipe em <b>Cadastros → Equipe</b> e os horários em <b>Horários e bloqueios</b>.
        </div>
      ) : (
        <div className="painel" style={{ padding: 0 }}>
          <div className="linha pequeno muted" style={{ padding: "10px 14px", borderBottom: "1px solid var(--borda)" }}>
            <span className="grupo-botoes">
              <button className={visao === "grade" ? "primario mini" : "mini"} onClick={() => setVisao("grade")}>▦ Grade</button>
              <button className={visao === "lista" ? "primario mini" : "mini"} onClick={() => setVisao("lista")}>☰ Lista</button>
            </span>
            <span className="grupo-botoes">
              {Object.entries(PERIODOS).map(([k, v]) => (
                <button key={k} className={periodo === k ? "primario mini" : "mini"} onClick={() => setPeriodo(k)}>{v.rotulo}</button>
              ))}
            </span>
            {visao === "grade"
              ? <span>Clique num horário livre para agendar · listrado = fora do horário do médico</span>
              : <label className="check"><input type="checkbox" checked={mostrarVagos || colunas.length === 1} disabled={colunas.length === 1} onChange={(e) => setMostrarVagos(e.target.checked)} /> mostrar horários vagos</label>}
            <label className="check" title="Desmarque para ver nas abas também as agendas sem paciente nem horário neste dia">
              <input type="checkbox" checked={soDoDia} onChange={(e) => setSoDoDia(e.target.checked)} /> só agendas do dia
            </label>
            {visao === "lista" && (
              <input className="filtro-lista" type="search" value={filtroTexto} onChange={(e) => setFiltroTexto(e.target.value)}
                placeholder="🔎 Filtrar nesta lista (nome, prontuário ou nota)" title="Mostra só quem combina, nesta agenda e neste dia. Para outros dias, use a busca lá em cima." />
            )}
            {visao === "lista" && (
              <span className="grupo-botoes" title="Tamanho da letra da lista (fica guardado para você)" style={{ marginLeft: "auto" }}>
                <button className={fonte === "p" ? "primario mini" : "mini"} onClick={() => setFonte("p")} aria-label="Letra pequena">A−</button>
                <button className={fonte === "m" ? "primario mini" : "mini"} onClick={() => setFonte("m")} aria-label="Letra média">A</button>
                <button className={fonte === "g" ? "primario mini" : "mini"} onClick={() => setFonte("g")} aria-label="Letra grande">A+</button>
              </span>
            )}
            <label className="check" style={visao === "lista" ? undefined : { marginLeft: "auto" }}><input type="checkbox" checked={mostrarCancelados} onChange={(e) => setMostrarCancelados(e.target.checked)} /> mostrar cancelados</label>
          </div>
          {visao === "lista" ? (
            <div className={"agenda-wrap agenda-lista-wrap fonte-" + fonte} ref={listaRef} style={{ height: alturaLista }}>
              <table className="tabela agenda-lista">
                <thead>
                  <tr>
                    <th className="ordenavel" title="Ordenar por horário" onClick={() => setOrdem("hora")}>Hora{ordem === "hora" && " ▾"}</th>
                    <th className="ordenavel" title="Ordenar por nome (A–Z)" onClick={() => setOrdem("nome")}>Paciente{ordem === "nome" && " ▾ A–Z"}</th><th>Pront.</th><th>Tipo</th>{colunas.length > 1 && <th>Agenda</th>}
                    <th>Convênio</th>{podeFaturar && <th>$</th>}<th>Status</th><th>Chegada</th><th>Procedimento</th>
                    <th className="col-notas">Notas</th><th>Ação</th>{podeWA && <th />}
                  </tr>
                </thead>
                <tbody>
                  {lista.length === 0 && <tr><td colSpan={13} className="muted">{filtroTexto.trim() ? `Ninguém com “${filtroTexto.trim()}” nesta agenda neste dia.` : "Nada neste período."}</td></tr>}
                  {lista.map((l) => {
                    const hora = `${String(Math.floor(l.min / 60)).padStart(2, "0")}:${String(l.min % 60).padStart(2, "0")}`;
                    if (l.bloqueio) {
                      return (
                        <tr key={"b" + l.col + l.min} className="bloqueio">
                          <td>{hora}</td><td colSpan={12}>🚫 {l.bloqueio}{colunas.length > 1 && ` · ${nomeCol(l.col)}`}</td>
                        </tr>
                      );
                    }
                    if (!l.ag) {
                      return (
                        <tr key={"v" + l.col + l.min} className="vago" title="Dois cliques (ou um) para agendar neste horário"
                          onClick={() => setNovo({ profissional_id: l.col, inicio: new Date(dia.getTime() + l.min * 60000), duracao: l.vago!.duracao, local_id: l.vago!.local_id })}>
                          <td>{hora}</td><td colSpan={12} className="muted">horário vago — clique para agendar{colunas.length > 1 && ` · ${nomeCol(l.col)}`}</td>
                        </tr>
                      );
                    }
                    const a = l.ag;
                    const st = STATUS_AGENDA[a.status];
                    const orient = a.tipo === "orientacao";
                    const podeChegar = ["agendado", "confirmado"].includes(a.status);
                    const podeProcedim = podeFaturar && !orient && ["chegou", "em_atendimento"].includes(a.status);
                    return (
                      <tr key={a.id} className={"st-" + st.cor + (sel?.id === a.id ? " sel" : "")} onClick={() => setSelecionado(a)} onDoubleClick={() => { setSelecionado(a); setCadastro(a); }}>
                        <td><b>{fmtHora(a.inicio)}</b></td>
                        <td className="ag-nome">
                          <span className={doDia.dados?.faturados.has(a.id) ? "faturado" : ""} title={doDia.dados?.faturados.has(a.id) ? "Faturado (TISS conferido)" : undefined}>{nomeExibicao(a.pacientes!)}</span>
                        </td>
                        <td>{a.pacientes!.numero_prontuario}</td>
                        <td>
                          {orient ? <span className="tipo-ag">Orientação</span>
                            : a.primeira_vez ? <span className="tipo-ag pv">1ª vez</span> : <span className="tipo-ag">Seguim.</span>}
                          {a.encaixe && <span className="tipo-ag enc">encaixe</span>}
                        </td>
                        {colunas.length > 1 && <td className="col-curta" title={nomeCol(l.col)}>{nomeColCurto(l.col)}</td>}
                        <td className="col-curta" title={nomeConv(a.convenio_id) || "Particular"}>{nomeConv(a.convenio_id) || "Particular"}</td>
                        {podeFaturar && <td>{marcaPagamento(a)}</td>}
                        <td><span className={"etiqueta " + st.cor}>{st.rotulo}{a.status === "confirmado" && " ✓"}</span></td>
                        <td>{a.chegada_em ? fmtHora(a.chegada_em) : ""}</td>
                        <td>
                          {orient ? "" : TIPOS_AGENDA[a.tipo] ?? a.tipo}
                          {a.cirurgiao_id && <b className="ag-cirurgiao-lista"> · 🩺 {nomeDe(a.cirurgiao_id)}</b>}
                        </td>
                        <td className="col-notas" title={a.observacoes ?? undefined}>
                          {a.observacoes && <div className="nota-lista">{notaColorida(a.observacoes)}</div>}
                        </td>
                        <td>
                          {podeChegar && <button className="mini acao-linha" disabled={ocupado} onClick={(e) => { e.stopPropagation(); setSelecionado(a); chegada(a); }}>🛎️ Chegada</button>}
                          {podeProcedim && <button className="mini acao-linha" onClick={(e) => { e.stopPropagation(); setSelecionado(a); setJanelaConta("procedim"); }}>📋 Procedim.</button>}
                        </td>
                        {podeWA && (
                          <td>
                            <button className="mini sutil" title="WhatsApp do paciente" onClick={(e) => { e.stopPropagation(); setSelecionado(a); setWaPaciente(a.pacientes as PacienteWA); }}>💬</button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
          <div className="agenda-wrap" ref={listaRef} style={{ height: alturaLista }}>
            <div className="agenda" style={{ gridTemplateColumns: `64px repeat(${colunas.length}, minmax(200px, 1fr))` }}>
              <div className="col-cab" />
              {colunas.map((c) => (
                <div key={c.id} className="col-cab">
                  {nomeAgenda(c)}
                  {ehAgendaOrientacao(c) && <div className="pequeno muted" style={{ fontWeight: 400 }}>só registro, sem faturamento</div>}
                  <button className="obs-dia" title="Observação do dia desta agenda"
                    onClick={() => setEditObs({ profissional_id: c.id, nome: nomeAgenda(c), texto: doDia.dados?.obsDia.get(c.id) ?? "" })}>
                    {doDia.dados?.obsDia.get(c.id) ? <>📌 {doDia.dados.obsDia.get(c.id)}</> : <span className="muted">＋ obs. do dia</span>}
                  </button>
                </div>
              ))}
              {linhas.map((min) => (
                <Linha key={min} min={min}>
                  {colunas.map((c) => {
                    const h = horarioDe(c.id, min);
                    const b = bloqueado(c.id, min);
                    const itens = agsNaCelula(c.id, min);
                    const classe = b ? "bloqueado" : h ? "livre" : "fora livre";
                    return (
                      <div
                        key={c.id}
                        className={"celula " + classe}
                        title={b ? `Bloqueado: ${b.motivo}` : undefined}
                        onClick={(e) => {
                          if (e.target !== e.currentTarget) return;
                          setNovo({
                            profissional_id: c.id,
                            inicio: new Date(dia.getTime() + min * 60000),
                            duracao: h?.duracao_min ?? PASSO,
                            local_id: h?.local_id,
                            // encaixe = horário que já tem paciente (agenda cheia). Fora do expediente NÃO é encaixe.
                            encaixe: itens.some((x) => !["cancelado", "faltou", "atendido"].includes(x.status)),
                          });
                        }}
                      >
                        {b && itens.length === 0 && min === Math.max(iniMin, minutosBloqueio(b, dia, PASSO)) && <span className="pequeno muted">🚫 {b.motivo}</span>}
                        {itens.map((a) => {
                          const st = STATUS_AGENDA[a.status];
                          return (
                            <button key={a.id} className={"ag-item " + st.cor + (sel?.id === a.id ? " sel" : "")}
                              onClick={() => setSelecionado(a)} onDoubleClick={() => { setSelecionado(a); setCadastro(a); }}>
                              <b>{fmtHora(a.inicio)}</b> <span className={doDia.dados?.faturados.has(a.id) ? "faturado" : ""}>{nomeExibicao(a.pacientes!)}</span>{marcaPagamento(a)}
                              {a.cirurgiao_id && <div className="ag-cirurgiao">🩺 {nomeDe(a.cirurgiao_id)}</div>}
                              <div className="pequeno muted">
                                {a.tipo === "orientacao"
                                  ? <>{st.rotulo}</>
                                  : <>{TIPOS_AGENDA[a.tipo]}{a.primeira_vez && " · 1ª vez"}{a.encaixe && " · encaixe"} · {st.rotulo}</>}
                              </div>
                              {a.observacoes && <div className="ag-nota">📝 {a.observacoes}</div>}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </Linha>
              ))}
            </div>
          </div>
          )}
          <div className="agenda-abas" role="tablist">
            {abasVisiveis.map((t) => (
              <button key={t.valor} role="tab" className={"agenda-aba" + (filtro === t.valor ? " on" : "") + (t.n ? "" : " vazia")}
                onClick={() => { setFiltro(t.valor); setSelecionado(null); }}>
                {t.nome} <span className="n">{t.n}</span>
              </button>
            ))}
            <button role="tab" className={"agenda-aba todas" + (filtro === "todos" ? " on" : "")} onClick={() => { setFiltro("todos"); setSelecionado(null); }}>
              Todas as agendas <span className="n">{totalDia}</span>
            </button>
          </div>
        </div>
      )}
      {novo && base.dados && (
        <NovoAgendamento
          medicos={base.dados.medicos}
          convenios={base.dados.convenios}
          locais={base.dados.locais}
          inicial={novo}
          aoFechar={() => setNovo(null)}
          aoSalvar={() => { setNovo(null); recarregar(); }}
        />
      )}
      {waPaciente && <WhatsAppRapido paciente={waPaciente} aoFechar={() => setWaPaciente(null)} />}
      {aberto && base.dados && (
        <DetalheAgendamento
          ag={aberto}
          medicos={base.dados.medicos}
          convenios={base.dados.convenios}
          locais={base.dados.locais}
          modoInicial={modoAbrir}
          aoFechar={() => { setAberto(null); doDia.recarregar(); }}
          aoAlterar={(campos) => {
            const a = aberto;
            setAberto(null);
            recarregar();
            if (campos?.status === "chegou") setCadastro(a); // chegada → abre o cadastro
          }}
        />
      )}
      {cadastro && (
        <Modal largo titulo={`Cadastro — ${nomeExibicao(cadastro.pacientes!)}`} aoFechar={() => setCadastro(null)}>
          <div className="linha pequeno muted" style={{ marginBottom: 8 }}>
            Pront. {cadastro.pacientes!.numero_prontuario} · na agenda às {fmtHora(cadastro.inicio)} ({STATUS_AGENDA[(doDia.dados?.ags.find((x) => x.id === cadastro.id) ?? cadastro).status]?.rotulo})
            {(doDia.dados?.ags.find((x) => x.id === cadastro.id) ?? cadastro).status === "chegou" && <b style={{ color: "var(--sucesso)" }}>✓ Chegada registrada: confira o cadastro</b>}
            <button type="button" className="mini" onClick={() => { const a = cadastro; setCadastro(null); abrir(a); }}>Abrir o agendamento</button>
            <Link to={`/pacientes/${cadastro.paciente_id}`}>Ficha completa →</Link>
          </div>
          <FormPaciente id={cadastro.paciente_id} emJanela
            aoCancelar={() => setCadastro(null)}
            aoSalvar={() => { setCadastro(null); setAviso({ tipo: "ok", texto: "Cadastro do paciente salvo." }); doDia.recarregar(); }} />
        </Modal>
      )}
      {confirmacoes && <Lembretes dataInicial={diaConfirmacoes} aoFechar={() => setConfirmacoes(false)} aoEnviar={recarregar} />}
      {janelaConta === "procedim" && sel && base.dados && (
        <ProcedimAgenda ag={sel} convenios={base.dados.convenios} aoFechar={() => setJanelaConta("")}
          aoSalvar={() => { setJanelaConta("conta"); recarregar(); }} />
      )}
      {janelaConta === "conta" && sel && base.dados && (
        <ContaPacienteAgenda ag={sel} convenios={base.dados.convenios} aoFechar={() => setJanelaConta("")}
          aoMudar={recarregar} aoProcedim={() => setJanelaConta("procedim")} />
      )}
      {busca && (
        <Modal titulo={`Agendamentos — ${nomeExibicao(busca.paciente)}`} aoFechar={() => setBusca(null)}
          rodape={<><button onClick={() => setBusca(null)}>Fechar</button>
            <button className="primario" onClick={() => { const p = busca.paciente; setBusca(null); setNovo({ paciente: p, inicio: new Date(dia.getTime() + 8 * 3600000), profissional_id: filtro === "todos" ? undefined : filtro === "orientacao" ? colunas[0]?.id : filtro }); }}>➕ Agendar este paciente</button></>}>
          <p className="muted pequeno" style={{ marginTop: 0 }}>Últimos 90 dias e próximos agendamentos. Clique para ir ao dia na agenda.</p>
          {busca.ags.length === 0 ? <p>Nenhum agendamento encontrado.</p> : (
            <table className="tabela">
              <tbody>
                {busca.ags.map((a) => {
                  const st = STATUS_AGENDA[a.status];
                  const futuro = new Date(a.inicio) >= inicioDoDia(new Date());
                  return (
                    <tr key={a.id} className="clicavel" onClick={() => irPara(a)} style={futuro ? undefined : { opacity: 0.7 }}>
                      <td><b>{fmtData(a.inicio)}</b> {fmtHora(a.inicio)}</td>
                      <td>{nomeCol(colDe(a.profissional_id))}</td>
                      <td>{TIPOS_AGENDA[a.tipo]}</td>
                      <td><span className={"etiqueta " + st.cor}>{st.rotulo}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Modal>
      )}
      {editObs && (
        <Modal titulo={`Observação do dia — ${editObs.nome}`} aoFechar={() => setEditObs(null)}
          rodape={<><button onClick={() => setEditObs(null)}>Cancelar</button><button className="primario" onClick={salvarObs}>Salvar</button></>}>
          <p className="muted pequeno" style={{ marginTop: 0 }}>{fmtDataLonga(dia)}. Aparece no topo da coluna para toda a equipe (ex.: “chega às 10h”, “não atende convênio X hoje”). Deixe em branco para apagar.</p>
          <textarea rows={4} autoFocus value={editObs.texto} onChange={(e) => setEditObs({ ...editObs, texto: e.target.value })} />
        </Modal>
      )}
    </div>
  );
}

function minutosBloqueio(b: Bloqueio, dia: Date, passo: number) {
  const i = new Date(b.inicio);
  if (i < dia) return 0;
  return Math.floor((i.getHours() * 60 + i.getMinutes()) / passo) * passo;
}

function Linha({ min, children }: { min: number; children: React.ReactNode }) {
  const h = `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  return (
    <>
      <div className="hora">{min % 60 === 0 ? <b>{h}</b> : h}</div>
      {children}
    </>
  );
}

/** Nome curto para abas e coluna Agenda: "Dra. Gisele Ribeiro Moura Brasil" → "Gisele" (setores ficam inteiros).
 *  Se dois tiverem o mesmo primeiro nome, usa os dois primeiros. */
function nomeCurto(nome: string, todos: string[]) {
  const palavras = (n: string) => n.replace(/^(dra?\.?|dr\(a\)\.?)\s+/i, "").split(/\s+/);
  const p = palavras(nome);
  if (p.length <= 2 || /cir[uú]rg|ortóp|ortop|contat|campo|orienta|exame|\(/i.test(nome)) return nome;
  const repetido = todos.filter((t) => t !== nome && palavras(t)[0]?.toLowerCase() === p[0].toLowerCase()).length > 0;
  return repetido ? `${p[0]} ${p[1]}` : p[0];
}
