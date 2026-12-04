// Caixa da Recepção — migração 0066 (pedido da dona, 18–19/11/2026).
// Substitui a folha de papel. Funciona sozinho (nome do paciente digitado), sem depender da agenda/prontuário.
// NÃO tem relação com o Repasse médico.
// Caminho: aberto (recepção lança) → fechado (conta a gaveta) → conferido (telefone/WhatsApp) → aprovado (Luciano/Soraline).
import { CampoSugestao } from "../components/CampoSugestao";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { supabase, msgErro } from "../lib/supabase";
import { useAuth, type Profissional } from "../lib/auth";
import { useCarregar, ok, Aviso, Carregando, Etiqueta, Modal, Campo } from "../components/ui";
import { fmtData, fmtDataHora, fmtMoeda } from "../lib/util";
import { AvisoCaixaOrientacao, MensagemCaixaFechado } from "../components/AvisoCaixaOrientacao";
import { EmitirNota } from "../components/EmitirNota";

// ------------------------------------------------------------------ tipos e utilidades
type Setor = "recepcao" | "orientacao";
export const SETORES: Record<Setor, string> = { recepcao: "Caixa da recepção", orientacao: "Caixa da Orientação Cirúrgica" };
interface CaixaRow {
  id: string; data: string; setor: Setor; status: "aberto" | "em_correcao" | "fechado" | "dinheiro_conferido" | "conferido" | "aprovado" | "cancelado"; fundo_troco: number;
  aberto_por: string | null; aberto_em: string; fechado_por: string | null; fechado_em: string | null;
  esperado_dinheiro: number | null; contado_dinheiro: number | null; diferenca_dinheiro: number | null; obs_fechamento: string | null;
  conferido_por: string | null; conferido_em: string | null; obs_conferencia: string | null;
  aprovado_por: string | null; aprovado_em: string | null; obs_aprovacao: string | null;
  devolvido_por: string | null; devolvido_em: string | null; motivo_devolucao: string | null;
  cancelado_por?: string | null; cancelado_em?: string | null; motivo_cancelamento?: string | null;
  reaberto_por?: string | null; reaberto_em?: string | null; motivo_reabertura?: string | null;
  correcao_concluida_por?: string | null; correcao_concluida_em?: string | null;
  dinheiro_conferido_por?: string | null; dinheiro_conferido_em?: string | null; dinheiro_recebido?: number | null; obs_dinheiro?: string | null;
  check_cartoes_em?: string | null; obs_cartoes?: string | null; check_pix_em?: string | null; obs_pix?: string | null;
  check_notas_em?: string | null; obs_notas?: string | null;
}
interface Pagamento {
  id: string; caixa_id: string; atendimento_id: string; forma: Forma; parcelas: number; valor: number; pagador: string | null;
  cancelado: boolean; motivo_cancelamento: string | null; criado_por: string | null; criado_em: string;
  caixa_atendimentos?: { paciente_nome: string; caixa_id: string; descricao: string | null } | null;
}
interface Atendimento {
  id: string; caixa_id: string; paciente_nome: string; medico_id: string | null; descricao: string | null; valor: number;
  cortesia: boolean; motivo_cortesia: string | null; cortesia_autorizada_por: string | null; observacao: string | null;
  cancelado: boolean; motivo_cancelamento: string | null; criado_por: string | null; criado_em: string;
  venda_id?: string | null;
  /** veio da Fatura da agenda (migração 0231) */
  conta_id?: string | null;
  paciente_id?: string | null;
  tabela?: TabelaPreco;
  /** divisão do valor entre médicos (migração 0298); nula = tudo para medico_id */
  divisao?: ParteMedico[] | null;
  caixa_pagamentos: Pagamento[];
}
interface ParteMedico { medico_id: string; valor: number; item?: string | null }
/** histórico do botão ✏️ Editar (migração 0314) */
interface Edicao {
  id: string; atendimento_id: string; descricao_antes: string | null; descricao_depois: string | null;
  medico_antes: string | null; medico_depois: string | null; motivo: string; editado_por: string | null; editado_em: string;
}
interface Saida {
  id: string; caixa_id: string; valor: number; motivo: string; autorizado_por: string | null;
  cancelado: boolean; motivo_cancelamento: string | null; criado_por: string | null; criado_em: string;
  /** despesa = dinheiro gasto; entrega_adm = subiu para o administrativo (migração 0171) */
  tipo?: "despesa" | "entrega_adm" | "entrega_fundo"; recebido_por?: string | null; recebido_em?: string | null;
}
type Forma = "dinheiro" | "pix" | "debito" | "credito_vista" | "credito_parcelado";

export const FORMAS_CAIXA: Record<Forma, string> = {
  dinheiro: "Dinheiro", pix: "PIX", debito: "Débito", credito_vista: "Crédito à vista", credito_parcelado: "Crédito parcelado",
};
const ORDEM_FORMAS = Object.keys(FORMAS_CAIXA) as Forma[];
export const STATUS_CAIXA: Record<CaixaRow["status"], { rotulo: string; cor: string }> = {
  aberto: { rotulo: "Aberto", cor: "azul" },
  fechado: { rotulo: "Fechado · aguardando conferência do dinheiro", cor: "amarelo" },
  dinheiro_conferido: { rotulo: "Dinheiro conferido · conferência em andamento", cor: "amarelo" },
  conferido: { rotulo: "Conferência completa · aguardando aprovação", cor: "roxo" },
  aprovado: { rotulo: "Aprovado", cor: "verde" },
  em_correcao: { rotulo: "🛠️ Em correção", cor: "vermelho" },
  cancelado: { rotulo: "Cancelado (aberto por engano)", cor: "cinza" },
};
/** A conferência em duas etapas é só do caixa da recepção (migração 0112): a orientação usa os rótulos simples. */
function rotuloStatus(c: Pick<CaixaRow, "status" | "setor">): string {
  if (c.setor === "orientacao" && c.status === "fechado") return "Fechado · aguardando conferência";
  if (c.setor === "orientacao" && c.status === "conferido") return "Conferido · aguardando aprovação";
  return STATUS_CAIXA[c.status].rotulo;
}
/** O que foi recebido: um ou mais tipos + itens marcados, gravados juntos em `descricao`
 *  (ex.: "Consulta (Retorno) + Exame (Tonometria, Mapeamento de retina)"). */
const TIPOS_RECEBIMENTO = ["Consulta", "Exame", "Procedimento"] as const;
type TipoRecebimento = (typeof TIPOS_RECEBIMENTO)[number];
/** Usado só se a tabela de preços particular não carregar. */
const DETALHES: Record<TipoRecebimento, string[]> = {
  Consulta: ["Primeira vez", "Retorno"],
  Exame: ["Mapeamento de retina", "Tonometria", "Campimetria", "OCT", "Topografia", "Biometria", "Paquimetria", "Retinografia", "Microscopia especular"],
  Procedimento: ["Cirurgia", "Injeção intravítrea", "Laser", "Terapia", "Lente de contato"],
};
/** Tipo do procedimento (cadastro) → botão do caixa */
const GRUPO_CAIXA: Record<string, TipoRecebimento> = {
  consulta: "Consulta", exame: "Exame", procedimento: "Procedimento", cirurgia: "Procedimento",
  // exercício ortóptico fica junto do teste ortóptico, onde a recepção procura (dona, 26/11)
  terapia: "Exame",
};
interface ItemTabela { nome: string; grupo: TipoRecebimento; valor: number }
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Tabela de preços PARTICULAR (procedimentos com preço sem convênio — migração 0086). */
/** Preços da Guia Rosa (migração 0173): nome do procedimento → valor. Sem preço aqui = usa o particular.
 *  Linha desativada = o item NÃO existe na Guia Rosa e some da lista (ex.: pacote de laser 5 sessões — 0174). */
const SEM_GUIA_ROSA = new Set<string>();
function useGuiaRosa() {
  const { dados } = useCarregar(async () => {
    const r = ok(await supabase.from("precos_parceria").select("valor, ativo, procedimentos(descricao)").eq("tabela", "guia_rosa")) as
      unknown as { valor: number; ativo: boolean; procedimentos: { descricao: string } | null }[];
    SEM_GUIA_ROSA.clear();
    for (const x of r) if (x.procedimentos && !x.ativo) SEM_GUIA_ROSA.add(x.procedimentos.descricao);
    return new Map(r.filter((x) => x.procedimentos && x.ativo).map((x) => [x.procedimentos!.descricao, Number(x.valor)]));
  }, []);
  return dados ?? new Map<string, number>();
}
export type TabelaPreco = "particular" | "guia_rosa";

function useTabelaParticular() {
  const { dados } = useCarregar(async () => {
    const hoje = new Date().toISOString().slice(0, 10);
    const r = ok(await supabase.from("procedimentos").select("descricao, tipo, precos(valor, convenio_id, plano_id, ativo, vigente_de)").eq("ativo", true).order("descricao")) as
      { descricao: string; tipo: string; precos: { valor: number; convenio_id: string | null; plano_id: string | null; ativo: boolean; vigente_de: string }[] }[];
    const itens: ItemTabela[] = [];
    for (const p of r) {
      const grupo = GRUPO_CAIXA[p.tipo];
      const pr = (p.precos ?? []).filter((x) => x.ativo && !x.convenio_id && !x.plano_id && x.vigente_de <= hoje)
        .sort((a, b) => b.vigente_de.localeCompare(a.vigente_de))[0];
      if (grupo && pr) itens.push({ nome: p.descricao, grupo, valor: Number(pr.valor) });
    }
    return itens;
  }, []);
  return dados ?? [];
}

const num = { textAlign: "right" as const, fontVariantNumeric: "tabular-nums" as const };
const n2 = (v: number) => Math.round(v * 100) / 100;

/** Aceita "1.234,56", "1234,56", "1234.56", "R$ 300" */
export function lerValor(s: string): number | null {
  let t = String(s ?? "").replace(/[R$\s]/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const v = Number(t);
  return Number.isFinite(v) ? n2(v) : null;
}
/** Campo de dinheiro com vírgula automática (pedido da recepção, 30/11): digitar 1 2 3 4 5 → "123,45".
 *  Só números contam; os dois últimos são os centavos. */
export function mascaraValor(v: string): string {
  const so = String(v ?? "").replace(/\D/g, "");
  const d = so.replace(/^0+/, "").slice(0, 13);
  if (!d) return so ? "0,00" : ""; // digitou só zero: vale R$ 0,00 (ex.: gaveta vazia)
  return (Number(d) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
/** Número → texto do campo de dinheiro ("1.234,50"); 0 vira vazio. */
export const valorCampo = (n: number) => (n ? n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "");
const pagoDe = (a: Atendimento) => n2(a.caixa_pagamentos.filter((p) => !p.cancelado).reduce((s, p) => s + Number(p.valor), 0));
const saldoDe = (a: Atendimento) => (a.cancelado || a.cortesia ? 0 : n2(Number(a.valor) - pagoDe(a)));

/* ---------- Divisão do valor entre médicos (pedido da dona e da recepção, 02/12) ----------
   Ex.: consulta com o Dr. Pedro + campo visual com a Eveline no mesmo paciente. */
interface LinhaParte { medico: string; valor: string; item: string }
const parteVazia = (): LinhaParte => ({ medico: "", valor: "", item: "" });
/** Junta partes do mesmo médico; devolve erro (texto) ou a lista pronta para gravar. */
function validarPartes(linhas: LinhaParte[], total: number): { erro?: string; partes: ParteMedico[] } {
  const usadas = linhas.filter((l) => l.medico || l.valor || l.item.trim());
  if (usadas.some((l) => !l.medico)) return { erro: "Escolha o médico/profissional de cada parte da divisão.", partes: [] };
  if (usadas.some((l) => lerValor(l.valor) === null)) return { erro: "Informe o valor de cada parte da divisão.", partes: [] };
  const mapa = new Map<string, ParteMedico>();
  for (const l of usadas) {
    const v = lerValor(l.valor) ?? 0;
    const ja = mapa.get(l.medico);
    const item = l.item.trim() || null;
    if (ja) { ja.valor = n2(ja.valor + v); ja.item = [ja.item, item].filter(Boolean).join(" + ") || null; }
    else mapa.set(l.medico, { medico_id: l.medico, valor: v, item });
  }
  const partes = [...mapa.values()];
  const soma = n2(partes.reduce((s, x) => s + x.valor, 0));
  if (soma !== n2(total)) return { erro: `A divisão soma ${fmtMoeda(soma)}, mas o valor do paciente é ${fmtMoeda(total)}. Acerte os valores.`, partes: [] };
  return { partes };
}
function EditorDivisao({ linhas, setLinhas, total, medicos }: {
  linhas: LinhaParte[]; setLinhas: (l: LinhaParte[]) => void; total: number; medicos: { id: string; nome: string }[];
}) {
  const soma = n2(linhas.reduce((s, l) => s + (lerValor(l.valor) ?? 0), 0));
  const falta = n2(total - soma);
  const muda = (i: number, k: keyof LinhaParte, v: string) => setLinhas(linhas.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  return (
    <div className="inteiro painel" style={{ padding: 10 }}>
      <div className="pequeno" style={{ marginBottom: 6 }}><b>➗ Para quem vai cada parte do valor</b></div>
      {linhas.map((l, i) => (
        <div key={i} className="linha" style={{ gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
          <select value={l.medico} onChange={(e) => muda(i, "medico", e.target.value)} style={{ minWidth: 180 }}>
            <option value="">Médico / profissional…</option>{medicos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select>
          <input placeholder="O quê (ex.: Campo visual)" value={l.item} onChange={(e) => muda(i, "item", e.target.value)} style={{ flex: 1, minWidth: 140 }} />
          <input inputMode="decimal" placeholder="R$" value={l.valor} onChange={(e) => muda(i, "valor", mascaraValor(e.target.value))} style={{ width: 110 }} />
          {linhas.length > 2 && <button type="button" className="mini" onClick={() => setLinhas(linhas.filter((_, j) => j !== i))}>✕</button>}
        </div>
      ))}
      <div className="linha pequeno" style={{ gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="mini" onClick={() => setLinhas([...linhas, { ...parteVazia(), valor: falta > 0 ? valorCampo(falta) : "" }])}>➕ Mais um médico</button>
        {falta > 0 && <span style={{ color: "#c62828" }}>falta dividir <b>{fmtMoeda(falta)}</b></span>}
        {falta < 0 && <span style={{ color: "#c62828" }}>passou <b>{fmtMoeda(-falta)}</b> do valor</span>}
        {falta === 0 && total > 0 && <span>✓ dividido certinho</span>}
      </div>
    </div>
  );
}
/** Texto da coluna Médico na lista do caixa. */
function MedicosDoAtendimento({ a, nome }: { a: Atendimento; nome: (id: string) => string }) {
  if (a.divisao?.length) return (
    <>{a.divisao.map((p, i) => (
      <div key={i} className="pequeno">{nome(p.medico_id)} · <b>{fmtMoeda(p.valor)}</b>{p.item ? <span className="muted"> ({p.item})</span> : null}</div>
    ))}</>
  );
  return <>{a.medico_id ? nome(a.medico_id) : "—"}</>;
}
/** ✏️ Editar: só o texto do que foi feito e o médico; valor e pagamento NÃO mudam (migração 0314, pedido da dona 03/12). */
function EditarAtendimento({ at, medicos, aoFechar, aoSalvar }: {
  at: Atendimento; medicos: { id: string; nome: string }[]; aoFechar: () => void; aoSalvar: () => void;
}) {
  const [descricao, setDescricao] = useState(at.descricao ?? "");
  const [medico, setMedico] = useState(at.medico_id ?? "");
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [temNota, setTemNota] = useState(false);
  const dividido = !!at.divisao?.length;
  useEffect(() => {
    void supabase.from("notas_fiscais").select("id").eq("origem", "caixa").eq("origem_id", at.id).in("status", ["processando", "autorizada"]).limit(1)
      .then((r) => setTemNota(!!r.data?.length));
  }, [at.id]);
  async function salvar() {
    setErro("");
    if (descricao.trim().length < 2) return setErro("Escreva o que foi feito.");
    if (motivo.trim().length < 3) return setErro("Escreva o motivo da edição (ex.: não fez consulta, só o procedimento).");
    if (descricao.trim() === (at.descricao ?? "") && (medico || null) === (at.medico_id ?? null)) return setErro("Nada foi alterado.");
    if (temNota && !window.confirm("A nota fiscal deste paciente JÁ FOI EMITIDA e não muda junto. Se a descrição da nota estiver errada, avise o Luciano ou a Soraline. Continuar?")) return;
    setSalvando(true);
    const { error } = await supabase.rpc("caixa_editar_atendimento", { p_id: at.id, p_descricao: descricao.trim(), p_medico: medico || null, p_motivo: motivo.trim() });
    if (error) { setSalvando(false); return setErro(msgErro(error)); }
    aoSalvar();
  }
  return (
    <Modal largo titulo={`Editar o lançamento de ${at.paciente_nome}`} aoFechar={aoFechar}
      rodape={<><button onClick={aoFechar}>Cancelar</button><button className="primario" disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : "Salvar edição"}</button></>}>
      <Aviso>{erro}</Aviso>
      <div className="aviso info" style={{ marginBottom: 8 }}>
        Aqui só se acerta <b>o que foi feito</b> e <b>o médico</b>. O <b>valor ({fmtMoeda(at.valor)}) e o pagamento não mudam</b>.
        Se o valor estiver errado, cancele e lance de novo. A edição fica registrada (quem, quando, o motivo e como estava antes).
      </div>
      {temNota && <div className="aviso" style={{ marginBottom: 8 }}>⚠️ A nota fiscal deste paciente <b>já foi emitida</b> e <b>não muda junto</b>.</div>}
      <div className="grade g2">
        <Campo rotulo="O que foi feito" className="inteiro"><input value={descricao} onChange={(e) => setDescricao(e.target.value)} autoFocus /></Campo>
        <Campo rotulo="Médico / profissional">
          <select value={medico} onChange={(e) => setMedico(e.target.value)} disabled={dividido}><option value="">—</option>{medicos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}</select>
          {dividido && <span className="pequeno muted">paciente dividido entre médicos: acerte pelo “➗ Dividir”</span>}
        </Campo>
        <Campo rotulo="Motivo da edição (obrigatório)"><input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: não fez consulta, só o procedimento" /></Campo>
      </div>
    </Modal>
  );
}

/** Dividir (ou refazer a divisão) de um paciente já lançado. */
function DividirAtendimento({ at, medicos, aoFechar, aoSalvar }: {
  at: Atendimento; medicos: { id: string; nome: string }[]; aoFechar: () => void; aoSalvar: () => void;
}) {
  const inicio: LinhaParte[] = at.divisao?.length
    ? at.divisao.map((p) => ({ medico: p.medico_id, valor: valorCampo(Number(p.valor)), item: p.item ?? "" }))
    : [{ medico: at.medico_id ?? "", valor: valorCampo(Number(at.valor)), item: "" }, parteVazia()];
  const [linhas, setLinhas] = useState<LinhaParte[]>(inicio);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function salvar(desfazer = false) {
    setErro("");
    let divisao: ParteMedico[] | null = null;
    if (!desfazer) {
      const v = validarPartes(linhas, Number(at.valor));
      if (v.erro) return setErro(v.erro);
      divisao = v.partes.length > 1 ? v.partes : null;
    }
    setSalvando(true);
    const medico = divisao?.[0]?.medico_id ?? (desfazer ? at.medico_id : validarPartes(linhas, Number(at.valor)).partes[0]?.medico_id ?? at.medico_id);
    const { error } = await supabase.from("caixa_atendimentos").update({ divisao, medico_id: medico ?? null }).eq("id", at.id);
    if (error) { setSalvando(false); return setErro(msgErro(error)); }
    aoSalvar();
  }
  return (
    <Modal largo titulo={`Dividir o valor de ${at.paciente_nome} entre médicos`} aoFechar={aoFechar}
      rodape={<>
        {at.divisao?.length ? <button disabled={salvando} onClick={() => salvar(true)}>Tirar a divisão</button> : null}
        <button onClick={aoFechar}>Cancelar</button>
        <button className="primario" disabled={salvando} onClick={() => salvar()}>{salvando ? "Salvando…" : "Salvar divisão"}</button>
      </>}>
      <Aviso>{erro}</Aviso>
      <p className="pequeno">{at.descricao ?? "Atendimento"} · valor do paciente <b>{fmtMoeda(at.valor)}</b>. O pagamento não muda: só diz para qual médico vai cada parte.</p>
      <div className="grade"><EditorDivisao linhas={linhas} setLinhas={setLinhas} total={Number(at.valor)} medicos={medicos} /></div>
    </Modal>
  );
}

/** Quem pode o quê (o banco confere de novo — migrações 0066 e 0098).
 *  Sem setor: junta os dois (serve para o menu). Recepção e Orientação Cirúrgica são caixas separados. */
export function papelCaixa(eu: Profissional | null, setor?: Setor) {
  const f = eu?.acesso_gestao && eu.funcao !== "admin" ? "faturamento" : eu?.funcao; // sócio (0245) = faturamento no caixa
  const rec = papelRecepcao(eu);
  const ori = {
    lancar: !!eu?.orientacao_cirurgica || f === "admin" || f === "faturamento",
    conferir: rec.conferir,
    aprovar: rec.aprovar,
    ver: !!eu?.orientacao_cirurgica || f === "admin" || f === "faturamento" || rec.conferir || rec.aprovar,
    receber: rec.receber,
  };
  if (setor === "recepcao") return rec;
  if (setor === "orientacao") return ori;
  return { lancar: rec.lancar || ori.lancar, conferir: rec.conferir, aprovar: rec.aprovar, ver: rec.ver || ori.ver, receber: rec.receber };
}
/** setores que a pessoa enxerga */
export function setoresCaixa(eu: Profissional | null): Setor[] {
  return (["recepcao", "orientacao"] as Setor[]).filter((s) => papelCaixa(eu, s).ver);
}
function papelRecepcao(eu: Profissional | null) {
  const f = eu?.acesso_gestao && eu.funcao !== "admin" ? "faturamento" : eu?.funcao; // sócio (0245) = faturamento no caixa
  // recepção que atende a Orientação Cirúrgica fica só com o caixa da orientação (migração 0099)
  const rec = f === "recepcao" && !eu?.orientacao_cirurgica;
  return {
    // abre, lança e fecha: recepção, administração e faturamento (migração 0083)
    lancar: rec || f === "admin" || f === "faturamento",
    conferir: !!eu?.caixa_conferir || f === "admin",
    aprovar: !!eu?.caixa_aprovar || f === "admin",
    ver: rec || f === "admin" || f === "faturamento" || !!eu?.caixa_conferir || !!eu?.caixa_aprovar || !!eu?.caixa_recebe_entrega,
    // dá o "Recebi" no dinheiro que a recepção entrega ao administrativo (migração 0171)
    receber: !!eu?.caixa_recebe_entrega || f === "admin",
  };
}

function useNomes() {
  const { dados } = useCarregar(async () => ok(await supabase.from("profissionais").select("id, nome, funcao, ativo, atende_pacientes, agenda_recurso").order("nome")) as { id: string; nome: string; funcao: string; ativo: boolean; atende_pacientes?: boolean; agenda_recurso?: boolean }[], []);
  return useMemo(() => {
    const mapa = new Map((dados ?? []).map((p) => [p.id, p.nome]));
    return {
      nome: (id?: string | null) => (id ? mapa.get(id)?.split(" ")[0] ?? "—" : "—"),
      nomeCompleto: (id?: string | null) => (id ? mapa.get(id) ?? "—" : "—"),
      // médicos + quem atende pacientes sem ser médico (ex.: tecnóloga — migração 0167); colunas de setor da agenda ficam de fora
      medicos: (dados ?? []).filter((p) => p.ativo && !p.agenda_recurso && (p.funcao === "medico" || !!p.atende_pacientes)),
    };
  }, [dados]);
}

async function rpc(nome: string, args: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(nome, args);
  if (error) throw error;
  return data;
}

// ================================================================== Lista de caixas
export default function Caixa() {
  const { eu } = useAuth();
  const setores = setoresCaixa(eu);
  const [setor, setSetor] = useState<Setor>(() => {
    const salvo = sessionStorage.getItem("caixa_setor") as Setor | null;
    return salvo && setores.includes(salvo) ? salvo : setores[0] ?? "recepcao";
  });
  const papel = papelCaixa(eu, setor);
  const nav = useNavigate();
  const nomes = useNomes();
  const { dados: todos, erro, carregando } = useCarregar(
    async () => ok(await supabase.from("caixas").select("*").order("aberto_em", { ascending: false }).limit(240)) as CaixaRow[], []);
  const [abrir, setAbrir] = useState(false);
  const podeReceber = papelCaixa(eu).receber;
  const entregas = useCarregar(async () => podeReceber
    ? ok(await supabase.from("caixa_saidas").select("*").in("tipo", ["entrega_adm", "entrega_fundo"]).eq("cancelado", false).is("recebido_em", null).order("criado_em")) as Saida[]
    : [], [podeReceber]);
  const dados = (todos ?? []).filter((c) => (c.setor ?? "recepcao") === setor);
  const aberto = dados.find((c) => c.status === "aberto");
  const aguardando = dados.filter((c) => (c.status === "fechado" && papel.conferir) || (c.status === "conferido" && papel.aprovar)
    || (c.status === "em_correcao" && papel.lancar)
    || (c.status === "dinheiro_conferido" && (c.dinheiro_conferido_por === eu?.id || !!eu?.caixa_corrigir)));
  function trocar(s: Setor) { setSetor(s); try { sessionStorage.setItem("caixa_setor", s); } catch { /* sem armazenamento */ } }

  return (
    <div>
      <div className="cabecalho">
        <div><h1>{SETORES[setor]}</h1><p className="sub" style={{ margin: 0 }}>{setor === "orientacao"
          ? "Dinheiro recebido pela Orientação Cirúrgica (cirurgias e lentes). Separado do caixa da recepção."
          : "Recebimentos do dia, saídas e fechamento (substitui a folha de papel)"}</p></div>
        <div className="linha" style={{ gap: 8 }}>
          {(!!eu?.caixa_visao_completa || eu?.funcao === "admin") && <Link to="/caixa-administrativo"><button>💼 Caixa do administrativo</button></Link>}
          {papel.lancar && !aberto && !carregando && <button className="primario" onClick={() => setAbrir(true)}>🔓 Abrir caixa</button>}
        </div>
      </div>
      <AvisoCaixaOrientacao />
      {setores.length > 1 && (
        <div className="linha" style={{ marginBottom: 14 }}>
          {setores.map((s) => <button key={s} className={s === setor ? "primario" : ""} onClick={() => trocar(s)}>{s === "recepcao" ? "🏥 Recepção" : "🩺 Orientação Cirúrgica"}</button>)}
        </div>
      )}
      <Aviso>{erro}</Aviso>
      {carregando ? <Carregando /> : (
        <>
          {aberto ? (
            <div className="painel" style={{ marginBottom: 16 }}>
              <div className="linha entre">
                <div>
                  <b>Caixa aberto</b> desde {fmtDataHora(aberto.aberto_em)} por {nomes.nomeCompleto(aberto.aberto_por)} · fundo de troco {fmtMoeda(aberto.fundo_troco)}
                  {aberto.motivo_devolucao && <div><Etiqueta cor="vermelho">Devolvido para correção</Etiqueta> <span className="pequeno">{aberto.motivo_devolucao}</span></div>}
                  {aberto.motivo_reabertura && <div><Etiqueta cor="vermelho">Reaberto para correção</Etiqueta> <span className="pequeno">{aberto.motivo_reabertura}</span></div>}
                </div>
                <button className="primario" onClick={() => nav(`/caixa/${aberto.id}`)}>Ir para o caixa →</button>
              </div>
            </div>
          ) : (
            <Aviso tipo="info">Nenhum caixa aberto agora.{papel.lancar ? " Clique em “Abrir caixa” para começar o dia." : ""}</Aviso>
          )}

          {(entregas.dados ?? []).length > 0 && (
            <div className="painel" style={{ marginBottom: 16, borderLeft: "4px solid #b26a00" }}>
              <h3 style={{ marginTop: 0 }}>💼 Dinheiro entregue pela recepção esperando o seu check</h3>
              <ul className="lista-simples">
                {(entregas.dados ?? []).map((s) => (
                  <li key={s.id}><b>{fmtMoeda(s.valor)}</b> · entregue por {nomes.nomeCompleto(s.criado_por)} em {fmtDataHora(s.criado_em)} · <Link to={`/caixa/${s.caixa_id}`}>abrir o caixa para dar o check</Link></li>
                ))}
              </ul>
            </div>
          )}
          {aguardando.length > 0 && (
            <div className="painel" style={{ marginBottom: 16 }}>
              <h3 style={{ marginTop: 0 }}>Esperando por você (inclui caixas em conferência)</h3>
              <ul className="lista-simples">
                {aguardando.map((c) => (
                  <li key={c.id}><Link to={`/caixa/${c.id}`}>Caixa de {fmtData(c.data)}</Link> · <Etiqueta cor={STATUS_CAIXA[c.status].cor}>{rotuloStatus(c)}</Etiqueta></li>
                ))}
              </ul>
            </div>
          )}

          <div className="painel rolagem">
            <h3 style={{ marginTop: 0 }}>Histórico</h3>
            {dados.length === 0 ? <div className="vazio">Nenhum caixa ainda.</div> : (
              <table className="tabela">
                <thead><tr><th>Data</th><th>Situação</th><th>Abriu</th><th>Fechou</th><th style={num}>Diferença na gaveta</th><th>Conferiu</th><th>Aprovou</th></tr></thead>
                <tbody>
                  {dados.map((c) => (
                    <tr key={c.id} style={{ cursor: "pointer" }} onClick={() => nav(`/caixa/${c.id}`)}>
                      <td><Link to={`/caixa/${c.id}`}>{fmtData(c.data)}</Link></td>
                      <td><Etiqueta cor={STATUS_CAIXA[c.status].cor}>{rotuloStatus(c)}</Etiqueta></td>
                      <td>{nomes.nome(c.aberto_por)}</td>
                      <td>{nomes.nome(c.fechado_por)}</td>
                      <td style={num}>{c.diferenca_dinheiro === null ? "—" : <Diferenca v={c.diferenca_dinheiro} />}</td>
                      <td>{nomes.nome(c.conferido_por)}</td>
                      <td>{nomes.nome(c.aprovado_por)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
      {abrir && <AbrirCaixa setor={setor} aoFechar={() => setAbrir(false)} aoSalvar={(id) => nav(`/caixa/${id}`)} />}
    </div>
  );
}

function Diferenca({ v }: { v: number }) {
  const x = Number(v);
  if (Math.abs(x) < 0.005) return <span style={{ color: "var(--verde, #1a7f37)" }}>✔ bateu</span>;
  return <b style={{ color: x < 0 ? "#c62828" : "#b26a00" }}>{x < 0 ? "faltou " : "sobrou "}{fmtMoeda(Math.abs(x))}</b>;
}

function AbrirCaixa({ setor, aoFechar, aoSalvar }: { setor: Setor; aoFechar: () => void; aoSalvar: (id: string) => void }) {
  const [fundo, setFundo] = useState(setor === "orientacao" ? "0,00" : "200,00");
  const [erro, setErro] = useState("");
  async function salvar() {
    const v = lerValor(fundo);
    if (v === null || v < 0) return setErro("Informe o fundo de troco (pode ser 0).");
    try { aoSalvar((await rpc("caixa_abrir", { p_fundo: v, p_setor: setor })) as string); } catch (e) { setErro(msgErro(e)); }
  }
  return (
    <Modal titulo={`Abrir ${SETORES[setor].toLowerCase()}`} aoFechar={aoFechar} rodape={<><button onClick={aoFechar}>Cancelar</button><button className="primario" onClick={salvar}>Abrir caixa</button></>}>
      <Aviso>{erro}</Aviso>
      <p>Quem abre o caixa fica registrada(o) como responsável do dia.</p>
      <Campo rotulo="Fundo de troco (dinheiro que já está na gaveta)"><input inputMode="decimal" value={fundo} onChange={(e) => setFundo(mascaraValor(e.target.value))} autoFocus /></Campo>
    </Modal>
  );
}

// ================================================================== Um caixa
export function CaixaDetalhe() {
  const { id } = useParams();
  const { eu } = useAuth();
  const nomes = useNomes();
  const { dados, erro, carregando, recarregar } = useCarregar(async () => {
    const [cx, ats, pags, sais, edicoes] = await Promise.all([
      supabase.from("caixas").select("*").eq("id", id!).single().then((r) => ok(r) as CaixaRow),
      supabase.from("caixa_atendimentos").select("*, caixa_pagamentos(*)").eq("caixa_id", id!).order("criado_em").then((r) => ok(r) as Atendimento[]),
      supabase.from("caixa_pagamentos").select("*, caixa_atendimentos(paciente_nome, caixa_id, descricao)").eq("caixa_id", id!).order("criado_em").then((r) => ok(r) as Pagamento[]),
      supabase.from("caixa_saidas").select("*").eq("caixa_id", id!).order("criado_em").then((r) => ok(r) as Saida[]),
      supabase.from("caixa_edicoes").select("*").eq("caixa_id", id!).order("editado_em").then((r) => ok(r) as Edicao[]),
    ]);
    // total que deve estar na gaveta calculado pelo banco (a recepção não enxerga as saídas — migração 0290)
    const esperadoBanco = await supabase.rpc("caixa_esperado_dinheiro", { p_caixa: id! }).then((r) => (r.error ? null : Number(r.data)));
    // saldos pendentes de outros dias (só interessa com o caixa aberto)
    let pendentes: Atendimento[] = [];
    if (cx.status === "aberto") {
      // só do mesmo setor: recepção e orientação não se misturam (migração 0098)
      const r = ok(await supabase.from("caixa_atendimentos").select("*, caixa_pagamentos(*), caixas!inner(setor)")
        .eq("caixas.setor", cx.setor ?? "recepcao").neq("caixa_id", id!).eq("cancelado", false).eq("cortesia", false).gt("valor", 0)
        .order("criado_em", { ascending: false }).limit(500)) as Atendimento[];
      pendentes = r.filter((a) => saldoDe(a) > 0);
    }
    return { cx, ats, pags, sais, pendentes, esperadoBanco, edicoes };
  }, [id]);
  const [fechouAgora, setFechouAgora] = useState(false);
  const [modal, setModal] = useState<"" | "receber" | "cortesia" | "saida" | "entrega" | "fechar" | "dinheiro" | "conferir" | "aprovar" | "devolver">("");
  const [pagarAt, setPagarAt] = useState<Atendimento | null>(null);
  const [incluirAt, setIncluirAt] = useState<Atendimento | null>(null);
  const [dividirAt, setDividirAt] = useState<Atendimento | null>(null);
  const [editarAt, setEditarAt] = useState<Atendimento | null>(null);
  const [notaAt, setNotaAt] = useState<Atendimento | null>(null);
  // lista de atendimentos: ordem (hora ou nome) e busca pelo nome do paciente (pedido da recepção, 26/11)
  const [ordem, setOrdem] = useState<"hora" | "nome">("hora");
  // filtro por forma de pagamento (pedido da recepção, 01/12): ajuda a bater com a maquininha, o extrato do PIX e as notas
  const [filtroPag, setFiltroPag] = useState<"todos" | Forma | "cartoes" | "cortesia" | "guia_rosa">("todos");
  const [busca, setBusca] = useState("");
  const [erroAcao, setErroAcao] = useState("");
  const [okAcao, setOkAcao] = useState("");

  if (carregando && !dados) return <Carregando />;
  if (erro || !dados) return <Aviso>{erro || "Caixa não encontrado."}</Aviso>;
  const { cx, ats, pags, sais, pendentes, esperadoBanco, edicoes } = dados;
  const papel = papelCaixa(eu, cx.setor ?? "recepcao");
  const aberto = cx.status === "aberto";
  const podeLancar = aberto && papel.lancar;
  // caixa de outro dia devolvido para correção (migração 0292): corrige e cancela, mas não recebe paciente novo
  const emCorrecao = cx.status === "em_correcao";
  const podeCorrigir = (aberto || emCorrecao) && papel.lancar;
  const souConferente = !!eu && (cx.dinheiro_conferido_por === eu.id || !!eu.caixa_corrigir);
  // Caixa simplificado (dona, 02/12): cada um vê só a sua parte.
  //  · visão completa (resumo de valores + dinheiro que saiu da gaveta): Luciano, Soraline, Andrea e administração
  //  · conferência passo a passo: quem confere, com o caixa fechado/em conferência
  //  · recepção: só os pacientes e três botões
  //  O caixa da Orientação Cirúrgica continua como era (completo).
  const setorRecepcao = (cx.setor ?? "recepcao") === "recepcao";
  const completa = !setorRecepcao || !!eu?.caixa_visao_completa || eu?.funcao === "admin";
  const modoConferencia = setorRecepcao && papel.conferir && (cx.status === "fechado" || cx.status === "dinheiro_conferido");

  const pagsValidos = pags.filter((p) => !p.cancelado);
  const porForma = Object.fromEntries(ORDEM_FORMAS.map((f) => [f, n2(pagsValidos.filter((p) => p.forma === f).reduce((s, p) => s + Number(p.valor), 0))])) as Record<Forma, number>;
  const totalRecebido = n2(ORDEM_FORMAS.reduce((s, f) => s + porForma[f], 0));
  const totalCartoes = n2(porForma.debito + porForma.credito_vista + porForma.credito_parcelado);
  const totalSaidas = n2(sais.filter((s) => !s.cancelado).reduce((s, x) => s + Number(x.valor), 0));
  const esperadoLocal = n2(Number(cx.fundo_troco) + porForma.dinheiro - totalSaidas);
  // quem não vê as saídas usa o cálculo do banco
  const esperadoDinheiro = completa || esperadoBanco === null ? esperadoLocal : esperadoBanco;
  const saisValidas = sais.filter((s) => !s.cancelado);
  const ehEntrega = (x: Saida) => x.tipo === "entrega_adm" || x.tipo === "entrega_fundo";
  const somaSaidas = (f: (x: Saida) => boolean) => n2(saisValidas.filter(f).reduce((t, x) => t + Number(x.valor), 0));
  const totalEntregasDia = somaSaidas((x) => x.tipo === "entrega_adm");
  const totalEntregasFundo = somaSaidas((x) => x.tipo === "entrega_fundo");
  const totalEntregas = n2(totalEntregasDia + totalEntregasFundo);
  const totalDespesas = n2(totalSaidas - totalEntregas);
  const entregasPendentes = saisValidas.filter((x) => ehEntrega(x) && !x.recebido_em);
  const saisMostrar = completa ? sais : sais.filter(ehEntrega);
  // fundo de troco e dinheiro do dia separados (pedido da recepção, 27/11)
  const fundoNaGaveta = n2(Number(cx.fundo_troco) - totalEntregasFundo);
  const diaNaGaveta = n2(porForma.dinheiro - totalEntregasDia - totalDespesas);
  const atsValidos = ats.filter((a) => !a.cancelado);
  const cortesias = atsValidos.filter((a) => a.cortesia).length;
  const faltaReceber = n2(atsValidos.reduce((s, a) => s + saldoDe(a), 0));
  const pagouCom = (a: Atendimento, f: Forma) => a.caixa_pagamentos.some((p) => p.forma === f && !p.cancelado && p.caixa_id === cx.id);
  const passaFiltro = (a: Atendimento) => filtroPag === "todos" ? true
    : filtroPag === "cartoes" ? (pagouCom(a, "debito") || pagouCom(a, "credito_vista") || pagouCom(a, "credito_parcelado"))
    : filtroPag === "cortesia" ? a.cortesia && !a.cancelado
    : filtroPag === "guia_rosa" ? a.tabela === "guia_rosa" && !a.cancelado
    : pagouCom(a, filtroPag);
  const filtroForma = filtroPag !== "todos" && filtroPag !== "cortesia" && filtroPag !== "guia_rosa" && filtroPag !== "cartoes" ? filtroPag : null;
  const ehCartao = (f: Forma) => f === "debito" || f === "credito_vista" || f === "credito_parcelado";
  const destacaForma = (f: Forma) => (filtroPag === "cartoes" ? ehCartao(f) : filtroForma === f);
  const atsVisiveis = ats
    .filter(passaFiltro)
    .filter((a) => !busca.trim() || semAcento(a.paciente_nome).includes(semAcento(busca.trim())))
    .sort((x, y) => (ordem === "nome" ? semAcento(x.paciente_nome).localeCompare(semAcento(y.paciente_nome)) : x.criado_em.localeCompare(y.criado_em)));
  const pagsSaldoAnterior = pags.filter((p) => p.caixa_atendimentos && p.caixa_atendimentos.caixa_id !== cx.id && (!filtroForma || p.forma === filtroForma));
  const totalFiltro = filtroPag === "cartoes" ? totalCartoes : filtroForma ? porForma[filtroForma]
    : filtroPag === "guia_rosa" ? n2(atsVisiveis.reduce((t, a) => t + pagoDe(a), 0)) : 0;

  async function cancelar(tabela: "caixa_atendimentos" | "caixa_pagamentos" | "caixa_saidas", linha: string, oque: string) {
    setErroAcao("");
    const motivo = window.prompt(`Cancelar ${oque}? Escreva o motivo:`);
    if (motivo === null) return;
    if (!motivo.trim()) return setErroAcao("Para cancelar é preciso escrever o motivo.");
    const { error } = await supabase.from(tabela).update({ cancelado: true, motivo_cancelamento: motivo.trim() }).eq("id", linha);
    if (error) setErroAcao(msgErro(error)); else recarregar();
  }

  async function receberEntrega(s: Saida) {
    setErroAcao("");
    if (!window.confirm(`Confirma que você recebeu ${fmtMoeda(s.valor)} em dinheiro, entregue por ${nomes.nomeCompleto(s.criado_por)}?`)) return;
    try { await rpc("caixa_entrega_receber", { p_saida: s.id }); recarregar(); } catch (e) { setErroAcao(msgErro(e)); }
  }

  async function concluirCorrecao() {
    setErroAcao("");
    const obs = window.prompt("Concluir a correção deste caixa? Ele volta para a conferência e a aprovação.\nO que foi corrigido? (ex.: paciente Luna estava lançada em dois dias)");
    if (obs === null) return;
    try { await rpc("caixa_concluir_correcao", { p_caixa: cx.id, p_obs: obs }); recarregar(); } catch (e) { setErroAcao(msgErro(e)); }
  }

  async function corrigir(acao: "caixa_cancelar" | "caixa_reabrir") {
    setErroAcao("");
    const texto = acao === "caixa_cancelar"
      ? "Cancelar este caixa (aberto por engano)? Ele não é apagado: fica no histórico como cancelado. Escreva o motivo:"
      : "Reabrir este caixa para correção? Ele fica “em correção” (o caixa de hoje continua aberto) e depois passa de novo pela conferência e aprovação. Escreva o motivo:";
    const motivo = window.prompt(texto);
    if (motivo === null) return;
    if (!motivo.trim()) return setErroAcao("É preciso escrever o motivo.");
    try { await rpc(acao, { p_caixa: cx.id, p_motivo: motivo.trim() }); recarregar(); } catch (e) { setErroAcao(msgErro(e)); }
  }

  return (
    <div>
      <div className="cabecalho">
        <div>
          <h1>{cx.setor === "orientacao" ? "Caixa da Orientação Cirúrgica" : "Caixa"} de {fmtData(cx.data)} <Etiqueta cor={STATUS_CAIXA[cx.status].cor}>{rotuloStatus(cx)}</Etiqueta></h1>
          <p className="sub" style={{ margin: 0 }}>
            Aberto por {nomes.nomeCompleto(cx.aberto_por)} em {fmtDataHora(cx.aberto_em)} · fundo de troco {fmtMoeda(cx.fundo_troco)}
          </p>
        </div>
        <div className="linha nao-imprimir">
          <Link to="/caixa"><button>← Caixas</button></Link>
          <button onClick={() => window.print()}>🖨️ Imprimir</button>
        </div>
      </div>
      <Aviso>{erroAcao}</Aviso>
      {okAcao && <Aviso tipo="ok">{okAcao} <button className="mini" onClick={() => setOkAcao("")}>OK</button></Aviso>}
      {fechouAgora && cx.setor === "orientacao" && cx.status !== "aberto" && <MensagemCaixaFechado data={cx.data} />}
      {cx.status === "cancelado" && (
        <Aviso tipo="info">Caixa cancelado por {nomes.nomeCompleto(cx.cancelado_por)} em {fmtDataHora(cx.cancelado_em)}: <b>{cx.motivo_cancelamento}</b>.</Aviso>
      )}
      {emCorrecao && (
        <div className="aviso alerta" style={{ border: "2px solid #e65100", background: "#fff3e0" }}>
          <b>🛠️ Você está corrigindo o caixa de {fmtData(cx.data)}.</b> O caixa de hoje continua aberto normalmente.
          {cx.motivo_reabertura && cx.reaberto_em && (!cx.devolvido_em || cx.reaberto_em > cx.devolvido_em)
            ? <> Reaberto por {nomes.nomeCompleto(cx.reaberto_por)}: <b>{cx.motivo_reabertura}</b>.</>
            : cx.motivo_devolucao ? <> Devolvido por {nomes.nomeCompleto(cx.devolvido_por)}: <b>{cx.motivo_devolucao}</b>.</> : null}
          <div className="pequeno" style={{ marginTop: 4 }}>Aqui dá para <b>cancelar</b> o que foi lançado errado, <b>acertar pagamentos</b> e <b>incluir</b> itens nos pacientes
            deste dia. Paciente novo se lança no caixa de hoje. Terminou? Clique em <b>“✔️ Concluir correção”</b>.</div>
          {papel.lancar && <div style={{ marginTop: 8 }}><button className="primario" onClick={() => concluirCorrecao()}>✔️ Concluir correção</button></div>}
        </div>
      )}
      {cx.motivo_reabertura && aberto && (
        <Aviso tipo="alerta">Reaberto para correção por {nomes.nomeCompleto(cx.reaberto_por)} em {fmtDataHora(cx.reaberto_em)}: <b>{cx.motivo_reabertura}</b>. Corrija e feche de novo.</Aviso>
      )}
      {cx.motivo_devolucao && aberto && (
        <Aviso tipo="alerta">Devolvido para correção por {nomes.nomeCompleto(cx.devolvido_por)} em {fmtDataHora(cx.devolvido_em)}: <b>{cx.motivo_devolucao}</b>. Corrija e feche de novo.</Aviso>
      )}

      {/* ---------- Ações do momento ---------- */}
      <div className="linha nao-imprimir" style={{ marginBottom: 14, flexWrap: "wrap" }}>
        {podeLancar && <>
          <button className="primario" style={{ fontSize: "1.05rem", padding: "10px 18px" }} onClick={() => setModal("receber")}>➕ Receber paciente</button>
          <button style={{ fontSize: "1.05rem", padding: "10px 18px" }} onClick={() => setModal("entrega")}>💼 Levar dinheiro para cima</button>
          <button style={{ fontSize: "1.05rem", padding: "10px 18px" }} onClick={() => setModal("fechar")}>🔒 Fechar o caixa</button>
          <details style={{ marginLeft: "auto" }}>
            <summary className="pequeno" style={{ cursor: "pointer" }}>⋯ Mais opções</summary>
            <div className="linha" style={{ gap: 6, marginTop: 6, flexWrap: "wrap" }}>
              <button className="mini" onClick={() => setModal("saida")}>🧾 Despesa pequena paga com dinheiro da gaveta</button>
              {eu?.caixa_corrigir && <button className="mini" onClick={() => corrigir("caixa_cancelar")} title="Só para caixa aberto por engano">🚫 Cancelar caixa</button>}
            </div>
          </details>
        </>}
        {cx.status === "fechado" && papel.conferir && !setorRecepcao && <>
          <button className="primario" onClick={() => setModal("conferir")}>✔️ Conferir</button>
          <button onClick={() => setModal("devolver")}>↩️ Devolver para correção</button>
        </>}
        {cx.status === "fechado" && papel.conferir && setorRecepcao && <button onClick={() => setModal("devolver")}>↩️ Devolver para correção</button>}
        {cx.status === "dinheiro_conferido" && souConferente && <button onClick={() => setModal("devolver")}>↩️ Devolver para correção</button>}
        {cx.status === "conferido" && papel.aprovar && <>
          <button className="primario" onClick={() => setModal("aprovar")}>✅ Aprovar</button>
          <button onClick={() => setModal("devolver")}>↩️ Devolver para correção</button>
        </>}
        {eu?.caixa_corrigir && aberto && !podeLancar && <button onClick={() => corrigir("caixa_cancelar")} title="Só para caixa aberto por engano">🚫 Cancelar caixa</button>}
        {eu?.caixa_corrigir && ["fechado", "dinheiro_conferido", "conferido", "aprovado"].includes(cx.status) && <button onClick={() => corrigir("caixa_reabrir")}>🔁 Reabrir para correção</button>}
      </div>

      {/* ---------- Conferência passo a passo (caixa da recepção) ---------- */}
      {modoConferencia && (
        <div className="painel nao-imprimir" style={{ marginBottom: 16, borderLeft: "4px solid #1565c0" }}>
          <h3 style={{ marginTop: 0 }}>Conferência do caixa — passo a passo</h3>
          <div className="linha" style={{ gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
            <b>1. 💵 Contar o dinheiro</b>
            {cx.status === "fechado"
              ? <button className="primario" onClick={() => setModal("dinheiro")}>Contar e confirmar o dinheiro</button>
              : <span style={{ color: "var(--verde, #1a7f37)" }}>✔ {nomes.nome(cx.dinheiro_conferido_por)} recebeu {fmtMoeda(cx.dinheiro_recebido)} · <Diferenca v={n2(Number(cx.dinheiro_recebido) - Number(cx.esperado_dinheiro ?? 0))} /></span>}
          </div>
          {cx.status === "fechado"
            ? <p className="pequeno muted" style={{ margin: 0 }}>Depois do dinheiro vêm: 2. cartões · 3. PIX · 4. notas fiscais · 5. entregar ao Luciano.</p>
            : <PainelConferencia cx={cx} pode={souConferente} nomeConferente={nomes.nomeCompleto(cx.dinheiro_conferido_por)}
                aoMudar={recarregar} aoConcluir={() => setModal("conferir")}
                aoVer={(item) => setFiltroPag(item === "cartoes" ? "cartoes" : item === "pix" ? "pix" : "todos")} />}
        </div>
      )}
      {!setorRecepcao && cx.status === "dinheiro_conferido" && (
        <PainelConferencia cx={cx} pode={souConferente} nomeConferente={nomes.nomeCompleto(cx.dinheiro_conferido_por)}
          aoMudar={recarregar} aoConcluir={() => setModal("conferir")} />
      )}

      {/* ---------- Resumo do dia (uma tabela no lugar dos quadros) ---------- */}
      {(completa || modoConferencia || !aberto) && (
        <div className="painel" style={{ marginBottom: 16 }}>
          <h3 style={{ marginTop: 0 }}>Resumo do dia</h3>
          <table className="tabela" style={{ maxWidth: 560 }}>
            <tbody>
              {ORDEM_FORMAS.map((f) => (
                <tr key={f} style={{ cursor: "pointer" }} onClick={() => setFiltroPag(f)} title="Clique para ver só estes pacientes">
                  <td>{FORMAS_CAIXA[f]}</td><td style={num}>{fmtMoeda(porForma[f])}</td>
                </tr>
              ))}
              <tr><td><b>Total recebido</b> <span className="pequeno muted">(cartões {fmtMoeda(totalCartoes)})</span></td><td style={num}><b>{fmtMoeda(totalRecebido)}</b></td></tr>
              {completa && <>
                <tr><td>💼 Entregue ao administrativo
                  {totalEntregasFundo > 0 && <div className="pequeno muted">dinheiro do dia {fmtMoeda(totalEntregasDia)} · fundo {fmtMoeda(totalEntregasFundo)}</div>}
                  {entregasPendentes.length > 0 && <div className="pequeno" style={{ color: "#b26a00" }}>⏳ {entregasPendentes.length} aguardando o “Recebi”</div>}</td>
                  <td style={num}>{fmtMoeda(totalEntregas)}</td></tr>
                <tr><td>🧾 Despesas</td><td style={num}>{fmtMoeda(totalDespesas)}</td></tr>
                <tr><td>💰 Fundo de troco na gaveta</td><td style={num}>{fmtMoeda(fundoNaGaveta)}</td></tr>
                <tr><td>💵 Dinheiro do dia na gaveta</td><td style={num}>{fmtMoeda(diaNaGaveta)}</td></tr>
              </>}
              <tr><td><b>Total que deve estar na gaveta</b> <span className="pequeno muted">(fundo + dinheiro do dia)</span></td><td style={num}><b>{fmtMoeda(aberto || emCorrecao ? esperadoDinheiro : cx.esperado_dinheiro)}</b></td></tr>
              {cx.contado_dinheiro !== null && <tr><td>Contado no fechamento</td><td style={num}>{fmtMoeda(cx.contado_dinheiro)} · <Diferenca v={Number(cx.diferenca_dinheiro)} /></td></tr>}
              {cx.dinheiro_recebido != null && <tr><td>Recebido na conferência</td><td style={num}>{fmtMoeda(cx.dinheiro_recebido)} · <Diferenca v={n2(Number(cx.dinheiro_recebido) - Number(cx.esperado_dinheiro ?? 0))} /></td></tr>}
              <tr><td>Atendimentos</td><td style={num}>{atsValidos.length}{cortesias ? ` · ${cortesias} cortesia(s)` : ""}{faltaReceber > 0 ? ` · falta receber ${fmtMoeda(faltaReceber)}` : ""}</td></tr>
            </tbody>
          </table>
        </div>
      )}
      {!completa && !modoConferencia && aberto && (atsValidos.length > 0) && (
        <p className="muted pequeno nao-imprimir" style={{ marginTop: -4 }}>{atsValidos.length} paciente(s) hoje{faltaReceber > 0 ? <> · <b style={{ color: "#c62828" }}>falta receber {fmtMoeda(faltaReceber)}</b></> : ""}</p>
      )}

      {/* ---------- Atendimentos ---------- */}
      <div className="painel rolagem" style={{ marginBottom: 16 }}>
        <div className="linha entre" style={{ flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>Atendimentos do caixa</h3>
          {ats.length > 0 && (
            <div className="linha nao-imprimir" style={{ flexWrap: "wrap", gap: 6 }}>
              <input placeholder="🔎 Procurar paciente" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ minWidth: 200 }} />
              <button className={ordem === "hora" ? "primario" : ""} onClick={() => setOrdem("hora")}>🕒 Por horário</button>
              <button className={ordem === "nome" ? "primario" : ""} onClick={() => setOrdem("nome")}>🔤 De A a Z</button>
            </div>
          )}
        </div>
        {ats.length > 0 && (
          <div className="linha nao-imprimir" style={{ flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
            <span className="pequeno muted">Mostrar:</span>
            {([["todos", "Todos"], ...ORDEM_FORMAS.map((f) => [f, FORMAS_CAIXA[f]]), ["cartoes", "💳 Todos os cartões"], ["cortesia", "🎁 Cortesia"], ["guia_rosa", "🩷 Guia Rosa"]] as [typeof filtroPag, string][]).map(([k, r]) => (
              <button key={k} className={"mini-l" + (filtroPag === k ? " primario" : "")} onClick={() => setFiltroPag(k)}>{r}</button>
            ))}
          </div>
        )}
        {filtroPag !== "todos" && (
          <div className="aviso info" style={{ marginBottom: 8 }}>
            Mostrando só <b>{filtroPag === "cortesia" ? "cortesias" : filtroPag === "guia_rosa" ? "Guia Rosa" : filtroPag === "cartoes" ? "cartões" : FORMAS_CAIXA[filtroPag]}</b>: {atsVisiveis.length} paciente(s)
            {filtroPag !== "cortesia" && <> · total <b>{fmtMoeda(totalFiltro)}</b></>}
            {filtroForma === "pix" && <> · confira os nomes de quem pagou com o extrato do banco</>}
            {(filtroPag === "cartoes" || filtroForma === "debito" || filtroForma === "credito_vista" || filtroForma === "credito_parcelado") && <> · confira com o relatório da maquininha</>}
            {" "}<button className="mini nao-imprimir" onClick={() => setFiltroPag("todos")}>Ver todos</button>
          </div>
        )}
        {ats.length === 0 ? <div className="vazio">Nenhum atendimento lançado.</div> : atsVisiveis.length === 0 ? <div className="vazio">{busca.trim() ? <>Nenhum paciente com “{busca}”</> : "Nenhum paciente"}{filtroPag !== "todos" ? " neste filtro" : ""} neste caixa.</div> : (
          <table className="tabela">
            <thead><tr><th>Hora</th><th>Paciente</th><th>Médico / profissional</th><th>O que foi feito</th><th style={num}>Valor</th><th>Pagamento</th><th style={num}>Falta</th><th>Lançou</th><th className="nao-imprimir"></th></tr></thead>
            <tbody>
              {atsVisiveis.map((a) => {
                const saldo = saldoDe(a);
                return (
                  <tr key={a.id} style={{ opacity: a.cancelado ? 0.5 : 1 }}>
                    <td>{new Date(a.criado_em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</td>
                    <td><b style={{ textDecoration: a.cancelado ? "line-through" : undefined }}>{a.paciente_nome}</b>{a.tabela === "guia_rosa" && <> <Etiqueta cor="roxo">🩷 Guia Rosa</Etiqueta></>}
                      {a.cancelado && <div className="pequeno"><Etiqueta cor="cinza">cancelado</Etiqueta> {a.motivo_cancelamento}</div>}
                      {a.observacao && <div className="pequeno muted">{a.observacao}</div>}</td>
                    <td><MedicosDoAtendimento a={a} nome={nomes.nomeCompleto} /></td>
                    <td>{a.descricao ?? "—"}
                      {edicoes.filter((e) => e.atendimento_id === a.id).map((e) => (
                        <div key={e.id} className="pequeno" style={{ marginTop: 4 }}>
                          <Etiqueta cor="amarelo">✏️ editado</Etiqueta> por {nomes.nome(e.editado_por)} em {fmtDataHora(e.editado_em)} · motivo: {e.motivo}
                          {e.descricao_antes !== e.descricao_depois && <div className="muted">antes: “{e.descricao_antes ?? "—"}”</div>}
                          {e.medico_antes !== e.medico_depois && <div className="muted">médico antes: {e.medico_antes ? nomes.nomeCompleto(e.medico_antes) : "—"}</div>}
                        </div>
                      ))}
                    </td>
                    <td style={num}>{a.cortesia ? <Etiqueta cor="azul">Cortesia</Etiqueta> : fmtMoeda(a.valor)}
                      {a.cortesia && <div className="pequeno muted">{a.motivo_cortesia}{a.cortesia_autorizada_por ? ` · autorizou: ${a.cortesia_autorizada_por}` : ""}</div>}</td>
                    <td>
                      {a.caixa_pagamentos.map((p) => (
                        <div key={p.id} className="pequeno" style={{ opacity: p.cancelado || ((filtroForma || filtroPag === "cartoes") && !destacaForma(p.forma)) ? 0.45 : 1, textDecoration: p.cancelado ? "line-through" : undefined, fontWeight: destacaForma(p.forma) ? 700 : undefined }}>
                          {FORMAS_CAIXA[p.forma]}{p.forma === "credito_parcelado" ? ` ${p.parcelas}x` : ""} {fmtMoeda(p.valor)}
                          {p.pagador ? <span className={filtroForma === "pix" ? "" : "muted"}> · {filtroForma === "pix" ? <>pagou: <b>{p.pagador}</b></> : p.pagador}</span> : null}
                          {p.caixa_id !== cx.id && <span className="muted"> · em outro dia</span>}
                          {podeCorrigir && !p.cancelado && p.caixa_id === cx.id && !a.venda_id && <button className="mini nao-imprimir" style={{ marginLeft: 6 }} onClick={() => cancelar("caixa_pagamentos", p.id, "este pagamento")}>✕</button>}
                        </div>
                      ))}
                    </td>
                    <td style={num}>{saldo > 0 ? <b style={{ color: "#c62828" }}>{fmtMoeda(saldo)}</b> : "—"}</td>
                    <td>{nomes.nome(a.criado_por)}</td>
                    <td className="nao-imprimir" style={{ whiteSpace: "nowrap" }}>
                      {a.venda_id && <span className="pequeno muted">pela tela de vendas</span>}
                      {!a.cancelado && !a.cortesia && saldo <= 0 && Number(a.valor) > 0 && !a.venda_id && <button className="mini" onClick={() => setNotaAt(a)} title="Emitir a nota fiscal deste atendimento">🧾 Nota</button>}
                      {podeCorrigir && !a.cancelado && !a.cortesia && !a.venda_id && Number(a.valor) > 0 && <button className="mini" onClick={() => setDividirAt(a)} title="Dividir o valor deste paciente entre médicos">➗ Dividir</button>}
                      {podeCorrigir && !a.cancelado && !a.venda_id && !a.conta_id && <button className="mini" onClick={() => setEditarAt(a)} title="Acertar o texto do que foi feito ou o médico (valor e pagamento não mudam)">✏️ Editar</button>}
                      {podeCorrigir && !a.cancelado && !a.cortesia && !a.venda_id && <button className="mini" onClick={() => setIncluirAt(a)} title="Incluir exames ou procedimentos neste mesmo paciente">➕ Incluir</button>}
                      {podeCorrigir && saldo > 0 && !a.venda_id && <button className="mini" onClick={() => setPagarAt(a)}>Receber</button>}
                      {podeCorrigir && !a.cancelado && !a.venda_id && <button className="mini" onClick={() => cancelar("caixa_atendimentos", a.id, `o atendimento de ${a.paciente_nome}`)}>Cancelar</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {pagsSaldoAnterior.length > 0 && (
        <div className="painel rolagem" style={{ marginBottom: 16 }}>
          <h3 style={{ marginTop: 0 }}>Recebimentos de saldos de outros dias</h3>
          <table className="tabela">
            <thead><tr><th>Paciente</th><th>Forma</th><th style={num}>Valor</th><th>Lançou</th><th className="nao-imprimir"></th></tr></thead>
            <tbody>{pagsSaldoAnterior.map((p) => (
              <tr key={p.id} style={{ opacity: p.cancelado ? 0.5 : 1 }}>
                <td>{p.caixa_atendimentos?.paciente_nome}{p.cancelado && <> <Etiqueta cor="cinza">cancelado</Etiqueta></>}</td>
                <td>{FORMAS_CAIXA[p.forma]}{p.forma === "credito_parcelado" ? ` ${p.parcelas}x` : ""}{p.pagador ? ` · ${p.pagador}` : ""}</td>
                <td style={num}>{fmtMoeda(p.valor)}</td>
                <td>{nomes.nome(p.criado_por)}</td>
                <td className="nao-imprimir">{podeCorrigir && !p.cancelado && <button className="mini" onClick={() => cancelar("caixa_pagamentos", p.id, "este pagamento")}>Cancelar</button>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}

      {/* ---------- Saídas: só visão completa (dona, 02/12); quem só recebe entregas vê as entregas ---------- */}
      {(completa || (papel.receber && sais.some(ehEntrega))) && (
      <div className="painel rolagem" style={{ marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>Dinheiro que saiu da gaveta</h3>
        {saisMostrar.length === 0 ? <div className="vazio">Nenhuma entrega ao administrativo nem despesa.</div> : (
          <table className="tabela">
            <thead><tr><th>Hora</th><th>Tipo</th><th>Motivo / situação</th><th style={num}>Valor</th><th>Lançou</th><th className="nao-imprimir"></th></tr></thead>
            <tbody>{saisMostrar.map((s) => (
              <tr key={s.id} style={{ opacity: s.cancelado ? 0.5 : 1 }}>
                <td>{new Date(s.criado_em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</td>
                <td>{s.tipo === "entrega_fundo" ? "💰 Fundo de troco entregue" : s.tipo === "entrega_adm" ? "💼 Dinheiro do dia entregue" : "🧾 Despesa"}</td>
                <td>
                  {ehEntrega(s)
                    ? (s.recebido_em
                        ? <span style={{ color: "var(--verde, #1a7f37)" }}>✅ Recebido por <b>{nomes.nomeCompleto(s.recebido_por)}</b> às {new Date(s.recebido_em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}{new Date(s.recebido_em).toDateString() !== new Date(s.criado_em).toDateString() ? ` de ${fmtData(s.recebido_em)}` : ""}</span>
                        : !s.cancelado && <b style={{ color: "#b26a00" }}>⏳ Aguardando o check do administrativo</b>)
                    : <>{s.motivo}{s.autorizado_por ? <span className="muted"> · autorizou: {s.autorizado_por}</span> : null}</>}
                  {ehEntrega(s) && s.motivo.includes(" — ") && <div className="pequeno muted">{s.motivo.split(" — ").slice(1).join(" — ")}</div>}
                  {s.cancelado && <div className="pequeno"><Etiqueta cor="cinza">cancelada</Etiqueta> {s.motivo_cancelamento}</div>}
                </td>
                <td style={num}>{fmtMoeda(s.valor)}</td>
                <td>{nomes.nome(s.criado_por)}</td>
                <td className="nao-imprimir" style={{ whiteSpace: "nowrap" }}>
                  {ehEntrega(s) && !s.cancelado && !s.recebido_em && papel.receber && <button className="mini primario" onClick={() => receberEntrega(s)}>✔️ Recebi</button>}
                  {podeCorrigir && !s.cancelado && !s.recebido_em && <button className="mini" onClick={() => cancelar("caixa_saidas", s.id, ehEntrega(s) ? "esta entrega" : "esta despesa")}>Cancelar</button>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
      )}

      {/* ---------- Saldos pendentes de outros dias ---------- */}
      {podeLancar && pendentes.length > 0 && (
        <div className="painel rolagem nao-imprimir" style={{ marginBottom: 16 }}>
          <h3 style={{ marginTop: 0 }}>Pacientes com valor a receber de outros dias</h3>
          <table className="tabela">
            <thead><tr><th>Paciente</th><th>O que foi feito</th><th style={num}>Valor</th><th style={num}>Falta</th><th></th></tr></thead>
            <tbody>{pendentes.map((a) => (
              <tr key={a.id}>
                <td>{a.paciente_nome} <span className="muted pequeno">({fmtData(a.criado_em)})</span></td>
                <td>{a.descricao ?? "—"}</td>
                <td style={num}>{fmtMoeda(a.valor)}</td>
                <td style={num}><b style={{ color: "#c62828" }}>{fmtMoeda(saldoDe(a))}</b></td>
                <td><button className="mini" onClick={() => setPagarAt(a)}>Receber</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}

      {/* ---------- Caminho do caixa ---------- */}
      <details className="painel">
        <summary style={{ cursor: "pointer" }}><b>Caminho do caixa</b> <span className="pequeno muted">(quem abriu, fechou, conferiu e aprovou — clique para ver)</span></summary>
        <ul className="lista-simples">
          <li>🔓 Aberto por <b>{nomes.nomeCompleto(cx.aberto_por)}</b> em {fmtDataHora(cx.aberto_em)}</li>
          {cx.fechado_em && <li>🔒 Fechado por <b>{nomes.nomeCompleto(cx.fechado_por)}</b> em {fmtDataHora(cx.fechado_em)}{cx.obs_fechamento ? ` — ${cx.obs_fechamento}` : ""}</li>}
          {cx.dinheiro_conferido_em && <li>💵 Dinheiro conferido por <b>{nomes.nomeCompleto(cx.dinheiro_conferido_por)}</b> em {fmtDataHora(cx.dinheiro_conferido_em)} — recebeu {fmtMoeda(cx.dinheiro_recebido)}{cx.obs_dinheiro ? ` — ${cx.obs_dinheiro}` : ""}</li>}
          {cx.check_cartoes_em && <li>💳 Cartões conferidos em {fmtDataHora(cx.check_cartoes_em)}{cx.obs_cartoes ? ` — ${cx.obs_cartoes}` : ""}</li>}
          {cx.check_pix_em && <li>📲 PIX conferido em {fmtDataHora(cx.check_pix_em)}{cx.obs_pix ? ` — ${cx.obs_pix}` : ""}</li>}
          {cx.check_notas_em && <li>🧾 Notas fiscais conferidas em {fmtDataHora(cx.check_notas_em)}{cx.obs_notas ? ` — ${cx.obs_notas}` : ""}</li>}
          {cx.conferido_em && <li>✔️ Conferência completa por <b>{nomes.nomeCompleto(cx.conferido_por)}</b> em {fmtDataHora(cx.conferido_em)}{cx.obs_conferencia ? ` — ${cx.obs_conferencia}` : ""}</li>}
          {cx.aprovado_em && <li>✅ Aprovado por <b>{nomes.nomeCompleto(cx.aprovado_por)}</b> em {fmtDataHora(cx.aprovado_em)}{cx.obs_aprovacao ? ` — ${cx.obs_aprovacao}` : ""}</li>}
          {cx.reaberto_em && <li>🔁 Reaberto para correção por <b>{nomes.nomeCompleto(cx.reaberto_por)}</b> em {fmtDataHora(cx.reaberto_em)} — {cx.motivo_reabertura}</li>}
          {cx.cancelado_em && <li>🚫 Cancelado por <b>{nomes.nomeCompleto(cx.cancelado_por)}</b> em {fmtDataHora(cx.cancelado_em)} — {cx.motivo_cancelamento}</li>}
          {cx.correcao_concluida_em && <li>🛠️ Correção concluída por <b>{nomes.nomeCompleto(cx.correcao_concluida_por)}</b> em {fmtDataHora(cx.correcao_concluida_em)}</li>}
          {cx.devolvido_em && <li>↩️ Última devolução: {nomes.nomeCompleto(cx.devolvido_por)} em {fmtDataHora(cx.devolvido_em)} — {cx.motivo_devolucao}</li>}
        </ul>
      </details>

      {/* ---------- Prévia fixa no rodapé (pedido da recepção, 02/12): vai somando a cada paciente ---------- */}
      {aberto && (
        <>
          <div style={{ height: 64 }} className="nao-imprimir" />
          <div className="nao-imprimir" style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 50, background: "#0d47a1", color: "white",
            padding: "8px 16px", display: "flex", flexWrap: "wrap", gap: "6px 18px", alignItems: "center", justifyContent: "center", fontSize: "0.95rem",
            boxShadow: "0 -2px 8px rgba(0,0,0,.2)" }}>
            <span>💵 Dinheiro <b>{fmtMoeda(porForma.dinheiro)}</b></span>
            <span>📲 PIX <b>{fmtMoeda(porForma.pix)}</b></span>
            <span>💳 Débito <b>{fmtMoeda(porForma.debito)}</b></span>
            <span>💳 Crédito <b>{fmtMoeda(n2(porForma.credito_vista + porForma.credito_parcelado))}</b>
              {/* separado como na maquininha (pedido da recepção, 04/12) */}
              <span style={{ opacity: 0.85 }}> (à vista <b>{fmtMoeda(porForma.credito_vista)}</b> · parcelado <b>{fmtMoeda(porForma.credito_parcelado)}</b>)</span></span>
            <span>🧾 Total do dia <b>{fmtMoeda(totalRecebido)}</b></span>
            <span style={{ background: "rgba(255,255,255,.15)", padding: "2px 8px", borderRadius: 6 }}>🗄️ Na gaveta (com o troco) <b>{fmtMoeda(esperadoDinheiro)}</b></span>
          </div>
        </>
      )}

      {modal === "receber" && <NovoAtendimento caixaId={cx.id} medicos={nomes.medicos} aoFechar={() => setModal("")} aoSalvar={() => { setModal(""); recarregar(); }} />}
      {modal === "cortesia" && <NovoAtendimento cortesia caixaId={cx.id} medicos={nomes.medicos} aoFechar={() => setModal("")} aoSalvar={() => { setModal(""); recarregar(); }} />}
      {modal === "saida" && <NovaSaida caixaId={cx.id} aoFechar={() => setModal("")} aoSalvar={(m) => { setModal(""); setOkAcao(m ?? ""); recarregar(); }} />}
      {modal === "entrega" && <NovaSaida entrega fundoPadrao={Number(cx.fundo_troco)} fundoNaGaveta={completa ? fundoNaGaveta : undefined} diaNaGaveta={completa ? diaNaGaveta : undefined} caixaId={cx.id} aoFechar={() => setModal("")} aoSalvar={(m) => { setModal(""); setOkAcao(m ?? ""); recarregar(); }} />}
      {modal === "fechar" && <FecharCaixa cx={cx} completo={completa} esperado={esperadoDinheiro} fundoNaGaveta={fundoNaGaveta} diaNaGaveta={diaNaGaveta} porForma={porForma} faltaReceber={faltaReceber} entregasPendentes={n2(entregasPendentes.reduce((t, x) => t + Number(x.valor), 0))} aoFechar={() => setModal("")} aoSalvar={() => { setModal(""); setFechouAgora(true); recarregar(); }} />}
      {modal === "dinheiro" && <ConferirDinheiro cx={cx} souQuemFechou={!!eu && cx.fechado_por === eu.id} aoFechar={() => setModal("")} aoSalvar={() => { setModal(""); recarregar(); }} />}
      {(modal === "conferir" || modal === "aprovar" || modal === "devolver") && (
        <Decisao tipo={modal} cx={cx} souQuemFechou={!!eu && cx.fechado_por === eu.id} aoFechar={() => setModal("")} aoSalvar={() => { setModal(""); recarregar(); }} />
      )}
      {notaAt && <EmitirNota origem="caixa" origemId={notaAt.id} pacienteId={notaAt.paciente_id ?? null} nome={notaAt.paciente_nome}
        descricao={notaAt.descricao ?? ""} valor={Number(notaAt.valor)} aoFechar={() => setNotaAt(null)} />}
      {editarAt && <EditarAtendimento at={editarAt} medicos={nomes.medicos} aoFechar={() => setEditarAt(null)} aoSalvar={() => { setEditarAt(null); recarregar(); }} />}
      {dividirAt && <DividirAtendimento at={dividirAt} medicos={nomes.medicos} aoFechar={() => setDividirAt(null)} aoSalvar={() => { setDividirAt(null); recarregar(); }} />}
      {incluirAt && <IncluirNoAtendimento caixaId={cx.id} at={incluirAt} medicos={nomes.medicos} aoFechar={() => setIncluirAt(null)} aoSalvar={() => { setIncluirAt(null); recarregar(); }} />}
      {pagarAt && <ReceberSaldo caixaId={cx.id} at={pagarAt} aoFechar={() => setPagarAt(null)} aoSalvar={() => { setPagarAt(null); recarregar(); }} />}
    </div>
  );
}

// ------------------------------------------------------------------ linhas de pagamento
interface LinhaPag { forma: Forma; valor: string; parcelas: string; pagador: string }
const linhaVazia = (valor = ""): LinhaPag => ({ forma: "pix", valor, parcelas: "2", pagador: "" });

function LinhasPagamento({ linhas, setLinhas }: { linhas: LinhaPag[]; setLinhas: (l: LinhaPag[]) => void }) {
  const muda = (i: number, k: keyof LinhaPag, v: string) => setLinhas(linhas.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  return (
    <div className="inteiro">
      {linhas.map((l, i) => (
        <div key={i} className="grade g4" style={{ alignItems: "end", marginBottom: 6 }}>
          <Campo rotulo={i === 0 ? "Forma de pagamento" : "Outra forma"}>
            <select value={l.forma} onChange={(e) => muda(i, "forma", e.target.value)}>
              {ORDEM_FORMAS.map((f) => <option key={f} value={f}>{FORMAS_CAIXA[f]}</option>)}
            </select>
          </Campo>
          <Campo rotulo="Valor pago (R$)"><input inputMode="decimal" value={l.valor} onChange={(e) => muda(i, "valor", mascaraValor(e.target.value))} /></Campo>
          {l.forma === "credito_parcelado" ? (
            <Campo rotulo="Parcelas">
              <select value={l.parcelas} onChange={(e) => muda(i, "parcelas", e.target.value)}>{Array.from({ length: 23 }, (_, k) => k + 2).map((n) => <option key={n} value={n}>{n}x</option>)}</select>
            </Campo>
          ) : l.forma === "pix" ? (
            <Campo rotulo="Quem pagou o PIX"><input value={l.pagador} onChange={(e) => muda(i, "pagador", e.target.value)} placeholder="nome no extrato" /></Campo>
          ) : <div />}
          <div>{linhas.length > 1 && <button className="mini" onClick={() => setLinhas(linhas.filter((_, j) => j !== i))}>Remover</button>}</div>
        </div>
      ))}
      <button className="mini" onClick={() => setLinhas([...linhas, linhaVazia()])}>➕ Dividir em outra forma</button>
    </div>
  );
}

function validarLinhas(linhas: LinhaPag[]): { erro?: string; pags: { forma: Forma; valor: number; parcelas: number; pagador: string | null }[] } {
  const pags = [];
  for (const l of linhas) {
    if (!l.valor.trim()) continue;
    const v = lerValor(l.valor);
    if (v === null || v <= 0) return { erro: "Valor pago inválido.", pags: [] };
    pags.push({ forma: l.forma, valor: v, parcelas: l.forma === "credito_parcelado" ? Number(l.parcelas) : 1, pagador: l.forma === "pix" ? l.pagador.trim() || null : null });
  }
  return { pags };
}

async function gravarPagamentos(caixaId: string, atendimentoId: string, pags: ReturnType<typeof validarLinhas>["pags"]) {
  if (!pags.length) return;
  const { error } = await supabase.from("caixa_pagamentos").insert(pags.map((p) => ({ ...p, caixa_id: caixaId, atendimento_id: atendimentoId })));
  if (error) throw error;
}

// ------------------------------------------------------------------ modais
function NovoAtendimento({ caixaId, medicos, cortesia: cortesiaInicial, aoFechar, aoSalvar }: {
  caixaId: string; medicos: { id: string; nome: string }[]; cortesia?: boolean; aoFechar: () => void; aoSalvar: () => void;
}) {
  // cortesia agora é uma opção dentro de "Receber paciente" (caixa simplificado, 02/12)
  const [cortesia, setCortesia] = useState(!!cortesiaInicial);
  const [f, setF] = useState({ paciente: "", medico: "", valor: "", motivo: cortesia ? "Retorno" : "", autorizou: "", obs: "" });
  // tipos e itens marcados (pode marcar vários: ex. tonometria + mapeamento + microscopia no mesmo paciente)
  // nada vem marcado: a recepção escolhe o que foi feito (pedido da dona, 03/12 — caso "Consulta + Iridotomia" sem consulta)
  const [tipos, setTipos] = useState<TipoRecebimento[]>(cortesiaInicial ? ["Consulta"] : []);
  const [itens, setItens] = useState<string[]>(cortesia ? ["Retorno"] : []);
  const [outros, setOutros] = useState("");
  const [filtro, setFiltro] = useState("");
  const [valorManual, setValorManual] = useState(false);
  const tabela = useTabelaParticular();
  const rosa = useGuiaRosa();
  // tabela de preços do recebimento: Particular ou Guia Rosa (pedido da recepção, 27/11)
  const [tabPreco, setTabPreco] = useState<TabelaPreco>("particular");
  const mapaDe = (t: TabelaPreco) => {
    const m = new Map(tabela.map((i) => [i.nome, i.valor]));
    if (t === "guia_rosa") for (const [k, v] of rosa) if (m.has(k)) m.set(k, v);
    return m;
  };
  const precoDe = useMemo(() => mapaDe(tabPreco), [tabela, rosa, tabPreco]); // eslint-disable-line react-hooks/exhaustive-deps
  const detalhes = (t: TipoRecebimento) => (tabela.length
    ? tabela.filter((i) => i.grupo === t && (tabPreco !== "guia_rosa" || !SEM_GUIA_ROSA.has(i.nome) || itens.includes(i.nome))).map((i) => i.nome)
    : DETALHES[t]);
  const somaTabela = (lista: string[], mapa = precoDe) => n2(lista.reduce((s, i) => s + (mapa.get(i) ?? 0), 0));
  function mudaTabPreco(t: TabelaPreco) {
    setTabPreco(t);
    if (!cortesia && !valorManual && tabela.length) {
      const soma = somaTabela(itens, mapaDe(t));
      mudaValor(soma ? valorCampo(soma) : "");
    }
  }
  const descricao = [
    ...TIPOS_RECEBIMENTO.filter((t) => tipos.includes(t)).map((t) => {
      const marcados = detalhes(t).filter((d) => itens.includes(d));
      return marcados.length ? `${t} (${marcados.join(", ")})` : t;
    }),
    ...(outros.trim() ? [outros.trim()] : []),
  ].join(" + ");
  function alternaTipo(t: TipoRecebimento) {
    if (tipos.includes(t)) {
      setTipos(tipos.filter((x) => x !== t));
      trocaItens(itens.filter((i) => !detalhes(t).includes(i)));
    } else setTipos([...tipos, t]);
  }
  // marcar/desmarcar itens soma os preços da tabela particular no valor (enquanto ninguém digitou o valor à mão)
  function trocaItens(novos: string[]) {
    setItens(novos);
    if (!cortesia && !valorManual && precoDe.size) {
      const soma = somaTabela(novos);
      mudaValor(soma ? valorCampo(soma) : "");
    }
  }
  const alternaItem = (i: string) => {
    // achado pela busca em outro grupo: marca o grupo também
    const grupo = TIPOS_RECEBIMENTO.find((t) => detalhes(t).includes(i));
    if (grupo && !tipos.includes(grupo) && !itens.includes(i)) setTipos([...tipos, grupo]);
    trocaItens(itens.includes(i) ? itens.filter((x) => x !== i) : [...itens, i]);
  };
  // com algo digitado na busca, procura em TODOS os grupos (não só nos marcados)
  const casaBusca = (d: string) => !!filtro.trim() && semAcento(d).includes(semAcento(filtro.trim()));
  const [linhas, setLinhas] = useState<LinhaPag[]>([linhaVazia()]);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const valor = lerValor(f.valor) ?? 0;
  // dividir o valor entre médicos (02/12)
  const [dividir, setDividir] = useState(false);
  const [partes, setPartes] = useState<LinhaParte[]>([]);
  function ligaDivisao() {
    setDividir(true);
    setPartes([{ medico: f.medico, valor: valor ? valorCampo(valor) : "", item: "" }, parteVazia()]);
  }
  const { pags } = validarLinhas(linhas);
  const pago = n2(pags.reduce((s, p) => s + p.valor, 0));
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  // ao digitar o valor do atendimento, preenche o valor da 1ª forma (se ainda vazio ou igual ao anterior)
  function mudaValor(v: string) {
    const antigo = f.valor;
    setF({ ...f, valor: v });
    if (linhas.length === 1 && (!linhas[0].valor || linhas[0].valor === antigo)) setLinhas([{ ...linhas[0], valor: v }]);
  }

  async function salvar() {
    setErro("");
    if (f.paciente.trim().length < 2) return setErro("Informe o nome do paciente.");
    if (!descricao.trim()) return setErro("Marque o que foi feito: Consulta, Exame ou Procedimento.");
    if (cortesia && !f.motivo.trim()) return setErro("Informe o motivo da cortesia.");
    if (!cortesia) {
      if (lerValor(f.valor) === null || valor <= 0) {
        // itens sem cobrança na tabela (ex.: Revisão, sessão seguinte de pacote de fotocoagulação)
        if (itens.length && itens.every((i) => precoDe.get(i) === 0))
          return setErro("Estes itens não são cobrados (R$ 0,00). Feche esta janela e use o botão “🎁 Cortesia (sem cobrança)”.");
        return setErro("Informe o valor do atendimento.");
      }
      const v = validarLinhas(linhas);
      if (v.erro) return setErro(v.erro);
      if (pago > valor) return setErro("O valor pago está maior que o valor do atendimento.");
    }
    let divisao: ParteMedico[] | null = null;
    if (dividir && !cortesia) {
      const d = validarPartes(partes, valor);
      if (d.erro) return setErro(d.erro);
      divisao = d.partes.length > 1 ? d.partes : null;
    }
    const medicoId = divisao?.[0]?.medico_id ?? (dividir && !cortesia ? validarPartes(partes, valor).partes[0]?.medico_id : f.medico) ?? null;
    setSalvando(true);
    try {
      const r = await supabase.from("caixa_atendimentos").insert({
        caixa_id: caixaId, paciente_nome: f.paciente.trim(), medico_id: medicoId || null, divisao, descricao, tabela: cortesia ? "particular" : tabPreco,
        valor: cortesia ? 0 : valor, cortesia: !!cortesia, motivo_cortesia: cortesia ? f.motivo.trim() : null,
        cortesia_autorizada_por: cortesia ? f.autorizou.trim() || null : null, observacao: f.obs.trim() || null,
      }).select("id").single();
      if (r.error) throw r.error;
      if (!cortesia) {
        try { await gravarPagamentos(caixaId, (r.data as { id: string }).id, pags); }
        catch (e) { setSalvando(false); return setErro("O atendimento foi lançado, mas o pagamento não: " + msgErro(e) + " — use o botão “Receber” na lista."); }
      }
      aoSalvar();
    } catch (e) { setErro(msgErro(e)); setSalvando(false); }
  }

  return (
    <Modal largo titulo={cortesia ? "Receber paciente — sem cobrança (cortesia)" : "Receber paciente"} aoFechar={aoFechar}
      rodape={<><button onClick={aoFechar}>Cancelar</button><button className="primario" disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : "Salvar"}</button></>}>
      <Aviso>{erro}</Aviso>
      <div className="grade g2">
        <label className="check inteiro">
          <input type="checkbox" checked={cortesia} onChange={(e) => { setCortesia(e.target.checked); if (e.target.checked && !f.motivo) setF({ ...f, motivo: "Retorno" }); }} />
          <b>&nbsp;🎁 Sem cobrança</b>&nbsp;(cortesia, retorno)
        </label>
        {!cortesia && rosa.size > 0 && (
          <div className="inteiro linha" style={{ gap: 8, flexWrap: "wrap" }}>
            <span className="pequeno muted">Tabela de preços:</span>
            <button type="button" className={tabPreco === "particular" ? "primario" : ""} onClick={() => mudaTabPreco("particular")}>Particular</button>
            <button type="button" className={tabPreco === "guia_rosa" ? "primario" : ""} onClick={() => mudaTabPreco("guia_rosa")}>🩷 Guia Rosa</button>
            {tabPreco === "guia_rosa" && <span className="pequeno muted">itens sem valor de Guia Rosa ficam com o preço particular</span>}
          </div>
        )}
        <Campo rotulo="Paciente (nome)" className="inteiro"><input value={f.paciente} onChange={set("paciente")} autoFocus /></Campo>
        <Campo rotulo="Médico / profissional">
          <select value={f.medico} onChange={set("medico")} disabled={dividir && !cortesia}><option value="">—</option>{medicos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}</select>
          {!cortesia && (dividir
            ? <a href="#" className="pequeno" onClick={(e) => { e.preventDefault(); setDividir(false); }}>não dividir (um médico só)</a>
            : <a href="#" className="pequeno" onClick={(e) => { e.preventDefault(); ligaDivisao(); }}>➗ Dividir o valor entre médicos</a>)}
        </Campo>
        <Campo rotulo="O que foi feito (pode marcar mais de um)">
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {TIPOS_RECEBIMENTO.map((t) => (
              <button key={t} type="button" className={tipos.includes(t) ? "primario" : ""} onClick={() => alternaTipo(t)}>
                {tipos.includes(t) ? "✓ " : ""}{t}
              </button>
            ))}
          </div>
        </Campo>
        <div className="inteiro grade" style={{ gap: 8 }}>
          {tabela.length > 0 && (
            <input placeholder="🔎 Procurar na tabela (ex.: oct, blefaro, consulta cartão)" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
          )}
          {TIPOS_RECEBIMENTO.filter((t) => tipos.includes(t) || detalhes(t).some(casaBusca)).map((t) => (
            <div key={t}>
              <div className="muted pequeno" style={{ marginBottom: 4 }}>
                {t === "Consulta" ? "Qual consulta?" : t === "Exame" ? "Quais exames? (marque todos que o paciente fez)" : "Quais procedimentos?"}
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {detalhes(t).filter((d) => itens.includes(d) || !filtro.trim() || semAcento(d).includes(semAcento(filtro.trim()))).map((d) => (
                  <button key={d} type="button" className={"mini-l" + (itens.includes(d) ? " primario" : "")} onClick={() => alternaItem(d)}>
                    {itens.includes(d) ? "✓ " : ""}{d}{precoDe.has(d) && <span style={{ opacity: 0.75 }}> · {fmtMoeda(precoDe.get(d)!)}{tabPreco === "guia_rosa" && rosa.has(d) ? " 🩷" : ""}</span>}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <Campo rotulo="Outro (se não estiver na lista — opcional)"><input value={outros} onChange={(e) => setOutros(e.target.value)} placeholder="Ex.: Gonioscopia" /></Campo>
          <div className="pequeno">Vai aparecer no caixa como: <b>{descricao}</b></div>
        </div>
        {cortesia ? (
          <>
            <Campo rotulo="Motivo da cortesia"><CampoSugestao chave="caixa.motivo_cortesia" value={f.motivo} onChange={(v) => setF({ ...f, motivo: v })} placeholder="Ex.: retorno, funcionário, autorização do médico" /></Campo>
            <Campo rotulo="Quem autorizou"><CampoSugestao chave="caixa.cortesia_autorizou" value={f.autorizou} onChange={(v) => setF({ ...f, autorizou: v })} /></Campo>
          </>
        ) : (
          <>
            <Campo rotulo="Valor do atendimento (R$)">
              <input inputMode="decimal" value={f.valor} onChange={(e) => { setValorManual(true); mudaValor(mascaraValor(e.target.value)); }} />
              {itens.some((i) => precoDe.has(i)) && (
                <span className="muted pequeno">
                  {tabPreco === "guia_rosa" ? "Tabela Guia Rosa" : "Tabela particular"}: {fmtMoeda(somaTabela(itens))}
                  {valorManual && somaTabela(itens) !== valor && (
                    <> · <a href="#" onClick={(e) => { e.preventDefault(); setValorManual(false); mudaValor(valorCampo(somaTabela(itens))); }}>usar este valor</a></>
                  )}
                </span>
              )}
            </Campo>
            {dividir && <EditorDivisao linhas={partes} setLinhas={setPartes} total={valor} medicos={medicos} />}
            <LinhasPagamento linhas={linhas} setLinhas={setLinhas} />
            <div className="inteiro">
              Pago agora: <b>{fmtMoeda(pago)}</b>
              {valor > 0 && pago < valor && <> · <b style={{ color: "#c62828" }}>falta receber {fmtMoeda(n2(valor - pago))}</b> (fica pendente)</>}
              {valor > 0 && pago > valor && <> · <b style={{ color: "#c62828" }}>pago maior que o valor!</b></>}
            </div>
          </>
        )}
        <Campo rotulo="Observação (opcional)" className="inteiro"><input value={f.obs} onChange={set("obs")} /></Campo>
      </div>
    </Modal>
  );
}

function ReceberSaldo({ caixaId, at, aoFechar, aoSalvar }: { caixaId: string; at: Atendimento; aoFechar: () => void; aoSalvar: () => void }) {
  const saldo = saldoDe(at);
  const [linhas, setLinhas] = useState<LinhaPag[]>([linhaVazia(valorCampo(saldo))]);
  const [erro, setErro] = useState("");
  async function salvar() {
    setErro("");
    const v = validarLinhas(linhas);
    if (v.erro) return setErro(v.erro);
    if (!v.pags.length) return setErro("Informe o valor recebido.");
    try { await gravarPagamentos(caixaId, at.id, v.pags); aoSalvar(); } catch (e) { setErro(msgErro(e)); }
  }
  return (
    <Modal largo titulo={`Receber de ${at.paciente_nome}`} aoFechar={aoFechar}
      rodape={<><button onClick={aoFechar}>Cancelar</button><button className="primario" onClick={salvar}>Confirmar recebimento</button></>}>
      <Aviso>{erro}</Aviso>
      <p>{at.descricao ?? "Atendimento"} de {fmtData(at.criado_em)} · valor {fmtMoeda(at.valor)} · já pago {fmtMoeda(pagoDe(at))} · <b>falta {fmtMoeda(saldo)}</b></p>
      <div className="grade g2"><LinhasPagamento linhas={linhas} setLinhas={setLinhas} /></div>
    </Modal>
  );
}

/** Paciente já lançado volta do médico e vai fazer exames: inclui no MESMO atendimento (soma no valor e na descrição). */
function IncluirNoAtendimento({ caixaId, at, medicos, aoFechar, aoSalvar }: {
  caixaId: string; at: Atendimento; medicos: { id: string; nome: string }[]; aoFechar: () => void; aoSalvar: () => void;
}) {
  // quem fez o que está sendo incluído (ex.: campo visual com a Eveline num paciente do Dr. Pedro) — 02/12
  const [medicoInc, setMedicoInc] = useState(at.medico_id ?? "");
  const tabelaBase = useTabelaParticular();
  const rosa = useGuiaRosa();
  // usa a mesma tabela do recebimento original (Particular ou Guia Rosa)
  const tabela = at.tabela === "guia_rosa"
    ? tabelaBase.filter((i) => !SEM_GUIA_ROSA.has(i.nome)).map((i) => (rosa.has(i.nome) ? { ...i, valor: rosa.get(i.nome)! } : i))
    : tabelaBase;
  const lista = tabela.length ? tabela : TIPOS_RECEBIMENTO.flatMap((g) => DETALHES[g].map((nome) => ({ nome, grupo: g, valor: 0 })));
  const [itens, setItens] = useState<string[]>([]);
  const [outros, setOutros] = useState("");
  const [filtro, setFiltro] = useState("");
  const [valor, setValor] = useState("");
  const [valorManual, setValorManual] = useState(false);
  const [linhas, setLinhas] = useState<LinhaPag[]>([linhaVazia()]);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const precoDe = new Map(lista.map((i) => [i.nome, i.valor]));
  const novaDescricao = [
    ...TIPOS_RECEBIMENTO.map((g) => {
      const m = lista.filter((i) => i.grupo === g && itens.includes(i.nome)).map((i) => i.nome);
      return m.length ? `${g} (${m.join(", ")})` : "";
    }).filter(Boolean),
    ...(outros.trim() ? [outros.trim()] : []),
  ].join(" + ");
  function mudaValor(v: string) {
    const antigo = valor;
    setValor(v);
    if (linhas.length === 1 && (!linhas[0].valor || linhas[0].valor === antigo)) setLinhas([{ ...linhas[0], valor: v }]);
  }
  function alterna(nome: string) {
    const novos = itens.includes(nome) ? itens.filter((x) => x !== nome) : [...itens, nome];
    setItens(novos);
    if (!valorManual) {
      const soma = n2(novos.reduce((s, i) => s + (precoDe.get(i) ?? 0), 0));
      mudaValor(soma ? valorCampo(soma) : "");
    }
  }
  const adicional = lerValor(valor) ?? 0;
  const saldoAntes = saldoDe(at);
  const { pags } = validarLinhas(linhas);
  const pago = n2(pags.reduce((s, p) => s + p.valor, 0));

  async function salvar() {
    setErro("");
    if (!novaDescricao) return setErro("Marque o que foi incluído (ou escreva em “Outro”).");
    if (lerValor(valor) === null || adicional <= 0) return setErro("Informe o valor do que foi incluído.");
    const v = validarLinhas(linhas);
    if (v.erro) return setErro(v.erro);
    if (pago > n2(saldoAntes + adicional)) return setErro("O valor pago está maior do que falta receber.");
    if (at.divisao?.length && !medicoInc) return setErro("Este paciente está dividido entre médicos: escolha quem fez o que está sendo incluído.");
    // divisão entre médicos: só quando o incluído é de outro médico (ou o paciente já estava dividido)
    let extra: { divisao?: ParteMedico[]; medico_id?: string } = {};
    if (medicoInc && (at.divisao?.length || (at.medico_id && medicoInc !== at.medico_id))) {
      const base: ParteMedico[] = at.divisao?.length ? at.divisao.map((p) => ({ ...p }))
        : [{ medico_id: at.medico_id!, valor: Number(at.valor), item: at.descricao }];
      const ja = base.find((p) => p.medico_id === medicoInc);
      if (ja) { ja.valor = n2(Number(ja.valor) + adicional); ja.item = [ja.item, novaDescricao].filter(Boolean).join(" + "); }
      else base.push({ medico_id: medicoInc, valor: adicional, item: novaDescricao });
      extra = { divisao: base };
    }
    setSalvando(true);
    const { error } = await supabase.from("caixa_atendimentos")
      .update({ valor: n2(Number(at.valor) + adicional), descricao: [at.descricao, novaDescricao].filter(Boolean).join(" + "), ...extra })
      .eq("id", at.id);
    if (error) { setSalvando(false); return setErro(msgErro(error)); }
    try { await gravarPagamentos(caixaId, at.id, v.pags); aoSalvar(); }
    catch (e) { setSalvando(false); setErro("Incluído, mas o pagamento não foi gravado: " + msgErro(e) + " — use o botão “Receber” na lista."); }
  }

  const visiveis = lista.filter((i) => itens.includes(i.nome) || !filtro.trim() || semAcento(i.nome).includes(semAcento(filtro.trim())));
  return (
    <Modal largo titulo={`Incluir no atendimento de ${at.paciente_nome}`} aoFechar={aoFechar}
      rodape={<><button onClick={aoFechar}>Cancelar</button><button className="primario" disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : "Incluir"}</button></>}>
      <Aviso>{erro}</Aviso>
      <p className="pequeno">{at.tabela === "guia_rosa" && <><Etiqueta cor="roxo">🩷 Guia Rosa</Etiqueta> preços da Guia Rosa · </>}Já lançado: <b>{at.descricao ?? "Atendimento"}</b> · {fmtMoeda(at.valor)} · já pago {fmtMoeda(pagoDe(at))}</p>
      <div className="grade g2">
        <input className="inteiro" placeholder="🔎 Procurar (ex.: oct, mapeamento, tonometria)" value={filtro} onChange={(e) => setFiltro(e.target.value)} autoFocus />
        {(["Exame", "Procedimento", "Consulta"] as TipoRecebimento[]).map((g) => {
          const doGrupo = visiveis.filter((i) => i.grupo === g);
          if (!doGrupo.length) return null;
          return (
            <div key={g} className="inteiro">
              <div className="muted pequeno" style={{ marginBottom: 4 }}>{g === "Exame" ? "Exames" : g === "Procedimento" ? "Procedimentos" : "Consultas"}</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {doGrupo.map((i) => (
                  <button key={i.nome} type="button" className={"mini-l" + (itens.includes(i.nome) ? " primario" : "")} onClick={() => alterna(i.nome)}>
                    {itens.includes(i.nome) ? "✓ " : ""}{i.nome}{i.valor > 0 && <span style={{ opacity: 0.75 }}> · {fmtMoeda(i.valor)}</span>}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
        <Campo rotulo="Outro (se não estiver na lista — opcional)" className="inteiro"><input value={outros} onChange={(e) => setOutros(e.target.value)} /></Campo>
        <Campo rotulo="Quem fez o que está sendo incluído">
          <select value={medicoInc} onChange={(e) => setMedicoInc(e.target.value)}><option value="">—</option>{medicos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}</select>
          {medicoInc && at.medico_id && medicoInc !== at.medico_id && <span className="pequeno muted">o valor fica dividido entre os médicos</span>}
        </Campo>
        <Campo rotulo="Valor do que está sendo incluído (R$)"><input inputMode="decimal" value={valor} onChange={(e) => { setValorManual(true); mudaValor(mascaraValor(e.target.value)); }} /></Campo>
        <div className="pequeno" style={{ alignSelf: "end" }}>Novo total do paciente: <b>{fmtMoeda(n2(Number(at.valor) + adicional))}</b></div>
        <LinhasPagamento linhas={linhas} setLinhas={setLinhas} />
        <div className="inteiro">
          Pago agora: <b>{fmtMoeda(pago)}</b>
          {n2(saldoAntes + adicional - pago) > 0 && <> · <b style={{ color: "#c62828" }}>falta receber {fmtMoeda(n2(saldoAntes + adicional - pago))}</b> (fica pendente)</>}
        </div>
      </div>
    </Modal>
  );
}

const MOTIVO_ENTREGA = "Dinheiro entregue ao administrativo";

const MOTIVO_FUNDO = "Fundo de troco entregue ao administrativo";

function NovaSaida({ caixaId, entrega, fundoNaGaveta, diaNaGaveta, fundoPadrao = 0, aoFechar, aoSalvar }: {
  caixaId: string; entrega?: boolean; fundoNaGaveta?: number; diaNaGaveta?: number; fundoPadrao?: number; aoFechar: () => void; aoSalvar: (msg?: string) => void;
}) {
  const [f, setF] = useState({ valor: "", motivo: "", autorizou: "" });
  // entrega: dinheiro do dia ou fundo de troco (separados — pedido da recepção, 27/11)
  const [deQue, setDeQue] = useState<"dia" | "fundo">("dia");
  const [erro, setErro] = useState("");
  async function salvar() {
    const v = lerValor(f.valor);
    if (v === null || v <= 0) return setErro(entrega ? "Informe quanto dinheiro você está levando." : "Informe o valor da despesa.");
    if (!entrega && f.motivo.trim().length < 2) return setErro("Informe o motivo.");
    const base = deQue === "fundo" ? MOTIVO_FUNDO : MOTIVO_ENTREGA;
    if (entrega && deQue === "fundo" && fundoNaGaveta !== undefined && v > fundoNaGaveta + 0.004) return setErro(`O fundo de troco na gaveta é ${fmtMoeda(fundoNaGaveta)}: não dá para entregar mais que isso como fundo.`);
    const motivo = entrega ? (f.motivo.trim() ? `${base} — ${f.motivo.trim()}` : base) : f.motivo.trim();
    const { error } = await supabase.from("caixa_saidas").insert({
      caixa_id: caixaId, valor: v, motivo, tipo: entrega ? (deQue === "fundo" ? "entrega_fundo" : "entrega_adm") : "despesa", autorizado_por: entrega ? null : f.autorizou.trim() || null,
    });
    if (error) return setErro(msgErro(error));
    aoSalvar(entrega
      ? `✅ Entrega de ${fmtMoeda(v)} (${deQue === "fundo" ? "fundo de troco" : "dinheiro do dia"}) registrada. Suba com o dinheiro: o administrativo confere e dá o “Recebi”.`
      : `✅ Despesa de ${fmtMoeda(v)} registrada.`);
  }
  if (entrega) return (
    <Modal titulo="Levar dinheiro para cima (administrativo)" aoFechar={aoFechar} rodape={<><button onClick={aoFechar}>Cancelar</button><button className="primario" onClick={salvar}>Salvar e levar o dinheiro</button></>}>
      <Aviso>{erro}</Aviso>
      <p>Use quando for levar dinheiro para o administrativo. O caixa continua aberto.</p>
      <div className="linha" style={{ gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <button type="button" className={deQue === "dia" ? "primario" : ""} onClick={() => setDeQue("dia")}>💵 Dinheiro do dia{diaNaGaveta !== undefined && <span className="pequeno"> ({fmtMoeda(diaNaGaveta)} na gaveta)</span>}</button>
        <button type="button" className={deQue === "fundo" ? "primario" : ""} onClick={() => { setDeQue("fundo"); if (!f.valor) setF({ ...f, valor: valorCampo(fundoNaGaveta ?? fundoPadrao) }); }}>💰 Fundo de troco{fundoNaGaveta !== undefined && <span className="pequeno"> ({fmtMoeda(fundoNaGaveta)} na gaveta)</span>}</button>
      </div>
      <div className="grade g2">
        <Campo rotulo="Quanto dinheiro você vai levar (R$)"><input inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: mascaraValor(e.target.value) })} autoFocus /></Campo>
        <Campo rotulo="Observação (opcional)"><input value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} placeholder="Ex.: pagamento do laser" /></Campo>
      </div>
      <p className="pequeno muted">Depois de salvar, suba com o dinheiro. O Luciano, a Soraline ou a Andrea conferem e clicam em “Recebi”.</p>
    </Modal>
  );
  return (
    <Modal titulo="Despesa paga com dinheiro do caixa" aoFechar={aoFechar} rodape={<><button onClick={aoFechar}>Cancelar</button><button className="primario" onClick={salvar}>Salvar</button></>}>
      <Aviso>{erro}</Aviso>
      <div className="grade g2">
        <Campo rotulo="Valor (R$)"><input inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: mascaraValor(e.target.value) })} autoFocus /></Campo>
        <Campo rotulo="Quem autorizou"><CampoSugestao chave="caixa.despesa_autorizou" value={f.autorizou} onChange={(v) => setF({ ...f, autorizou: v })} /></Campo>
        <Campo rotulo="Motivo" className="inteiro"><CampoSugestao chave="caixa.despesa_motivo" value={f.motivo} onChange={(v) => setF({ ...f, motivo: v })} placeholder="Ex.: compra de água, motoboy" /></Campo>
      </div>
    </Modal>
  );
}

function FecharCaixa({ cx, completo = true, esperado, fundoNaGaveta, diaNaGaveta, porForma, faltaReceber, entregasPendentes, aoFechar, aoSalvar }: {
  cx: CaixaRow; completo?: boolean; esperado: number; fundoNaGaveta: number; diaNaGaveta: number; porForma: Record<Forma, number>; faltaReceber: number; entregasPendentes: number; aoFechar: () => void; aoSalvar: () => void;
}) {
  const [contado, setContado] = useState("");
  const [obs, setObs] = useState("");
  const [erro, setErro] = useState("");
  const v = lerValor(contado);
  async function salvar() {
    if (v === null || v < 0) return setErro("Digite quanto dinheiro você contou na gaveta.");
    const agora = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    if (!window.confirm(`Tem certeza que quer FECHAR o caixa agora (${agora})?\n\nDepois de fechado, ninguém consegue lançar mais nenhum paciente hoje neste caixa.\nSe ainda vai atender paciente, clique em Cancelar.`)) return;
    try { await rpc("caixa_fechar", { p_caixa: cx.id, p_contado: v, p_obs: obs }); aoSalvar(); } catch (e) { setErro(msgErro(e)); }
  }
  return (
    <Modal titulo="Fechar o caixa" aoFechar={aoFechar} rodape={<><button onClick={aoFechar}>Voltar</button><button className="primario" onClick={salvar}>🔒 Fechar caixa</button></>}>
      <Aviso>{erro}</Aviso>
      {entregasPendentes > 0 && <Aviso tipo="alerta">Atenção: {fmtMoeda(entregasPendentes)} entregue ao administrativo ainda <b>não teve o check</b> de quem recebeu. Dá para fechar mesmo assim; o check pode ser dado depois.</Aviso>}
      {faltaReceber > 0 && <Aviso tipo="alerta">Há {fmtMoeda(faltaReceber)} a receber de pacientes deste caixa. Eles continuam pendentes e podem ser recebidos em outro dia.</Aviso>}
      <table className="tabela" style={{ marginBottom: 12 }}>
        <tbody>
          {ORDEM_FORMAS.map((f) => <tr key={f}><td>{FORMAS_CAIXA[f]}</td><td style={num}>{fmtMoeda(porForma[f])}</td></tr>)}
          {completo && <tr><td>💰 Fundo de troco na gaveta</td><td style={num}>{fmtMoeda(fundoNaGaveta)}</td></tr>}
          {completo && <tr><td>💵 Dinheiro do dia na gaveta<div className="pequeno muted">recebido em dinheiro − entregas − despesas</div></td><td style={num}>{fmtMoeda(diaNaGaveta)}</td></tr>}
          <tr><td><b>Total que deve estar na gaveta</b></td><td style={num}><b>{fmtMoeda(esperado)}</b></td></tr>
        </tbody>
      </table>
      <Campo rotulo="Dinheiro contado na gaveta (R$)"><input inputMode="decimal" value={contado} onChange={(e) => setContado(mascaraValor(e.target.value))} autoFocus /></Campo>
      {v !== null && <p>Diferença: <Diferenca v={n2(v - esperado)} /></p>}
      <Campo rotulo="Observação (opcional)"><input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: explicação de alguma diferença" /></Campo>
      <p className="pequeno muted">Cartões: confira com o relatório da maquininha. PIX: confira com o extrato do banco.</p>
    </Modal>
  );
}

function ConferirDinheiro({ cx, souQuemFechou, aoFechar, aoSalvar }: { cx: CaixaRow; souQuemFechou: boolean; aoFechar: () => void; aoSalvar: () => void }) {
  const [contado, setContado] = useState("");
  const [obs, setObs] = useState("");
  const [erro, setErro] = useState("");
  const v = lerValor(contado);
  async function salvar() {
    if (v === null || v < 0) return setErro("Digite quanto dinheiro você recebeu (contou).");
    try { await rpc("caixa_conferir_dinheiro", { p_caixa: cx.id, p_contado: v, p_obs: obs }); aoSalvar(); } catch (e) { setErro(msgErro(e)); }
  }
  return (
    <Modal titulo="1º check: conferir o dinheiro" aoFechar={aoFechar} rodape={<><button onClick={aoFechar}>Voltar</button><button className="primario" onClick={salvar}>✔️ Dinheiro OK</button></>}>
      <Aviso>{erro}</Aviso>
      {souQuemFechou && <Aviso tipo="alerta">Foi você quem fechou este caixa: outra pessoa precisa conferir.</Aviso>}
      <table className="tabela" style={{ marginBottom: 12 }}>
        <tbody>
          <tr><td>Dinheiro que deveria estar no caixa</td><td style={num}>{fmtMoeda(cx.esperado_dinheiro)}</td></tr>
          <tr><td>Quem fechou contou</td><td style={num}>{fmtMoeda(cx.contado_dinheiro)}</td></tr>
        </tbody>
      </table>
      <Campo rotulo="Dinheiro que você recebeu e contou (R$)"><input inputMode="decimal" value={contado} onChange={(e) => setContado(mascaraValor(e.target.value))} autoFocus /></Campo>
      {v !== null && <p>Comparado com o que deveria ter: <Diferenca v={n2(v - Number(cx.esperado_dinheiro ?? 0))} />
        {cx.contado_dinheiro != null && Math.abs(v - Number(cx.contado_dinheiro)) >= 0.005 && <> · <b style={{ color: "#c62828" }}>diferente do que a recepção contou ({fmtMoeda(cx.contado_dinheiro)})</b></>}</p>}
      <Campo rotulo="Observação (opcional)"><input value={obs} onChange={(e) => setObs(e.target.value)} /></Campo>
      <p className="pequeno muted">Depois deste check o caixa fica com você. Durante a semana você confere cartões, PIX e notas fiscais e dá o 2º check.</p>
    </Modal>
  );
}

const ITENS_CONFERENCIA = [
  { item: "cartoes", rotulo: "💳 Cartões", ajuda: "conferido com o relatório/comprovantes da maquininha", em: "check_cartoes_em", obs: "obs_cartoes" },
  { item: "pix", rotulo: "📲 PIX", ajuda: "conferido com o extrato do banco", em: "check_pix_em", obs: "obs_pix" },
  { item: "notas", rotulo: "🧾 Notas fiscais", ajuda: "todas as notas do dia conferidas", em: "check_notas_em", obs: "obs_notas" },
] as const;

function PainelConferencia({ cx, pode, nomeConferente, aoMudar, aoConcluir, aoVer }: {
  cx: CaixaRow; pode: boolean; nomeConferente: string; aoMudar: () => void; aoConcluir: () => void; aoVer?: (item: string) => void;
}) {
  const [obs, setObs] = useState<Record<string, string>>(() => Object.fromEntries(ITENS_CONFERENCIA.map((i) => [i.item, (cx[i.obs] as string | null | undefined) ?? ""])));
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState("");
  async function marcar(item: string, feito: boolean) {
    setErro(""); setSalvando(item);
    try { await rpc("caixa_conferencia_marcar", { p_caixa: cx.id, p_item: item, p_feito: feito, p_obs: obs[item] ?? "" }); aoMudar(); }
    catch (e) { setErro(msgErro(e)); }
    setSalvando("");
  }
  const tudo = ITENS_CONFERENCIA.every((i) => !!cx[i.em]);
  return (
    <div className="painel nao-imprimir" style={{ marginBottom: 16 }}>
      <h3 style={{ marginTop: 0 }}>2º check: conferência da semana <span className="pequeno muted">(com {nomeConferente})</span></h3>
      <Aviso>{erro}</Aviso>
      {!pode && <Aviso tipo="info">Só {nomeConferente}, que conferiu o dinheiro, pode continuar esta conferência.</Aviso>}
      <table className="tabela">
        <tbody>
          {ITENS_CONFERENCIA.map((i) => {
            const feito = !!cx[i.em];
            return (
              <tr key={i.item}>
                <td style={{ whiteSpace: "nowrap" }}>
                  <label className="check">
                    <input type="checkbox" checked={feito} disabled={!pode || salvando === i.item} onChange={(e) => marcar(i.item, e.target.checked)} />
                    <b>&nbsp;{i.rotulo}</b>
                  </label>
                  <div className="pequeno muted">{i.ajuda}</div>
                  {feito && <div className="pequeno">✔ {fmtDataHora(cx[i.em] as string)}</div>}
                  {aoVer && i.item !== "notas" && <button className="mini" style={{ marginTop: 4 }} onClick={() => aoVer(i.item)}>🔎 Ver na lista</button>}
                </td>
                <td style={{ width: "100%" }}>
                  <input value={obs[i.item]} disabled={!pode} placeholder="Observação (ex.: falta a nota da paciente Maria)"
                    onChange={(e) => setObs({ ...obs, [i.item]: e.target.value })}
                    onBlur={() => { if (pode && (obs[i.item] ?? "") !== ((cx[i.obs] as string | null | undefined) ?? "")) marcar(i.item, feito); }} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {pode && (
        <div className="linha" style={{ marginTop: 10 }}>
          <button className="primario" disabled={!tudo} onClick={aoConcluir}>✔️ Conferência completa: entregar ao Luciano</button>
          {!tudo && <span className="pequeno muted">Marque os três itens para liberar.</span>}
        </div>
      )}
    </div>
  );
}

function Decisao({ tipo, cx, souQuemFechou, aoFechar, aoSalvar }: {
  tipo: "conferir" | "aprovar" | "devolver"; cx: CaixaRow; souQuemFechou: boolean; aoFechar: () => void; aoSalvar: () => void;
}) {
  const [obs, setObs] = useState("");
  const [erro, setErro] = useState("");
  const titulo = { conferir: cx.setor === "orientacao" ? "Conferir o caixa" : "Conferência completa: entregar ao Luciano", aprovar: "Aprovar o caixa", devolver: "Devolver para correção" }[tipo];
  async function salvar() {
    setErro("");
    try {
      if (tipo === "devolver") {
        if (!obs.trim()) return setErro("Escreva o que precisa ser corrigido.");
        await rpc("caixa_devolver", { p_caixa: cx.id, p_motivo: obs });
      } else await rpc(tipo === "conferir" ? "caixa_conferir" : "caixa_aprovar", { p_caixa: cx.id, p_obs: obs });
      aoSalvar();
    } catch (e) { setErro(msgErro(e)); }
  }
  return (
    <Modal titulo={titulo} aoFechar={aoFechar} rodape={<><button onClick={aoFechar}>Voltar</button><button className="primario" onClick={salvar}>{titulo}</button></>}>
      <Aviso>{erro}</Aviso>
      {tipo === "conferir" && souQuemFechou && <Aviso tipo="alerta">Foi você quem fechou este caixa: outra pessoa precisa conferir.</Aviso>}
      {tipo === "conferir" && (cx.setor === "orientacao"
        ? <p>Confira o dinheiro entregue, o relatório das maquininhas e o extrato do PIX com os totais desta tela.</p>
        : <p>Dinheiro, cartões, PIX e notas fiscais conferidos. O caixa vai para a aprovação final.</p>)}
      {tipo === "aprovar" && <p>Aprovação final do caixa de {fmtData(cx.data)}.</p>}
      {tipo === "devolver" && <p>O caixa fica <b>🛠️ em correção</b> para a recepção corrigir (o caixa de hoje continua aberto). Depois ele volta para a conferência e a aprovação.</p>}
      <Campo rotulo={tipo === "devolver" ? "O que precisa ser corrigido" : "Observação (opcional)"}><input value={obs} onChange={(e) => setObs(e.target.value)} autoFocus /></Campo>
    </Modal>
  );
}
