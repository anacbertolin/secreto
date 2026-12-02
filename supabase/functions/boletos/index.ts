// Boletos a pagar com o código (linha digitável) dentro do sistema — migrações 0278/0279 (pedido da dona, 02/12/2026).
//
// Ações:
//   emails  (agendador, x-extrator-chave, a cada 10 min) → lê os e-mails novos da caixa Financeiro: procura o código do
//           boleto no texto do e-mail e nos PDFs anexados; guarda o PDF no Storage "boletos" e registra o boleto.
//   enviar  (faturamento/admin, multipart: arquivo PDF, beneficiario?) → lê o código do PDF enviado na tela.
//
// O banco confere os dígitos e tira valor e vencimento do próprio código (interno.boleto_decodificar). Aqui só se
// procuram "candidatos" (sequências de 44, 47 ou 48 números) e o CNPJ de quem recebe no texto.
// Publicada com verify_jwt = false: o agendador usa a chave do extrator e a tela confere o login aqui dentro.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.45.4";
import { extractText, getDocumentProxy } from "npm:unpdf@0.12.1";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";
const LIMITE_PDF = 5 * 1024 * 1024;

// deno-lint-ignore no-explicit-any
type Json = any;
interface Anexo { nome: string; tipo: string; tamanho: number; parte: string; caminho?: string }

function resposta(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

// ---------- procurar códigos no texto ----------
export function candidatos(texto: string): string[] {
  const t = texto.replace(/\u00a0/g, " ");
  const achados = new Set<string>();
  const padroes = [
    // linha digitável de boleto bancário: 00000.00000 00000.000000 00000.000000 0 00000000000000
    /\d{5}[.\s]?\d{5}\s*\d{5}[.\s]?\d{6}\s*\d{5}[.\s]?\d{6}\s*\d\s*\d{14}/g,
    // conta de consumo / tributo: 4 blocos de 11 + dígito
    /8\d{10}[-\s]?\d\s*\d{11}[-\s]?\d\s*\d{11}[-\s]?\d\s*\d{11}[-\s]?\d/g,
    // números colados (44 = código de barras, 47/48 = linha)
    /(?<!\d)(\d{44}|\d{47}|\d{48})(?!\d)/g,
  ];
  for (const p of padroes) for (const m of t.matchAll(p)) achados.add(m[0].replace(/\D/g, ""));
  // boleto bancário sempre tem moeda "9" (real) na 4ª posição — isso também descarta a chave de 44 números da NF-e
  return [...achados].filter((d) => (d[0] === "8" ? [44, 48].includes(d.length) : [44, 47].includes(d.length) && d[3] === "9"));
}

// CNPJ de quem recebe (o Itaú exige no arquivo de pagamento): o primeiro CNPJ válido que não seja o da clínica,
// de preferência o que aparece depois da palavra "Beneficiário".
const CLINICA = "05894660000187";
function cnpjValido(c: string): boolean {
  if (!/^\d{14}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
  const dv = (n: number) => { let s = 0, w = n - 7; for (let i = 0; i < n; i++) { s += Number(c[i]) * w--; if (w < 2) w = 9; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return dv(12) === Number(c[12]) && dv(13) === Number(c[13]);
}
export function cnpjBeneficiario(texto: string): string | null {
  const re = /(?<![\d.\/-])\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}(?![\d])/g;
  const lista = (t: string) => [...t.matchAll(re)].map((m) => m[0].replace(/\D/g, "")).filter((c) => c !== CLINICA && cnpjValido(c));
  const i = texto.search(/benefici[aá]rio|cedente/i);
  return (i >= 0 ? lista(texto.slice(i, i + 600))[0] : undefined) ?? lista(texto)[0] ?? null;
}

// "Demonstrativo de títulos" da Alcon (0282): tabela Seu Número | Vencimento | Beneficiário | Banco | Valor, sem código.
// Cada título entra em Contas a pagar como "aguardando o código" e o robô do site da Alcon completa depois.
export function titulosDemonstrativo(html: string): { referencia: string; vencimento: string; valor: number; beneficiario: string }[] {
  const out: { referencia: string; vencimento: string; valor: number; beneficiario: string }[] = [];
  const limpar = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  for (const tr of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const c = [...tr[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => limpar(m[1]));
    if (c.length < 5) continue;
    const venc = c[1].match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    const valor = c[4].match(/^R\$\s*([\d.]+,\d{2})$/);
    if (!venc || !valor || !c[0]) continue;
    out.push({ referencia: c[0], vencimento: `${venc[3]}-${venc[2]}-${venc[1]}`, valor: Number(valor[1].replace(/\./g, "").replace(",", ".")), beneficiario: c[2] });
  }
  return out;
}

// Recibo de aluguel em planilha (Doher e Feital, 0286): "TOTAL A PAGAR", "Competência AAAA" + mês, "Vencimento", "BANCO".
// O ano da célula de vencimento às vezes vem velho (ex.: 15/12/25 para a competência novembro/2026): usa dia e mês da
// célula e o ano vem da competência (vencimento sempre depois do mês de competência).
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
// deno-lint-ignore no-explicit-any
export function reciboAluguel(XLSX: any, wb: any) {
  const ws = wb.Sheets[wb.SheetNames[0]];
  const L: (string | number | null)[][] = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
  const txt = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
  const achar = (re: RegExp): [number, number] | null => {
    for (let r = 0; r < L.length; r++) for (let c = 0; c < (L[r]?.length ?? 0); c++) if (re.test(txt(L[r][c]))) return [r, c];
    return null;
  };
  const cel = (r: number, c: number) => L[r]?.[c] ?? null;
  if (!achar(/recibo de aluguel/i)) return null;
  const num = (v: unknown) => typeof v === "number" ? v : Number(txt(v).replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")) || null;
  const pT = achar(/total a pagar/i);
  const valor = pT ? num(cel(pT[0] + 1, pT[1])) : null;
  const pC = achar(/compet[eê]ncia/i);
  const ano = Number(txt(pC && cel(pC[0], pC[1])).match(/(20\d{2})/)?.[1] ?? new Date().getFullYear());
  const mes = pC ? MESES.indexOf(txt(cel(pC[0] + 1, pC[1])).toLowerCase()) + 1 : 0;
  const pV = achar(/^vencimento$/i);
  let venc: string | null = null;
  const v = pV ? cel(pV[0] + 1, pV[1]) : null;
  let dia = 0, mesV = 0;
  if (typeof v === "number") { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86_400_000); dia = d.getUTCDate(); mesV = d.getUTCMonth() + 1; } // data do Excel
  else { const m = txt(v).match(/(\d{1,2})\/(\d{1,2})/); if (m) { dia = Number(m[1]); mesV = Number(m[2]); } }
  if (dia && mesV) {
    const anoV = mes && mesV < mes ? ano + 1 : ano;
    venc = `${anoV}-${String(mesV).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
  }
  const pL = achar(/^locador$/i);
  const locador = pL ? txt(cel(pL[0] + 1, pL[1])) : "";
  const doc = pL ? txt(L[pL[0] + 1]?.find((x) => /\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/.test(txt(x)))) : "";
  const pB = achar(/^banco$/i);
  const banco = pB ? (L[pB[0]] ?? []).slice(pB[1]).map(txt).filter(Boolean).join(" ") : "";
  const pE = achar(/endere|rua|av\.?\s/i);
  return {
    valor, vencimento: venc, beneficiario: locador ? `${locador} (aluguel)` : "Aluguel", beneficiario_doc: doc,
    descricao: `Aluguel de ${mes ? MESES[mes - 1] : "?"}/${ano}${pE ? ` — ${txt(cel(pE[0], pE[1]))}` : ""}. Pagar na conta da locadora: ${banco || "ver planilha"}${doc ? ` (CNPJ ${doc})` : ""}, depósito identificado.`,
    forma: "pix",
  };
}

// Faturas com senha (ex.: Unimed) costumam usar o começo do CNPJ da clínica (05.894.660/0001-87).
const SENHAS = ["05894", "058946", "0589466", "05894660", "05894660000187", "0589466000018"];
async function textoDoPdf(bytes: Uint8Array): Promise<string> {
  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(bytes));
  } catch (e) {
    if (!/password/i.test(String(e))) throw e;
    for (const password of SENHAS) {
      try { pdf = await getDocumentProxy(new Uint8Array(bytes), { password }); break; } catch { /* tenta a próxima */ }
    }
    if (!pdf) throw e;
  }
  const { text } = await extractText(pdf, { mergePages: true });
  return Array.isArray(text) ? text.join("\n") : String(text ?? "");
}

const semHtml = (h: string) => h.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ");
const nomeDe = (de: string | null) => (de ?? "").replace(/<[^>]*>/g, "").replace(/"/g, "").trim() || null;

// ---------- Google (mesma conta do e-mail da clínica; o segredo fica no banco) ----------
let tokenCache: { token: string; ate: number } | null = null;
async function tokenGoogle(db: SupabaseClient): Promise<string> {
  if (tokenCache && tokenCache.ate > Date.now() + 60_000) return tokenCache.token;
  const { data: g, error } = await db.rpc("email_google_ler");
  if (error) throw new Error(error.message);
  if (!g?.refresh_token || !g?.client_id || !g?.client_secret) throw new Error("A conta do Google ainda não foi conectada.");
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: g.client_id, client_secret: g.client_secret, refresh_token: g.refresh_token, grant_type: "refresh_token" }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Google: ${j.error_description ?? j.error ?? r.status}`);
  tokenCache = { token: j.access_token, ate: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return j.access_token;
}
async function gmail(token: string, caminho: string): Promise<Json> {
  const r = await fetch(`${GMAIL}${caminho}`, { headers: { Authorization: `Bearer ${token}` } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message ?? `Gmail respondeu ${r.status}`);
  return j;
}
function b64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}
async function baixarAnexo(db: SupabaseClient, gmailId: string, a: Anexo): Promise<Uint8Array | null> {
  if (a.caminho) {
    const { data } = await db.storage.from("email-anexos").download(a.caminho);
    if (data) return new Uint8Array(await data.arrayBuffer());
  }
  const token = await tokenGoogle(db);
  const m = await gmail(token, `/messages/${gmailId}?format=full`);
  let achada: Json = null;
  const andar = (p: Json) => { if (!p || achada) return; if (p.partId === a.parte) achada = p; for (const f of p.parts ?? []) andar(f); };
  andar(m.payload);
  if (!achada) return null;
  if (achada.body?.data) return b64url(achada.body.data);
  const j = await gmail(token, `/messages/${gmailId}/attachments/${achada.body.attachmentId}`);
  return b64url(j.data);
}

async function registrar(db: SupabaseClient, codigos: string[], extra: Record<string, unknown>): Promise<string[]> {
  const ids: string[] = [];
  for (const codigo of codigos) {
    const { data, error } = await db.rpc("boleto_registrar", { p: { codigo, ...extra } });
    if (error) throw new Error(error.message);
    if (data) ids.push(data as string);
  }
  return ids;
}

// ---------- e-mails da caixa Financeiro ----------
async function lerEmails(db: SupabaseClient) {
  const { data: msgs, error } = await db.rpc("boletos_emails_pendentes", { p_limite: 8 });
  if (error) throw new Error(error.message);
  let achados = 0;
  for (const m of (msgs ?? []) as Json[]) {
    let n = 0; let erro: string | null = null;
    const textos: { nome: string; texto: string }[] = []; // texto dos anexos, para o Claude ler se não houver boleto (0292)
    try {
      const beneficiario = nomeDe(m.de);
      // 0) Alcon: "Demonstrativo de títulos" (lista dos títulos em aberto, sem código)
      if (/demonstrativo de t[ií]tulos/i.test(m.assunto ?? "") && m.html) {
        const doc = cnpjBeneficiario(semHtml(m.html)) ?? "32929819000124";
        for (const t of titulosDemonstrativo(m.html)) {
          const { data, error } = await db.rpc("titulo_registrar", { p: { ...t, beneficiario: "Alcon", beneficiario_doc: doc, mensagem_id: m.id,
            descricao: `Alcon — título ${t.referencia} (boleto no site da Alcon)` } });
          if (error) throw new Error(error.message);
          if (data) n++;
        }
      }
      // 1) no próprio texto do e-mail
      const corpo = `${m.texto ?? ""}\n${m.html ? semHtml(m.html) : ""}`;
      n += (await registrar(db, candidatos(corpo), { origem: "email", mensagem_id: m.id, beneficiario, beneficiario_doc: cnpjBeneficiario(corpo) })).length;
      // 2) nos PDFs anexados
      const anexos = ((m.anexos ?? []) as Anexo[]).filter((a) => /pdf/i.test(a.tipo) || /\.pdf$/i.test(a.nome)).slice(0, 4);
      for (const a of anexos) {
        if (a.tamanho > LIMITE_PDF) continue;
        const bytes = await baixarAnexo(db, m.gmail_id, a);
        if (!bytes) continue;
        let texto = "";
        try { texto = await textoDoPdf(bytes); } catch { continue; } // PDF com senha ou só imagem
        textos.push({ nome: a.nome, texto: texto.replace(/\s+/g, " ").slice(0, 3000) });
        const cods = candidatos(texto);
        if (!cods.length) continue;
        const caminho = `email/${m.id}/${a.parte || "1"}.pdf`;
        await db.storage.from("boletos").upload(caminho, bytes, { contentType: "application/pdf", upsert: true });
        n += (await registrar(db, cods, { origem: "email", mensagem_id: m.id, beneficiario, arquivo: caminho, beneficiario_doc: cnpjBeneficiario(texto) })).length;
      }
      // 3) planilhas anexadas (recibo de aluguel)
      for (const a of ((m.anexos ?? []) as Anexo[]).filter((a) => /\.xlsx?$/i.test(a.nome)).slice(0, 3)) {
        if (a.tamanho > LIMITE_PDF) continue;
        const bytes = await baixarAnexo(db, m.gmail_id, a);
        if (!bytes) continue;
        const XLSX = await import("npm:xlsx@0.18.5");
        const wb = XLSX.read(bytes, { type: "array" });
        textos.push({ nome: a.nome, texto: XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]]).replace(/,{2,}/g, ",").replace(/\n,*\n/g, "\n").slice(0, 3000) });
        const r = reciboAluguel(XLSX, wb);
        if (!r?.valor || !r.vencimento) continue;
        const { data, error } = await db.rpc("conta_email_registrar", { p: { ...r, mensagem_id: m.id } });
        if (error) throw new Error(error.message);
        if (data) n++;
      }
    } catch (e) {
      erro = (e as Error).message.slice(0, 500);
    }
    await db.rpc("boletos_email_lido", { p_mensagem: m.id, p_achados: n, p_erro: erro, p_textos: n ? null : textos });
    achados += n;
  }
  return { emails: (msgs ?? []).length, boletos: achados };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return resposta({ erro: "Método não permitido" }, 405);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  // ---- agendador ----
  const chave = req.headers.get("x-extrator-chave");
  if (chave) {
    const { data: ok } = await db.rpc("whatsapp_extrator_chave_ok", { p_chave: chave });
    if (!ok) return resposta({ erro: "Chave inválida" }, 401);
    const pedido = await req.json().catch(() => ({}));
    // planilhas anexas (ex.: recibo de aluguel em .xls): devolve o texto (CSV) de cada aba
    if (pedido?.acao === "planilha" && pedido.mensagem_id) {
      const XLSX = await import("npm:xlsx@0.18.5");
      const { data: m } = await db.from("email_mensagens").select("id, gmail_id, anexos").eq("id", pedido.mensagem_id).single();
      const out: Json[] = [];
      for (const a of ((m?.anexos ?? []) as Anexo[]).filter((a) => /\.(xlsx?|ods|csv)$/i.test(a.nome))) {
        const bytes = await baixarAnexo(db, m!.gmail_id, a);
        if (!bytes) { out.push({ nome: a.nome, erro: "sem arquivo" }); continue; }
        const wb = XLSX.read(bytes, { type: "array" });
        out.push({ nome: a.nome, aluguel: reciboAluguel(XLSX, wb), abas: wb.SheetNames.map((n: string) => ({ aba: n, csv: XLSX.utils.sheet_to_csv(wb.Sheets[n]).slice(0, 6000) })) });
      }
      return resposta(out);
    }
    // uma vez: guarda o texto dos anexos dos e-mails já lidos sem boleto (para o Claude revisar, 0292)
    if (pedido?.acao === "textos") {
      const { data: lidos } = await db.rpc("contas_email_preparar", { p_limite: 20 });
      let feitos = 0;
      for (const e of (lidos?.emails ?? []) as Json[]) {
        if (e.anexos_texto) continue;
        const { data: m } = await db.from("email_mensagens").select("id, gmail_id, anexos").eq("id", e.mensagem_id).single();
        const textos: { nome: string; texto: string }[] = [];
        for (const a of ((m?.anexos ?? []) as Anexo[]).filter((a) => /\.(pdf|xlsx?)$/i.test(a.nome) || /pdf/i.test(a.tipo)).slice(0, 4)) {
          if (a.tamanho > LIMITE_PDF) continue;
          const bytes = await baixarAnexo(db, m!.gmail_id, a).catch(() => null);
          if (!bytes) continue;
          if (/\.xlsx?$/i.test(a.nome)) {
            const XLSX = await import("npm:xlsx@0.18.5");
            const wb = XLSX.read(bytes, { type: "array" });
            textos.push({ nome: a.nome, texto: XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]]).replace(/,{2,}/g, ",").replace(/\n,*\n/g, "\n").slice(0, 3000) });
          } else {
            const t = await textoDoPdf(bytes).catch(() => "");
            if (t) textos.push({ nome: a.nome, texto: t.replace(/\s+/g, " ").slice(0, 3000) });
          }
        }
        await db.rpc("boletos_email_lido", { p_mensagem: e.mensagem_id, p_achados: 0, p_erro: null, p_textos: textos });
        feitos++;
      }
      return resposta({ feitos });
    }
    // diagnóstico: o que o leitor enxerga no PDF de um e-mail (só trechos com muitos números)
    if (pedido?.acao === "teste" && pedido.mensagem_id) {
      const { data: m } = await db.from("email_mensagens").select("id, gmail_id, anexos").eq("id", pedido.mensagem_id).single();
      const out: Json[] = [];
      for (const a of ((m?.anexos ?? []) as Anexo[]).filter((a) => /pdf/i.test(a.tipo) || /\.pdf$/i.test(a.nome))) {
        const bytes = await baixarAnexo(db, m!.gmail_id, a);
        const t = bytes ? await textoDoPdf(bytes).catch((e) => `ERRO ${e}`) : "sem arquivo";
        out.push({ nome: a.nome, candidatos: candidatos(t), cnpj: cnpjBeneficiario(t), trechos: (t.match(/\d[\d.\s-]{30,}\d/g) ?? []).slice(0, 8), tamanho: t.length, inicio: t.slice(0, 300) });
      }
      return resposta(out);
    }
    try { return resposta(await lerEmails(db)); } catch (e) { return resposta({ erro: (e as Error).message }, 500); }
  }

  // ---- pessoa do faturamento/administração ----
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const comoEu = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const { data: pode } = await comoEu.rpc("boletos_pode");
  if (!pode) return resposta({ erro: "Só o faturamento e a administração cadastram boletos." }, 403);
  const { data: u } = await db.auth.getUser(jwt);
  const { data: prof } = await db.from("profissionais").select("id").eq("email", (u?.user?.email ?? "").toLowerCase()).maybeSingle();

  const form = await req.formData().catch(() => null);
  const arq = form?.get("arquivo");
  if (!(arq instanceof File)) return resposta({ erro: "Escolha o PDF do boleto." }, 400);
  if (arq.size > LIMITE_PDF) return resposta({ erro: "O arquivo passa de 5 MB." }, 400);
  const bytes = new Uint8Array(await arq.arrayBuffer());
  let texto = "";
  try { texto = await textoDoPdf(bytes); } catch {
    return resposta({ erro: "Não consegui abrir este PDF (pode estar com senha ou ser só uma foto). Cole a linha digitável." }, 400);
  }
  const cods = candidatos(texto);
  if (!cods.length) return resposta({ erro: "Não achei o código do boleto neste PDF. Cole a linha digitável (os números em cima do código de barras)." }, 400);
  const caminho = `manual/${crypto.randomUUID()}.pdf`;
  const { error: eUp } = await db.storage.from("boletos").upload(caminho, bytes, { contentType: "application/pdf" });
  if (eUp) return resposta({ erro: eUp.message }, 500);
  const ids = await registrar(db, cods, {
    origem: "manual", arquivo: caminho, criado_por: prof?.id ?? null, beneficiario_doc: String(form?.get("beneficiario_doc") ?? "") || cnpjBeneficiario(texto),
    beneficiario: String(form?.get("beneficiario") ?? "").trim() || null,
    vencimento: String(form?.get("vencimento") ?? "") || null,
  });
  if (!ids.length) return resposta({ erro: "O código encontrado no PDF não confere (dígito errado). Cole a linha digitável." }, 400);
  return resposta({ ok: true, ids });
});
