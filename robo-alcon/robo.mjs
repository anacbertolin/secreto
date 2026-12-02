// Robô da Alcon (pedido da dona, 02/12/2026 — migrações 0282/0283, função Edge "alcon-boletos").
// Entra em digital.myalcon.com (site de compras "Adi Store", login Okta "MyAlcon ID"), abre as faturas em aberto e manda
// os boletos (código + nº do título + valor + vencimento) para o sistema. Roda no Railway (serviço "robo-alcon", agendado).
// Fala com o sistema SÓ pela função alcon-boletos, com a chave ROBO_CHAVE. A senha nunca é impressa.
//
// MODO=explorar (padrão enquanto a leitura não estiver pronta): entra, passeia pelas telas de faturas e manda um relatório.
// MODO=sincronizar: lê as faturas e registra os boletos.
import { chromium } from "playwright";

const FUNCAO = process.env.FUNCAO_URL ?? "https://ogflxjolbwrzayjtxvhj.supabase.co/functions/v1/alcon-boletos";
const CHAVE = process.env.ROBO_CHAVE;
const MODO = process.env.MODO ?? "explorar";
const INICIO = "https://digital.myalcon.com/alconBR/pt_BR/BRL/login";
if (!CHAVE) { console.error("Falta ROBO_CHAVE"); process.exit(1); }

async function sistema(acao, dados = {}) {
  const r = await fetch(FUNCAO, { method: "POST", headers: { "Content-Type": "application/json", "x-robo-chave": CHAVE }, body: JSON.stringify({ acao, ...dados }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`sistema/${acao}: ${j.erro ?? r.status}`);
  return j;
}
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const relatorio = { passos: [], telas: [], apis: [] };
const passo = (t) => { relatorio.passos.push(`${new Date().toISOString().slice(11, 19)} ${t}`); console.log(t); };

async function tela(p, nome) {
  const texto = (await p.innerText("body").catch(() => "")).replace(/\s+/g, " ").slice(0, 2500);
  const campos = await p.$$eval("input,button,select", (els) => els.slice(0, 60).map((e) =>
    `${e.tagName}:${e.type || ""}:${e.name || e.id || ""}:${(e.placeholder || e.innerText || e.value || "").slice(0, 40)}`.replace(/\s+/g, " "))).catch(() => []);
  const links = await p.$$eval("a", (els) => els.map((a) => `${(a.innerText || "").trim().slice(0, 40)} → ${a.getAttribute("href") || ""}`)
    .filter((l) => !l.startsWith(" →")).slice(0, 120)).catch(() => []);
  relatorio.telas.push({ nome, url: p.url().split("?")[0], texto, campos, links });
}

async function entrar(p) {
  const { usuario, senha } = await sistema("credenciais");
  passo("abrindo o site");
  await p.goto(INICIO, { waitUntil: "domcontentloaded", timeout: 90000 });
  await p.getByText(/log in as customer|entrar como cliente/i).first().click({ timeout: 60000 });
  await p.waitForSelector('input[name="identifier"]', { timeout: 90000 });
  passo("tela do usuário");
  await p.fill('input[name="identifier"]', usuario);
  await p.click('input[type="submit"], button[type="submit"]');
  // senha (pode aparecer direto, ou depois de escolher "senha" como forma de entrar)
  const senhaSel = 'input[type="password"], input[name="credentials.passcode"]';
  for (let i = 0; i < 30 && !(await p.$(senhaSel)); i++) {
    const escolher = p.getByRole("link", { name: /senha|password/i }).or(p.getByRole("button", { name: /senha|password/i }));
    if (await escolher.count()) await escolher.first().click().catch(() => {});
    await pausa(1000);
  }
  if (!(await p.$(senhaSel))) { await tela(p, "sem campo de senha"); throw new Error("O site não mostrou o campo de senha"); }
  passo("tela da senha");
  await p.fill(senhaSel, senha);
  const desde = new Date(Date.now() - 60_000).toISOString();
  await p.click('input[type="submit"], button[type="submit"]');
  // aguarda voltar para o site de compras — ou uma tela de verificação (código por e-mail)
  for (let i = 0; i < 60; i++) {
    await pausa(2000);
    if (/digital\.myalcon\.com/.test(p.url()) && !/login/.test(p.url())) { passo("entrou no site"); return; }
    const corpo = (await p.innerText("body").catch(() => "")).toLowerCase();
    if (/senha.*(incorret|inv[aá]lid)|password.*(incorrect|invalid)|n[aã]o foi poss[ií]vel/.test(corpo)) {
      await tela(p, "senha recusada"); throw new Error("O site da Alcon recusou o e-mail/senha. Confira em Contas a pagar → 🔑 Alcon.");
    }
    if (/verifica|c[oó]digo|code/.test(corpo) && (await p.$('input[name="credentials.passcode"], input[autocomplete="one-time-code"]')) && !(await p.$('input[type="password"]'))) {
      passo("pediu código de verificação");
      await tela(p, "verificação");
      const enviar = p.getByRole("button", { name: /enviar|send|receber|e-?mail/i });
      if (await enviar.count()) await enviar.first().click().catch(() => {});
      let codigo = null;
      for (let k = 0; k < 24 && !codigo; k++) { await pausa(10000); codigo = (await sistema("codigo", { desde })).codigo; }
      if (!codigo) { await tela(p, "código não chegou"); throw new Error("A Alcon pediu um código por e-mail e ele não chegou ao sistema em 4 minutos."); }
      passo("código recebido");
      const campo = p.locator('input[name="credentials.passcode"], input[autocomplete="one-time-code"]').first();
      if (!(await campo.isVisible())) {
        // o Okta esconde o campo até clicar em "inserir um código de verificação"
        const revelar = p.getByRole("link", { name: /c[oó]digo|code/i }).or(p.getByRole("button", { name: /inserir|insira|digit|enter.*code|c[oó]digo/i }));
        if (await revelar.count()) await revelar.first().click().catch(() => {});
        await campo.waitFor({ state: "visible", timeout: 20000 }).catch(() => {});
      }
      if (!(await campo.isVisible())) { await tela(p, "campo do código escondido"); throw new Error("Não achei onde digitar o código de verificação."); }
      await campo.fill(codigo);
      await p.click('input[type="submit"], button[type="submit"]');
    } else {
      // escolher "e-mail" como forma de verificação, se aparecer a lista
      const email = p.getByRole("button", { name: /e-?mail/i }).or(p.getByRole("link", { name: /e-?mail/i }));
      if (/verifi/.test(corpo) && (await email.count())) { await email.first().click().catch(() => {}); passo("escolheu verificação por e-mail"); }
    }
  }
  await tela(p, "não entrou"); throw new Error("Não consegui entrar no site da Alcon (tempo esgotado).");
}

async function explorar(p) {
  await p.waitForTimeout(6000);
  // 1) lista de faturas do site de compras: abre o menu "Ação" da primeira linha para ver as opções (PDF, boleto…)
  await p.goto("https://digital.myalcon.com/alconBR/pt_BR/BRL/invoices", { waitUntil: "networkidle", timeout: 90000 }).catch(() => {});
  await p.waitForTimeout(6000);
  await tela(p, "faturas");
  const acoes = await p.$$eval("table tr", (trs) => trs.slice(0, 3).map((tr) => tr.innerHTML.replace(/\s+/g, " ").slice(-1500))).catch(() => []);
  relatorio.telas.push({ nome: "html das linhas", acoes });
  // ícone de baixar da 1ª e da 3ª fatura (a 3ª tem vencimento): guarda o arquivo para ver o que vem (nota? boleto?)
  for (const linha of process.env.BAIXAR ? [1, 3] : []) {
    const icone = p.locator("table tr").nth(linha).locator(".download-icon, cx-icon").last();
    if (!(await icone.count())) continue;
    const espera = p.waitForEvent("download", { timeout: 45000 }).catch(() => null);
    await icone.click().catch(() => {});
    const d = await espera;
    if (d) {
      const destino = `${process.env.PASTA_DOWNLOADS ?? "/tmp"}/${d.suggestedFilename()}`;
      await d.saveAs(destino).catch(() => {});
      passo(`baixou: ${d.suggestedFilename()}`);
    } else {
      await p.waitForTimeout(3000);
      await tela(p, `depois de clicar em baixar (linha ${linha})`);
    }
  }
  // 2) portal "Invoices & Payments" (SAP) — onde ficam os boletos
  const portal = "https://alcon-ccp.ccp-sap.cfapps.us10.hana.ondemand.com/cp.portal/site?sap-ui-theme=Alcon_Global_View%40%2Fcomsapuitheming.runtime%2Fthemeroot%2Fv1";
  const link = p.getByText(/go to invoices & payments portal|portal de faturas/i).first();
  let nova;
  if (await link.count()) {
    const abriu = p.context().waitForEvent("page", { timeout: 30000 }).catch(() => null);
    await link.click().catch(() => {});
    nova = await abriu;
    passo(nova ? "portal aberto pelo link" : "link do portal não abriu aba nova");
  }
  nova = nova ?? await p.context().newPage();
  nova.on("response", guardarApi);
  const hosts = new Set();
  nova.on("request", (r) => { try { hosts.add(new URL(r.url()).host); } catch { /* */ } });
  const falhas = new Set();
  nova.on("requestfailed", (r) => { try { falhas.add(new URL(r.url()).host); } catch { /* */ } });
  if (nova.url() === "about:blank") await nova.goto(portal, { waitUntil: "networkidle", timeout: 120000 }).catch((e) => passo(`portal: ${String(e.message).split("\n")[0]}`));
  else await nova.waitForLoadState("networkidle", { timeout: 120000 }).catch(() => {});
  await nova.waitForTimeout(20000);
  await tela(nova, "portal de faturas e pagamentos");
  relatorio.telas.push({ nome: "hosts do portal", hosts: [...hosts], falhas: [...falhas] });
}

const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const navegador = await chromium.launch({ proxy: proxy ? { server: proxy } : undefined, args: ["--disable-blink-features=AutomationControlled"] });
const ctx = await navegador.newContext({ locale: "pt-BR", timezoneId: "America/Sao_Paulo",
  userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36" });
const p = await ctx.newPage();
// guarda as respostas da API do site que falam de faturas (é mais fácil ler JSON do que a tela)
async function guardarApi(r) {
  const u = r.url();
  if (!/myalcon\.com|hana\.ondemand\.com/.test(u)) return;
  if (!/invoice|fatura|billing|account.?summary|document|boleto|payment|open|item|odata|sap\/opu/i.test(u)) return;
  const tipo = r.headers()["content-type"] ?? "";
  const corpo = /json|xml/.test(tipo) ? (await r.text().catch(() => "")).slice(0, 3000) : `(${tipo})`;
  relatorio.apis.push({ url: u.split("?")[0], q: (u.split("?")[1] ?? "").slice(0, 300), status: r.status(), corpo });
}
p.on("response", guardarApi);
try {
  await entrar(p);
  if (MODO === "explorar") await explorar(p);
  await sistema("relatorio", { dados: relatorio });
  passo("relatório enviado");
} catch (e) {
  const msg = String(e.message).replace(/\u001b\[\d+m/g, "").split("\n")[0].slice(0, 300);
  passo(`ERRO: ${msg}`);
  await sistema("erro", { mensagem: msg, dados: relatorio }).catch(() => {});
  process.exitCode = 1;
} finally {
  await navegador.close();
}
