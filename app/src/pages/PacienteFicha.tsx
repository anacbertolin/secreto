import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { supabase, msgErro } from "../lib/supabase";
import { EvolucaoPaciente } from "../components/Evolucao";
import { CirurgiasPaciente } from "./Cirurgias";
import { CompararExames } from "../components/CompararExames";
import { BotaoResumoIA } from "../components/ResumoIA";
import { BotaoPortal } from "../components/PortalLink";
import { BotaoLigar } from "../components/Telefone";
import type { PacienteResumo } from "../components/ui";
import { useAuth } from "../lib/auth";
import { useCarregar, ok, Aviso, Carregando, Etiqueta } from "../components/ui";
import { HistoricoSaude } from "../components/Clinico";
import { ListaAcessos } from "./Acessos";
import { ItemLegado, DocumentosPaciente, type RegistroLegado } from "../components/Legado";
import { NovoAgendamento } from "../components/AgendamentoModais";
import { listaProfissionais, listaConvenios, listaLocais, nomePor, type Agendamento } from "../lib/dados";
import { STATUS_CONTA, TIPO_GUIA, fmtMoeda } from "../lib/util";
import {
  STATUS_AGENDA, STATUS_EXAME, TIPOS_AGENDA, fmtCPF, fmtData, fmtDataHora, fmtHora, fmtTelefone, idade, nomeExibicao,
} from "../lib/util";

type Pac = Record<string, string | number | boolean | null>;

export default function PacienteFicha() {
  const { id } = useParams();
  const { pode, eu } = useAuth();
  const nav = useNavigate();
  const clinico = pode("medico", "enfermagem");
  // prontuário: toda a equipe VÊ (migração 0088); só médico/enfermagem alteram
  const veProntuario = pode("medico", "enfermagem", "atendente", "recepcao", "admin", "faturamento");
  const [aba, setAba] = useState(veProntuario ? "prontuario" : "dados");
  const [agendar, setAgendar] = useState(false);
  const [erro, setErro] = useState("");

  const base = useCarregar(async () => {
    const [medicos, convenios, locais, todos] = await Promise.all([
      listaProfissionais(["medico"]), listaConvenios(), listaLocais(),
      // inclui profissionais inativos (médicos antigos), só para mostrar nomes no histórico
      supabase.from("profissionais").select("id, nome").then((r) => ok(r) as { id: string; nome: string }[]),
    ]);
    return { medicos, convenios, locais, todos };
  }, []);
  const pac = useCarregar(async () => ok(await supabase.from("pacientes").select("*").eq("id", id!).single()) as Pac, [id]);
  const ags = useCarregar(async () => ok(await supabase.from("agendamentos").select("*").eq("paciente_id", id!).order("inicio", { ascending: false }).limit(100)) as Agendamento[], [id]);

  // Registro de acesso ao prontuário (LGPD / auditoria)
  useEffect(() => {
    if (veProntuario && id) supabase.rpc("registrar_leitura", { p_paciente_id: id, p_detalhes: "Abriu a ficha do paciente" }).then(() => {});
  }, [veProntuario, id]);

  async function novoAtendimentoSemAgenda() {
    setErro("");
    const { data, error } = await supabase.from("atendimentos").insert({ paciente_id: id, tipo: "consulta" }).select("id").single();
    if (error) return setErro(msgErro(error));
    nav(`/atendimento/${(data as { id: string }).id}`);
  }

  if (pac.carregando) return <Carregando />;
  if (!pac.dados) return <Aviso>{pac.erro || "Paciente não encontrado."}</Aviso>;
  const p = pac.dados;
  const proximos = (ags.dados ?? []).filter((a) => new Date(a.inicio) >= new Date(new Date().setHours(0, 0, 0, 0)) && !["cancelado", "faltou"].includes(a.status));

  return (
    <div>
      <div className="cabecalho">
        <div>
          <h1>{nomeExibicao(p as { nome: string; nome_social: string | null })}</h1>
          <p className="sub" style={{ margin: 0 }}>
            Prontuário nº <b>{p.numero_prontuario}</b>{p.prontuario_anterior && <> (no Micrologos: {p.prontuario_anterior})</>}
            {p.data_nascimento && ` · ${fmtData(p.data_nascimento as string)} (${idade(p.data_nascimento as string)})`}
            {p.telefone && ` · ${fmtTelefone(p.telefone as string)}`}
            {" · "}{nomePor(base.dados?.convenios, p.convenio_id as string) || "Particular"}
          </p>
        </div>
        <div className="linha">
          <Link className="botao" to={`/pacientes/${id}/editar`}>✏️ Editar cadastro</Link>
          <button className="primario" onClick={() => setAgendar(true)}>📅 Agendar</button>
          {p.whatsapp_autorizado !== false && (
            <Link className="botao" to={`/whatsapp?paciente=${id}`}>💬 WhatsApp</Link>
          )}
          {eu?.orientacao_cirurgica && (
            <Link className="botao" to={`/orientacao-cirurgica?paciente=${id}`}>🩹 Orientação cirúrgica</Link>
          )}
          <BotaoLigar numero={p.telefone as string | null} pacienteId={id} className="" />
          {eu?.funcao === "medico" && <button onClick={novoAtendimentoSemAgenda}>🩺 Atender sem agendamento</button>}
          {clinico && <BotaoResumoIA pacienteId={id!} />}
          {veProntuario && <Link className="botao" to={`/imprimir/prontuario/${id}`} target="_blank">🖨️ Imprimir prontuário</Link>}
          {pode("medico", "enfermagem", "recepcao", "admin") && <BotaoPortal pacienteId={id!} />}
        </div>
      </div>
      <Aviso>{erro}</Aviso>
      {proximos.length > 0 && (
        <Aviso tipo="info">
          Próximo agendamento: {fmtData(proximos[proximos.length - 1].inicio)} às {fmtHora(proximos[proximos.length - 1].inicio)} com {nomePor(base.dados?.medicos, proximos[proximos.length - 1].profissional_id)}
        </Aviso>
      )}

      <div className="abas">
        {veProntuario && <button className={aba === "prontuario" ? "ativa" : ""} onClick={() => setAba("prontuario")}>Prontuário</button>}
        {veProntuario && <button className={aba === "evolucao" ? "ativa" : ""} onClick={() => setAba("evolucao")}>📈 Evolução</button>}
        {veProntuario && <button className={aba === "cirurgias" ? "ativa" : ""} onClick={() => setAba("cirurgias")}>Cirurgias e injeções</button>}
        {veProntuario && <button className={aba === "exames" ? "ativa" : ""} onClick={() => setAba("exames")}>Exames</button>}
        {veProntuario && <button className={aba === "documentos" ? "ativa" : ""} onClick={() => setAba("documentos")}>Documentos</button>}
        <button className={aba === "agenda" ? "ativa" : ""} onClick={() => setAba("agenda")}>Agendamentos</button>
        {pode("recepcao", "faturamento", "admin") && <button className={aba === "contas" ? "ativa" : ""} onClick={() => setAba("contas")}>Contas</button>}
        <button className={aba === "dados" ? "ativa" : ""} onClick={() => setAba("dados")}>Dados cadastrais</button>
        {pode("admin") && <button className={aba === "acessos" ? "ativa" : ""} onClick={() => setAba("acessos")}>🔍 Acessos</button>}
      </div>

      {aba === "prontuario" && veProntuario && (
        <div className="pep">
          <div className="painel"><h2>Saúde</h2><HistoricoSaude pacienteId={id!} somenteLeitura={!clinico} /></div>
          <LinhaDoTempo pacienteId={id!} medicos={base.dados?.todos ?? []} />
        </div>
      )}
      {aba === "evolucao" && veProntuario && <div className="painel"><EvolucaoPaciente pacienteId={id!} /></div>}
      {aba === "cirurgias" && veProntuario && <CirurgiasPaciente pacienteId={id!} paciente={p as unknown as PacienteResumo} />}
      {aba === "exames" && veProntuario && <ExamesPaciente pacienteId={id!} />}
      {aba === "acessos" && pode("admin") && <div className="painel"><ListaAcessos pacienteId={id!} /></div>}
      {aba === "documentos" && veProntuario && <DocumentosPaciente pacienteId={id!} podeAnexar={clinico} />}
      {aba === "agenda" && (
        <div className="painel rolagem">
          <table className="tabela">
            <thead><tr><th>Data</th><th>Profissional</th><th>Tipo</th><th>Convênio</th><th>Situação</th></tr></thead>
            <tbody>
              {(ags.dados ?? []).map((a) => (
                <tr key={a.id}>
                  <td>{fmtDataHora(a.inicio)}</td>
                  <td>{nomePor(base.dados?.todos, a.profissional_id)}</td>
                  <td>{TIPOS_AGENDA[a.tipo]}</td>
                  <td>{nomePor(base.dados?.convenios, a.convenio_id) || "Particular"}</td>
                  <td><Etiqueta cor={STATUS_AGENDA[a.status].cor}>{STATUS_AGENDA[a.status].rotulo}</Etiqueta> {a.motivo_cancelamento && <span className="muted pequeno">{a.motivo_cancelamento}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {ags.dados?.length === 0 && <div className="vazio">Nenhum agendamento.</div>}
        </div>
      )}
      {aba === "contas" && <ContasPaciente pacienteId={id!} convenios={base.dados?.convenios ?? []} />}
      {aba === "dados" && <DadosCadastrais p={p} convenio={nomePor(base.dados?.convenios, p.convenio_id as string)} />}

      {agendar && base.dados && (
        <NovoAgendamento medicos={base.dados.medicos} convenios={base.dados.convenios} locais={base.dados.locais}
          inicial={{ paciente: { id: id!, numero_prontuario: p.numero_prontuario as number, nome: p.nome as string, nome_social: p.nome_social as string | null, data_nascimento: p.data_nascimento as string | null, cpf: p.cpf as string | null, telefone: p.telefone as string | null, convenio_id: p.convenio_id as string | null } }}
          aoFechar={() => setAgendar(false)} aoSalvar={() => { setAgendar(false); ags.recarregar(); }} />
      )}
    </div>
  );
}

function DadosCadastrais({ p, convenio }: { p: Pac; convenio: string }) {
  const L = ({ r, v }: { r: string; v: unknown }) => <div><div className="muted pequeno">{r}</div><div>{(v as string) || "—"}</div></div>;
  const end = [p.logradouro, p.numero, p.complemento, p.bairro, p.cidade && `${p.cidade}/${p.uf ?? ""}`, p.cep].filter(Boolean).join(", ");
  return (
    <div className="painel grade g4">
      <L r="CPF" v={fmtCPF(p.cpf as string)} />
      <L r="RG" v={p.rg} />
      <L r="Cartão SUS" v={p.cns} />
      <L r="Sexo" v={{ feminino: "Feminino", masculino: "Masculino", intersexo: "Intersexo", nao_informado: "Não informado" }[p.sexo as string]} />
      <L r="Nome da mãe" v={p.nome_mae} />
      <L r="Profissão" v={p.profissao} />
      <L r="Telefone" v={fmtTelefone(p.telefone as string)} />
      <L r="Outro telefone" v={fmtTelefone(p.telefone_secundario as string)} />
      <L r="E-mail" v={p.email} />
      <div className="span3"><L r="Endereço" v={end} /></div>
      <L r="Convênio" v={convenio || "Particular"} />
      <L r="Carteirinha" v={p.convenio_carteirinha} />
      <L r="Validade" v={fmtData(p.convenio_validade as string)} />
      <L r="Responsável" v={p.responsavel_nome && `${p.responsavel_nome} (${p.responsavel_parentesco ?? ""}) ${fmtTelefone(p.responsavel_telefone as string)}`} />
      <div className="inteiro"><L r="Observações" v={p.observacoes} /></div>
    </div>
  );
}

interface AtendLinha {
  id: string; inicio: string; tipo: string; status: string; profissional_id: string; queixa_principal: string | null; conduta: string | null;
  diagnosticos: { cid10: string; descricao: string; olho: string | null }[];
}

function LinhaDoTempo({ pacienteId, medicos }: { pacienteId: string; medicos: { id: string; nome: string }[] }) {
  const { dados: atends, erro, carregando } = useCarregar(async () => ok(
    await supabase.from("atendimentos")
      .select("id, inicio, tipo, status, profissional_id, queixa_principal, conduta, diagnosticos(cid10, descricao, olho)")
      .eq("paciente_id", pacienteId).order("inicio", { ascending: false }),
  ) as AtendLinha[], [pacienteId]);
  // Prontuário antigo (Micrologos) e nomes de médicos antigos (inativos)
  const legado = useCarregar(async () => {
    const r = ok(await supabase.from("prontuario_legado")
      .select("id, data, profissional_id, tipo, titulo, conteudo, formato, arquivo_caminho, assinatura")
      .eq("paciente_id", pacienteId).order("data", { ascending: false }).limit(500)) as RegistroLegado[];
    const ids = [...new Set(r.map((x) => x.profissional_id).filter(Boolean))] as string[];
    const profs = ids.length ? (ok(await supabase.from("profissionais").select("id, nome").in("id", ids)) as { id: string; nome: string }[]) : [];
    return { r, profs };
  }, [pacienteId]);
  type Item = { quando: string; atend?: AtendLinha; leg?: RegistroLegado };
  const dados: Item[] | null = atends && legado.dados
    ? [...atends.map((a) => ({ quando: a.inicio, atend: a })), ...legado.dados.r.map((l) => ({ quando: l.data, leg: l }))]
        .sort((x, y) => y.quando.localeCompare(x.quando))
    : atends ? atends.map((a) => ({ quando: a.inicio, atend: a })) : null;
  const nomeProf = (id: string | null) => medicos.find((m) => m.id === id)?.nome ?? legado.dados?.profs.find((m) => m.id === id)?.nome ?? "";
  return (
    <div className="painel">
      <h2>Histórico de atendimentos</h2>
      <Aviso>{erro || legado.erro}</Aviso>
      {carregando ? <Carregando /> : dados?.length === 0 ? <div className="vazio">Nenhum atendimento registrado ainda.</div> : (
        <div className="linha-tempo">
          {dados!.map(({ atend: a, leg }) => leg ? <ItemLegado key={leg.id} r={leg} nomeProf={nomeProf(leg.profissional_id)} /> : a && (
            <div key={a.id} className="evento">
              <div className="linha entre">
                <Link to={`/atendimento/${a.id}`}><b>{fmtData(a.inicio)}</b> · {TIPOS_AGENDA[a.tipo]} · {nomeProf(a.profissional_id)}</Link>
                {a.status === "em_andamento" ? <Etiqueta cor="amarelo">Em andamento</Etiqueta> : <Etiqueta cor="verde">Finalizado</Etiqueta>}
              </div>
              {a.queixa_principal && <div className="pequeno"><span className="muted">Queixa:</span> {a.queixa_principal}</div>}
              {a.diagnosticos.length > 0 && <div className="pequeno"><span className="muted">Diagnóstico:</span> {a.diagnosticos.map((d) => `${d.cid10} ${d.descricao}${d.olho ? ` (${d.olho})` : ""}`).join("; ")}</div>}
              {a.conduta && <div className="pequeno"><span className="muted">Conduta:</span> {a.conduta}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ExamesPaciente({ pacienteId }: { pacienteId: string }) {
  const { dados, erro } = useCarregar(async () => ok(
    await supabase.from("exames_realizados").select("id, exame, olho, status, criado_em, laudado_em, conclusao").eq("paciente_id", pacienteId).order("criado_em", { ascending: false }),
  ) as { id: string; exame: string; olho: string | null; status: string; criado_em: string; laudado_em: string | null; conclusao: string | null }[], [pacienteId]);
  const nav = useNavigate();
  const clinicoEx = useAuth().pode("medico", "enfermagem");
  const [marcados, setMarcados] = useState<string[]>([]);
  const [comparar, setComparar] = useState(false);
  const alternar = (id: string) => setMarcados((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m.slice(-1), id]));
  return (
    <div className="painel rolagem">
      <Aviso>{erro}</Aviso>
      <div className="linha entre" style={{ marginBottom: 8 }}>
        <span className="muted pequeno">Marque dois exames para ver lado a lado (ex.: OCT de hoje × OCT anterior).</span>
        <button className="mini primario" disabled={marcados.length !== 2} onClick={() => setComparar(true)}>🔀 Comparar ({marcados.length}/2)</button>
      </div>
      <table className="tabela">
        <thead><tr><th></th><th>Data</th><th>Exame</th><th>Olho</th><th>Situação</th><th>Conclusão</th></tr></thead>
        <tbody>
          {(dados ?? []).map((e) => (
            <tr key={e.id} className="clicavel" onClick={() => clinicoEx && nav(`/exames/${e.id}`)}>
              <td onClick={(ev) => ev.stopPropagation()}><input type="checkbox" aria-label="Marcar para comparar" checked={marcados.includes(e.id)} onChange={() => alternar(e.id)} /></td>
              <td>{fmtData(e.criado_em)}</td><td>{e.exame}</td><td>{e.olho ?? "—"}</td>
              <td><Etiqueta cor={STATUS_EXAME[e.status].cor}>{STATUS_EXAME[e.status].rotulo}</Etiqueta></td>
              <td className="pequeno">{e.conclusao ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {dados?.length === 0 && <div className="vazio">Nenhum exame.</div>}
      {comparar && <CompararExames exames={(dados ?? []).filter((e) => marcados.includes(e.id))} aoFechar={() => setComparar(false)} />}
    </div>
  );
}

function ContasPaciente({ pacienteId, convenios }: { pacienteId: string; convenios: { id: string; nome: string }[] }) {
  const nav = useNavigate();
  const { dados, erro } = useCarregar(async () => ok(
    await supabase.from("contas").select("id, data_atendimento, convenio_id, tipo_guia, numero_guia_prestador, valor_total, valor_pago, status")
      .eq("paciente_id", pacienteId).order("data_atendimento", { ascending: false }),
  ) as { id: string; data_atendimento: string; convenio_id: string | null; tipo_guia: string; numero_guia_prestador: string; valor_total: number; valor_pago: number | null; status: string }[], [pacienteId]);
  return (
    <div className="painel rolagem">
      <Aviso>{erro}</Aviso>
      <table className="tabela">
        <thead><tr><th>Data</th><th>Convênio</th><th>Guia</th><th style={{ textAlign: "right" }}>Valor</th><th>Situação</th></tr></thead>
        <tbody>
          {(dados ?? []).map((c) => (
            <tr key={c.id} className="clicavel" onClick={() => nav(`/faturamento/conta/${c.id}`)}>
              <td>{fmtData(c.data_atendimento)}</td><td>{nomePor(convenios, c.convenio_id) || "Particular"}</td>
              <td>{TIPO_GUIA[c.tipo_guia]} nº {c.numero_guia_prestador}</td>
              <td style={{ textAlign: "right" }}>{fmtMoeda(c.valor_total)}</td>
              <td><Etiqueta cor={STATUS_CONTA[c.status].cor}>{STATUS_CONTA[c.status].rotulo}</Etiqueta></td>
            </tr>
          ))}
        </tbody>
      </table>
      {dados?.length === 0 && <div className="vazio">Nenhuma conta.</div>}
    </div>
  );
}
