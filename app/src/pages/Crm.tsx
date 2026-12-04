// CRM (pedido da dona, 01/12/2026; migração 0275): origem dos contatos do WhatsApp (Google Ads, cidade) e desempenho
// da equipe no mês. Só administração e médico sócio veem tudo; cada pessoa vê só o próprio resumo no Início (MeuMes).
// Os pesos da premiação entram quando a dona e o Dr. Gelson definirem; por ora são os números de cada um.
import { useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth, type Profissional } from "../lib/auth";
import { useCarregar, ok, Carregando, Aviso } from "../components/ui";
import { FUNCOES, type Funcao } from "../lib/util";
import CrmConversoes from "../components/CrmConversoes";
import CrmAnuncios from "../components/CrmAnuncios";

export type LinhaCrm = {
  profissional_id: string; nome: string; funcao: Funcao;
  conversas: number; mensagens: number; nota_media: number | null; resposta_media_min: number | null;
  marcacoes: number; marcacoes_vieram: number; marcacoes_faltaram: number;
  chegadas: number; caixa_lancamentos: number; guias_conferidas: number; particulares_faturados: number;
};
type Origem = { setor: string; origem: string; campanha: string; cidade: string; contatos: number; marcaram: number; vieram: number };

export const veCrm = (eu: Profissional | null) => !!eu && (eu.funcao === "admin" || (eu.funcao === "medico" && !!eu.acesso_gestao));

const mesAtual = () => new Date().toISOString().slice(0, 7);
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
const nomeMes = (m: string) => new Date(m + "-15").toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

/** Grupos do desempenho: cada um mostra só as colunas que fazem sentido para o setor */
const GRUPOS: { titulo: string; dica: string; filtro: (l: LinhaCrm) => boolean; colunas: [string, (l: LinhaCrm) => string | number][] }[] = [
  {
    titulo: "📞 Atendimento por WhatsApp e telefone",
    dica: "Marcação efetiva = o paciente marcado veio à consulta. A nota é a do assistente que avalia cada conversa (0 a 10).",
    filtro: (l) => l.conversas > 0,
    colunas: [
      ["Conversas", (l) => l.conversas], ["Mensagens", (l) => l.mensagens],
      ["Nota do atendimento", (l) => l.nota_media ?? "—"], ["1ª resposta (min)", (l) => l.resposta_media_min ?? "—"],
      ["Marcações", (l) => l.marcacoes], ["Vieram", (l) => l.marcacoes_vieram], ["Efetivas", (l) => pct(l.marcacoes_vieram, l.marcacoes)],
    ],
  },
  {
    titulo: "🛎️ Recepção",
    dica: "Chegadas registradas, lançamentos no caixa e particulares faturados pela agenda.",
    filtro: (l) => l.funcao === "recepcao" || l.chegadas + l.caixa_lancamentos > 0,
    colunas: [
      ["Chegadas", (l) => l.chegadas], ["Lançamentos no caixa", (l) => l.caixa_lancamentos],
      ["Particulares faturados", (l) => l.particulares_faturados], ["Marcações", (l) => l.marcacoes], ["Faltaram", (l) => l.marcacoes_faltaram],
    ],
  },
  {
    titulo: "🧾 Administrativo e faturamento",
    dica: "Guias conferidas (verde) no mês. Lotes no prazo e glosas entram quando o envio de XML estiver pronto.",
    filtro: (l) => l.funcao === "faturamento" || l.guias_conferidas > 0,
    colunas: [["Guias conferidas", (l) => l.guias_conferidas], ["Particulares faturados", (l) => l.particulares_faturados], ["Lançamentos no caixa", (l) => l.caixa_lancamentos]],
  },
  {
    titulo: "👁️ Exames (atendentes e enfermagem)",
    dica: "Ainda sem números: falta o clique de “pré-exame feito” no sistema para contar quem atendeu cada paciente.",
    filtro: (l) => l.funcao === "atendente" || l.funcao === "enfermagem",
    colunas: [["Marcações", (l) => l.marcacoes]],
  },
];

export default function Crm() {
  const { eu } = useAuth();
  const [mes, setMes] = useState(mesAtual());
  const [aba, setAba] = useState<"conversoes" | "anuncios" | "origem" | "equipe">("conversoes");
  const dados = useCarregar(async () => {
    const d = `${mes}-01`;
    const [eq, or] = await Promise.all([supabase.rpc("crm_desempenho", { p_mes: d }), supabase.rpc("crm_origem", { p_mes: d })]);
    return { equipe: (ok(eq) as LinhaCrm[]).filter((l) => l.funcao !== "admin"), origem: ok(or) as Origem[] };
  }, [mes]);

  if (!veCrm(eu)) return <Aviso>Só a administração e os sócios veem o CRM.</Aviso>;
  const origem = (dados.dados?.origem ?? []).filter((o) => o.setor === "clinica");
  const tot = origem.reduce((s, o) => ({ c: s.c + o.contatos, m: s.m + o.marcaram, v: s.v + o.vieram }), { c: 0, m: 0, v: 0 });
  const soma = (campo: "origem" | "cidade") => {
    const m = new Map<string, Origem>();
    for (const o of origem) {
      const k = o[campo]; const x = m.get(k) ?? { ...o, contatos: 0, marcaram: 0, vieram: 0 };
      x.contatos += o.contatos; x.marcaram += o.marcaram; x.vieram += o.vieram; m.set(k, x);
    }
    return [...m.entries()].sort((a, b) => b[1].contatos - a[1].contatos);
  };

  return (
    <div>
      <div className="linha" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <div>
          <h1>📈 CRM</h1>
          <p className="sub">{aba === "conversoes" ? "O que cada conversa do WhatsApp virou e quem atendeu." : aba === "anuncios" ? "Quanto o Google Ads gastou e quanto custou cada paciente." : `De onde vêm os pacientes e como está a equipe em ${nomeMes(mes)}.`}</p>
        </div>
        {aba !== "conversoes" && aba !== "anuncios" && <input type="month" value={mes} max={mesAtual()} onChange={(e) => e.target.value && setMes(e.target.value)} />}
      </div>
      <div className="abas nao-imprimir">
        <button className={aba === "conversoes" ? "ativa" : ""} onClick={() => setAba("conversoes")}>Conversões</button>
        <button className={aba === "anuncios" ? "ativa" : ""} onClick={() => setAba("anuncios")}>Anúncios</button>
        <button className={aba === "origem" ? "ativa" : ""} onClick={() => setAba("origem")}>Origem dos contatos</button>
        <button className={aba === "equipe" ? "ativa" : ""} onClick={() => setAba("equipe")}>Desempenho da equipe</button>
      </div>
      <Aviso>{dados.erro}</Aviso>
      {aba === "conversoes" ? <CrmConversoes /> : aba === "anuncios" ? <CrmAnuncios /> : dados.carregando ? <Carregando /> : aba === "origem" ? (
        <>
          <div className="cartoes">
            <div className="cartao"><div className="num">{tot.c}</div><div className="rot">Contatos novos no WhatsApp</div></div>
            <div className="cartao"><div className="num">{tot.m}</div><div className="rot">Marcaram consulta</div></div>
            <div className="cartao"><div className="num">{tot.v}</div><div className="rot">Vieram</div></div>
            <div className="cartao"><div className="num">{pct(tot.v, tot.c)}</div><div className="rot">Viraram paciente</div></div>
          </div>
          <Aviso tipo="info">
            A origem (Google Ads, campanha) e a cidade passam a aparecer quando os anúncios estiverem marcados (texto enviado ao
            Dr. Gelson). Até lá, os contatos aparecem como “Não identificada”.
          </Aviso>
          {(["origem", "cidade"] as const).map((campo) => (
            <div key={campo} className="painel" style={{ marginTop: 12, overflowX: "auto" }}>
              <h2 style={{ marginTop: 0 }}>{campo === "origem" ? "Por origem" : "Por cidade"}</h2>
              <table>
                <thead><tr><th>{campo === "origem" ? "Origem" : "Cidade"}</th><th>Contatos</th><th>Marcaram</th><th>Vieram</th><th>Conversão</th></tr></thead>
                <tbody>
                  {soma(campo).map(([k, o]) => (
                    <tr key={k}><td>{k}</td><td>{o.contatos}</td><td>{o.marcaram}</td><td>{o.vieram}</td><td>{pct(o.vieram, o.contatos)}</td></tr>
                  ))}
                  {origem.length === 0 && <tr><td colSpan={5} className="muted">Nenhum contato novo neste mês.</td></tr>}
                </tbody>
              </table>
            </div>
          ))}
        </>
      ) : (
        <>
          <Aviso tipo="info">
            Números do mês de cada pessoa, tirados do que ela faz no sistema. Os <b>pontos da premiação</b> e as <b>estrelas do
            Google</b> entram quando vocês definirem os pesos. Cada funcionária vê só os próprios números, no Início.
          </Aviso>
          {GRUPOS.map((g) => {
            const linhas = (dados.dados?.equipe ?? []).filter(g.filtro);
            return (
              <div key={g.titulo} className="painel" style={{ marginTop: 12, overflowX: "auto" }}>
                <h2 style={{ marginTop: 0 }}>{g.titulo}</h2>
                <p className="muted pequeno">{g.dica}</p>
                <table>
                  <thead><tr><th>Pessoa</th>{g.colunas.map(([t]) => <th key={t}>{t}</th>)}</tr></thead>
                  <tbody>
                    {linhas.map((l) => (
                      <tr key={l.profissional_id}>
                        <td><b>{l.nome}</b> <span className="muted pequeno">{FUNCOES[l.funcao] ?? l.funcao}</span></td>
                        {g.colunas.map(([t, f]) => <td key={t}>{f(l)}</td>)}
                      </tr>
                    ))}
                    {linhas.length === 0 && <tr><td colSpan={g.colunas.length + 1} className="muted">Sem números neste mês.</td></tr>}
                  </tbody>
                </table>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

/** Cartões do Início: cada pessoa vê só os próprios números do mês */
export function MeuMes() {
  const { eu } = useAuth();
  const r = useCarregar(async () => (ok(await supabase.rpc("crm_meu_mes", { p_mes: `${mesAtual()}-01` })) as LinhaCrm[])[0] ?? null, []);
  const l = r.dados;
  if (!eu || eu.funcao === "medico" || eu.funcao === "admin" || !l) return null;
  const cartoes: [string, string | number][] = [];
  if (l.conversas) cartoes.push(["Conversas atendidas", l.conversas], ["Nota do atendimento", l.nota_media ?? "—"]);
  if (l.marcacoes) cartoes.push(["Marcações", l.marcacoes], ["Marcações efetivas", pct(l.marcacoes_vieram, l.marcacoes)]);
  if (l.chegadas) cartoes.push(["Chegadas registradas", l.chegadas]);
  if (l.caixa_lancamentos) cartoes.push(["Lançamentos no caixa", l.caixa_lancamentos]);
  if (l.guias_conferidas) cartoes.push(["Guias conferidas", l.guias_conferidas]);
  if (cartoes.length === 0) return null;
  return (
    <>
      <h2>Meu mês</h2>
      <p className="muted pequeno">Só você vê estes números.</p>
      <div className="cartoes">
        {cartoes.map(([t, v]) => <div key={t} className="cartao"><div className="num">{v}</div><div className="rot">{t}</div></div>)}
      </div>
    </>
  );
}
