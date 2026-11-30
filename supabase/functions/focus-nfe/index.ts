// Notas de fornecedor chegando sozinhas pelo Focus NFe (migração 0197, decisão do Dr. Gelson, 28/11/2026).
// De hora em hora (cron com x-extrator-chave) ou quando alguém do faturamento/admin clica "Buscar agora":
//   1. pergunta ao Focus a lista de NF-e emitidas para o CNPJ da clínica desde a última busca (campo "versao");
//   2. para cada nota nova: dá "ciência da operação" se ainda não houver manifestação (a Receita só libera o XML
//      completo depois disso) e baixa o XML;
//   3. entrega ao banco (nota_recebida_guardar), que dá entrada sozinha no estoque se todos os produtos já forem
//      conhecidos, ou deixa a nota "esperando conferência".
// O token do Focus fica em interno.focus_config (a admin cola na tela). Publicada com verify_jwt = false
// (o agendador não tem login); a pessoa é conferida aqui dentro.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const BASE = "https://api.focusnfe.com.br";
const CNPJ_CLINICA = "05894660000187";

// deno-lint-ignore no-explicit-any
type Json = any;

function resposta(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

async function focus(token: string, caminho: string, init: RequestInit = {}) {
  return await fetch(BASE + caminho, {
    ...init,
    headers: { Authorization: "Basic " + btoa(token + ":"), "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
}

async function baixarXml(token: string, chave: string): Promise<string | null> {
  const r = await focus(token, `/v2/nfes_recebidas/${chave}.xml`);
  if (!r.ok) return null;
  const t = (await r.text()).trim();
  return t.startsWith("<") && /<infNFe/.test(t) ? t : null;
}

async function sincronizar(db: SupabaseClient) {
  const { data: cfg, error } = await db.rpc("focus_config_ler");
  if (error) throw new Error(error.message);
  const token: string | null = cfg?.token ?? null;
  if (!token) throw new Error("O token do Focus NFe ainda não foi cadastrado.");
  let versao = Number(cfg.ultima_versao ?? 0);
  const contagem: Record<string, number> = {};
  const conta = (s: string) => { contagem[s] = (contagem[s] ?? 0) + 1; };

  for (let pagina = 0; pagina < 30; pagina++) {
    const r = await focus(token, `/v2/nfes_recebidas?cnpj=${CNPJ_CLINICA}&versao=${versao}`);
    if (r.status === 401 || r.status === 403) throw new Error("O Focus NFe recusou o token (confira o token de produção e se a empresa está habilitada para notas recebidas).");
    if (!r.ok) throw new Error(`Focus NFe respondeu ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const lista: Json[] = await r.json().catch(() => []);
    if (!Array.isArray(lista) || lista.length === 0) break;
    let maior = versao;
    for (const n of lista) {
      const chave = String(n.chave_nfe ?? n.chave ?? "").replace(/\D/g, "");
      if (Number(n.versao) > maior) maior = Number(n.versao);
      if (chave.length !== 44) continue;
      const cancelada = String(n.situacao ?? "").toLowerCase().startsWith("cancel");
      let xml: string | null = null;
      if (!cancelada) {
        if (!n.manifestacao_destinatario) {
          await focus(token, `/v2/nfes_recebidas/${chave}/manifesto`, { method: "POST", body: JSON.stringify({ tipo: "ciencia" }) })
            .catch(() => null);
        }
        xml = await baixarXml(token, chave).catch(() => null);
      }
      const { data: sit, error: e2 } = await db.rpc("nota_recebida_guardar", {
        p_chave: chave,
        p_resumo: { emitente_cnpj: n.documento_emitente ?? null, emitente_nome: n.nome_emitente ?? null,
                    valor_total: n.valor_total ?? null, emitida_em: n.data_emissao ?? null },
        p_xml: xml, p_cancelada: cancelada,
      });
      if (e2) throw new Error(e2.message);
      conta(String(sit));
    }
    const cab = Number(r.headers.get("X-Max-Version") ?? r.headers.get("x-max-version") ?? 0);
    const proxima = Math.max(maior, cab);
    if (proxima <= versao) break;
    versao = proxima;
    await db.rpc("focus_config_gravar", { p: { ultima_versao: versao } });
  }

  // notas que ainda estavam sem XML (a Receita demora um pouco depois da ciência)
  const { data: pend } = await db.from("notas_recebidas").select("chave").eq("situacao", "aguardando_xml").limit(50);
  for (const p of pend ?? []) {
    const xml = await baixarXml(token, p.chave).catch(() => null);
    if (!xml) continue;
    const { data: sit } = await db.rpc("nota_recebida_guardar", { p_chave: p.chave, p_resumo: {}, p_xml: xml, p_cancelada: false });
    conta(String(sit));
  }
  // chegaram já com mais de 10 dias: a Receita não aceita mais a ciência (rejeição 596) → "antiga" (0241)
  const { data: antigas } = await db.from("notas_recebidas").select("chave, emitida_em, recebida_em").eq("situacao", "aguardando_xml");
  const velhas = (antigas ?? []).filter((n) => n.emitida_em && new Date(n.recebida_em).getTime() - new Date(n.emitida_em).getTime() > 10 * 86400_000).map((n) => n.chave);
  if (velhas.length) {
    await db.from("notas_recebidas").update({ situacao: "antiga",
      motivo: "Nota antiga: a Receita só libera o arquivo até 10 dias depois da emissão. Se precisar dela no estoque, importe o XML enviado pelo fornecedor." })
      .in("chave", velhas);
    contagem.antiga = velhas.length;
  }
  await db.rpc("focus_config_gravar", { p: { ultima_sinc: new Date().toISOString(), ultimo_erro: null } });
  return { ok: true, versao, ...contagem };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return resposta({ erro: "Método não permitido" }, 405);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  const chave = req.headers.get("x-extrator-chave");
  if (chave) {
    const { data: ok } = await db.rpc("whatsapp_extrator_chave_ok", { p_chave: chave });
    if (!ok) return resposta({ erro: "Chave inválida" }, 401);
  } else {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u, error: eu } = await db.auth.getUser(jwt);
    if (eu || !u?.user?.email) return resposta({ erro: "Sessão inválida. Entre novamente." }, 401);
    const { data: p } = await db.from("profissionais").select("funcao, ativo").eq("email", u.user.email.toLowerCase()).maybeSingle();
    if (!p?.ativo || !["faturamento", "admin"].includes(p.funcao)) return resposta({ erro: "Só o faturamento e a administração buscam as notas." }, 403);
  }

  let corpo: Json = {};
  try { corpo = await req.json(); } catch { /* sem corpo */ }
  if (corpo?.acao === "testar_nota") {
    // Diagnóstico de uma nota parada "esperando o arquivo": mostra o que o Focus responde (sem o token)
    const { data: cfg } = await db.rpc("focus_config_ler");
    const token: string | null = cfg?.token ?? null;
    if (!token) return resposta({ token: false });
    let ch = String(corpo.chave ?? "");
    if (!ch) { const { data: p1 } = await db.from("notas_recebidas").select("chave").eq("situacao", "aguardando_xml").order("emitida_em", { ascending: false }).limit(1); ch = p1?.[0]?.chave ?? ""; }
    const out: Json = { chave_final: ch.slice(-6) };
    const r1 = await focus(token, `/v2/nfes_recebidas/${ch}.json`); out.consulta = { status: r1.status, corpo: (await r1.text()).slice(0, 600) };
    if (corpo.manifestar) { const r2 = await focus(token, `/v2/nfes_recebidas/${ch}/manifesto`, { method: "POST", body: JSON.stringify({ tipo: "ciencia" }) });
      out.manifesto = { status: r2.status, corpo: (await r2.text()).slice(0, 600) }; }
    const r3 = await focus(token, `/v2/nfes_recebidas/${ch}.xml`); out.xml = { status: r3.status, inicio: (await r3.text()).slice(0, 200) };
    return resposta(out);
  }
  if (corpo?.acao === "diagnostico") {
    // Só para conferir a ligação: devolve códigos e contagens, NUNCA o token
    const { data: cfg } = await db.rpc("focus_config_ler");
    const token: string | null = cfg?.token ?? null;
    if (!token) return resposta({ token: false });
    const out: Json = { token: true, tamanho_token: token.length, ultima_versao: cfg.ultima_versao };
    for (const [nome, base] of [["producao", BASE], ["homologacao", "https://homologacao.focusnfe.com.br"]]) {
      try {
        const r = await fetch(`${base}/v2/nfes_recebidas?cnpj=${CNPJ_CLINICA}&versao=0`, { headers: { Authorization: "Basic " + btoa(token + ":") } });
        const t = await r.text();
        let qtd: number | null = null; let campos: string[] = []; let amostra: Json = null;
        try { const j = JSON.parse(t); if (Array.isArray(j)) { qtd = j.length; campos = j[0] ? Object.keys(j[0]) : [];
          amostra = j[0] ? { situacao: j[0].situacao, versao: j[0].versao, manifestacao: j[0].manifestacao_destinatario, nfe_completa: j[0].nfe_completa, data_emissao: j[0].data_emissao } : null; } } catch { /* não é json */ }
        out[nome] = { status: r.status, total: r.headers.get("X-Total-Count"), max_versao: r.headers.get("X-Max-Version"),
                      qtd, campos, amostra, corpo: qtd === null ? t.slice(0, 300) : undefined };
      } catch (e) { out[nome] = { falha: (e as Error).message }; }
    }
    return resposta(out);
  }

  try {
    return resposta(await sincronizar(db));
  } catch (e) {
    await db.rpc("focus_config_gravar", { p: { ultimo_erro: (e as Error).message } });
    return resposta({ erro: (e as Error).message }, 500);
  }
});
