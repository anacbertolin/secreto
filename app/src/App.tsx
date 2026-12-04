import { useEffect, useState, type ReactNode } from "react";
import { NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./lib/auth";
import { FUNCOES, loginExibicao, type Funcao } from "./lib/util";
import { CLINICA } from "./lib/marca";
import Login, { TrocarSenha } from "./pages/Login";
import Inicio from "./pages/Inicio";
import Agenda from "./pages/Agenda";
import Recepcao from "./pages/Recepcao";
import Pacientes, { PacienteEditar } from "./pages/Pacientes";
import PacienteFicha from "./pages/PacienteFicha";
import FilaMedico from "./pages/FilaMedico";
import Atendimento from "./pages/Atendimento";
import Exames, { ExameDetalhe } from "./pages/Exames";
import Imprimir from "./pages/Imprimir";
import { Equipe, Convenios, Locais, Horarios, CatalogoExames, Modelos } from "./pages/Cadastros";
import Faturamento, { ContaDetalhe, LoteDetalhe } from "./pages/Faturamento";
import Procedimentos from "./pages/Procedimentos";
import RepasseMedico, { RepasseDetalhe } from "./pages/Repasse";
import ContasPagar from "./pages/ContasPagar";
import NotasFiscais from "./pages/NotasFiscais";
import VendasOrientacao from "./pages/VendasOrientacao";
import CirurgiasDia from "./pages/CirurgiasDia";
import Caixa, { CaixaDetalhe, papelCaixa } from "./pages/Caixa";
import CaixaAdministrativo from "./pages/CaixaAdministrativo";
import Relatorios from "./pages/Relatorios";
import Crm, { veCrm } from "./pages/Crm";
import AnuncioPacientes from "./pages/AnuncioPacientes";
import Acessos from "./pages/Acessos";
import Escala from "./pages/Escala";
import { VerificarCodigo, AtivarDuasEtapas } from "./pages/DuasEtapas";
import WhatsApp from "./pages/WhatsApp";
import ImportarWhatsApp from "./pages/ImportarWhatsApp";
import AssistenteWhatsApp from "./pages/AssistenteWhatsApp";
import PainelTV from "./pages/PainelTV";
import BuscaAtiva from "./pages/BuscaAtiva";
import Cirurgias, { CirurgiaDetalhe } from "./pages/Cirurgias";
import Estoque from "./pages/Estoque";
import Verificar from "./pages/Verificar";
import Privacidade from "./pages/Privacidade";
import ConfigIA from "./pages/ConfigIA";
import Portal from "./pages/Portal";
import ImportarExames from "./pages/ImportarExames";
import ConfigMemed from "./pages/ConfigMemed";
import Ligacoes from "./pages/Ligacoes";
import ConfigTelefone from "./pages/ConfigTelefone";
import Email from "./pages/Email";
import ConfigEmail from "./pages/ConfigEmail";
import { useEmailNaoLidas } from "./lib/email";
import Telefone from "./components/Telefone";
import { Novidades } from "./components/Novidades";
import AvisoVersao from "./components/AvisoVersao";
import { TelefoneProvider } from "./lib/telefone";
import { CentralProvider } from "./lib/central";
import { useInternoNaoLidas } from "./lib/interno";
import Central from "./pages/Central";
import { useNaoLidas, podeVerSetor } from "./lib/whatsapp";
import type { Profissional } from "./lib/auth";

interface ItemMenu {
  para: string; rotulo: string; icone: string; funcoes?: Funcao[]; grupo?: string;
  /** Regra própria de quem vê o item (no lugar de "funcoes") */
  ve?: (eu: Profissional | null) => boolean;
}

// Menu enxuto por função (pedido da dona, 29/11/2026: "cada um só vê o que é importante para ele").
// Só esconde do menu; as permissões continuam as mesmas. Para devolver um item a alguém, acrescente a função aqui.
// Administração (Ana Carolina) vê tudo.
const veCentral = (eu: Profissional | null) => eu?.funcao === "admin" || (eu?.atende_central !== false && (eu?.funcao === "recepcao" || eu?.orientacao_cirurgica === true || !!eu?.acesso_gestao));
const MENU: ItemMenu[] = [
  { para: "/", rotulo: "Início", icone: "🏠" },
  { para: "/crm", rotulo: "CRM", icone: "📈", ve: veCrm },
  { para: "/agenda", rotulo: "Agenda", icone: "📅" },
  { para: "/recepcao", rotulo: "Recepção", icone: "🛎️", funcoes: ["recepcao", "admin"] },
  { para: "/consultorio", rotulo: "Consultório", icone: "🩺", funcoes: ["medico", "enfermagem"] },
  { para: "/pacientes", rotulo: "Pacientes", icone: "👤" },
  { para: "/exames", rotulo: "Exames e laudos", icone: "🔬", funcoes: ["medico", "enfermagem"] },
  { para: "/exames/importar", rotulo: "Arquivos dos aparelhos", icone: "📥", funcoes: ["enfermagem"] },
  { para: "/cirurgias", rotulo: "Centro cirúrgico", icone: "🏥", funcoes: ["medico", "enfermagem"] },
  // Central de atendimento: quem atende (recepção) — WhatsApp + telefone + conversa interna
  { para: "/central", rotulo: "Agendamento telefônico e WhatsApp", icone: "🎧", ve: veCentral },
  // Conversa interna: toda a equipe (pedido da dona, 01/12); quem não atende pacientes vê só a aba Interno da Central
  { para: "/central", rotulo: "Conversa interna", icone: "💬", ve: (eu) => !!eu && !veCentral(eu) },
  { para: "/orientacao-cirurgica", rotulo: "Orientação cirúrgica (WhatsApp)", icone: "🩹", ve: (eu) => eu?.funcao === "admin" },
  // Pacientes do anúncio (0362): telefonia confere na Micrologos quem veio
  { para: "/anuncio", rotulo: "Pacientes do anúncio", icone: "📣", ve: (eu) => veCentral(eu) || veCrm(eu) },
  { para: "/busca-ativa", rotulo: "Busca ativa", icone: "📞", funcoes: ["recepcao", "admin"] },
  { para: "/email", rotulo: "E-mail", icone: "✉️", funcoes: ["recepcao", "faturamento", "admin"] },
  { para: "/caixa-administrativo", rotulo: "Caixa do administrativo", icone: "💼", ve: (eu) => !!eu?.caixa_visao_completa || eu?.funcao === "admin" },
  { para: "/caixa", rotulo: "Caixa", icone: "💵", ve: (eu) => (!!eu?.acesso_gestao || (eu?.funcao !== "medico" && eu?.funcao !== "enfermagem")) && papelCaixa(eu).ver },
  { para: "/faturamento", rotulo: "Faturamento", icone: "🧾", funcoes: ["faturamento", "admin"] },
  { para: "/repasse", rotulo: "Repasse médico", icone: "💰", funcoes: ["faturamento", "admin"] },
  { para: "/contas-pagar", rotulo: "Contas a pagar", icone: "💸", funcoes: ["faturamento", "admin"] },
  { para: "/notas", rotulo: "Notas fiscais", icone: "🧾", ve: (eu) => ["recepcao", "faturamento", "admin"].includes(eu?.funcao ?? "") || eu?.orientacao_cirurgica === true || eu?.altera_notas === true || !!eu?.acesso_gestao },
  { para: "/orientacao-cirurgica/vendas", rotulo: "Vendas da orientação", icone: "💳", ve: (eu) => eu?.orientacao_cirurgica === true || eu?.funcao === "admin" || eu?.altera_notas === true || !!eu?.acesso_gestao },
  // mapa com check de realizada (0158): orientação, faturamento, administração e os sócios (a tela confere o acesso)
  { para: "/cirurgias-do-dia", rotulo: "Cirurgias do dia", icone: "🗓️", ve: (eu) => eu?.orientacao_cirurgica === true || eu?.funcao === "admin" || eu?.funcao === "faturamento" || !!eu?.acesso_gestao || /^(max|gelson)\b/i.test(eu?.nome ?? "") },
  { para: "/estoque", rotulo: "Estoque", icone: "📦", funcoes: ["enfermagem", "faturamento", "admin"] },
  // Escala de folgas 5x2 (0270): todos veem a própria; coordenadoras montam; administração/Luciano aprovam
  { para: "/escala", rotulo: "Escala de folgas", icone: "📆", ve: (eu) => !!eu && eu.funcao !== "medico" },
  { para: "/relatorios", rotulo: "Relatórios", icone: "📊", funcoes: ["medico", "faturamento", "admin"] },
  { para: "/whatsapp/assistente", rotulo: "Assistente do WhatsApp", icone: "🤖", funcoes: ["admin", "medico"] },
  { para: "/acessos", rotulo: "Acessos ao prontuário", icone: "🔍", funcoes: ["admin"] },
  // consultas antigas (só administração; o atendimento usa a Central)
  { para: "/whatsapp", rotulo: "WhatsApp (consulta)", icone: "💬", funcoes: ["admin"] },
  { para: "/ligacoes", rotulo: "Ligações (consulta)", icone: "☎️", funcoes: ["admin"] },
  { grupo: "Cadastros", para: "/cadastros/equipe", rotulo: "Equipe", icone: "👥", funcoes: ["admin"] },
  { para: "/cadastros/horarios", rotulo: "Horários e bloqueios", icone: "🕒", funcoes: ["recepcao", "admin"] },
  { para: "/cadastros/convenios", rotulo: "Convênios", icone: "💳", funcoes: ["faturamento", "admin"] },
  { para: "/cadastros/procedimentos", rotulo: "Procedimentos e preços", icone: "💲", funcoes: ["faturamento", "admin"] },
  { para: "/cadastros/modelos", rotulo: "Modelos de texto", icone: "📝", funcoes: ["medico", "enfermagem"] },
  { para: "/cadastros/locais", rotulo: "Salas e consultórios", icone: "🚪", funcoes: ["admin"] },
  { para: "/cadastros/exames", rotulo: "Tipos de exame", icone: "📋", funcoes: ["admin"] },
  { para: "/cadastros/telefone", rotulo: "Telefone", icone: "☎️", funcoes: ["admin"] },
  { para: "/cadastros/email", rotulo: "E-mail da clínica", icone: "✉️", funcoes: ["admin"] },
  { para: "/cadastros/memed", rotulo: "Receita digital (Memed)", icone: "💊", funcoes: ["admin"] },
  { para: "/cadastros/ia", rotulo: "Inteligência artificial", icone: "✨", funcoes: ["admin"] },
];

function Protegida({ funcoes, children }: { funcoes?: Funcao[]; children: ReactNode }) {
  const { pode } = useAuth();
  if (funcoes && !pode(...funcoes)) return <div className="painel vazio">Você não tem acesso a esta área.</div>;
  return <>{children}</>;
}

function CaixaProtegido({ children }: { children: ReactNode }) {
  const { eu } = useAuth();
  if (!papelCaixa(eu).ver) return <div className="painel vazio">Você não tem acesso a esta área.</div>;
  return <>{children}</>;
}

export default function App() {
  const { session, eu, carregando, sair, pode, precisaCodigo, computador, verificarComputador } = useAuth();
  const [menuAberto, setMenuAberto] = useState(false);
  const loc = useLocation();
  // Mensagens do WhatsApp da Central (agendamento telefônico) não lidas: menu e título da aba, com som.
  // Só para quem responde a Central (recepção e administração). Quem atende a Orientação Cirúrgica (ex.: Alessandra,
  // cadastrada como recepção + "atende a orientação") NÃO recebe o aviso da Central: cada número apita só para a sua equipe.
  const naoLidas = useNaoLidas(pode("recepcao", "admin") && eu?.orientacao_cirurgica !== true);
  // Orientação cirúrgica: contador e som só para quem atende esse número (Alessandra)
  const naoLidasOrientacao = useNaoLidas(eu?.orientacao_cirurgica === true, "orientacao");
  // Conversa interna da equipe: na Central o som já toca pela própria tela
  const interno = useInternoNaoLidas(eu?.id, loc.pathname !== "/central");
  const naoLidasCentral = naoLidas + naoLidasOrientacao + interno.total;
  const emailNaoLidos = useEmailNaoLidas(!!eu);
  useEffect(() => {
    document.title = (naoLidasCentral ? `(${naoLidasCentral}) ` : "") + "Consumed · Sistema da Clínica";
  }, [naoLidasCentral]);

  // Conferência pública de documentos (QR): não precisa de login
  // Portal do paciente: link + data de nascimento, sem login
  if (loc.pathname.startsWith("/portal/")) {
    return <Routes><Route path="/portal/:token" element={<Portal />} /></Routes>;
  }
  // Política de Privacidade (LGPD): pública, exigida pela Meta para o WhatsApp oficial
  if (loc.pathname === "/privacidade") {
    return <Routes><Route path="/privacidade" element={<Privacidade />} /></Routes>;
  }
  if (loc.pathname === "/verificar" || loc.pathname.startsWith("/verificar/")) {
    return (
      <Routes>
        <Route path="/verificar" element={<Verificar />} />
        <Route path="/verificar/:codigo" element={<Verificar />} />
      </Routes>
    );
  }

  if (carregando) return <div className="vazio">Carregando…</div>;
  if (!session) return <Login />;
  if (precisaCodigo) return <VerificarCodigo />;
  if (session.user.user_metadata?.trocar_senha) return <TrocarSenha obrigatoria />;
  if (computador !== "liberado")
    return (
      <div className="tela-login">
        <div className="caixa-login">
          <h2>🔒 {computador === "fora_do_horario" ? "Sistema travado fora do horário" : "Computador não liberado"}</h2>
          {computador === "fora_do_horario" ? (
            <p>Fora do <b>horário de trabalho</b> o sistema fica travado para a equipe. Ele destrava sozinho no início do expediente.</p>
          ) : computador === "recusado" ? (
            <p>A administração <b>não liberou</b> o uso do sistema neste computador.</p>
          ) : (
            <p>O sistema da clínica só pode ser usado em computadores liberados. Este computador ainda não está.
              O pedido foi enviado à <b>administração</b>; assim que ela liberar, clique em “Verificar de novo”.</p>
          )}
          <p className="muted pequeno">Acesso: {loginExibicao(session.user.email)}</p>
          <div className="linha" style={{ gap: 8 }}>
            <button className="primario" onClick={() => void verificarComputador()}>Verificar de novo</button>
            <button onClick={sair}>Sair</button>
          </div>
        </div>
      </div>
    );
  if (!eu)
    return (
      <div className="tela-login">
        <div className="caixa-login">
          <h2>Acesso não liberado</h2>
          <p>O acesso <b>{loginExibicao(session.user.email)}</b> não está cadastrado (ou está inativo) na equipe.</p>
          <p className="muted">Peça à administração para cadastrar você em Cadastros → Equipe.</p>
          <button onClick={sair}>Sair</button>
        </div>
      </div>
    );

  // TV da sala de espera: tela cheia, sem menu
  if (loc.pathname === "/painel-tv") return <PainelTV />;

  // Páginas de impressão ficam sem menu
  if (loc.pathname.startsWith("/imprimir/")) {
    return (
      <Routes>
        <Route path="/imprimir/:tipo/:id" element={<Imprimir />} />
      </Routes>
    );
  }

  let grupoAtual = "";
  return (
    <TelefoneProvider>
    <CentralProvider>
    <div className="app">
      <AvisoVersao />
      <div className="topo-movel">
        <img src="/logo-branco.png" alt={CLINICA.nome} style={{ height: 22 }} />
        <button className="sutil" style={{ color: "white" }} onClick={() => setMenuAberto(true)}>☰ Menu</button>
      </div>
      <aside className={"lateral" + (menuAberto ? " aberta" : "")} onClick={() => setMenuAberto(false)}>
        <div className="marca">
          <img src="/logo-branco.png" alt={`${CLINICA.nome} · ${CLINICA.subtitulo}`} />
          <span>SISTEMA DA CLÍNICA</span>
        </div>
        <nav>
          {MENU.filter((m) => (m.ve ? m.ve(eu) : !m.funcoes || pode(...m.funcoes))).map((m) => {
            const cab = m.grupo && m.grupo !== grupoAtual ? ((grupoAtual = m.grupo), <div className="grupo" key={"g" + m.grupo}>{m.grupo}</div>) : null;
            return [
              cab,
              <NavLink key={m.para} to={m.para} end={m.para === "/" || m.para === "/whatsapp" || m.para === "/exames"}>
                <span aria-hidden>{m.icone}</span> {m.rotulo}
                {m.para === "/central" && naoLidasCentral > 0 && <span className="wa-badge" style={{ marginLeft: "auto" }}>{naoLidasCentral}</span>}
                {m.para === "/email" && emailNaoLidos > 0 && <span className="wa-badge" style={{ marginLeft: "auto" }}>{emailNaoLidos}</span>}
              </NavLink>,
            ];
          })}
        </nav>
        <div className="usuario">
          <div><b>{eu.nome}</b></div>
          <div style={{ opacity: 0.7 }}>{FUNCOES[eu.funcao]}</div>
          <NavLink to="/minha-conta" style={{ color: "#9fd3f7", fontSize: "0.82rem" }}>Minha conta e senha</NavLink>
          <button onClick={sair}>Sair</button>
        </div>
      </aside>
      <main className={"conteudo" + (loc.pathname === "/central" || loc.pathname === "/orientacao-cirurgica" ? " sem-margem" : "")}>
        <Novidades />
        <Routes>
          <Route path="/" element={<Inicio />} />
          <Route path="/agenda" element={<Agenda />} />
          <Route path="/recepcao" element={<Recepcao />} />
          <Route path="/pacientes" element={<Pacientes />} />
          <Route path="/pacientes/novo" element={<PacienteEditar />} />
          <Route path="/pacientes/:id" element={<PacienteFicha />} />
          <Route path="/pacientes/:id/editar" element={<PacienteEditar />} />
          <Route path="/consultorio" element={<Protegida funcoes={["medico", "enfermagem"]}><FilaMedico /></Protegida>} />
          <Route path="/atendimento/:id" element={<Atendimento />} />
          <Route path="/cirurgias" element={<Protegida funcoes={["medico", "enfermagem"]}><Cirurgias /></Protegida>} />
          <Route path="/cirurgias/:id" element={<CirurgiaDetalhe />} />
          <Route path="/estoque" element={<Protegida funcoes={["medico", "enfermagem", "admin", "faturamento"]}><Estoque /></Protegida>} />
          <Route path="/busca-ativa" element={<Protegida funcoes={["medico", "enfermagem", "recepcao", "admin"]}><BuscaAtiva /></Protegida>} />
          <Route path="/exames" element={<Protegida funcoes={["medico", "enfermagem"]}><Exames /></Protegida>} />
          <Route path="/exames/importar" element={<Protegida funcoes={["medico", "enfermagem"]}><ImportarExames /></Protegida>} />
          <Route path="/exames/:id" element={<Protegida funcoes={["medico", "enfermagem"]}><ExameDetalhe /></Protegida>} />
          <Route path="/faturamento" element={<Protegida funcoes={["faturamento", "recepcao", "admin"]}><Faturamento /></Protegida>} />
          <Route path="/faturamento/conta/:id" element={<Protegida funcoes={["faturamento", "recepcao", "admin"]}><ContaDetalhe /></Protegida>} />
          <Route path="/faturamento/lote/:id" element={<Protegida funcoes={["faturamento", "admin"]}><LoteDetalhe /></Protegida>} />
          <Route path="/caixa-administrativo" element={<CaixaProtegido><CaixaAdministrativo /></CaixaProtegido>} />
          <Route path="/caixa" element={<CaixaProtegido><Caixa /></CaixaProtegido>} />
          <Route path="/caixa/:id" element={<CaixaProtegido><CaixaDetalhe /></CaixaProtegido>} />
          <Route path="/contas-pagar" element={<Protegida funcoes={["faturamento", "admin"]}><ContasPagar /></Protegida>} />
          <Route path="/repasse" element={<Protegida funcoes={["faturamento", "admin"]}><RepasseMedico /></Protegida>} />
          <Route path="/notas" element={<Protegida>{["recepcao", "faturamento", "admin"].includes(eu?.funcao ?? "") || eu?.orientacao_cirurgica === true || eu?.altera_notas === true
            ? <NotasFiscais /> : <div className="painel vazio">Você não tem acesso a esta área.</div>}</Protegida>} />
          <Route path="/repasse/:id" element={<Protegida funcoes={["faturamento", "admin"]}><RepasseDetalhe /></Protegida>} />
          <Route path="/relatorios" element={<Relatorios />} />
          <Route path="/crm" element={<Crm />} />
          <Route path="/anuncio" element={<AnuncioPacientes />} />
          <Route path="/escala" element={<Escala />} />
          <Route path="/acessos" element={<Protegida funcoes={["admin"]}><Acessos /></Protegida>} />
          <Route path="/whatsapp" element={<Protegida funcoes={["medico", "enfermagem", "recepcao", "admin", "faturamento"]}><WhatsApp key="clinica" /></Protegida>} />
          {/* Orientação cirúrgica: mesma tela da Central, sempre no número da orientação (pedido da dona, 23/11) */}
          <Route path="/orientacao-cirurgica" element={
            podeVerSetor(eu, "orientacao") ? <Central key="orientacao" setor="orientacao" /> : <div className="painel vazio">Você não tem acesso a esta área.</div>
          } />
          <Route path="/orientacao-cirurgica/vendas" element={
            eu?.orientacao_cirurgica === true || eu?.funcao === "admin" || eu?.altera_notas === true ? <VendasOrientacao /> : <div className="painel vazio">Você não tem acesso a esta área.</div>
          } />
          <Route path="/cirurgias-do-dia" element={<CirurgiasDia />} />
          <Route path="/orientacao-cirurgica/ferramentas" element={
            podeVerSetor(eu, "orientacao") ? <WhatsApp key="orientacao" setor="orientacao" /> : <div className="painel vazio">Você não tem acesso a esta área.</div>
          } />
          <Route path="/whatsapp/importar" element={<ImportarWhatsApp />} />
          <Route path="/whatsapp/assistente" element={<Protegida funcoes={["recepcao", "admin", "medico"]}><AssistenteWhatsApp /></Protegida>} />
          <Route path="/cadastros/procedimentos" element={<Protegida funcoes={["faturamento", "admin"]}><Procedimentos /></Protegida>} />
          <Route path="/cadastros/equipe" element={<Protegida funcoes={["admin"]}><Equipe /></Protegida>} />
          <Route path="/cadastros/horarios" element={<Protegida funcoes={["recepcao", "admin"]}><Horarios /></Protegida>} />
          <Route path="/cadastros/convenios" element={<Protegida funcoes={["recepcao", "admin", "faturamento"]}><Convenios /></Protegida>} />
          <Route path="/cadastros/locais" element={<Protegida funcoes={["recepcao", "admin"]}><Locais /></Protegida>} />
          <Route path="/cadastros/exames" element={<Protegida funcoes={["recepcao", "admin"]}><CatalogoExames /></Protegida>} />
          <Route path="/central" element={<Central key="central" />} />
          <Route path="/ligacoes" element={<Protegida funcoes={["medico", "enfermagem", "recepcao", "admin", "faturamento"]}><Ligacoes /></Protegida>} />
          <Route path="/cadastros/telefone" element={<Protegida funcoes={["admin"]}><ConfigTelefone /></Protegida>} />
          <Route path="/email" element={<Email />} />
          <Route path="/cadastros/email" element={<Protegida funcoes={["admin"]}><ConfigEmail /></Protegida>} />
          <Route path="/cadastros/memed" element={<Protegida funcoes={["admin"]}><ConfigMemed /></Protegida>} />
          <Route path="/cadastros/ia" element={<Protegida funcoes={["admin"]}><ConfigIA /></Protegida>} />
          <Route path="/cadastros/modelos" element={<Protegida funcoes={["medico", "enfermagem"]}><Modelos /></Protegida>} />
          <Route path="/minha-conta" element={<div className="grade" style={{ gap: 20 }}><TrocarSenha />{eu?.funcao === "admin" && <AtivarDuasEtapas />}</div>} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
      <Telefone />
    </div>
    </CentralProvider>
    </TelefoneProvider>
  );
}
