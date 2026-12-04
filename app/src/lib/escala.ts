/**
 * Escala de folgas 5x2 (migração 0270). Lógica pura: gera a escala do mês de um setor e confere as regras.
 * Regras combinadas com a dona (01/12/2026) — ver docs/sistema/HISTORICO.md:
 *  - domingo: folga de todos (clínica fechada); feriado: clínica fechada para todos, e NÃO muda a folga de ninguém;
 *  - coordenadora e "folga fixa": trabalham de segunda a sexta, folgam sábado e domingo;
 *  - rodízio: a cada semana, "min_sabado" pessoas do rodízio trabalham no sábado (rodízio igual), e cada uma delas
 *    folga num dia de semana da lista "folga_dias" (revezando entre si);
 *  - segundo turno (telefone): "turno2_min" pessoas por dia das 9h às 18h, revezando por semana (inclui a coordenadora).
 * O rodízio depende só do número da semana (a partir de uma data fixa), então continua certo de um mês para o outro.
 */

export type Papel = "coordenadora" | "rodizio" | "fixo";
export type TipoDia = "trabalho" | "folga" | "feriado" | "licenca";

export interface SetorEscala {
  id: string;
  nome: string;
  ordem: number;
  ativo: boolean;
  trabalha_sabado: boolean;
  min_sabado: number;
  min_semana: number;
  folga_dias: number[];
  inicio_semana: string;
  fim_semana: string;
  inicio_sabado: string;
  fim_sabado: string;
  almoco_min: number;
  turno2_inicio: string | null;
  turno2_fim: string | null;
  turno2_min: number;
  obs?: string | null;
}

export interface MembroEscala {
  id?: string;
  setor_id: string;
  profissional_id: string;
  papel: Papel;
  ordem: number;
  nome: string;
  /** Licença/afastamento (migração 0272): no período fica "Licença" e sai do rodízio e dos turnos */
  licenca_inicio?: string | null;
  licenca_fim?: string | null;
  licenca_motivo?: string | null;
}

/** A pessoa está de licença nesse dia? */
export function emLicenca(m: Pick<MembroEscala, "licenca_inicio" | "licenca_fim">, data: string): boolean {
  return !!m.licenca_inicio && data >= m.licenca_inicio && (!m.licenca_fim || data <= m.licenca_fim);
}

export interface DiaEscala {
  profissional_id: string;
  data: string; // AAAA-MM-DD
  tipo: TipoDia;
  inicio: string | null; // HH:MM
  fim: string | null;
}

export interface AvisoEscala {
  data?: string;
  texto: string;
}

export interface RegrasEscala {
  horas_semana: number;
  horas_semana_depois: number;
  data_limite_depois: string;
}

export const NOMES_DIA = ["", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
export const SIGLA_DIA = ["", "S", "T", "Q", "Q", "S", "S", "D"];
export const PAPEL: Record<Papel, string> = { coordenadora: "Coordenadora", rodizio: "Rodízio de sábado", fixo: "Folga fixa sáb/dom" };

const DIA_MS = 86400000;
/** Segunda-feira de referência para numerar as semanas do rodízio */
const EPOCA = Date.UTC(2026, 0, 5);

const hh = (t: string | null | undefined) => (t ?? "").slice(0, 5);

export function paraData(iso: string): Date {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d));
}
export function paraIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}
/** 1 = segunda … 7 = domingo */
export function diaSemana(iso: string): number {
  const d = paraData(iso).getUTCDay();
  return d === 0 ? 7 : d;
}
export function segundaDaSemana(iso: string): string {
  return paraIso(new Date(paraData(iso).getTime() - (diaSemana(iso) - 1) * DIA_MS));
}
export function numeroSemana(iso: string): number {
  return Math.floor((paraData(segundaDaSemana(iso)).getTime() - EPOCA) / (7 * DIA_MS));
}
/** Dias do mês "AAAA-MM" */
export function diasDoMes(mes: string): string[] {
  const [a, m] = mes.split("-").map(Number);
  const n = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${mes}-${String(i + 1).padStart(2, "0")}`);
}
const mod = (a: number, n: number) => ((a % n) + n) % n;

function minutos(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
}
/** Horas de trabalho do dia (desconta o almoço de segunda a sexta) */
export function horasDoDia(d: DiaEscala, setor: SetorEscala): number {
  if (d.tipo !== "trabalho" || !d.inicio || !d.fim) return 0;
  const bruto = minutos(d.fim) - minutos(d.inicio);
  const almoco = diaSemana(d.data) <= 5 && bruto > 6 * 60 ? setor.almoco_min : 0;
  return Math.max(0, bruto - almoco) / 60;
}

export function limiteHoras(regras: RegrasEscala, segunda: string): number {
  return segunda >= regras.data_limite_depois ? Number(regras.horas_semana_depois) : Number(regras.horas_semana);
}

const porOrdem = (a: MembroEscala, b: MembroEscala) => a.ordem - b.ordem || a.nome.localeCompare(b.nome);

/** Quem do rodízio trabalha no sábado da semana "w" e em que dia da semana folga */
export function sabadoDaSemana(setor: SetorEscala, rodizio: MembroEscala[], w: number): Map<string, number> {
  const r = new Map<string, number>();
  const n = rodizio.length;
  if (!setor.trabalha_sabado || n === 0) return r;
  const k = Math.min(setor.min_sabado, n);
  const ini = mod(w * k, n);
  const dias = setor.folga_dias.length ? [...setor.folga_dias].sort() : [5];
  for (let i = 0; i < k; i++) r.set(rodizio[(ini + i) % n].profissional_id, dias[mod(i + w, dias.length)]);
  return r;
}

/** Gera a escala do mês do setor (sem avisos; use conferirEscala depois) */
/** opts.semTurno2: o setor tem a escala de Turnos separada (telefone), então a folga não decide quem entra às 9h */
export function gerarEscala(setor: SetorEscala, membros: MembroEscala[], mes: string, feriados: Set<string>, opts: { semTurno2?: boolean } = {}): DiaEscala[] {
  const coords = membros.filter((m) => m.papel === "coordenadora").sort(porOrdem);
  const rodizio = membros.filter((m) => m.papel === "rodizio").sort(porOrdem);
  const fixos = membros.filter((m) => m.papel === "fixo").sort(porOrdem);
  const todos = [...coords, ...rodizio, ...fixos];
  // segundo turno: revezam coordenadora + rodízio
  const turno2 = !opts.semTurno2 && setor.turno2_inicio && setor.turno2_fim && setor.turno2_min > 0 ? [...coords, ...rodizio] : [];
  const saida: DiaEscala[] = [];

  for (const data of diasDoMes(mes)) {
    const ds = diaSemana(data);
    const w = numeroSemana(data);
    // quem está de licença no sábado da semana sai do rodízio daquela semana
    const sabadoIso = paraIso(new Date(paraData(segundaDaSemana(data)).getTime() + 5 * DIA_MS));
    const sab = sabadoDaSemana(setor, rodizio.filter((m) => !emLicenca(m, sabadoIso)), w);
    const dia: DiaEscala[] = todos.map((m) => {
      const base = { profissional_id: m.profissional_id, data };
      if (emLicenca(m, data)) return { ...base, tipo: "licenca", inicio: null, fim: null };
      if (feriados.has(data)) return { ...base, tipo: "feriado", inicio: null, fim: null };
      if (ds === 7) return { ...base, tipo: "folga", inicio: null, fim: null };
      const noRodizio = m.papel === "rodizio" && setor.trabalha_sabado;
      if (ds === 6) {
        return noRodizio && sab.has(m.profissional_id)
          ? { ...base, tipo: "trabalho", inicio: hh(setor.inicio_sabado), fim: hh(setor.fim_sabado) }
          : { ...base, tipo: "folga", inicio: null, fim: null };
      }
      if (noRodizio && sab.get(m.profissional_id) === ds) return { ...base, tipo: "folga", inicio: null, fim: null };
      return { ...base, tipo: "trabalho", inicio: hh(setor.inicio_semana), fim: hh(setor.fim_semana) };
    });

    // segundo turno (segunda a sexta)
    if (turno2.length && ds <= 5 && !feriados.has(data)) {
      const k = setor.turno2_min;
      const pool = turno2.filter((x) => !emLicenca(x, data));
      const m = pool.length;
      const ini = m ? mod(w * k, m) : 0;
      const ordemRodizio = Array.from({ length: m }, (_, i) => pool[(ini + i) % m].profissional_id);
      const daSemana = new Set(ordemRodizio.slice(0, k));
      const presentes = new Set(dia.filter((d) => d.tipo === "trabalho").map((d) => d.profissional_id));
      const escolhidos = ordemRodizio.filter((id) => daSemana.has(id) && presentes.has(id));
      // falta gente (ex.: sexta, quem trabalha no sábado está de folga): completa com os próximos da fila
      for (const id of ordemRodizio) {
        if (escolhidos.length >= k) break;
        if (!escolhidos.includes(id) && presentes.has(id)) escolhidos.push(id);
      }
      for (const d of dia) {
        if (escolhidos.includes(d.profissional_id)) { d.inicio = hh(setor.turno2_inicio); d.fim = hh(setor.turno2_fim); }
      }
    }
    saida.push(...dia);
  }
  return saida;
}

const fmtCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Confere as regras e devolve os avisos (falta de gente, horas, folgas) */
export function conferirEscala(
  setor: SetorEscala, membros: MembroEscala[], dias: DiaEscala[], mes: string, regras: RegrasEscala, opts: { semTurno2?: boolean } = {},
): AvisoEscala[] {
  const avisos: AvisoEscala[] = [];
  const nome = new Map(membros.map((m) => [m.profissional_id, m.nome.split(" ")[0]]));
  const porData = new Map<string, DiaEscala[]>();
  for (const d of dias) porData.set(d.data, [...(porData.get(d.data) ?? []), d]);

  for (const data of diasDoMes(mes)) {
    const ds = diaSemana(data);
    const lista = porData.get(data) ?? [];
    if (ds === 7 || lista.some((d) => d.tipo === "feriado")) continue;
    const trab = lista.filter((d) => d.tipo === "trabalho");
    const minimo = ds === 6 ? (setor.trabalha_sabado ? setor.min_sabado : 0) : setor.min_semana;
    if (trab.length < minimo)
      avisos.push({ data, texto: `${NOMES_DIA[ds]} ${fmtCurta(data)}: só ${trab.length} pessoa(s) trabalhando; o mínimo é ${minimo}.` });
    if (ds === 6 && !setor.trabalha_sabado && trab.length)
      avisos.push({ data, texto: `Sábado ${fmtCurta(data)}: este setor não trabalha no sábado.` });
    if (!opts.semTurno2 && setor.turno2_inicio && setor.turno2_min > 0 && ds <= 5) {
      const t2 = trab.filter((d) => hh(d.inicio) === hh(setor.turno2_inicio)).length;
      if (t2 < setor.turno2_min)
        avisos.push({ data, texto: `${NOMES_DIA[ds]} ${fmtCurta(data)}: só ${t2} pessoa(s) das ${hh(setor.turno2_inicio)} às ${hh(setor.turno2_fim)}; o mínimo é ${setor.turno2_min}.` });
    }
  }

  // por pessoa e por semana: horas e descansos (só semanas inteiras dentro do mês contam para os descansos)
  const meses = new Set(diasDoMes(mes));
  const semanas = new Map<string, DiaEscala[]>();
  for (const d of dias) {
    const ch = `${d.profissional_id}|${segundaDaSemana(d.data)}`;
    semanas.set(ch, [...(semanas.get(ch) ?? []), d]);
  }
  for (const [ch, lista] of semanas) {
    const [pid, segunda] = ch.split("|");
    const horas = lista.reduce((s, d) => s + horasDoDia(d, setor), 0);
    const lim = limiteHoras(regras, segunda);
    if (horas > lim + 1e-6)
      avisos.push({ data: segunda, texto: `${nome.get(pid) ?? "?"}: ${horas.toLocaleString("pt-BR")} h na semana de ${fmtCurta(segunda)} (limite ${lim} h).` });
    const inteira = Array.from({ length: 7 }, (_, i) => paraIso(new Date(paraData(segunda).getTime() + i * DIA_MS))).every((x) => meses.has(x));
    if (inteira && !lista.some((d) => d.tipo === "licenca")) {
      const descansos = lista.filter((d) => d.tipo !== "trabalho").length;
      if (descansos < 2)
        avisos.push({ data: segunda, texto: `${nome.get(pid) ?? "?"}: só ${descansos} dia(s) de descanso na semana de ${fmtCurta(segunda)} (5x2 pede 2).` });
    }
  }
  return avisos.sort((a, b) => (a.data ?? "").localeCompare(b.data ?? ""));
}

/** Rótulo curto da célula da grade */
export function rotuloDia(d: DiaEscala | undefined): string {
  if (!d) return "";
  if (d.tipo === "folga") return "F";
  if (d.tipo === "feriado") return "Fer";
  if (d.tipo === "licenca") return "Lic";
  return `${Number(hh(d.inicio).slice(0, 2))}–${Number(hh(d.fim).slice(0, 2))}`;
}
