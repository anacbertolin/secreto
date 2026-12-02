// Boletos da Alcon — migrações 0281/0283/0284/0285 (pedido da dona, 02/12/2026).
// Os boletos da Alcon ficam no portal de cobrança do Citi (https://citi.portalcobrancaflex.com.br/AlconBrasil,
// usuário PAG3862), um site ASP.NET simples lido aqui mesmo, sem navegador. A senha veio do e-mail "Login de Acesso"
// (alcon_citi_capturar_senha) e, no 1º acesso, o sistema a trocou por uma que ninguém vê (alcon_citi_gravar_senha).
// Chamado pelo agendador (x-extrator-chave, 3x por dia) ou pelo robô (x-robo-chave).
//
// Ações (POST JSON { acao }):
//   citi_sincronizar → entra no portal, abre "Emissão de boletos", abre a 2ª via de cada título em aberto e registra
//                      o boleto com o código (linha digitável) em public.boletos (referencia = nº NF-parcela, ex. 0253535-01)
//   citi_reconhecer  → mostra a grade e uma 2ª via (para ajustes)
//   (robô do site de compras, robo-alcon/) credenciais / codigo / relatorio / registrar / erro
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.45.4";

const ALCON_CNPJ = "32929819000124";
const BASE = "https://citi.portalcobrancaflex.com.br/AlconBrasil/";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
// deno-lint-ignore no-explicit-any
type Json = any;
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

function b64(s: string): Uint8Array {
  const b = atob(s);
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

// registra boletos com código (ou títulos sem código) em public.boletos — usado pelo robô e pela leitura do Citi
async function registrar(db: SupabaseClient, lista: Json[], origem = "portal") {
  let comCodigo = 0, semCodigo = 0;
  const erros: string[] = [];
  for (const b of (lista ?? []).slice(0, 300)) {
    const ref = String(b.referencia ?? "").trim() || null;
    let arquivo: string | null = b.arquivo ?? null;
    if (b.pdf_base64) {
      const caminho = `alcon/${(ref ?? crypto.randomUUID()).replace(/[^\w.-]/g, "_")}.pdf`;
      const { error } = await db.storage.from("boletos").upload(caminho, b64(b.pdf_base64), { contentType: "application/pdf", upsert: true });
      if (!error) arquivo = caminho;
    }
    if (b.codigo) {
      const { data, error } = await db.rpc("boleto_registrar", { p: { codigo: b.codigo, origem, beneficiario: "Alcon",
        beneficiario_doc: ALCON_CNPJ, referencia: ref, arquivo, vencimento: b.vencimento ?? null, valor: b.valor ?? null } });
      if (error) erros.push(error.message); else if (data) comCodigo++; else erros.push(`código inválido no título ${ref ?? "?"}`);
    } else if (ref && b.valor && b.vencimento) {
      const { data, error } = await db.rpc("titulo_registrar", { p: { referencia: ref, valor: b.valor, vencimento: b.vencimento,
        beneficiario: "Alcon", beneficiario_doc: ALCON_CNPJ, descricao: `Alcon — título ${ref} (boleto no site da Alcon)` } });
      if (error) erros.push(error.message); else if (data) semCodigo++;
    }
  }
  return { comCodigo, semCodigo, erros: erros.slice(0, 10) };
}

// ---------- navegador mínimo (cookies + formulários ASP.NET) ----------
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

class Sessao {
  cookies = new Map<string, string>();
  url = BASE;
  async req(url: string, init: RequestInit): Promise<Response> {
    const h = new Headers(init.headers);
    h.set("User-Agent", UA);
    h.set("Accept-Language", "pt-BR,pt;q=0.9");
    if (this.cookies.size) h.set("Cookie", [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "));
    const r = await fetch(url, { ...init, headers: h, redirect: "manual" });
    for (const c of r.headers.getSetCookie?.() ?? []) {
      const [par] = c.split(";"); const i = par.indexOf("=");
      if (i > 0) this.cookies.set(par.slice(0, i).trim(), par.slice(i + 1).trim());
    }
    return r;
  }
  async ir(url: string, init: RequestInit = {}, saltos = 0): Promise<string> {
    const destino = new URL(url, this.url).toString();
    const r = await this.req(destino, init);
    if (r.status >= 300 && r.status < 400 && r.headers.get("location") && saltos < 8) {
      await r.body?.cancel();
      this.url = destino;
      return this.ir(r.headers.get("location")!, {}, saltos + 1);
    }
    this.url = destino;
    return await r.text();
  }
  form(html: string, campos: Record<string, string>) {
    const f = new URLSearchParams();
    for (const [n, v] of escondidos(html)) f.set(n, v);
    for (const [n, v] of Object.entries(campos)) f.set(n, v);
    return f;
  }
  alvo(html: string) {
    return new URL((html.match(/<form[^>]*action="([^"]*)"/i)?.[1] ?? "").replace(/&amp;/g, "&") || this.url, this.url).toString();
  }
  // posta um formulário ASP.NET: campos escondidos da página + os campos dados
  postar(html: string, campos: Record<string, string>): Promise<string> {
    return this.ir(this.alvo(html), { method: "POST", body: this.form(html, campos), headers: { "Content-Type": "application/x-www-form-urlencoded", Referer: this.url } });
  }
}

// "NoBot" do AjaxControlToolkit: a resposta é o resultado da conta em challengeScript (ex.: "~682" → -683)
function noBot(html: string): string | null {
  const s = html.match(/"challengeScript":"([^"]*)"/)?.[1];
  if (!s) return null;
  if (!/^[\d\s~+\-*/()]+$/.test(s)) throw new Error("Proteção do portal mudou (conta desconhecida).");
  return String(new Function(`return (${s});`)());
}

async function entrarCiti(db: SupabaseClient): Promise<Sessao> {
  await db.rpc("alcon_citi_capturar_senha"); // se chegou e-mail com senha nova, guarda
  const { data: acesso, error } = await db.rpc("alcon_citi_ler");
  if (error) throw new Error(error.message);
  if (!acesso?.usuario || !acesso?.senha) throw new Error("Falta a senha do portal do Citi (peça uma nova em \"Esqueci minha senha\").");
  const s = new Sessao();
  const login = await s.ir(BASE + "MainLogin.aspx");
  const nb = noBot(login);
  await dormir(3500); // o NoBot recusa resposta rápida demais
  const html = await s.postar(login, {
    "LoginCtrl$UserName": acesso.usuario, "LoginCtrl$Password": acesso.senha, "LoginCtrl$LoginButton": "Entrar",
    ...(nb !== null ? { "NoBot$NoBot_NoBotExtender_ClientState": nb } : {}),
  });
  if (/LoginCtrl\$Password/.test(html)) {
    const msg = (texto(html).match(/FLEX!\s*[*\s]*(.*?)\s*Desbloquear/i)?.[1] ?? "").replace(/^[*\s]+/, "").slice(0, 200);
    throw new Error(`O portal do Citi não aceitou o login${msg ? `: ${msg}` : ""}.`);
  }
  // 1º acesso (ou senha vencida): o portal obriga a trocar a senha → o sistema cria uma nova, que ninguém vê
  if (/TrocaSenha/i.test(s.url)) await trocarSenha(db, s, html);
  return s;
}

function senhaNova(): string {
  const letras = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz", nums = "23456789";
  const r = crypto.getRandomValues(new Uint32Array(14));
  let x = "";
  for (let i = 0; i < 10; i++) x += letras[r[i] % letras.length];
  for (let i = 10; i < 14; i++) x += nums[r[i] % nums.length];
  return "Cm" + x; // 16 caracteres: maiúscula, minúscula e número
}

async function trocarSenha(db: SupabaseClient, s: Sessao, html: string) {
  const campos = [...html.matchAll(/<input[^>]*type="password"[^>]*>/gi)].map((m) => m[0].match(/name="([^"]*)"/i)?.[1]).filter(Boolean) as string[];
  const botao = html.match(/<input[^>]*type="submit"[^>]*name="([^"]*BtnSalvar[^"]*)"/i)?.[1] ?? "ctl00$ContentBody$BtnSalvar";
  if (campos.length < 2) throw new Error("Tela de troca de senha do Citi mudou (não achei os campos).");
  const { data: antes } = await db.rpc("alcon_citi_ler");
  const nova = senhaNova();
  // guarda ANTES de enviar: se a troca der certo e algo falhar depois, a senha nova não se perde
  const { error } = await db.rpc("alcon_citi_gravar_senha", { p_senha: nova });
  if (error) throw new Error(error.message);
  const dados: Record<string, string> = { [botao]: "Salvar" };
  for (const c of campos.slice(-2)) dados[c] = nova; // "Nova Senha" e "Confirma Senha"
  const depois = await s.postar(html, dados);
  const alerta = depois.match(/alert\('([^']*)'\)/)?.[1] ?? "";
  if (/TrocaSenha/i.test(s.url) && alerta && !/sucesso|alterad/i.test(alerta)) {
    await db.rpc("alcon_citi_gravar_senha", { p_senha: antes?.senha ?? null }); // a troca não aconteceu: volta a anterior
    throw new Error(`O Citi recusou a senha nova: ${alerta}`);
  }
}

// linhas da grade "Emissão de boletos" (ctl00$ContentBody$gvBRW): células em texto + nome do botão de 2ª via
// Colunas: 2 Código · 3 Empresa · 4 Pagador · 5 CNPJ · 6 Nota Fiscal (= nº NF-parcela) · 7 Dt.Documento · 8 Venc. original
//          9 Venc. boleto · 10 Valor · 11 Valor cobrado · 12 Moeda · 13 Valor pagamento · 14 Nosso número · 15 Movimento
function linhasGrade(html: string) {
  const grade = html.match(/<table[^>]*id="ctl00_ContentBody_gvBRW"[\s\S]*?<\/table>/i)?.[0] ?? "";
  return [...grade.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) => ({
    celulas: [...r[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => texto(c[1])),
    via: r[1].match(/__doPostBack\(&#39;([^&]*btnBoleto2Via)&#39;/)?.[1] ?? r[1].match(/__doPostBack\('([^']*btnBoleto2Via)'/)?.[1] ?? null,
  })).filter((l) => l.celulas.length > 14);
}
const dataIso = (d: string) => { const m = d.match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const numero = (v: string) => Number(v.replace(/\./g, "").replace(",", ".")) || null;
const LINHA = /\d{5}[.\s]?\d{5}\s*\d{5}[.\s]?\d{6}\s*\d{5}[.\s]?\d{6}\s*\d\s*\d{14}/;

// abre a 2ª via de uma linha da grade e devolve a linha digitável (e a página da grade atualizada para o próximo clique)
async function segundaVia(s: Sessao, pg: string, via: string): Promise<{ codigo: string | null; pg: string }> {
  const h = await s.postar(pg, { __EVENTTARGET: via, __EVENTARGUMENT: "" });
  const caminho = h.match(/['"]([^'"]*OPE002_BOLETO\.aspx[^'"]*)['"]/i)?.[1] ?? "../OPE/OPE002_BOLETO.aspx";
  const urlGrade = s.url;
  const bol = await s.ir(new URL(decodificar(caminho), BASE + "OPE/").toString());
  s.url = urlGrade;
  return { codigo: texto(bol).match(LINHA)?.[0].replace(/\D/g, "") ?? null, pg: h };
}

async function citiSincronizar(db: SupabaseClient) {
  const inicio = Date.now();
  const s = await entrarCiti(db);
  let pg = await s.ir(BASE + "OPE/OPE002_BRW.aspx");
  // títulos que já têm código no sistema não precisam abrir a 2ª via de novo
  const { data: jaTem } = await db.from("boletos").select("referencia").eq("beneficiario_doc", ALCON_CNPJ).not("linha", "is", null).not("referencia", "is", null);
  const conhecidos = new Set((jaTem ?? []).map((b: Json) => b.referencia));
  const lista: Json[] = [];
  let vistos = 0, pagina = 1, semTempo = false;
  while (pagina <= 6) {
    for (const l of linhasGrade(pg)) {
      vistos++;
      const c = l.celulas;
      const ref = c[6], venc = dataIso(c[9]) ?? dataIso(c[8]), valor = numero(c[10]), movimento = c[15] ?? "";
      if (!ref || !valor || !/entrada confirmada|registrad/i.test(movimento) || numero(c[13] ?? "")) continue; // só em aberto
      if (conhecidos.has(ref) || !l.via) { lista.push({ referencia: ref, valor, vencimento: venc }); continue; }
      if (Date.now() - inicio > 110_000) { semTempo = true; lista.push({ referencia: ref, valor, vencimento: venc }); continue; }
      const r = await segundaVia(s, pg, l.via);
      pg = r.pg;
      lista.push({ referencia: ref, valor, vencimento: venc, codigo: r.codigo });
    }
    const prox = pg.match(new RegExp(`__doPostBack\\((?:&#39;|')(ctl00\\$ContentBody\\$gvBRW)(?:&#39;|'),(?:&#39;|')(Page\\$${pagina + 1})(?:&#39;|')`));
    if (!prox) break;
    pg = await s.postar(pg, { __EVENTTARGET: prox[1], __EVENTARGUMENT: prox[2] });
    pagina++;
  }
  const r = await registrar(db, lista, "portal");
  const resumo = { vistos, em_aberto: lista.length, com_codigo: r.comCodigo, sem_codigo: r.semCodigo, paginas: pagina, incompleto: semTempo, em: new Date().toISOString() };
  await db.rpc("alcon_portal_gravar", { p: { ultima_sinc: new Date().toISOString(), ultimo_erro: r.erros[0] ?? null, resumo: { boletos: resumo } } });
  return { ...resumo, erros: r.erros };
}

async function citiReconhecer(db: SupabaseClient) {
  const s = await entrarCiti(db);
  const pg = await s.ir(BASE + "OPE/OPE002_BRW.aspx");
  const linhas = linhasGrade(pg);
  const out: Json = { total: linhas.length, exemplo: linhas[0]?.celulas };
  if (linhas[0]?.via) out.codigoExemplo = (await segundaVia(s, pg, linhas[0].via)).codigo ? "ok" : "não achou";
  return out;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return resposta({ erro: "Método não permitido" }, 405);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: ok } = await db.rpc("robo_chave_ok", { p_chave: req.headers.get("x-robo-chave") ?? "" });
  const ext = req.headers.get("x-extrator-chave");
  const { data: okExt } = ext ? await db.rpc("whatsapp_extrator_chave_ok", { p_chave: ext }) : { data: false };
  if (!ok && !okExt) return resposta({ erro: "Sem acesso" }, 401);
  const p = await req.json().catch(() => ({}));
  try {
    switch (p?.acao) {
      case "citi_sincronizar":
        return resposta(await citiSincronizar(db));
      case "citi_reconhecer":
        return resposta(await citiReconhecer(db));
      case "credenciais": {
        const { data, error } = await db.rpc("alcon_portal_ler");
        if (error) throw new Error(error.message);
        if (!data?.usuario || !data?.senha) return resposta({ erro: "Falta o e-mail ou a senha da Alcon na tela Contas a pagar." }, 400);
        return resposta({ usuario: data.usuario, senha: data.senha });
      }
      case "codigo": {
        const { data, error } = await db.rpc("alcon_codigo_verificacao", { p_desde: p.desde ?? new Date(Date.now() - 600_000).toISOString() });
        if (error) throw new Error(error.message);
        return resposta({ codigo: data ?? null });
      }
      case "relatorio": {
        await db.rpc("alcon_portal_gravar", { p: { resumo: { relatorio: p.dados ?? null, em: new Date().toISOString() } } });
        return resposta({ ok: true });
      }
      case "registrar":
        return resposta(await registrar(db, p.boletos ?? []));
      case "erro": {
        await db.rpc("alcon_portal_gravar", { p: { ultimo_erro: String(p.mensagem ?? "erro").slice(0, 500), resumo: { relatorio: p.dados ?? null } } });
        return resposta({ ok: true });
      }
      default:
        return resposta({ erro: "Ação desconhecida" }, 400);
    }
  } catch (e) {
    const msg = (e as Error).message.slice(0, 500);
    if (String(p?.acao).startsWith("citi")) await db.rpc("alcon_portal_gravar", { p: { ultimo_erro: msg } });
    return resposta({ erro: msg }, 500);
  }
});
