// Boletos da Alcon buscados sozinhos no portal de cobrança do Citi — migração 0281 (pedido da dona, 02/12/2026).
// Portal: https://citi.portalcobrancaflex.com.br/AlconBrasil (ASP.NET WebForms, Guasti "Portal Cobrança Flex").
// Usuário e senha: interno.alcon_portal (a tela grava; só esta função lê). Nunca aparecem em log nem na resposta.
//
// Ações (só com a chave do agendador, x-extrator-chave):
//   reconhecer → entra e devolve a ESTRUTURA das telas (campos, menus, tabelas) para programar a leitura — sem senha.
//   sincronizar → (próxima etapa) lê os títulos em aberto e registra os boletos em public.boletos (origem 'portal').
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.45.4";

const BASE = "https://citi.portalcobrancaflex.com.br/AlconBrasil/";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
// deno-lint-ignore no-explicit-any
type Json = any;

const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- navegador mínimo (cookies + formulários ASP.NET) ----------
class Sessao {
  cookies = new Map<string, string>();
  url = BASE;
  async ir(url: string, init: RequestInit = {}, saltos = 0): Promise<string> {
    const destino = new URL(url, this.url).toString();
    const h = new Headers(init.headers);
    h.set("User-Agent", UA);
    h.set("Accept-Language", "pt-BR,pt;q=0.9");
    if (this.cookies.size) h.set("Cookie", [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "));
    const r = await fetch(destino, { ...init, headers: h, redirect: "manual" });
    for (const c of r.headers.getSetCookie?.() ?? []) {
      const [par] = c.split(";"); const i = par.indexOf("=");
      if (i > 0) this.cookies.set(par.slice(0, i).trim(), par.slice(i + 1).trim());
    }
    if (r.status >= 300 && r.status < 400 && r.headers.get("location") && saltos < 8) {
      await r.body?.cancel();
      this.url = destino;
      return this.ir(r.headers.get("location")!, {}, saltos + 1);
    }
    this.url = destino;
    return await r.text();
  }
  // posta um formulário ASP.NET: campos escondidos da página + os campos dados
  async postar(html: string, campos: Record<string, string>, acao?: string): Promise<string> {
    const form = new URLSearchParams();
    for (const [n, v] of escondidos(html)) form.set(n, v);
    for (const [n, v] of Object.entries(campos)) form.set(n, v);
    const alvo = acao ?? (html.match(/<form[^>]*action="([^"]*)"/i)?.[1] ?? "").replace(/&amp;/g, "&");
    return this.ir(alvo || this.url, { method: "POST", body: form, headers: { "Content-Type": "application/x-www-form-urlencoded", Referer: this.url } });
  }
}

const decodificar = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&nbsp;/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
const texto = (h: string) => decodificar(h.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

function escondidos(html: string): [string, string][] {
  const out: [string, string][] = [];
  for (const m of html.matchAll(/<input[^>]*type="hidden"[^>]*>/gi)) {
    const n = m[0].match(/name="([^"]*)"/i)?.[1]; const v = m[0].match(/value="([^"]*)"/i)?.[1] ?? "";
    if (n) out.push([decodificar(n), decodificar(v)]);
  }
  return out;
}

// "NoBot" do AjaxControlToolkit: a resposta é o resultado da conta em challengeScript (ex.: "~682" → -683)
function noBot(html: string): string | null {
  const s = html.match(/"challengeScript":"([^"]*)"/)?.[1];
  if (!s) return null;
  if (!/^[\d\s~+\-*/()]+$/.test(s)) throw new Error("Proteção do portal mudou (conta desconhecida).");
  return String(new Function(`return (${s});`)());
}

async function entrar(db: SupabaseClient): Promise<{ s: Sessao; html: string }> {
  const { data: acesso, error } = await db.rpc("alcon_portal_ler");
  if (error) throw new Error(error.message);
  if (!acesso?.usuario || !acesso?.senha) throw new Error("Falta a senha do portal da Alcon (Contas a pagar → Portal da Alcon).");
  const s = new Sessao();
  const login = await s.ir(BASE + "MainLogin.aspx");
  const nb = noBot(login);
  await dormir(3500); // o NoBot recusa resposta rápida demais
  const html = await s.postar(login, {
    "LoginCtrl$UserName": acesso.usuario, "LoginCtrl$Password": acesso.senha, "LoginCtrl$LoginButton": "Entrar",
    ...(nb !== null ? { "NoBot$NoBot_NoBotExtender_ClientState": nb } : {}),
  });
  if (/LoginCtrl\$Password/.test(html)) {
    // a mensagem do portal fica entre o título de boas-vindas e o link "Desbloquear / Esqueci minha senha"
    const msg = (texto(html).match(/FLEX!\s*[*\s]*(.*?)\s*Desbloquear/i)?.[1] ?? "").replace(/^[*\s]+/, "").slice(0, 200);
    throw new Error(`O portal não aceitou o login${msg ? `: ${msg}` : ""}. Confira a senha em Contas a pagar → Portal da Alcon.`);
  }
  return { s, html };
}

// estrutura de uma página para reconhecimento (sem dados sensíveis além do que o portal mostra ao pagador)
function estrutura(html: string, url: string) {
  const links = [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)]
    .map((m) => ({ href: decodificar(m[1]).slice(0, 160), texto: texto(m[2]).slice(0, 60) })).filter((l) => l.texto || /doPostBack|aspx/i.test(l.href)).slice(0, 80);
  const campos = [...html.matchAll(/<(input|select|textarea)\b[^>]*>/gi)]
    .map((m) => ({ tag: m[1], tipo: m[0].match(/type="([^"]*)"/i)?.[1] ?? "", nome: m[0].match(/name="([^"]*)"/i)?.[1] ?? "", valor: m[0].match(/type="(submit|button|checkbox)"/i) ? (m[0].match(/value="([^"]*)"/i)?.[1] ?? "") : "" }))
    .filter((c) => c.tipo !== "hidden" && c.tipo !== "password").slice(0, 80);
  const opcoes = [...html.matchAll(/<select[^>]*name="([^"]*)"[^>]*>([\s\S]*?)<\/select>/gi)]
    .map((m) => ({ nome: m[1], opcoes: [...m[2].matchAll(/<option[^>]*value="([^"]*)"[^>]*>([\s\S]*?)<\/option>/gi)].map((o) => `${o[1]}=${texto(o[2])}`).slice(0, 15) }));
  const tabelas = [...html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)].map((t) => {
    const linhas = [...t[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) =>
      [...r[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => {
        const acoes = [...c[1].matchAll(/(?:href|onclick)="([^"]*)"/gi)].map((a) => decodificar(a[1]).slice(0, 140));
        return texto(c[1]).slice(0, 50) + (acoes.length ? ` [${acoes.join(" | ")}]` : "");
      }));
    return linhas.filter((l) => l.some((c) => c)).slice(0, 12);
  }).filter((t) => t.length > 1).slice(0, 6);
  return { url, titulo: texto(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? ""), links, campos, opcoes, tabelas, textoInicio: texto(html).slice(0, 600) };
}

async function reconhecer(db: SupabaseClient) {
  const { s, html } = await entrar(db);
  const paginas: Json[] = [estrutura(html, s.url)];
  // menu "Operações > Emissão de boletos"
  const link = [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)].find((m) => /emiss[aã]o\s+de\s+boleto/i.test(texto(m[2])));
  if (link) {
    const href = decodificar(link[1]);
    let pg: string;
    const pb = href.match(/__doPostBack\('([^']*)','([^']*)'\)/);
    if (pb) pg = await s.postar(html, { __EVENTTARGET: pb[1], __EVENTARGUMENT: pb[2] });
    else pg = await s.ir(href);
    paginas.push(estrutura(pg, s.url));
  }
  return { paginas };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return resposta({ erro: "Método não permitido" }, 405);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const chave = req.headers.get("x-extrator-chave");
  const { data: okChave } = chave ? await db.rpc("whatsapp_extrator_chave_ok", { p_chave: chave }) : { data: false };
  if (!okChave) return resposta({ erro: "Sem acesso" }, 401);
  const pedido = await req.json().catch(() => ({}));
  try {
    if (pedido?.acao === "reconhecer") return resposta(await reconhecer(db));
    return resposta({ erro: "Ação desconhecida" }, 400);
  } catch (e) {
    const msg = (e as Error).message.slice(0, 500);
    await db.rpc("alcon_portal_gravar", { p: { ultimo_erro: msg } });
    return resposta({ erro: msg }, 500);
  }
});
