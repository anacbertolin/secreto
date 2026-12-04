/**
 * Escalas extras (migração 0274, pedido da dona 04/12/2026). Usam a escala de FOLGAS do mesmo setor e mês para saber
 * quem está trabalhando em cada dia, e distribuem por igual (rodízio) entre quem está presente:
 *  - caixa / conferencia: 1 pessoa por dia em que a clínica abre (segunda a sábado, fora feriado);
 *  - turnos: de segunda a sexta, "turno2_min" pessoas das 9h às 18h (o resto 8h–17h), o mesmo grupo a semana toda
 *    e sem repetir o grupo da semana anterior quando der;
 *  - agenda: 1 funcionária por médico que atende no dia, sem repetir a mesma no mesmo médico em dias seguidos.
 */
import { diaSemana, diasDoMes, emLicenca, segundaDaSemana, type AvisoEscala, type DiaEscala, type MembroEscala, type SetorEscala } from "./escala";

export type TipoEscala = "folgas" | "caixa" | "agenda" | "turnos" | "conferencia";
export type TipoExtra = Exclude<TipoEscala, "folgas">;
export type NomeTarefa = "caixa" | "conferencia" | "agenda" | "turno2";

export const NOMES_TIPO: Record<TipoEscala, string> = {
  folgas: "Folgas (5x2)",
  caixa: "Caixa",
  agenda: "Agenda dos médicos",
  turnos: "Turnos (8h / 9h)",
  conferencia: "Conferência do caixa",
};
export const ICONE_TIPO: Record<TipoEscala, string> = { folgas: "📆", caixa: "💵", agenda: "📅", turnos: "🕘", conferencia: "🔎" };
export const TAREFA_DO_TIPO: Record<TipoExtra, NomeTarefa> = { caixa: "caixa", conferencia: "conferencia", agenda: "agenda", turnos: "turno2" };

export interface Tarefa {
  data: string;
  tarefa: NomeTarefa;
  profissional_id: string;
  medico_id?: string | null;
}

const fmtCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const NOME_DIA = ["", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

/** A clínica abre neste dia? (segunda a sábado, fora feriado) */
export function clinicaAbre(data: string, feriados: Set<string>): boolean {
  return diaSemana(data) <= 6 && !feriados.has(data);
}

/** Quem trabalha no dia, pela escala de folgas */
export function presentesNoDia(membros: MembroEscala[], folgas: DiaEscala[], data: string): MembroEscala[] {
  return membros.filter((m) => !emLicenca(m, data) && folgas.some((d) => d.profissional_id === m.profissional_id && d.data === data && d.tipo === "trabalho"));
}

function escolher(cands: MembroEscala[], peso: (m: MembroEscala) => number[]): MembroEscala | undefined {
  return [...cands].sort((a, b) => {
    const pa = peso(a), pb = peso(b);
    for (let i = 0; i < pa.length; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
    return a.ordem - b.ordem || a.nome.localeCompare(b.nome);
  })[0];
}

/** Gera a escala extra do mês. medicosDia: médicos que atendem em cada data (só para "agenda"). */
export function gerarTarefas(
  tipo: TipoExtra, setor: SetorEscala, membros: MembroEscala[], folgas: DiaEscala[], mes: string,
  feriados: Set<string>, medicosDia: Map<string, string[]> = new Map(),
): Tarefa[] {
  const saida: Tarefa[] = [];
  const conta = new Map<string, number>();
  const soma = (pid: string) => conta.set(pid, (conta.get(pid) ?? 0) + 1);
  const dias = diasDoMes(mes).filter((d) => clinicaAbre(d, feriados));

  if (tipo === "caixa" || tipo === "conferencia") {
    let ontem = "";
    for (const data of dias) {
      const pres = presentesNoDia(membros, folgas, data);
      const m = escolher(pres, (x) => [conta.get(x.profissional_id) ?? 0, x.profissional_id === ontem ? 1 : 0]);
      if (!m) continue;
      saida.push({ data, tarefa: TAREFA_DO_TIPO[tipo], profissional_id: m.profissional_id });
      soma(m.profissional_id);
      ontem = m.profissional_id;
    }
    return saida;
  }

  if (tipo === "turnos") {
    const k = Math.max(1, setor.turno2_min || 2);
    let semanaAnterior = new Set<string>();
    const porSemana = new Map<string, string[]>();
    for (const d of dias.filter((x) => diaSemana(x) <= 5)) porSemana.set(segundaDaSemana(d), [...(porSemana.get(segundaDaSemana(d)) ?? []), d]);
    for (const [, diasSemana] of [...porSemana.entries()].sort()) {
      // grupo da semana: quem tem menos turnos das 9h, evitando quem fez na semana anterior
      const ativos = membros.filter((m) => diasSemana.some((d) => presentesNoDia([m], folgas, d).length));
      const grupo: string[] = [];
      while (grupo.length < k) {
        const m = escolher(ativos.filter((x) => !grupo.includes(x.profissional_id)),
          (x) => [semanaAnterior.has(x.profissional_id) ? 1 : 0, conta.get(x.profissional_id) ?? 0]);
        if (!m) break;
        grupo.push(m.profissional_id);
      }
      for (const data of diasSemana) {
        const pres = presentesNoDia(membros, folgas, data);
        const hoje = pres.filter((m) => grupo.includes(m.profissional_id)).map((m) => m.profissional_id);
        while (hoje.length < k) {
          const m = escolher(pres.filter((x) => !hoje.includes(x.profissional_id)),
            (x) => [semanaAnterior.has(x.profissional_id) ? 1 : 0, conta.get(x.profissional_id) ?? 0]);
          if (!m) break;
          hoje.push(m.profissional_id);
        }
        for (const pid of hoje) { saida.push({ data, tarefa: "turno2", profissional_id: pid }); soma(pid); }
      }
      semanaAnterior = new Set(grupo);
    }
    return saida;
  }

  // agenda: 1 funcionária por médico, por dia
  const ultimo = new Map<string, string>(); // médico -> última funcionária
  for (const data of dias) {
    const pres = presentesNoDia(membros, folgas, data);
    const doDia = new Map<string, number>();
    for (const medico of medicosDia.get(data) ?? []) {
      const m = escolher(pres, (x) => [doDia.get(x.profissional_id) ?? 0, ultimo.get(medico) === x.profissional_id ? 1 : 0, conta.get(x.profissional_id) ?? 0]);
      if (!m) continue;
      saida.push({ data, tarefa: "agenda", profissional_id: m.profissional_id, medico_id: medico });
      doDia.set(m.profissional_id, (doDia.get(m.profissional_id) ?? 0) + 1);
      soma(m.profissional_id);
      ultimo.set(medico, m.profissional_id);
    }
  }
  return saida;
}

/** Confere a escala extra e devolve os avisos */
export function conferirTarefas(
  tipo: TipoExtra, setor: SetorEscala, membros: MembroEscala[], folgas: DiaEscala[], tarefas: Tarefa[], mes: string,
  feriados: Set<string>, medicosDia: Map<string, string[]>, nomeMedico: (id: string) => string,
): AvisoEscala[] {
  const avisos: AvisoEscala[] = [];
  if (!folgas.length) return [{ texto: "Monte primeiro a escala de FOLGAS deste mês: é por ela que o sistema sabe quem está trabalhando em cada dia." }];
  const nome = (pid: string) => membros.find((m) => m.profissional_id === pid)?.nome.split(" ")[0] ?? "?";
  const onde = { caixa: "no caixa", conferencia: "na conferência do caixa", turnos: "no turno das 9h", agenda: "numa agenda" }[tipo];

  for (const t of tarefas) {
    const d = folgas.find((x) => x.profissional_id === t.profissional_id && x.data === t.data);
    if (!d || d.tipo !== "trabalho")
      avisos.push({ data: t.data, texto: `${NOME_DIA[diaSemana(t.data)]} ${fmtCurta(t.data)}: ${nome(t.profissional_id)} está ${d?.tipo === "licenca" ? "de licença" : d?.tipo === "feriado" ? "em feriado" : "de folga"} mas ficou ${onde}${t.medico_id ? ` (${nomeMedico(t.medico_id)})` : ""}.` });
  }
  for (const data of diasDoMes(mes).filter((d) => clinicaAbre(d, feriados))) {
    const doDia = tarefas.filter((t) => t.data === data);
    const rot = `${NOME_DIA[diaSemana(data)]} ${fmtCurta(data)}`;
    const algumPresente = presentesNoDia(membros, folgas, data).length > 0;
    if ((tipo === "caixa" || tipo === "conferencia") && algumPresente && doDia.length === 0)
      avisos.push({ data, texto: `${rot}: ninguém ${onde}.` });
    if ((tipo === "caixa" || tipo === "conferencia") && doDia.length > 1)
      avisos.push({ data, texto: `${rot}: ${doDia.length} pessoas ${onde} (o combinado é 1).` });
    if (tipo === "turnos" && diaSemana(data) <= 5) {
      const k = Math.max(1, setor.turno2_min || 2);
      if (doDia.length < k) avisos.push({ data, texto: `${rot}: só ${doDia.length} pessoa(s) das 9h às 18h; o mínimo é ${k}.` });
    }
    if (tipo === "agenda") {
      for (const medico of medicosDia.get(data) ?? [])
        if (!doDia.some((t) => t.medico_id === medico)) avisos.push({ data, texto: `${rot}: agenda de ${nomeMedico(medico)} sem responsável.` });
    }
  }
  return avisos.sort((a, b) => (a.data ?? "").localeCompare(b.data ?? ""));
}
