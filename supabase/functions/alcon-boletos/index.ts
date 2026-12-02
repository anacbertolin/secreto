// Balcão do robô da Alcon — migrações 0281/0283 (pedido da dona, 02/12/2026).
// O robô (pasta robo-alcon/, Playwright, serviço "robo-alcon" no Railway) entra em digital.myalcon.com (login Okta
// "MyAlcon ID") e conversa com o sistema SÓ por aqui, com a chave própria (cabeçalho x-robo-chave = interno.robo_chave).
//
// Ações (POST JSON { acao, ... }):
//   credenciais            → { usuario, senha } guardados na tela Contas a pagar → 🔑 Alcon (nunca vão para log)
//   codigo { desde }       → { codigo } de verificação que a Alcon/Okta mandou por e-mail (se o login pedir)
//   relatorio { dados }    → guarda o relatório da última visita (telas, campos, faturas vistas) para ajustes
//   registrar { boletos }  → [{ codigo, referencia, valor, vencimento, pdf_base64? }] → public.boletos (origem 'portal')
//   erro { mensagem }      → guarda o problema para aparecer na tela
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.45.4";

const ALCON_CNPJ = "32929819000124";
// deno-lint-ignore no-explicit-any
type Json = any;
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });

function b64(s: string): Uint8Array {
  const b = atob(s);
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

async function registrar(db: SupabaseClient, lista: Json[]) {
  let comCodigo = 0, semCodigo = 0;
  const erros: string[] = [];
  for (const b of (lista ?? []).slice(0, 200)) {
    const ref = String(b.referencia ?? "").trim() || null;
    let arquivo: string | null = null;
    if (b.pdf_base64) {
      const caminho = `alcon/${(ref ?? crypto.randomUUID()).replace(/[^\w.-]/g, "_")}.pdf`;
      const { error } = await db.storage.from("boletos").upload(caminho, b64(b.pdf_base64), { contentType: "application/pdf", upsert: true });
      if (!error) arquivo = caminho;
    }
    if (b.codigo) {
      const { data, error } = await db.rpc("boleto_registrar", { p: { codigo: b.codigo, origem: "portal", beneficiario: "Alcon",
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

Deno.serve(async (req) => {
  if (req.method !== "POST") return resposta({ erro: "Método não permitido" }, 405);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: ok } = await db.rpc("robo_chave_ok", { p_chave: req.headers.get("x-robo-chave") ?? "" });
  if (!ok) return resposta({ erro: "Sem acesso" }, 401);
  const p = await req.json().catch(() => ({}));
  try {
    switch (p?.acao) {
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
      case "registrar": {
        const r = await registrar(db, p.boletos ?? []);
        await db.rpc("alcon_portal_gravar", { p: { ultima_sinc: new Date().toISOString(), ultimo_erro: r.erros[0] ?? null,
          resumo: { boletos: { com_codigo: r.comCodigo, sem_codigo: r.semCodigo, em: new Date().toISOString() }, relatorio: p.relatorio ?? null } } });
        return resposta(r);
      }
      case "erro": {
        await db.rpc("alcon_portal_gravar", { p: { ultimo_erro: String(p.mensagem ?? "erro").slice(0, 500), resumo: { relatorio: p.dados ?? null } } });
        return resposta({ ok: true });
      }
      default:
        return resposta({ erro: "Ação desconhecida" }, 400);
    }
  } catch (e) {
    return resposta({ erro: (e as Error).message.slice(0, 500) }, 500);
  }
});
