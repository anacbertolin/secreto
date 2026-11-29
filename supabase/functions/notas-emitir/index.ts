// Emissão de NFS-e (padrão nacional — Nova Iguaçu) pelo Focus NFe (migração 0220, pedido do Dr. Gelson, 29/11/2026).
// Ações (POST JSON):
//   emitir      { id }   → envia a nota criada por nota_criar ao Focus (quem pode emitir)
//   consultar   { id }   → pergunta ao Focus se já foi autorizada (quem pode emitir)
//   cancelar    { id, motivo } → cancela no Focus (SÓ quem tem altera_notas: Luciano e Soraline)
//   conferir_pendentes   → agendador (x-extrator-chave): consulta as notas "processando"
// Tokens do Focus em interno.focus_config (nunca vão para o navegador). Publicada com verify_jwt = false.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const BASES: Record<string, string> = { producao: "https://api.focusnfe.com.br", homologacao: "https://homologacao.focusnfe.com.br" };
// Dados fiscais da clínica (confirmados na Receita em 29/11/2026 — docs/sistema/notas-fiscais.md)
const CLINICA = {
  cnpj: "05894660000187", im: "129461", municipio: 3303500, // Nova Iguaçu
  codigo_servico: "040303", nbs: "123012200",
  pis: 0.65, cofins: 3.0, // Lucro Presumido (cumulativo)
};

// deno-lint-ignore no-explicit-any
type Json = any;
function resposta(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { ...cors, "Content-Type": "application/json" } });
}
const r2 = (n: number) => Math.round(n * 100) / 100;

interface Config { token_producao: string | null; token_homologacao: string | null; ambiente: string; dps_extra?: Record<string, unknown> }
async function config(db: SupabaseClient): Promise<Config> {
  const { data, error } = await db.rpc("notas_config_ler");
  if (error) throw new Error(error.message);
  return data as Config;
}
function focus(cfg: Config, ambiente: string, caminho: string, init: RequestInit = {}) {
  const token = ambiente === "producao" ? cfg.token_producao : cfg.token_homologacao;
  if (!token) throw new Error(ambiente === "producao" ? "Falta o token de produção do Focus NFe." : "Falta o token de homologação (teste) do Focus NFe. A administração cola na tela Notas fiscais → Configuração.");
  return fetch(BASES[ambiente] + "/v2" + caminho, {
    ...init,
    headers: { Authorization: "Basic " + btoa(token + ":"), "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
}

function hojeSP(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}
function agoraSP(): string {
  const d = new Date(Date.now() - 3 * 3600_000 - 60_000); // 1 min antes (a Receita recusa horário "no futuro")
  return d.toISOString().slice(0, 19) + "-03:00";
}

function montarDps(n: Json, extra: Record<string, unknown> = {}): Json {
  const doc = String(n.tomador_documento);
  const v = Number(n.valor);
  const federais = r2(v * (CLINICA.pis + CLINICA.cofins) / 100);
  const dps: Json = {
    data_emissao: agoraSP(),
    data_competencia: hojeSP(),
    serie_dps: n.serie_dps,
    numero_dps: n.numero_dps,
    emitente_dps: 1,
    codigo_municipio_emissora: CLINICA.municipio,
    cnpj_prestador: CLINICA.cnpj,
    inscricao_municipal_prestador: CLINICA.im,
    codigo_opcao_simples_nacional: 1, // não optante
    regime_especial_tributacao: 0,
    razao_social_tomador: String(n.tomador_nome).slice(0, 150),
    codigo_municipio_prestacao: String(CLINICA.municipio),
    codigo_tributacao_nacional_iss: CLINICA.codigo_servico,
    codigo_nbs: CLINICA.nbs,
    descricao_servico: String(n.descricao).slice(0, 1000),
    valor_servico: v,
    tributacao_iss: 1, // operação tributável
    tipo_retencao_iss: 1, // não retido
    situacao_tributaria_pis_cofins: "01",
    base_calculo_pis_cofins: v,
    aliquota_pis: CLINICA.pis,
    aliquota_cofins: CLINICA.cofins,
    valor_pis: r2(v * CLINICA.pis / 100),
    valor_cofins: r2(v * CLINICA.cofins / 100),
    tipo_retencao_pis_cofins: n.retem_federais ? 3 : 0, // 3 = PIS/COFINS/CSLL retidos
    // Reforma tributária (IBS/CBS — layout novo da NFS-e nacional)
    finalidade_emissao: 0, // NFS-e regular
    consumidor_final: doc.length === 11 ? 1 : 0,
    indicador_destinatario: 0, // destinatário = tomador
    codigo_indicador_operacao: "030101", // serviço presencial sobre a pessoa, no estabelecimento do fornecedor
    ibs_cbs_situacao_tributaria: "200", // alíquota reduzida
    ibs_cbs_classificacao_tributaria: "200029", // saúde humana (LC 214, Anexo III) — redução de 60%
    // Totais aproximados de tributos (Lei 12.741): para NÃO optante do Simples vão em percentual (regra E0713)
    percentual_total_tributos_federais: r2(CLINICA.pis + CLINICA.cofins),
    percentual_total_tributos_estaduais: 0,
    percentual_total_tributos_municipais: 3,
    informacoes_complementares: `Totais aproximados dos tributos (Lei 12.741/2012): Federais R$ ${federais.toFixed(2)} (${(CLINICA.pis + CLINICA.cofins).toFixed(2)}%); Municipais R$ ${r2(v * 0.03).toFixed(2)} (3,00%).`,
  };
  if (doc.length === 14) dps.cnpj_tomador = doc; else dps.cpf_tomador = doc;
  if (n.tomador_email) dps.email_tomador = String(n.tomador_email).slice(0, 80);
  const tel = String(n.tomador_telefone ?? "").replace(/\D/g, "");
  if (tel.length >= 10 && tel.length <= 11) dps.telefone_tomador = tel;
  // endereço só completo (com código IBGE da cidade e CEP); senão a nota sai sem endereço
  const e = n.tomador_endereco ?? {};
  const cep = String(e.cep ?? "").replace(/\D/g, ""), ibge = String(e.ibge ?? "").replace(/\D/g, "");
  if (cep.length === 8 && ibge.length === 7 && e.logradouro && e.bairro) {
    dps.codigo_municipio_tomador = Number(ibge);
    dps.cep_tomador = cep;
    dps.logradouro_tomador = String(e.logradouro).slice(0, 255);
    dps.numero_tomador = String(e.numero || "S/N").slice(0, 60);
    if (e.complemento) dps.complemento_tomador = String(e.complemento).slice(0, 156);
    dps.bairro_tomador = String(e.bairro).slice(0, 60);
  }
  if (n.retem_federais) { dps.valor_irrf = Number(n.valor_irrf); dps.valor_csll = Number(n.valor_csrf); }
  // ajustes guardados no banco (interno.focus_config.dps_extra): valor null tira o campo; "__null__" envia null
  for (const [k, v] of Object.entries(extra ?? {})) { if (v === null) delete dps[k]; else if (v === "__null__") dps[k] = null; else dps[k] = v; }
  return dps;
}

function errosTexto(j: Json): string {
  if (Array.isArray(j?.erros) && j.erros.length) return j.erros.map((e: Json) => `${e.codigo ?? ""} ${e.mensagem ?? ""}`.trim()).join(" · ");
  return j?.mensagem ?? j?.codigo ?? "Erro desconhecido";
}

// Traduz a resposta de consulta do Focus para a nota
async function aplicarConsulta(db: SupabaseClient, id: string, j: Json) {
  const st = String(j?.status ?? "");
  if (st === "autorizado") {
    await db.rpc("nota_atualizar", { p_id: id, p: { status: "autorizada", numero_nfse: j.numero ?? null, codigo_verificacao: j.codigo_verificacao ?? null,
      url: j.url ?? null, url_pdf: j.url_danfse ?? null, caminho_xml: j.caminho_xml_nota_fiscal ?? null, mensagem: null } });
    return "autorizada";
  }
  if (st === "cancelado") {
    await db.rpc("nota_atualizar", { p_id: id, p: { status: "cancelada", url_pdf: j.url_danfse ?? null } });
    return "cancelada";
  }
  if (st === "erro_autorizacao") {
    await db.rpc("nota_atualizar", { p_id: id, p: { status: "erro", mensagem: errosTexto(j) } });
    return "erro";
  }
  return "processando";
}

// Recusa só por causa do endereço do paciente (E0245: cidade diferente do cadastro do CPF na Receita): reenvia sem endereço
async function talvezReenviarSemEndereco(db: SupabaseClient, cfg: Config, id: string, status: string, mensagem?: string | null) {
  if (status !== "erro" || !/E0245/.test(mensagem ?? "")) return status;
  const { data: nova } = await db.rpc("nota_reenviar_sem_endereco", { p_id: id });
  if (!nova) return status;
  return (await emitir(db, cfg, nova)).status;
}

async function emitir(db: SupabaseClient, cfg: Config, n: Json) {
  if (n.status !== "processando" || n.numero_nfse) return { status: n.status };
  const r = await focus(cfg, n.ambiente, `/nfsen?ref=${n.ref}`, { method: "POST", body: JSON.stringify(montarDps(n, cfg.dps_extra)) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 202 || r.ok) {
    const st = await aplicarConsulta(db, n.id, j);
    return { status: await talvezReenviarSemEndereco(db, cfg, n.id, st, errosTexto(j)) };
  }
  if (r.status === 422 && /refer[eê]ncia/i.test(j?.mensagem ?? "")) {
    // já enviada antes (ex.: clique duplo): só consulta
    return { status: await consultar(db, cfg, n) };
  }
  await db.rpc("nota_atualizar", { p_id: n.id, p: { status: "erro", mensagem: `${r.status}: ${errosTexto(j)}` } });
  return { status: "erro", mensagem: errosTexto(j) };
}

async function consultar(db: SupabaseClient, cfg: Config, n: Json) {
  const r = await focus(cfg, n.ambiente, `/nfsen/${n.ref}`);
  if (r.status === 404) return n.status;
  const j = await r.json().catch(() => ({}));
  const st = await aplicarConsulta(db, n.id, j);
  return await talvezReenviarSemEndereco(db, cfg, n.id, st, errosTexto(j));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return resposta({ erro: "Método não permitido" }, 405);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  let corpo: Json = {};
  try { corpo = await req.json(); } catch { /* vazio */ }

  try {
    const cfg = await config(db);
    // ---- Agendador ----
    const chave = req.headers.get("x-extrator-chave");
    if (chave) {
      const { data: ok } = await db.rpc("whatsapp_extrator_chave_ok", { p_chave: chave });
      if (!ok) return resposta({ erro: "Chave inválida" }, 401);
      const { data: pend } = await db.from("notas_fiscais").select("*").eq("status", "processando").limit(50);
      const res: Record<string, number> = {};
      for (const n of pend ?? []) {
        const s = n.numero_nfse ? n.status : await (async () => {
          const c = await consultar(db, cfg, n);
          // nunca chegou ao Focus (falha de rede na hora): envia agora
          return c === "processando" && Date.now() - new Date(n.criado_em).getTime() > 10 * 60_000 ? (await emitir(db, cfg, n)).status : c;
        })();
        res[s] = (res[s] ?? 0) + 1;
      }
      return resposta({ ok: true, ...res });
    }

    // ---- Pessoa da equipe ----
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u, error: eu } = await db.auth.getUser(jwt);
    if (eu || !u?.user?.email) return resposta({ erro: "Sessão inválida. Entre novamente." }, 401);
    const email = u.user.email;
    const { data: podeEmitir } = await db.rpc("nota_pode_emitir", { p_email: email });
    if (!podeEmitir) return resposta({ erro: "Você não tem permissão para notas fiscais." }, 403);

    const { data: n } = await db.from("notas_fiscais").select("*").eq("id", corpo.id ?? "").maybeSingle();
    if (!n) return resposta({ erro: "Nota não encontrada." }, 404);

    if (corpo.acao === "emitir") return resposta(await emitir(db, cfg, n));
    if (corpo.acao === "consultar") return resposta({ status: n.status === "processando" ? await consultar(db, cfg, n) : n.status });
    if (corpo.acao === "cancelar") {
      const { data: quem } = await db.rpc("nota_pode_alterar", { p_email: email });
      if (!quem) return resposta({ erro: "Só a Ana Carolina, o Luciano, a Soraline e o Dr. Gelson podem cancelar nota fiscal." }, 403);
      const motivo = String(corpo.motivo ?? "").trim();
      if (motivo.length < 15) return resposta({ erro: "Escreva o motivo do cancelamento (pelo menos 15 letras)." }, 400);
      if (n.status !== "autorizada") return resposta({ erro: "Só nota autorizada pode ser cancelada." }, 400);
      const r = await focus(cfg, n.ambiente, `/nfsen/${n.ref}`, { method: "DELETE", body: JSON.stringify({ justificativa: motivo.slice(0, 255) }) });
      const j = await r.json().catch(() => ({}));
      if (j?.status === "cancelado") {
        await db.rpc("nota_atualizar", { p_id: n.id, p: { status: "cancelada", cancelada_por: quem, cancelada_em: new Date().toISOString(), motivo_cancelamento: motivo } });
        return resposta({ status: "cancelada" });
      }
      return resposta({ erro: `Não foi possível cancelar: ${errosTexto(j)}` }, 400);
    }
    return resposta({ erro: "Ação desconhecida." }, 400);
  } catch (e) {
    return resposta({ erro: (e as Error).message }, 500);
  }
});
