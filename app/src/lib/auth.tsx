import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { loginExibicao } from "./util";
import { codigoDoComputador, descricaoDoComputador } from "./dispositivo";
import type { Funcao } from "./util";

/** Só Soraline, Luciano e a administração excluem faturamento (pedido da dona, 01/12; o banco confere — 0274). */
export const podeExcluirFaturamento = (eu: Profissional | null) => !!eu && (eu.funcao === "admin" || !!eu.exclui_faturamento);
export interface Profissional {
  id: string;
  nome: string;
  email: string | null;
  usuario?: string | null;
  funcao: Funcao;
  conselho: string | null;
  numero_conselho: string | null;
  uf_conselho: string | null;
  especialidade: string | null;
  rqe: string | null;
  ativo: boolean;
  /** Atende o WhatsApp da Orientação Cirúrgica (migração 0052) */
  orientacao_cirurgica?: boolean;
  /** Caixa da recepção (migração 0066): confere / dá a aprovação final */
  caixa_conferir?: boolean;
  caixa_aprovar?: boolean;
  /** Pode cancelar caixa aberto por engano e reabrir caixa para correção (migração 0110 — só a dona) */
  caixa_corrigir?: boolean;
  /** Recebe o dinheiro entregue pela recepção ao administrativo e dá o check (migração 0171) */
  caixa_recebe_entrega?: boolean;
  /** Vê o caixa da recepção completo: resumo de valores e o dinheiro que saiu da gaveta (migração 0290) */
  caixa_visao_completa?: boolean;
  /** Pode cancelar/alterar notas fiscais (migração 0220/0222: Luciano, Soraline, Dr. Gelson) */
  altera_notas?: boolean;
  /** Sócio (migração 0245): além da própria função, acessos do faturamento e da recepção — não é administração */
  acesso_gestao?: boolean;
  /** pode usar o sistema fora da clínica (0300) */
  acesso_externo?: boolean;
  /** fala com pacientes por telefone/WhatsApp (0274); falso = só conversa interna */
  atende_central?: boolean;
  /** pode cancelar conta/guia e desfazer faturamento particular (0274) */
  exclui_faturamento?: boolean;
  /** Atende pacientes sem ser médico: aparece no caixa como profissional (migração 0167) */
  atende_pacientes?: boolean;
  /** Coluna de setor da agenda, não é uma pessoa (migração 0152) */
  agenda_recurso?: boolean;
  /** Cadastro ativo sem login: colunas de setor e médico de fora (migração 0152) */
  sem_acesso?: boolean;
  /** Aprova a escala de folgas (migração 0270: Luciano; administração sempre aprova) */
  escala_aprovar?: boolean;
}

interface Ctx {
  session: Session | null;
  eu: Profissional | null;
  carregando: boolean;
  /** Tem verificação em duas etapas ativada e ainda não digitou o código nesta sessão (migração 0089) */
  precisaCodigo: boolean;
  /** trava "acesso só da clínica" (0300): "liberado" ou o motivo do bloqueio deste computador */
  computador: string;
  verificarComputador: () => Promise<void>;
  pode: (...f: Funcao[]) => boolean;
  sair: () => Promise<void>;
  recarregar: () => Promise<void>;
}

const AuthCtx = createContext<Ctx>(null as unknown as Ctx);

// Entrar de novo a cada vez que o navegador/ícone é aberto (pedido da dona, 02/12/2026): em computador compartilhado,
// quem abria o sistema entrava na conta de quem usou antes. A conta continua aberta só enquanto houver uma janela do
// sistema aberta (F5, atualização automática e abas novas seguem logadas); fechou tudo, pede usuário e senha de novo.
const MARCA_ABA = "consumed-sessao-aberta";
const canalAbas: BroadcastChannel | null = (() => { try { return new BroadcastChannel("consumed-abas"); } catch { return null; } })();
if (canalAbas) canalAbas.onmessage = (e) => {
  try { if (e.data === "alguem?" && sessionStorage.getItem(MARCA_ABA)) canalAbas.postMessage("estou"); } catch { /* sem acesso */ }
};
function marcarAba() { try { sessionStorage.setItem(MARCA_ABA, "1"); } catch { /* sem acesso */ } }
async function janelaDoSistemaAberta(): Promise<boolean> {
  try { if (sessionStorage.getItem(MARCA_ABA)) return true; } catch { /* sem acesso */ }
  if (!canalAbas) return false;
  let viva = false;
  const ouvir = (e: MessageEvent) => { if (e.data === "estou") viva = true; };
  canalAbas.addEventListener("message", ouvir);
  canalAbas.postMessage("alguem?");
  await new Promise((r) => setTimeout(r, 400));
  canalAbas.removeEventListener("message", ouvir);
  return viva;
}
function apagarLoginGuardado() {
  try { Object.keys(localStorage).filter((k) => k.startsWith("sb-")).forEach((k) => localStorage.removeItem(k)); } catch { /* sem acesso */ }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [eu, setEu] = useState<Profissional | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [precisaCodigo, setPrecisaCodigo] = useState(false);
  const [computador, setComputador] = useState("liberado");

  async function carregarPerfil(s: Session | null) {
    if (!s?.user?.email) {
      setEu(null);
      setPrecisaCodigo(false);
      return;
    }
    // duas etapas: senha certa, mas falta o código do autenticador
    const { data: nivel } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    const falta = !!nivel && nivel.nextLevel === "aal2" && nivel.currentLevel !== "aal2";
    setPrecisaCodigo(falta);
    if (falta) {
      setEu(null);
      return;
    }
    // computador liberado? (trava "acesso só da clínica"; sem trava ou com acesso de fora volta "liberado")
    const { data: situacao, error: erroSit } = await supabase.rpc("dispositivo_validar", { p_token: codigoDoComputador(), p_descricao: descricaoDoComputador() });
    const sit = erroSit ? "liberado" : String(situacao ?? "liberado");
    setComputador(sit);
    if (sit !== "liberado") {
      setEu(null);
      return;
    }
    const { data } = await supabase
      .from("profissionais")
      .select("*")
      .eq("email", s.user.email.toLowerCase())
      .eq("ativo", true)
      .maybeSingle();
    setEu((data as Profissional) ?? null);
  }

  useEffect(() => {
    (async () => {
      const continua = await janelaDoSistemaAberta();
      let { data } = await supabase.auth.getSession();
      // link de primeiro acesso/área de trabalho de OUTRA pessoa (…/?u=ingrid.raiol): sai da conta que estava aberta
      const u = (new URLSearchParams(window.location.search).get("u") ?? "").trim().toLowerCase();
      const outraPessoa = !!u && !!data.session && loginExibicao(data.session.user.email).toLowerCase() !== u;
      if (data.session && (!continua || outraPessoa)) {
        const { error } = await supabase.auth.signOut({ scope: "local" });
        if (error) apagarLoginGuardado();
        data = { session: null };
      }
      marcarAba();
      setSession(data.session);
      await carregarPerfil(data.session);
      setCarregando(false);
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((evento, s) => {
      setSession(s);
      if (evento === "SIGNED_IN" || evento === "SIGNED_OUT" || evento === "USER_UPDATED" || evento === "MFA_CHALLENGE_VERIFIED") {
        // fora do callback para não travar o cliente
        setTimeout(() => carregarPerfil(s), 0);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // Saída automática (pedido da dona, 03/12/2026) — só para quem NÃO tem "acesso de fora" (equipe na clínica):
  //  1) 1 hora sem mexer no sistema (em nenhuma aba) = sai sozinho; a TV da sala de espera não conta;
  //  2) a cada 5 min confere a trava: acabou o expediente, a tela muda para "travado" (o banco já encerra a sessão).
  useEffect(() => {
    if (!eu || eu.funcao === "admin" || eu.acesso_externo) return;
    const CHAVE = "consumed-ultima-atividade";
    const marcar = () => { try { localStorage.setItem(CHAVE, String(Date.now())); } catch { /* sem acesso */ } };
    marcar();
    let ultimoMarcado = 0;
    const mexeu = () => { const t = Date.now(); if (t - ultimoMarcado > 15000) { ultimoMarcado = t; marcar(); } };
    const eventos = ["mousemove", "mousedown", "keydown", "touchstart", "wheel", "scroll"];
    eventos.forEach((e) => window.addEventListener(e, mexeu, { passive: true }));
    const relogio = window.setInterval(async () => {
      if (window.location.pathname === "/painel-tv") return;
      let ultima = Date.now();
      try { ultima = Number(localStorage.getItem(CHAVE)) || Date.now(); } catch { /* sem acesso */ }
      if (Date.now() - ultima > 60 * 60 * 1000) {
        try { sessionStorage.setItem("consumed-motivo-saida", "Você saiu sozinho do sistema depois de 1 hora sem uso. Entre de novo com seu usuário e senha."); } catch { /* sem acesso */ }
        await supabase.auth.signOut({ scope: "local" });
        window.location.replace("/");
      }
    }, 60 * 1000);
    const trava = window.setInterval(async () => {
      if (window.location.pathname === "/painel-tv") return;
      const { data, error } = await supabase.rpc("dispositivo_validar", { p_token: codigoDoComputador(), p_descricao: descricaoDoComputador() });
      if (!error && data && data !== "liberado" && data !== "sem_login") { setComputador(String(data)); setEu(null); }
    }, 5 * 60 * 1000);
    return () => { eventos.forEach((e) => window.removeEventListener(e, mexeu)); window.clearInterval(relogio); window.clearInterval(trava); };
  }, [eu]);

  const valor: Ctx = {
    session,
    eu,
    carregando,
    precisaCodigo,
    computador,
    verificarComputador: async () => carregarPerfil((await supabase.auth.getSession()).data.session),
    pode: (...f) => !!eu && (f.includes(eu.funcao) || (!!eu.acesso_gestao && (f.includes("faturamento") || f.includes("recepcao")))),
    sair: async () => {
      // "local": sair só deste computador (o padrão "global" derrubava a pessoa em todos os computadores, 29/11)
      const { error } = await supabase.auth.signOut({ scope: "local" });
      // Sessão já encerrada no servidor: apaga o login guardado neste navegador mesmo assim (senão a tela trava em
      // "Acesso não liberado") e recarrega na tela de entrada.
      if (error) {
        apagarLoginGuardado();
      }
      setEu(null);
      window.location.replace("/");
    },
    recarregar: async () => carregarPerfil((await supabase.auth.getSession()).data.session),
  };
  return <AuthCtx.Provider value={valor}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
