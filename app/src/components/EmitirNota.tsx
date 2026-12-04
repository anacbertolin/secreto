// Emitir nota fiscal de serviço (NFS-e) — migração 0220, função Edge `notas-emitir` (pedido do Dr. Gelson, 29/11/2026).
// Com tipo="nfe": nota de PRODUTO da lente (NF-e, migração 0237) — série/validade da lente e endereço obrigatório.
// Usado no Caixa (atendimento pago), nas Vendas da Orientação e na tela Notas fiscais (nota avulsa / convênio).
import { useEffect, useState } from "react";
import { supabase, msgErro } from "../lib/supabase";
import { Aviso, Campo, Etiqueta, Modal, BuscaPaciente } from "./ui";
import { fmtMoeda, soNumeros, cpfValido, fmtCPF, fmtData } from "../lib/util";

type ImpRet = "irrf" | "pis" | "cofins" | "csll";
const IMPOSTOS_RET: ImpRet[] = ["irrf", "pis", "cofins", "csll"];
const NOME_IMP: Record<ImpRet, string> = { irrf: "IR (1,5%)", pis: "PIS (0,65%)", cofins: "COFINS (3%)", csll: "CSLL (1%)" };

export interface NotaFiscal {
  id: string; tipo?: "nfse" | "nfe"; chave_nfe?: string | null; valor_icms?: number; ambiente: string; origem: string; origem_id: string | null; paciente_id: string | null;
  tomador_documento: string; tomador_nome: string; tomador_email: string | null; descricao: string; valor: number;
  retem_federais: boolean; valor_irrf: number; valor_csrf: number; valor_iss: number;
  status: "processando" | "autorizada" | "erro" | "cancelada" | "substituida";
  data_competencia?: string | null; competencia_motivo?: string | null; impostos_ajustados?: boolean;
  substitui_id?: string | null; substituida_por?: string | null; motivo_substituicao?: string | null; numero_nfse: string | null; url: string | null; url_pdf: string | null;
  mensagem: string | null; emitida_por: string | null; criado_em: string; cancelada_em: string | null; motivo_cancelamento: string | null;
  numero_dps: number;
}

export const STATUS_NOTA: Record<string, { rotulo: string; cor: string }> = {
  processando: { rotulo: "⏳ processando", cor: "amarelo" },
  autorizada: { rotulo: "✔ autorizada", cor: "verde" },
  erro: { rotulo: "⚠ erro", cor: "vermelho" },
  cancelada: { rotulo: "cancelada", cor: "cinza" },
  substituida: { rotulo: "🔁 substituída", cor: "cinza" },
};

export function fmtDocumento(t: string): string {
  const d = soNumeros(t).slice(0, 14);
  if (d.length <= 11) return fmtCPF(d);
  return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{0,2})$/, "$1.$2.$3/$4-$5");
}

/** Valor em reais enquanto digita: os números entram pela direita e a vírgula aparece sozinha (1000 → 10,00). */
export function mascaraValor(t: string): string {
  const d = soNumeros(t).replace(/^0+/, "").slice(0, 11);
  if (!d) return "";
  return (Number(d) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export async function chamarNotas(corpo: Record<string, unknown>): Promise<{ status?: string; erro?: string; mensagem?: string }> {
  const { data, error } = await supabase.functions.invoke("notas-emitir", { body: corpo });
  if (error) {
    let t: string | undefined;
    if ("context" in error) t = (await (error as { context: Response }).context.json().catch(() => ({})))?.erro;
    return { erro: t ?? msgErro(error) };
  }
  return data ?? {};
}

/** Envia e acompanha até ~1 minuto (NFS-e pode levar alguns minutos; depois disso o sistema confere sozinho). */
export async function emitirEAcompanhar(id: string, aoMudar: (s: string, msg?: string) => void) {
  const r = await chamarNotas({ acao: "emitir", id });
  if (r.erro) return aoMudar("erro", r.erro);
  if (r.status !== "processando") return aoMudar(r.status ?? "erro", r.mensagem);
  for (let i = 0; i < 15; i++) {
    await new Promise((ok) => setTimeout(ok, 4000));
    const c = await chamarNotas({ acao: "consultar", id });
    if (c.erro) return aoMudar("processando", c.erro);
    if (c.status && c.status !== "processando") return aoMudar(c.status);
  }
  aoMudar("processando");
}

interface Dados {
  tipo?: "nfse" | "nfe"; lenteId?: string | null;
  origem: "caixa" | "venda" | "avulsa"; origemId?: string | null; pacienteId?: string | null;
  nome?: string; documento?: string | null; email?: string | null; descricao?: string; valor?: number;
}

export function EmitirNota(props: Dados & { aoFechar: () => void; aoEmitir?: () => void }) {
  const [f, setF] = useState({
    nome: props.nome ?? "", doc: props.documento ? fmtDocumento(props.documento) : "", email: props.email ?? "",
    descricao: props.descricao ?? "", valor: props.valor ? mascaraValor(String(Math.round(props.valor * 100))) : "", retem: false,
  });
  const [pac, setPac] = useState<string | null>(props.pacienteId ?? null);
  const [end, setEnd] = useState({ tel: "", cep: "", logradouro: "", numero: "", complemento: "", bairro: "", cidade: "", uf: "", ibge: "" });
  const [salvarCadastro, setSalvarCadastro] = useState(true);
  const [lente, setLente] = useState({ descricao: "", codigo: "", serie: "", lote: "", validade: "", fabricacao: "", anvisa: "" });
  const [impostos, setImpostos] = useState<{ icms_aliquota?: number; fcp_percentual?: number } | null>(null);
  // liberação por etapas (0240): lente bloqueada até liberar; CNPJ só Soraline/Luciano/administração
  const [libera, setLibera] = useState<{ nfe: boolean; cnpj: boolean } | null>(null);
  // 03/12/2026 (dona): enquanto a NF-e da lente estiver desligada (liberacao.nfe = false), a venda de lente sai como nota de SERVIÇO
  const nfe = props.tipo === "nfe" && libera?.nfe !== false;
  // trava de nota repetida (0244): mostra as notas recentes deste CPF/CNPJ antes de emitir
  const [recentes, setRecentes] = useState<{ numero_nfse: string | null; valor: number; descricao: string; criado_em: string }[]>([]);
  const [podeConfirmar, setPodeConfirmar] = useState(false);
  const [confirmarRepetida, setConfirmarRepetida] = useState(false);
  const [faltavaNoCadastro, setFaltavaNoCadastro] = useState(false);

  // CEP → rua, bairro, cidade e o código IBGE da cidade (a nota nacional exige o código)
  async function buscarCEP(cepTexto: string, sobrescrever: boolean) {
    const c = soNumeros(cepTexto);
    if (c.length !== 8) return;
    try {
      const j = await (await fetch(`https://viacep.com.br/ws/${c}/json/`)).json();
      if (j.erro) return;
      setEnd((x) => ({ ...x, ibge: j.ibge || x.ibge,
        logradouro: sobrescrever || !x.logradouro ? j.logradouro || x.logradouro : x.logradouro,
        bairro: sobrescrever || !x.bairro ? j.bairro || x.bairro : x.bairro,
        cidade: j.localidade || x.cidade, uf: j.uf || x.uf }));
    } catch { /* sem internet: preenche à mão */ }
  }
  // endereço/telefone do cadastro do paciente
  async function carregarPaciente(id: string, comDocumento: boolean) {
    const { data } = await supabase.from("pacientes").select("nome, cpf, email, telefone, cep, logradouro, numero, complemento, bairro, cidade, uf").eq("id", id).maybeSingle();
    if (!data) return;
    if (comDocumento) setF((x) => ({ ...x, nome: x.nome || data.nome, doc: x.doc || (data.cpf ? fmtDocumento(data.cpf) : ""), email: x.email || data.email || "" }));
    setEnd({ tel: data.telefone ?? "", cep: data.cep ?? "", logradouro: data.logradouro ?? "", numero: data.numero ?? "", complemento: data.complemento ?? "",
      bairro: data.bairro ?? "", cidade: data.cidade ?? "", uf: data.uf ?? "", ibge: "" });
    setFaltavaNoCadastro(!data.cep || !data.logradouro || !data.telefone);
    if (data.cep) void buscarCEP(data.cep, false);
  }
  // CNPJ → razão social e endereço pelo cadastro público da Receita (BrasilAPI, grátis) — pedido da dona, 30/11/2026
  const [cnpjInfo, setCnpjInfo] = useState<{ tipo: "ok" | "alerta" | "erro"; texto: string } | null>(null);
  // como o convênio calcula os impostos retidos (0387): GEAP arredonda, CEDAE corta; null = convênio novo
  const [regra, setRegra] = useState<"cortar" | "arredondar" | null>(null);
  // % do IR retido (1,5% normal; 4,8% Caixa) e ISS retido pelo tomador (Caixa) — 0388
  const [irPct, setIrPct] = useState(1.5);
  const [issRet, setIssRet] = useState(false);
  // ✏️ ajuste de cada imposto ao demonstrativo do convênio (até 1 centavo; só Soraline/Luciano/administração)
  const [ajRet, setAjRet] = useState<Record<ImpRet, string>>({ irrf: "", pis: "", cofins: "", csll: "" });
  const [editRet, setEditRet] = useState(false);
  // mudou o valor, o CNPJ ou a retenção: volta para a conta do sistema
  useEffect(() => { setAjRet({ irrf: "", pis: "", cofins: "", csll: "" }); setEditRet(false); }, [f.valor, f.doc, f.retem]);
  async function buscarCNPJ(texto: string) {
    const c = soNumeros(texto);
    if (c.length !== 14) { setCnpjInfo(null); setRegra(null); setIrPct(1.5); setIssRet(false); return; }
    // empresa/convênio para quem já emitimos nota (0301): já vem com nome, endereço e "retém impostos" como da última vez
    const { data: conhecido } = await supabase.from("notas_tomadores").select("nome, retem_federais, email, telefone, endereco, arredondamento, ir_pct, retem_iss").eq("documento", c).maybeSingle();
    if (conhecido) {
      const e = (conhecido.endereco ?? {}) as Record<string, string>;
      setF((x) => ({ ...x, nome: conhecido.nome, email: x.email || conhecido.email || "", retem: conhecido.retem_federais }));
      if (e.cep) setEnd((x) => ({ ...x, tel: x.tel || conhecido.telefone || "", cep: e.cep ?? "", logradouro: e.logradouro ?? "", numero: e.numero ?? "",
        complemento: e.complemento ?? "", bairro: e.bairro ?? "", cidade: e.cidade ?? "", uf: e.uf ?? "", ibge: e.ibge ?? "" }));
      const arred = conhecido.arredondamento === "arredondar" ? "arredondar" : "cortar";
      const ir = Number(conhecido.ir_pct ?? 1.5), iss = !!conhecido.retem_iss;
      setRegra(arred); setIrPct(ir); setIssRet(iss);
      setCnpjInfo({ tipo: "ok", texto: `✔ ${conhecido.nome} — já emitimos nota para esta empresa. ${conhecido.retem_federais
        ? `Ela RETÉM impostos (já marcado): IR ${String(ir).replace(".", ",")}%${iss ? " · ISS retido por ela" : ""}. Calcula ${arred === "arredondar" ? "ARREDONDANDO" : "CORTANDO"} os centavos.` : "Ela não retém impostos."}` });
      return;
    }
    setRegra(null); setIrPct(1.5); setIssRet(false);
    setCnpjInfo({ tipo: "ok", texto: "Buscando a empresa na Receita…" });
    try {
      const r = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${c}`);
      if (!r.ok) { setCnpjInfo({ tipo: "erro", texto: r.status === 404 ? "CNPJ não encontrado na Receita. Confira os números." : "Não consegui consultar a Receita agora; preencha o nome à mão." }); return; }
      const j = await r.json();
      const nome = String(j.razao_social ?? "").trim();
      setF((x) => ({ ...x, nome: nome || x.nome, email: x.email || String(j.email ?? "").toLowerCase() }));
      if (j.cep) {
        const tel = String(j.ddd_telefone_1 ?? "").replace(/\D/g, "");
        const rua = [j.descricao_tipo_de_logradouro, j.logradouro].filter(Boolean).join(" ").trim();
        setEnd((x) => ({ ...x, tel: x.tel || tel, cep: String(j.cep), logradouro: rua || x.logradouro, numero: String(j.numero ?? "") || x.numero,
          complemento: String(j.complemento ?? "") || x.complemento, bairro: String(j.bairro ?? "") || x.bairro,
          cidade: String(j.municipio ?? "") || x.cidade, uf: String(j.uf ?? "") || x.uf, ibge: j.codigo_municipio_ibge ? String(j.codigo_municipio_ibge) : x.ibge }));
      }
      const sit = String(j.descricao_situacao_cadastral ?? "").toUpperCase();
      setCnpjInfo(sit && sit !== "ATIVA"
        ? { tipo: "alerta", texto: `⚠️ Atenção: na Receita esta empresa está "${sit}". Confirme antes de emitir a nota.` }
        : { tipo: "ok", texto: `✔ Empresa encontrada na Receita: ${nome}${j.municipio ? ` (${j.municipio}/${j.uf})` : ""}.` });
    } catch { setCnpjInfo({ tipo: "erro", texto: "Não consegui consultar a Receita agora; preencha o nome à mão." }); }
  }
  const [existente, setExistente] = useState<NotaFiscal | null>(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<{ status: string; msg?: string; nota?: NotaFiscal } | null>(null);
  const [amb, setAmb] = useState<string>("");
  // data do atendimento / competência (0385, Dr. Gelson 04/12): emissão é sempre hoje; o atendimento pode ter sido antes
  const [comp, setComp] = useState<{ hoje: string; sugerida: string; limite: string | null } | null>(null);
  const [mudarData, setMudarData] = useState(false);
  const [dataAt, setDataAt] = useState("");
  const [motivoData, setMotivoData] = useState("");

  useEffect(() => {
    void supabase.rpc("nota_competencia_sugerida", { p_origem: props.origem, p_origem_id: props.origemId ?? null }).then(({ data }) => {
      const c = data as { hoje: string; sugerida: string; limite: string | null } | null;
      if (!c) return;
      setComp(c);
      // veio do caixa/da cirurgia de outro dia: já sugere a data daquele atendimento
      if (c.sugerida < c.hoje && (!c.limite || c.sugerida >= c.limite)) {
        setMudarData(true); setDataAt(c.sugerida);
        setMotivoData(`${props.origem === "venda" ? "Cirurgia/venda" : "Atendimento"} de ${fmtData(c.sugerida)}, nota emitida depois`);
      }
    });
  }, [props.origem, props.origemId]);

  useEffect(() => {
    void supabase.rpc("notas_situacao").then(({ data }) => {
      const d = data as { ambiente?: string; nfe_impostos?: { icms_aliquota?: number; fcp_percentual?: number }; libera_nfe?: boolean; pode_cnpj?: boolean } | null;
      setAmb(d?.ambiente ?? ""); setImpostos(d?.nfe_impostos ?? null);
      setLibera({ nfe: !!d?.libera_nfe, cnpj: !!d?.pode_cnpj });
      setPodeConfirmar(!!(d as { altera?: boolean } | null)?.altera);
    });
    if (nfe && props.lenteId) {
      void supabase.rpc("orientacao_lentes").then(({ data }) => {
        const l = (data as { id: string; descricao: string; fabricante: string }[] | null)?.find((x) => x.id === props.lenteId);
        if (l) setLente((x) => ({ ...x, descricao: /lente/i.test(l.descricao) ? `${l.descricao}${l.descricao.includes(l.fabricante) ? "" : " " + l.fabricante}` : `Lente intraocular ${l.descricao} ${l.fabricante}` }));
      });
    }
    if (props.origemId) {
      void supabase.from("notas_fiscais").select("*").eq("tipo", nfe ? "nfe" : "nfse").eq("origem", props.origem).eq("origem_id", props.origemId)
        .in("status", ["processando", "autorizada"]).order("criado_em", { ascending: false }).limit(1)
        .then(({ data }) => setExistente((data?.[0] as NotaFiscal) ?? null));
    }
    // dados do paciente (CPF, e-mail) quando a nota é no nome dele
    // nota no nome do paciente: CPF, e-mail, endereço e telefone vêm do cadastro
    if (props.pacienteId && !props.documento) void carregarPaciente(props.pacienteId, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.origem, props.origemId, props.pacienteId, props.documento]);

  const doc = soNumeros(f.doc);
  const valor = Number(soNumeros(f.valor)) / 100;
  const ehEmpresa = doc.length === 14;
  useEffect(() => {
    if (doc.length !== 11 && doc.length !== 14) { setRecentes([]); return; }
    const desde = new Date(Date.now() - 7 * 86400_000).toISOString();
    void supabase.from("notas_fiscais").select("numero_nfse, valor, descricao, criado_em").eq("tomador_documento", doc)
      .eq("tipo", nfe ? "nfe" : "nfse").in("status", ["processando", "autorizada"]).gte("criado_em", desde).order("criado_em", { ascending: false })
      .then(({ data }) => setRecentes((data as typeof recentes) ?? []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, nfe]);
  // CPF → nome pelo NOSSO cadastro (grátis; pedido do Dr. Gelson, 04/12): pacientes e notas já emitidas
  const [cpfInfo, setCpfInfo] = useState<{ doc: string; tipo: "cadastro" | "nota" | "novo"; nome: string | null } | null>(null);
  useEffect(() => {
    if (doc.length !== 11 || !cpfValido(doc)) { setCpfInfo(null); return; }
    let vivo = true;
    // espera a pessoa parar de digitar (um CNPJ passa pelos 11 números no meio do caminho)
    const t = setTimeout(() => void (async () => {
      const { data: p } = await supabase.from("pacientes").select("id, nome").eq("cpf", doc).maybeSingle();
      let info: { doc: string; tipo: "cadastro" | "nota" | "novo"; nome: string | null } = { doc, tipo: "novo", nome: null };
      if (p) {
        info = { doc, tipo: "cadastro", nome: p.nome };
        if (!pac && props.origem === "avulsa") { setPac(p.id); void carregarPaciente(p.id, false); }
      } else {
        const { data: n } = await supabase.from("notas_fiscais").select("tomador_nome").eq("tomador_documento", doc)
          .in("status", ["autorizada", "substituida"]).order("criado_em", { ascending: false }).limit(1);
        if (n?.[0]) info = { doc, tipo: "nota", nome: n[0].tomador_nome };
      }
      if (!vivo) return;
      setCpfInfo(info);
      if (info.nome) setF((x) => (x.nome.trim() ? x : { ...x, nome: info.nome! }));
    })(), 700);
    return () => { vivo = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);
  const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const nomeDiferente = !!cpfInfo?.nome && cpfInfo.doc === doc && semAcento(cpfInfo.nome) !== semAcento(f.nome);
  const cpfNovo = cpfInfo?.tipo === "novo" && cpfInfo.doc === doc;
  // prévia obrigatória antes de emitir (pedido do Dr. Gelson, 04/12): só se emite de dentro da prévia, com a caixinha marcada
  const [conferindo, setConferindo] = useState(false);
  const [conferi, setConferi] = useState(false);
  const repetida = recentes.find((r) => Math.round(Number(r.valor) * 100) === Math.round(valor * 100));
  const bloqueioLente = nfe && libera !== null && !libera.nfe;
  const bloqueioCnpj = ehEmpresa && libera !== null && !libera.cnpj;

  async function emitir(soConferir = false) {
    setErro("");
    if (!f.nome.trim()) return setErro("Informe o nome de quem recebe a nota.");
    if (doc.length !== 11 && doc.length !== 14) return setErro("Informe o CPF (11 números) ou o CNPJ (14 números).");
    if (doc.length === 11 && !cpfValido(doc)) return setErro("Este CPF não é válido. Confira os números.");
    if (bloqueioLente) return setErro("A nota da lente ainda não foi liberada no sistema — em breve.");
    if (bloqueioCnpj) return setErro("Nota para empresa (CNPJ): fale com a Soraline ou com o Luciano.");
    if (!(valor > 0)) return setErro("Informe o valor.");
    if (!nfe && !f.descricao.trim()) return setErro("Escreva o que foi feito (ex.: Consulta oftalmológica).");
    if (nfe) {
      if (!lente.descricao.trim()) return setErro("Escreva a descrição da lente.");
      if (!lente.serie.trim() && !lente.lote.trim()) return setErro("Informe o nº de série da lente (está na etiqueta da caixa).");
      if (!lente.validade) return setErro("Informe a validade da lente (etiqueta da caixa).");
      if (soNumeros(end.cep).length !== 8 || !end.logradouro.trim() || !end.bairro.trim() || !end.cidade.trim())
        return setErro("Nota da lente precisa do endereço completo: CEP, rua, número e bairro.");
    }
    const dataComp = !nfe && mudarData && comp && dataAt && dataAt !== comp.hoje ? dataAt : null;
    if (!nfe && mudarData && !dataAt) return setErro("Escolha a data do atendimento (ou clique em \"Voltar para hoje\").");
    if (dataComp && comp) {
      if (dataComp > comp.hoje) return setErro("A data do atendimento não pode ser no futuro.");
      if (comp.limite && dataComp < comp.limite) return setErro(`Data antes de ${fmtData(comp.limite)}: peça à Soraline, ao Luciano, à Ana Carolina ou ao Dr. Gelson.`);
      if (motivoData.trim().length < 4) return setErro("Escreva o motivo de a data do atendimento não ser hoje (ex.: esqueceu de emitir ontem).");
    }
    if (ret?.longe.length) return setErro(`O ${ret.longe.map((k) => NOME_IMP[k]).join(", ")} digitado está muito diferente da conta (mais de 1 centavo). Confira o demonstrativo e o valor da nota.`);
    if (soConferir) { setConferi(false); setConferindo(true); return; }
    if (!conferindo || !conferi) return setErro("Confira a nota e marque a caixinha antes de emitir.");
    setEnviando(true);
    const { data: id, error } = await supabase.rpc("nota_criar", { p: {
      tipo: nfe ? "nfe" : "nfse", confirmar_duplicada: confirmarRepetida,
      data_competencia: dataComp, competencia_motivo: dataComp ? motivoData.trim() : null,
      retencoes: ret ? { irrf: ret.irrf, pis: ret.pis, cofins: ret.cofins, csll: ret.csll } : null,
      itens: nfe ? [{ descricao: lente.descricao.trim(), codigo: lente.codigo.trim() || null, serie: lente.serie.trim() || null, lote: lente.lote.trim() || null,
        validade: lente.validade, fabricacao: lente.fabricacao || null, anvisa: lente.anvisa.trim() || null }] : null,
      origem: props.origem, origem_id: props.origemId ?? null, paciente_id: pac, tomador_documento: doc, tomador_nome: f.nome.trim(),
      tomador_email: f.email.trim() || null, descricao: nfe ? lente.descricao.trim() : f.descricao.trim(), valor, retem_federais: ehEmpresa && f.retem,
      tomador_telefone: soNumeros(end.tel) || null,
      tomador_endereco: soNumeros(end.cep).length === 8 ? { cep: soNumeros(end.cep), logradouro: end.logradouro.trim(), numero: end.numero.trim(),
        complemento: end.complemento.trim(), bairro: end.bairro.trim(), cidade: end.cidade.trim(), uf: end.uf.trim(), ibge: end.ibge } : null,
    } });
    if (error) { setEnviando(false); return setErro(msgErro(error)); }
    // guarda no cadastro do paciente o que faltava (só preenche o que estava vazio)
    if (pac && salvarCadastro && faltavaNoCadastro && !props.documento) {
      const { data: atual } = await supabase.from("pacientes").select("telefone, cep, logradouro, numero, complemento, bairro, cidade, uf").eq("id", pac).maybeSingle();
      if (atual) {
        const novo: Record<string, string> = {};
        const par: [keyof typeof atual, string][] = [["telefone", end.tel], ["cep", end.cep], ["logradouro", end.logradouro], ["numero", end.numero],
          ["complemento", end.complemento], ["bairro", end.bairro], ["cidade", end.cidade], ["uf", end.uf]];
        for (const [k, v] of par) if (!atual[k] && v.trim()) novo[k] = v.trim();
        if (Object.keys(novo).length) await supabase.from("pacientes").update(novo).eq("id", pac);
      }
    }
    await emitirEAcompanhar(String(id), async (status, msg) => {
      const { data } = await supabase.from("notas_fiscais").select("*").eq("id", String(id)).maybeSingle();
      setResultado({ status, msg, nota: (data as NotaFiscal) ?? undefined });
      setEnviando(false);
      props.aoEmitir?.();
    });
  }

  // cortado no centavo, imposto a imposto, como o portal nacional (0301)
  const corta = (v: number, pct: number) => Math.floor(Math.round(v * 100) * Math.round(pct * 100) / 10000) / 100;
  // arredondado no centavo (GEAP) — conta em centavos inteiros
  const arredonda = (v: number, pct: number) => Math.round(Math.round(v * 100) * Math.round(pct * 100) / 10000) / 100;
  const calcImp = (v: number, pct: number) => (regra === "arredondar" ? arredonda(v, pct) : corta(v, pct));
  const ret = (() => {
    if (!(ehEmpresa && f.retem && valor > 0)) return null;
    const conta = { irrf: calcImp(valor, irPct), pis: calcImp(valor, 0.65), cofins: calcImp(valor, 3), csll: calcImp(valor, 1) };
    const usado = { ...conta };
    for (const k of IMPOSTOS_RET) if (ajRet[k].trim()) usado[k] = Number(soNumeros(ajRet[k])) / 100;
    const csrf = Math.round((usado.pis + usado.cofins + usado.csll) * 100) / 100;
    const iss = issRet ? corta(valor, 3) : 0; // ISS retido pelo tomador (Caixa): a clínica recebe sem ele
    return { conta, ...usado, csrf, iss, liquido: Math.round((valor - usado.irrf - csrf - iss) * 100) / 100,
      ajustado: IMPOSTOS_RET.some((k) => usado[k] !== conta[k]),
      longe: IMPOSTOS_RET.filter((k) => Math.abs(usado[k] - conta[k]) > 0.011) };
  })();

  return (
    <Modal titulo={nfe ? "🧾 Emitir nota da lente (NF-e de produto)" : "🧾 Emitir nota fiscal de serviço"} aoFechar={props.aoFechar}
      rodape={resultado || existente ? <button onClick={props.aoFechar}>Fechar</button> : <>
        {conferindo ? <>
          <button disabled={enviando} onClick={() => { setConferindo(false); setConferi(false); }}>✏️ Corrigir</button>
          <button className="primario" disabled={enviando || !conferi || bloqueioLente || bloqueioCnpj || (!!repetida && !confirmarRepetida)} onClick={() => void emitir()}>{enviando ? "Emitindo… (pode levar até 1 minuto)" : "✔ Está certo, emitir"}</button>
        </> : <>
          <button onClick={props.aoFechar}>Cancelar</button>
          <button className="primario" disabled={bloqueioLente || bloqueioCnpj || (!!repetida && !confirmarRepetida)} onClick={() => void emitir(true)}>👁️ Conferir nota</button>
        </>}
      </>}>
      {amb === "homologacao" && <Aviso tipo="alerta">🧪 MODO DE TESTE: esta nota NÃO vale de verdade (ambiente de homologação). Serve para conferir.</Aviso>}
      <Aviso>{erro}</Aviso>
      {bloqueioLente && !existente && <Aviso tipo="alerta">🔒 <b>A nota da lente ainda não foi liberada no sistema — em breve.</b> Por enquanto não emita a nota da lente por aqui.</Aviso>}
      {bloqueioCnpj && !existente && !resultado && <Aviso tipo="alerta">⚠️ <b>Nota para empresa (CNPJ):</b> fale com a <b>Soraline</b> ou com o <b>Luciano</b> —
        eles sabem se a empresa retém impostos e emitem a nota. Para pessoa física, use o <b>CPF</b>.</Aviso>}
      {!existente && !resultado && recentes.length > 0 && (
        <Aviso tipo="alerta">
          {repetida ? <>🛑 <b>Nota repetida?</b> Este {ehEmpresa ? "CNPJ" : "CPF"} já tem nota com o <b>mesmo valor</b> nos últimos 7 dias. Não emita de novo.</>
            : <>⚠️ Este {ehEmpresa ? "CNPJ" : "CPF"} já tem nota nos últimos 7 dias — confira se não é o mesmo atendimento:</>}
          <ul style={{ margin: "4px 0 0 18px", padding: 0 }}>
            {recentes.map((r, i) => <li key={i} className="pequeno">{r.numero_nfse ? `Nº ${r.numero_nfse}` : "processando"} · {new Date(r.criado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · {fmtMoeda(Number(r.valor))} · {r.descricao}</li>)}
          </ul>
          {repetida && (podeConfirmar
            ? <label className="check pequeno" style={{ marginTop: 6 }}><input type="checkbox" checked={confirmarRepetida} onChange={(e) => setConfirmarRepetida(e.target.checked)} /> É outro atendimento — emitir mesmo assim</label>
            : <div className="pequeno" style={{ marginTop: 4 }}>Se for mesmo outro atendimento, peça à <b>Soraline</b> ou ao <b>Luciano</b>.</div>)}
        </Aviso>
      )}
      {existente && !resultado && (
        <div>
          <Aviso tipo="info">Este pagamento já tem nota fiscal.</Aviso>
          <ResumoNota n={existente} />
        </div>
      )}
      {resultado && (
        <div>
          {resultado.status === "autorizada" && <Aviso tipo="ok">✔ Nota emitida{resultado.nota?.numero_nfse ? ` — nº ${resultado.nota.numero_nfse}` : ""}.</Aviso>}
          {resultado.status === "processando" && <Aviso tipo="info">⏳ {nfe ? "A Secretaria de Fazenda" : "A prefeitura"} ainda está processando. O sistema confere sozinho a cada 5 minutos — acompanhe na tela 🧾 Notas fiscais.</Aviso>}
          {resultado.status === "erro" && <Aviso>A nota não foi aceita: {resultado.msg ?? resultado.nota?.mensagem}. Corrija e emita de novo (ou avise o Luciano/Soraline).</Aviso>}
          {resultado.nota && <ResumoNota n={resultado.nota} />}
        </div>
      )}
      {!existente && !resultado && conferindo && (
        <div>
          <div className="painel" style={{ padding: 12, border: "2px solid #888" }}>
            <h3 style={{ marginTop: 0 }}>👁️ Prévia — {nfe ? "nota da lente (NF-e)" : "nota fiscal de serviço"}</h3>
            <p className="pequeno muted" style={{ marginTop: -6 }}>É assim que a nota vai sair. Confira com o documento antes de emitir.</p>
            <table className="tabela"><tbody>
              <tr style={nomeDiferente || cpfNovo ? { background: "#fff3cd" } : undefined}><th style={{ width: 170 }}>Quem recebe a nota</th>
                <td style={{ fontSize: "1.2em" }}><b>{f.nome.trim()}</b>
                  {nomeDiferente && <div className="pequeno" style={{ color: "#b26a00" }}>⚠️ No {cpfInfo?.tipo === "cadastro" ? "cadastro" : "última nota"}, este CPF é de <b>{cpfInfo?.nome}</b>.</div>}</td></tr>
              <tr style={nomeDiferente || cpfNovo ? { background: "#fff3cd" } : undefined}><th>{ehEmpresa ? "CNPJ" : "CPF"}</th>
                <td style={{ fontSize: "1.2em" }}><b>{fmtDocumento(doc)}</b>
                  {cpfNovo && <div className="pequeno" style={{ color: "#b26a00" }}>🆕 CPF que nunca passou pela clínica: confira o nome com o documento.</div>}</td></tr>
              <tr><th>{nfe ? "Lente" : "O que foi feito"}</th><td>{nfe ? `${lente.descricao.trim()}${lente.serie.trim() ? ` · nº de série ${lente.serie.trim()}` : ""}${lente.lote.trim() ? ` · lote ${lente.lote.trim()}` : ""}` : f.descricao.trim()}</td></tr>
              <tr><th>Valor</th><td style={{ fontSize: "1.2em" }}><b>{fmtMoeda(valor)}</b></td></tr>
              {ret && <tr style={ret.ajustado ? { background: "#fff3cd" } : undefined}><th>Impostos retidos pelo convênio</th>
                <td>IR ({String(irPct).replace(".", ",")}%) {fmtMoeda(ret.irrf)} · PIS {fmtMoeda(ret.pis)} · COFINS {fmtMoeda(ret.cofins)} · CSLL {fmtMoeda(ret.csll)}{ret.iss > 0 && <> · <b>ISS retido {fmtMoeda(ret.iss)}</b></>}
                  <div className="pequeno muted">{ret.ajustado ? "✏️ ajustados ao demonstrativo do convênio" : regra ? `calculados ${regra === "arredondar" ? "arredondando" : "cortando"} os centavos, como este convênio faz` : "⚠️ convênio novo: confira com o demonstrativo"}</div></td></tr>}
              {ret && <tr style={{ background: "#e8f5e9" }}><th>Líquido da nota</th><td style={{ fontSize: "1.2em" }}><b>{fmtMoeda(ret.liquido)}</b> <span className="pequeno muted">compare com o “Líquido NF” do demonstrativo</span></td></tr>}
              {ehEmpresa && !ret && <tr><th>Impostos retidos</th><td>Não (a empresa não retém)</td></tr>}
              <tr><th>Data da nota</th><td>hoje{comp ? ` (${fmtData(comp.hoje)})` : ""}</td></tr>
              {!nfe && <tr style={mudarData && comp && dataAt && dataAt !== comp.hoje ? { background: "#fff3cd" } : undefined}><th>Data do atendimento</th>
                <td>{mudarData && comp && dataAt && dataAt !== comp.hoje ? <><b>{fmtData(dataAt)}</b> — {motivoData.trim()}</> : "hoje"}</td></tr>}
              <tr><th>Enviar por e-mail para</th><td>{f.email.trim() || <span className="muted">ninguém (sem e-mail)</span>}</td></tr>
              {soNumeros(end.cep).length === 8 && <tr><th>Endereço</th><td>{[end.logradouro, end.numero, end.complemento, end.bairro, end.cidade && `${end.cidade}${end.uf ? "/" + end.uf : ""}`].filter((x) => x && String(x).trim()).join(", ")}</td></tr>}
            </tbody></table>
          </div>
          <label className="check" style={{ marginTop: 10 }}>
            <input type="checkbox" checked={conferi} disabled={enviando} onChange={(e) => setConferi(e.target.checked)} />{" "}
            <b>Conferi o nome e o {ehEmpresa ? "CNPJ com o cartão da empresa" : "CPF com o documento do paciente"}</b>
          </label>
        </div>
      )}
      {!existente && !resultado && !conferindo && (
        <fieldset disabled={enviando} style={{ border: 0, padding: 0, margin: 0 }}>
          {props.origem === "avulsa" && !pac && (
            <div className="campo">Paciente (opcional — preenche nome e CPF)
              <BuscaPaciente aoEscolher={(p) => { setPac(p.id); setF((x) => ({ ...x, nome: p.nome })); void carregarPaciente(p.id, true); }} />
            </div>
          )}
          <div className="grade g3">
            <Campo rotulo="Nome de quem recebe a nota" className="span2"><input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Campo>
            <Campo rotulo="CPF ou CNPJ"><input inputMode="numeric" value={f.doc} onChange={(e) => { setF({ ...f, doc: fmtDocumento(e.target.value) }); void buscarCNPJ(e.target.value); }} /></Campo>
            {!nfe && <Campo rotulo="O que foi feito (aparece na nota)" className="span2"><input value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Campo>}
            {nfe && <Campo rotulo="Lente (aparece na nota)" className="span2"><input value={lente.descricao} onChange={(e) => setLente({ ...lente, descricao: e.target.value })} /></Campo>}
            <Campo rotulo="Valor (R$)"><input inputMode="numeric" value={f.valor} placeholder="0,00" onChange={(e) => setF({ ...f, valor: mascaraValor(e.target.value) })} /></Campo>
            <Campo rotulo="E-mail para receber a nota (opcional)" className="span2"><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Campo>
          </div>
          {!nfe && comp && (
            <div className="painel" style={{ margin: "6px 0", padding: 8 }}>
              {!mudarData ? (
                <div className="linha" style={{ gap: 8, alignItems: "center" }}>
                  <span>📅 Data do atendimento: <b>hoje ({fmtData(comp.hoje)})</b></span>
                  <button type="button" className="mini" onClick={() => { setMudarData(true); setDataAt(comp.hoje); }}>📅 Mudar data</button>
                </div>
              ) : (
                <>
                  <div className="grade g3">
                    <Campo rotulo="📅 Data do atendimento"><input type="date" value={dataAt} max={comp.hoje} min={comp.limite ?? undefined} onChange={(e) => setDataAt(e.target.value)} /></Campo>
                    <Campo rotulo="Motivo de não ser hoje (obrigatório)" className="span2"><input value={motivoData} placeholder="Ex.: esqueceu de emitir ontem; convênio pediu a data da fatura" onChange={(e) => setMotivoData(e.target.value)} /></Campo>
                  </div>
                  <div className="linha" style={{ gap: 8, alignItems: "center" }}>
                    <button type="button" className="mini" onClick={() => { setMudarData(false); setDataAt(""); setMotivoData(""); }}>Voltar para hoje</button>
                    <span className="pequeno muted">A nota sai com a data de hoje e, como data do serviço (competência), {dataAt ? fmtData(dataAt) : "a data escolhida"}.{comp.limite ? ` Antes de ${fmtData(comp.limite)}, só Soraline, Luciano, Ana Carolina ou Dr. Gelson.` : ""}</span>
                  </div>
                  {dataAt && dataAt.slice(0, 7) < comp.hoje.slice(0, 7) && (
                    <Aviso tipo="alerta">⚠️ Esta nota entra no ISS de <b>{new Date(dataAt + "T12:00:00").toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}</b>.
                      Se a guia do ISS desse mês já foi paga, avise o contador para complementar.</Aviso>
                  )}
                </>
              )}
            </div>
          )}
          {cpfInfo && cpfInfo.doc === doc && (
            <p className="pequeno" style={{ color: nomeDiferente || cpfNovo ? "#b26a00" : "var(--ok, #2e7d32)" }}>
              {nomeDiferente ? <>⚠️ No {cpfInfo.tipo === "cadastro" ? "cadastro" : "última nota"}, este CPF é de <b>{cpfInfo.nome}</b> — o nome digitado é diferente.{" "}
                <button type="button" className="mini" onClick={() => setF((x) => ({ ...x, nome: cpfInfo.nome ?? x.nome }))}>Usar este nome</button></>
                : cpfNovo ? "🆕 CPF novo (não está no cadastro de pacientes nem em notas): confira o nome com o documento."
                : `✔ CPF de ${cpfInfo.nome} (${cpfInfo.tipo === "cadastro" ? "cadastro de pacientes" : "nota anterior"}).`}
            </p>
          )}
          {cnpjInfo && soNumeros(f.doc).length === 14 && <p className="pequeno" style={{ color: cnpjInfo.tipo === "ok" ? "var(--ok, #2e7d32)" : cnpjInfo.tipo === "alerta" ? "#b26a00" : "var(--perigo)" }}>{cnpjInfo.texto}</p>}
          {nfe && (
            <div className="painel" style={{ margin: "6px 0" }}>
              <b className="pequeno">🏷️ Dados da etiqueta da caixa da lente</b>
              <div className="grade g3" style={{ marginTop: 6 }}>
                <Campo rotulo="Nº de série (SN)"><input value={lente.serie} onChange={(e) => setLente({ ...lente, serie: e.target.value })} /></Campo>
                <Campo rotulo="Lote (se tiver)"><input value={lente.lote} onChange={(e) => setLente({ ...lente, lote: e.target.value })} /></Campo>
                <Campo rotulo="Validade"><input type="date" value={lente.validade} onChange={(e) => setLente({ ...lente, validade: e.target.value })} /></Campo>
                <Campo rotulo="Fabricação (se tiver)"><input type="date" value={lente.fabricacao} onChange={(e) => setLente({ ...lente, fabricacao: e.target.value })} /></Campo>
                <Campo rotulo="Registro ANVISA (se tiver)"><input value={lente.anvisa} onChange={(e) => setLente({ ...lente, anvisa: e.target.value })} /></Campo>
                <Campo rotulo="Código/modelo (REF)"><input value={lente.codigo} onChange={(e) => setLente({ ...lente, codigo: e.target.value })} /></Campo>
              </div>
            </div>
          )}
          <details open={nfe || faltavaNoCadastro || !pac} style={{ margin: "6px 0" }}>
            <summary className="pequeno">📍 Endereço e telefone {nfe ? "(obrigatório na nota de produto)" : pac && !faltavaNoCadastro ? "(do cadastro do paciente)" : "(opcional)"}</summary>
            <div className="grade g3" style={{ marginTop: 6 }}>
              <Campo rotulo="Telefone"><input inputMode="tel" value={end.tel} onChange={(e) => setEnd({ ...end, tel: e.target.value })} /></Campo>
              <Campo rotulo="CEP (preenche a rua sozinho)"><input inputMode="numeric" value={end.cep}
                onChange={(e) => { setEnd({ ...end, cep: e.target.value, ibge: "" }); if (soNumeros(e.target.value).length === 8) void buscarCEP(e.target.value, true); }} /></Campo>
              <Campo rotulo="Cidade / UF"><input value={end.cidade ? `${end.cidade}${end.uf ? " / " + end.uf : ""}` : ""} disabled placeholder="vem do CEP" /></Campo>
              <Campo rotulo="Rua" className="span2"><input value={end.logradouro} onChange={(e) => setEnd({ ...end, logradouro: e.target.value })} /></Campo>
              <Campo rotulo="Número"><input value={end.numero} onChange={(e) => setEnd({ ...end, numero: e.target.value })} /></Campo>
              <Campo rotulo="Complemento"><input value={end.complemento} onChange={(e) => setEnd({ ...end, complemento: e.target.value })} /></Campo>
              <Campo rotulo="Bairro" className="span2"><input value={end.bairro} onChange={(e) => setEnd({ ...end, bairro: e.target.value })} /></Campo>
            </div>
            {!nfe && soNumeros(end.cep).length === 8 && !end.ibge && <p className="pequeno muted">Conferindo o CEP… se não achar, a nota sai sem endereço (não impede de emitir).</p>}
            {pac && faltavaNoCadastro && !props.documento && <label className="check pequeno"><input type="checkbox" checked={salvarCadastro} onChange={(e) => setSalvarCadastro(e.target.checked)} /> Guardar no cadastro do paciente o que estava faltando</label>}
          </details>
          {!nfe && ehEmpresa && !bloqueioCnpj && (
            <label className="check"><input type="checkbox" checked={f.retem} onChange={(e) => setF({ ...f, retem: e.target.checked })} />
              Empresa/convênio que <b>retém impostos</b> (IR {String(irPct).replace(".", ",")}% + PIS/COFINS/CSLL 4,65%{issRet ? " + ISS 3%" : ""})</label>
          )}
          {nfe && valor > 0 && impostos && <p className="pequeno muted">ICMS {impostos.icms_aliquota ?? 0}% + fundo de pobreza {impostos.fcp_percentual ?? 0}%:
            {" "}{fmtMoeda(Math.round(valor * ((impostos.icms_aliquota ?? 0) + (impostos.fcp_percentual ?? 0))) / 100)} (destacado na nota; pago pela clínica, com desconto do ICMS da nota de compra).</p>}
          {!nfe && valor > 0 && <p className="pequeno muted">ISS 3%: {fmtMoeda(corta(valor, 3))} ({ret?.iss ? "retido e pago pelo convênio" : "pago pela clínica, não retido"}).
</p>}
          {!nfe && ret && (
            <div className="painel" style={{ margin: "6px 0", padding: 8 }}>
              <b className="pequeno">Impostos retidos pelo convênio</b>{" "}
              <span className="pequeno muted">{regra ? `(calculados ${regra === "arredondar" ? "ARREDONDANDO" : "CORTANDO"} os centavos, como este convênio faz)` : "(⚠️ convênio novo: confira com o demonstrativo antes de emitir)"}</span>
              <table className="tabela" style={{ marginTop: 4 }}><tbody>
                {IMPOSTOS_RET.map((k) => (
                  <tr key={k}><td>{k === "irrf" ? `IR (${String(irPct).replace(".", ",")}%)` : NOME_IMP[k]}</td>
                    <td style={{ textAlign: "right" }}>{editRet
                      ? <input inputMode="numeric" style={{ width: 110, textAlign: "right" }} value={ajRet[k] || mascaraValor(String(Math.round(ret.conta[k] * 100)))}
                          onChange={(e) => setAjRet((x) => ({ ...x, [k]: mascaraValor(e.target.value) }))} />
                      : <b>{fmtMoeda(ret[k])}</b>}
                      {ret[k] !== ret.conta[k] && <div className="pequeno muted">conta: {fmtMoeda(ret.conta[k])}</div>}</td></tr>
                ))}
                {ret.iss > 0 && <tr><td>ISS (3%) — retido e pago pelo convênio</td><td style={{ textAlign: "right" }}><b>{fmtMoeda(ret.iss)}</b></td></tr>}
                <tr><td><b>Líquido da nota</b></td><td style={{ textAlign: "right" }}><b>{fmtMoeda(ret.liquido)}</b></td></tr>
              </tbody></table>
              {podeConfirmar && (editRet
                ? <button type="button" className="mini" onClick={() => { setEditRet(false); setAjRet({ irrf: "", pis: "", cofins: "", csll: "" }); }}>Voltar para a conta do sistema</button>
                : <button type="button" className="mini" onClick={() => setEditRet(true)}>✏️ Ajustar ao demonstrativo do convênio</button>)}
              {editRet && <p className="pequeno muted">Digite os valores do demonstrativo. Só é aceita diferença de até 1 centavo da conta; fica registrado que foi ajustado.</p>}
            </div>
          )}
        </fieldset>
      )}
    </Modal>
  );
}

export function ResumoNota({ n }: { n: NotaFiscal }) {
  return (
    <div className="painel" style={{ marginTop: 8 }}>
      <div className="linha" style={{ justifyContent: "space-between" }}>
        <b>{n.tomador_nome}</b> <Etiqueta cor={STATUS_NOTA[n.status].cor}>{STATUS_NOTA[n.status].rotulo}</Etiqueta>
      </div>
      <div className="pequeno">{fmtDocumento(n.tomador_documento)} · {n.descricao} · <b>{fmtMoeda(n.valor)}</b>
        {n.numero_nfse && <> · {n.tipo === "nfe" ? "NF-e" : "NFS-e"} nº <b>{n.numero_nfse}</b></>}{n.ambiente === "homologacao" && <> · <Etiqueta cor="amarelo">teste</Etiqueta></>}</div>
      {n.mensagem && n.status === "erro" && <div className="pequeno" style={{ color: "var(--perigo)" }}>{n.mensagem}</div>}
      <div className="linha" style={{ marginTop: 6 }}>
        {n.url_pdf && <a className="botao mini" href={n.url_pdf} target="_blank" rel="noreferrer">📄 Abrir a nota (PDF{n.tipo === "nfe" ? " — DANFE" : ""})</a>}
        {n.url && <a className="botao mini" href={n.url} target="_blank" rel="noreferrer">🔎 Consultar no portal nacional</a>}
      </div>
    </div>
  );
}
