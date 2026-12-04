import { useEffect, useState, type ReactNode } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { diaSemana, diasDoMes, emLicenca, type DiaEscala, type MembroEscala, type SetorEscala } from "../lib/escala";

/**
 * Escala em formato de calendário de mesa (pedido da dona, 02/12/2026).
 * Cada pessoa escolhe "Calendário" ou "Tabela"; a escolha fica guardada (tabela escala_preferencias, migração 0273).
 */

export type LayoutEscala = "calendario" | "tabela";

export function usePreferenciaEscala() {
  const { eu } = useAuth();
  const [layout, setLayout] = useState<LayoutEscala>("calendario");
  const [mostrarTodos, setMostrarTodos] = useState(false);
  useEffect(() => {
    if (!eu?.id) return;
    supabase.from("escala_preferencias").select("layout, mostrar_todos").eq("profissional_id", eu.id).maybeSingle()
      .then(({ data }) => { if (data) { setLayout(data.layout as LayoutEscala); setMostrarTodos(!!data.mostrar_todos); } });
  }, [eu?.id]);
  async function guardar(v: { layout?: LayoutEscala; mostrar_todos?: boolean }) {
    if (v.layout) setLayout(v.layout);
    if (v.mostrar_todos !== undefined) setMostrarTodos(v.mostrar_todos);
    if (!eu?.id) return;
    await supabase.from("escala_preferencias").upsert(
      { profissional_id: eu.id, layout: v.layout ?? layout, mostrar_todos: v.mostrar_todos ?? mostrarTodos, atualizado_em: new Date().toISOString() },
      { onConflict: "profissional_id" },
    );
  }
  return { layout, mostrarTodos, setLayout: (l: LayoutEscala) => guardar({ layout: l }), setMostrarTodos: (m: boolean) => guardar({ mostrar_todos: m }) };
}

export function BotaoLayout({ layout, aoMudar }: { layout: LayoutEscala; aoMudar: (l: LayoutEscala) => void }) {
  return (
    <span className="escala-alterna nao-imprimir" role="group" aria-label="Como ver a escala">
      <button className={layout === "calendario" ? "ativa" : ""} onClick={() => aoMudar("calendario")}>📅 Calendário</button>
      <button className={layout === "tabela" ? "ativa" : ""} onClick={() => aoMudar("tabela")}>📋 Tabela</button>
    </span>
  );
}

const CAB = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
/** Cores das pessoas no calendário do setor */
const CORES = ["#2563eb", "#db2777", "#059669", "#d97706", "#7c3aed", "#0891b2", "#dc2626", "#65a30d", "#9333ea", "#0d9488"];

/** Semanas do mês, de domingo a sábado (null = dia de outro mês) */
function semanasDoMes(mes: string): (string | null)[][] {
  const dias = diasDoMes(mes);
  const antes = diaSemana(dias[0]) % 7; // domingo = 0
  const lista: (string | null)[] = [...Array(antes).fill(null), ...dias];
  while (lista.length % 7) lista.push(null);
  return Array.from({ length: lista.length / 7 }, (_, i) => lista.slice(i * 7, i * 7 + 7));
}

const hora = (t: string | null) => (t ? String(Number(t.slice(0, 2))) + (t.slice(3, 5) !== "00" ? `h${t.slice(3, 5)}` : "h") : "");
const nomeCurto = (n: string) => n.split(" ")[0];

export function Moldura({ mes, titulo, children }: { mes: string; titulo?: ReactNode; children: (data: string) => { classe?: string; corpo: ReactNode; aoClicar?: () => void } }) {
  const [a, m] = mes.split("-").map(Number);
  const nome = new Date(a, m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return (
    <div className="escala-cal">
      <div className="escala-cal-titulo">{titulo}<span>{nome}</span></div>
      <div className="escala-cal-grade">
        {CAB.map((c, i) => <div key={c} className={"escala-cal-cab" + (i === 0 ? " dom" : "")}>{c}</div>)}
        {semanasDoMes(mes).flat().map((d, i) => {
          if (!d) return <div key={"v" + i} className="escala-cal-dia vazio" />;
          const r = children(d);
          return (
            <div key={d} className={"escala-cal-dia " + (r.classe ?? "") + (r.aoClicar ? " clicavel" : "")} onClick={r.aoClicar}
              role={r.aoClicar ? "button" : undefined} tabIndex={r.aoClicar ? 0 : undefined}
              onKeyDown={r.aoClicar ? (e) => (e.key === "Enter" || e.key === " ") && r.aoClicar!() : undefined}>
              <div className="escala-cal-num">{Number(d.slice(8))}</div>
              <div className="escala-cal-corpo">{r.corpo}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Calendário de uma pessoa (Minha escala) */
export function CalendarioPessoa({ mes, dias, nomeFeriado, extras }: { mes: string; dias: DiaEscala[]; nomeFeriado: (d: string) => string | undefined; extras?: Map<string, string[]> }) {
  return (
    <Moldura mes={mes}>
      {(data) => {
        const d = dias.find((x) => x.data === data);
        const ds = diaSemana(data);
        if (!d) return { classe: ds === 7 ? "dom" : "", corpo: null };
        if (d.tipo === "trabalho") return { classe: "trab", corpo: <><span className="escala-cal-hora">{hora(d.inicio)} às {hora(d.fim)}</span>
          {(extras?.get(data) ?? []).map((x, i) => <span key={i} className="escala-cal-extra">{x}</span>)}</> };
        if (d.tipo === "feriado") return { classe: "fer", corpo: <><b>FERIADO</b>{nomeFeriado(data) && <small>{nomeFeriado(data)}</small>}</> };
        if (d.tipo === "licenca") return { classe: "lic", corpo: <b>LICENÇA</b> };
        return { classe: ds === 7 ? "dom" : "folga", corpo: ds === 7 ? null : <b>FOLGA</b> };
      }}
    </Moldura>
  );
}

/** Calendário do setor (montar e aprovar) */
export function CalendarioSetor(props: {
  mes: string; setor: SetorEscala; membros: MembroEscala[]; grade: DiaEscala[];
  nomeFeriado: (d: string) => string | undefined; mostrarTodos: boolean; aoClicarDia?: (data: string) => void;
}) {
  const { setor, membros, grade, mostrarTodos } = props;
  const cor = (pid: string) => CORES[Math.max(0, membros.findIndex((m) => m.profissional_id === pid)) % CORES.length];
  const nome = (pid: string) => nomeCurto(membros.find((m) => m.profissional_id === pid)?.nome ?? "?");
  const t2 = setor.turno2_inicio?.slice(0, 5);
  const Pessoa = ({ pid, extra }: { pid: string; extra?: string }) => (
    <span className="escala-cal-pessoa" style={{ borderLeftColor: cor(pid) }}>{nome(pid)}{extra ? <small> {extra}</small> : null}</span>
  );

  return (
    <>
      <Moldura mes={props.mes}>
        {(data) => {
          const ds = diaSemana(data);
          const lista = grade.filter((x) => x.data === data);
          const clicar = props.aoClicarDia ? () => props.aoClicarDia!(data) : undefined;
          if (ds === 7) return { classe: "dom", corpo: null };
          if (lista.length && lista.every((x) => x.tipo === "feriado" || x.tipo === "licenca"))
            return { classe: "fer", corpo: <><b>FERIADO</b>{props.nomeFeriado(data) && <small>{props.nomeFeriado(data)}</small>}</>, aoClicar: clicar };
          const trab = lista.filter((x) => x.tipo === "trabalho");
          const folga = lista.filter((x) => x.tipo === "folga");
          const lic = lista.filter((x) => x.tipo === "licenca");
          let corpo: ReactNode;
          if (mostrarTodos) {
            corpo = <>
              {trab.map((x) => <Pessoa key={x.profissional_id} pid={x.profissional_id} extra={`${hora(x.inicio)}–${hora(x.fim)}`} />)}
              {folga.length > 0 && <div className="escala-cal-rotulo folga">Folga</div>}
              {folga.map((x) => <Pessoa key={x.profissional_id} pid={x.profissional_id} />)}
            </>;
          } else if (ds === 6) {
            corpo = <>
              <div className="escala-cal-rotulo">Trabalham</div>
              {trab.length ? trab.map((x) => <Pessoa key={x.profissional_id} pid={x.profissional_id} />) : <small className="muted">ninguém</small>}
            </>;
          } else {
            const turno2 = t2 ? trab.filter((x) => x.inicio?.slice(0, 5) === t2) : [];
            corpo = <>
              {folga.length > 0 && <><div className="escala-cal-rotulo folga">Folga</div>{folga.map((x) => <Pessoa key={x.profissional_id} pid={x.profissional_id} />)}</>}
              {turno2.length > 0 && <><div className="escala-cal-rotulo hora">das {hora(setor.turno2_inicio)} às {hora(setor.turno2_fim)}</div>{turno2.map((x) => <Pessoa key={x.profissional_id} pid={x.profissional_id} />)}</>}
              {!folga.length && !turno2.length && <small className="muted">todos trabalham</small>}
            </>;
          }
          return {
            classe: ds === 6 ? "sab" : "",
            corpo: <>{corpo}{lic.length > 0 && <div className="escala-cal-lic">Licença: {lic.map((x) => nome(x.profissional_id)).join(", ")}</div>}<div className="escala-cal-total">{trab.length} trabalhando</div></>,
            aoClicar: clicar,
          };
        }}
      </Moldura>
      <div className="escala-cal-legenda">
        {membros.map((m) => (
          <span key={m.profissional_id} className="escala-cal-pessoa" style={{ borderLeftColor: cor(m.profissional_id) }}>
            {m.nome.split(" ").slice(0, 2).join(" ")}{m.papel === "coordenadora" ? " (coord.)" : m.papel === "fixo" ? " (folga fixa sáb/dom)" : ""}
            {emLicenca(m, `${props.mes}-28`) ? " — licença" : ""}
          </span>
        ))}
      </div>
    </>
  );
}
