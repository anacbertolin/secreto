// Emissão de NFS-e (padrão nacional — Nova Iguaçu) pelo Focus NFe (migração 0220, pedido do Dr. Gelson, 29/11/2026)
// e de NF-e (nota de PRODUTO) da lente vendida pela Orientação (migração 0237, 29/11/2026).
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
  cnpj: "05894660000187", im: "129461", ie: "15184531", municipio: 3303500, // Nova Iguaçu
  codigo_servico: "040303", nbs: "123012200",
  pis: 0.65, cofins: 3.0, // Lucro Presumido (cumulativo)
};

// deno-lint-ignore no-explicit-any
type Json = any;
function resposta(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { ...cors, "Content-Type": "application/json" } });
}
const r2 = (n: number) => Math.round(n * 100) / 100;
// imposto cortado no centavo, como o portal nacional (0301): 5.330 × 0,65% = 34,645 → 34,64. Conta em centavos inteiros.
const corta = (v: number, pct: number) => Math.floor(Math.round(v * 100) * Math.round(pct * 100) / 10000) / 100;

interface Config { token_producao: string | null; token_homologacao: string | null; ambiente: string; dps_extra?: Record<string, unknown>;
  serie_nfe?: number; nfe_impostos?: Record<string, Json> }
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
  const federais = r2(corta(v, CLINICA.pis) + corta(v, CLINICA.cofins));
  const dps: Json = {
    data_emissao: agoraSP(),
    // data do atendimento (0385): escolhida na tela; substituição: a mesma competência da nota original (regra E0059)
    data_competencia: n._competencia ?? n.data_competencia ?? hojeSP(),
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
    tipo_retencao_iss: n.iss_retido ? 2 : 1, // 1 = não retido; 2 = retido pelo tomador (ex.: Caixa, 0388)
    situacao_tributaria_pis_cofins: "01",
    base_calculo_pis_cofins: v,
    aliquota_pis: CLINICA.pis,
    aliquota_cofins: CLINICA.cofins,
    // retido: o valor gravado na nota, do jeito do convênio (0387: cortar/arredondar ou ajustado ao demonstrativo)
    valor_pis: n.retem_federais && n.valor_pis_retido != null ? Number(n.valor_pis_retido) : corta(v, CLINICA.pis),
    valor_cofins: n.retem_federais && n.valor_cofins_retido != null ? Number(n.valor_cofins_retido) : corta(v, CLINICA.cofins),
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
    informacoes_complementares: `Totais aproximados dos tributos (Lei 12.741/2012): Federais R$ ${federais.toFixed(2)} (${(CLINICA.pis + CLINICA.cofins).toFixed(2)}%); Municipais R$ ${corta(v, 3).toFixed(2)} (3,00%).`,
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
  // substituição (0242): a nova nota leva a chave da nota errada; ao autorizar, a antiga vira "substituída"
  if (n.chave_substituida) {
    dps.chave_nfse_substituida = n.chave_substituida;
    dps.codigo_justificativa_substituicao = n.motivo_substituicao_codigo ?? "99";
    dps.motivo_substituicao = String(n.motivo_substituicao ?? "").slice(0, 255);
  }
  // ajustes guardados no banco (interno.focus_config.dps_extra): valor null tira o campo; "__null__" envia null
  for (const [k, v] of Object.entries(extra ?? {})) { if (v === null) delete dps[k]; else if (v === "__null__") dps[k] = null; else dps[k] = v; }
  return dps;
}


// ---------------- NF-e da lente (0237) ----------------
const FORMA_NFE: Record<string, string> = { dinheiro: "01", credito: "03", debito: "04", pix: "17" };
const ate = (t: unknown, n: number) => String(t ?? "").trim().slice(0, n);

function montarNfe(n: Json, cfg: Config, venda: Json | null): Json {
  const imp = cfg.nfe_impostos ?? {};
  const v = r2(Number(n.valor));
  const it = (n.itens ?? [])[0] ?? {};
  const e = n.tomador_endereco ?? {};
  const doc = String(n.tomador_documento);
  const pIcms = Number(imp.icms_aliquota ?? 0), pFcp = Number(imp.fcp_percentual ?? 0);
  const pPis = Number(imp.pis_aliquota ?? 0), pCof = Number(imp.cofins_aliquota ?? 0);
  const identif = [it.serie ? `Nº de série: ${it.serie}` : "", it.lote && it.lote !== it.serie ? `Lote: ${it.lote}` : "",
    it.validade ? `Validade: ${String(it.validade).split("-").reverse().join("/")}` : "",
    it.anvisa ? `Registro ANVISA: ${it.anvisa}` : ""].filter(Boolean).join(" · ");
  const item: Json = {
    numero_item: 1,
    codigo_produto: ate(it.codigo || "LIO", 60),
    descricao: ate(it.descricao, 120),
    cfop: String(imp.cfop ?? "5102"),
    codigo_ncm: String(imp.ncm ?? "90213920"),
    unidade_comercial: "UN", quantidade_comercial: 1, valor_unitario_comercial: v, valor_bruto: v,
    unidade_tributavel: "UN", quantidade_tributavel: 1, valor_unitario_tributavel: v,
    inclui_no_total: 1,
    icms_origem: String(imp.icms_origem ?? "2"),
    icms_situacao_tributaria: String(imp.icms_situacao_tributaria ?? "00"),
    pis_situacao_tributaria: String(imp.pis_situacao_tributaria ?? "01"),
    cofins_situacao_tributaria: String(imp.cofins_situacao_tributaria ?? "01"),
  };
  if (["00", "20"].includes(item.icms_situacao_tributaria)) {
    Object.assign(item, { icms_modalidade_base_calculo: 3, icms_base_calculo: v, icms_aliquota: pIcms, icms_valor: r2(v * pIcms / 100) });
    if (pFcp > 0) Object.assign(item, { fcp_base_calculo: v, fcp_percentual: pFcp, fcp_valor: r2(v * pFcp / 100) });
  }
  if (["01", "02"].includes(item.pis_situacao_tributaria)) Object.assign(item, { pis_base_calculo: v, pis_aliquota_porcentual: pPis, pis_valor: r2(v * pPis / 100) });
  if (["01", "02"].includes(item.cofins_situacao_tributaria)) Object.assign(item, { cofins_base_calculo: v, cofins_aliquota_porcentual: pCof, cofins_valor: r2(v * pCof / 100) });
  if (imp.ibs_cbs_situacao_tributaria) {
    item.ibs_cbs_situacao_tributaria = String(imp.ibs_cbs_situacao_tributaria);
    item.ibs_cbs_classificacao_tributaria = String(imp.ibs_cbs_classificacao_tributaria);
    // 2026 = ano de teste: CBS 0,9% e IBS 0,1% (UF) + 0% (município), compensados; CST 200 = redução de 60%
    const red = Number(imp.ibs_cbs_reducao ?? (item.ibs_cbs_situacao_tributaria === "200" ? 60 : 0));
    const pUf = Number(imp.ibs_uf_aliquota ?? 0.1), pMun = Number(imp.ibs_mun_aliquota ?? 0), pCbs = Number(imp.cbs_aliquota ?? 0.9);
    const ef = (p: number) => Math.round(p * (100 - red)) / 100;
    const vUf = r2(v * ef(pUf) / 100), vMun = r2(v * ef(pMun) / 100), vCbs = r2(v * ef(pCbs) / 100);
    Object.assign(item, {
      ibs_cbs_base_calculo: v,
      ibs_uf_aliquota: pUf, ibs_uf_valor: vUf, ibs_mun_aliquota: pMun, ibs_mun_valor: vMun, ibs_valor_total: r2(vUf + vMun),
      cbs_aliquota: pCbs, cbs_valor: vCbs,
    });
    if (red > 0) Object.assign(item, {
      ibs_uf_percentual_reducao_aliquota: red, ibs_uf_aliquota_efetiva: ef(pUf),
      ibs_mun_percentual_reducao_aliquota: red, ibs_mun_aliquota_efetiva: ef(pMun),
      cbs_percentual_reducao_aliquota: red, cbs_aliquota_efetiva: ef(pCbs),
    });
  }
  // série/lote/validade da lente no campo próprio (rastro) — o XML exige a data de fabricação; sem ela vai só no texto
  if ((it.lote || it.serie) && it.validade && it.fabricacao) {
    item.rastros = [{ numero_lote: ate(it.serie || it.lote, 20), quantidade_lote: 1, data_fabricacao: it.fabricacao, data_validade: it.validade }];
  }
  if (identif) item.informacoes_adicionais_item = ate(identif, 500);

  // pagamento: o que foi registrado na venda (se a soma bater com o valor da nota); senão, um só pagamento
  const lista: Json[] = Array.isArray(venda?.pagamentos) && venda.pagamentos.length ? venda.pagamentos
    : venda ? [{ forma: venda.forma_pagamento, valor: Number(venda.valor_total) }] : [];
  const soma = r2(lista.reduce((s: number, p: Json) => s + Number(p.valor), 0));
  const pags = (soma === v && lista.length ? lista : [{ forma: lista[0]?.forma ?? "pix", valor: v }]).map((p: Json) => {
    const tp = FORMA_NFE[p.forma] ?? "99";
    const o: Json = { forma_pagamento: tp, valor_pagamento: r2(Number(p.valor)) };
    if (tp === "99") o.descricao_pagamento = "Outros";
    if (tp === "03" || tp === "04") o.tipo_integracao = 2;
    return o;
  });

  const nfe: Json = {
    natureza_operacao: "Venda de mercadoria",
    // série e número: o Focus numera sozinho (sem buracos) pela série configurada no painel dele
    data_emissao: agoraSP(),
    data_entrada_saida: agoraSP(),
    tipo_documento: 1, local_destino: e.uf && String(e.uf).toUpperCase() !== "RJ" ? 2 : 1, finalidade_emissao: 1,
    consumidor_final: 1, presenca_comprador: 1, modalidade_frete: 9,
    cnpj_emitente: CLINICA.cnpj, inscricao_estadual_emitente: CLINICA.ie, regime_tributario_emitente: 3,
    nome_destinatario: ate(n.tomador_nome, 60),
    logradouro_destinatario: ate(e.logradouro, 60), numero_destinatario: ate(e.numero || "S/N", 60),
    bairro_destinatario: ate(e.bairro, 60), municipio_destinatario: ate(e.cidade, 60), uf_destinatario: ate(e.uf, 2).toUpperCase(),
    cep_destinatario: String(e.cep ?? "").replace(/\D/g, ""),
    indicador_inscricao_estadual_destinatario: 9,
    items: [item],
    formas_pagamento: pags,
    informacoes_adicionais_contribuinte: ate(`Lente intraocular. ${identif}`, 2000),
  };
  if (doc.length === 14) nfe.cnpj_destinatario = doc; else nfe.cpf_destinatario = doc;
  if (e.complemento) nfe.complemento_destinatario = ate(e.complemento, 60);
  if (String(e.ibge ?? "").replace(/\D/g, "").length === 7) nfe.codigo_municipio_destinatario = Number(String(e.ibge).replace(/\D/g, ""));
  if (n.tomador_email) nfe.email_destinatario = ate(n.tomador_email, 60);
  const tel = String(n.tomador_telefone ?? "").replace(/\D/g, "");
  if (tel.length >= 10 && tel.length <= 11) nfe.telefone_destinatario = tel;
  return nfe;
}

function errosTexto(j: Json): string {
  if (Array.isArray(j?.erros) && j.erros.length) return j.erros.map((e: Json) => `${e.codigo ?? ""} ${e.mensagem ?? ""}`.trim()).join(" · ");
  return j?.mensagem ?? j?.codigo ?? "Erro desconhecido";
}

// Traduz a resposta de consulta do Focus para a nota
async function aplicarConsulta(db: SupabaseClient, id: string, j: Json, tipo = "nfse", ambiente = "homologacao") {
  const st = String(j?.status ?? "");
  if (tipo === "nfe") {
    const base = BASES[ambiente];
    const abs = (c: unknown) => (c ? (String(c).startsWith("http") ? String(c) : base + String(c)) : null);
    if (st === "autorizado" || st === "cancelado") {
      await db.rpc("nota_atualizar", { p_id: id, p: { status: st === "autorizado" ? "autorizada" : "cancelada", numero_nfse: j.numero ?? null,
        serie: j.serie ? Number(j.serie) : null, chave_nfe: j.chave_nfe ?? null, url_pdf: abs(j.caminho_danfe), caminho_xml: j.caminho_xml_nota_fiscal ?? null,
        mensagem: null } });
      return st === "autorizado" ? "autorizada" : "cancelada";
    }
    if (st === "erro_autorizacao" || st === "denegado") {
      await db.rpc("nota_atualizar", { p_id: id, p: { status: "erro", mensagem: `${j.status_sefaz ?? ""} ${j.mensagem_sefaz ?? errosTexto(j)}`.trim() } });
      return "erro";
    }
    return "processando";
  }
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
async function talvezReenviarSemEndereco(db: SupabaseClient, cfg: Config, id: string, status: string, mensagem?: string | null, tipo = "nfse") {
  if (tipo !== "nfse" || status !== "erro" || !/E0245/.test(mensagem ?? "")) return status;
  const { data: nova } = await db.rpc("nota_reenviar_sem_endereco", { p_id: id });
  if (!nova) return status;
  return (await emitir(db, cfg, nova)).status;
}

const caminhoTipo = (n: Json) => (n.tipo === "nfe" ? "/nfe" : "/nfsen");

async function emitir(db: SupabaseClient, cfg: Config, n: Json) {
  if (n.status !== "processando" || n.numero_nfse) return { status: n.status };
  let corpoNota: Json;
  if (n.tipo === "nfe") {
    const { data: venda } = n.origem === "venda" && n.origem_id
      ? await db.from("orientacao_vendas").select("forma_pagamento, valor_total, pagamentos").eq("id", n.origem_id).maybeSingle() : { data: null };
    corpoNota = montarNfe(n, cfg, venda);
  } else {
    if (n.substitui_id && !n.data_competencia) {
      const { data: o } = await db.from("notas_fiscais").select("criado_em").eq("id", n.substitui_id).maybeSingle();
      if (o?.criado_em) n._competencia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(o.criado_em));
    }
    corpoNota = montarDps(n, cfg.dps_extra);
  }
  const r = await focus(cfg, n.ambiente, `${caminhoTipo(n)}?ref=${n.ref}`, { method: "POST", body: JSON.stringify(corpoNota) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 202 || r.ok) {
    const st = await aplicarConsulta(db, n.id, j, n.tipo, n.ambiente);
    if (st === "autorizada" && n.substitui_id) await db.rpc("nota_marcar_substituida", { p_nova: n.id });
    return { status: await talvezReenviarSemEndereco(db, cfg, n.id, st, errosTexto(j), n.tipo) };
  }
  if (r.status === 422 && /refer[eê]ncia/i.test(j?.mensagem ?? "")) {
    // já enviada antes (ex.: clique duplo): só consulta
    return { status: await consultar(db, cfg, n) };
  }
  await db.rpc("nota_atualizar", { p_id: n.id, p: { status: "erro", mensagem: `${r.status}: ${errosTexto(j)}` } });
  return { status: "erro", mensagem: errosTexto(j) };
}

async function consultar(db: SupabaseClient, cfg: Config, n: Json) {
  const r = await focus(cfg, n.ambiente, `${caminhoTipo(n)}/${n.ref}`);
  if (r.status === 404) return n.status;
  const j = await r.json().catch(() => ({}));
  const st = await aplicarConsulta(db, n.id, j, n.tipo, n.ambiente);
  if (st === "autorizada" && n.substitui_id) await db.rpc("nota_marcar_substituida", { p_nova: n.id });
  return await talvezReenviarSemEndereco(db, cfg, n.id, st, errosTexto(j), n.tipo);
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
      const r = await focus(cfg, n.ambiente, `${caminhoTipo(n)}/${n.ref}`, { method: "DELETE", body: JSON.stringify({ justificativa: motivo.slice(0, 255) }) });
      const j = await r.json().catch(() => ({}));
      if (n.tipo === "nfe" && j?.status === "erro_cancelamento") return resposta({ erro: `Não foi possível cancelar: ${j.mensagem_sefaz ?? errosTexto(j)} (a NF-e só pode ser cancelada até 24 horas depois de emitida).` }, 400);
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
