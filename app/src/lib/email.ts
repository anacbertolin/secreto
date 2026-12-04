// E-mail da clínica (migração 0190, função Edge "email")
import { useEffect, useState } from "react";
import { supabase, SUPABASE_URL, SUPABASE_CHAVE } from "./supabase";

export interface CaixaEmail {
  id: string; endereco: string; nome: string; descricao: string | null; tipo: "setor" | "medico" | "geral" | "triagem";
  profissional_id: string | null; funcoes: string[]; assinatura: string | null; remetente: string | null; ordem: number; ativo: boolean;
}
export interface ConversaEmail {
  id: string; caixa_id: string; assunto: string | null; contato: string | null; previa: string | null;
  ultima_mensagem_em: string | null; ultima_recebida_em: string | null; ultima_enviada_em: string | null;
  nao_lida: boolean; arquivada: boolean; responsavel_id: string | null; qtd_mensagens: number; tem_anexo: boolean;
  alerta: "alto" | "atencao" | null; excluida_em?: string | null;
  origem?: "hotmail" | "gmail" | "principal" | null; triagem?: "pendente" | "regra" | "claude" | "manual" | null; triagem_motivo?: string | null;
}
export interface AnexoEmail { nome: string; tipo: string; tamanho: number }
export interface MensagemEmail {
  id: string; conversa_id: string; direcao: "recebida" | "enviada"; de: string | null; para: string | null; cc: string | null;
  assunto: string | null; texto: string | null; html: string | null; anexos: AnexoEmail[]; quando: string; enviado_por: string | null;
  alerta: { nivel: "alto" | "atencao"; motivo: string }[];
}
export interface SpamEmail { gmail_id: string; de: string | null; para: string | null; assunto: string | null; previa: string; quando: string; caixas: string[] }
export interface Contagem { caixa_id: string; nao_lidas: number; sem_resposta: number }

async function cabecalhos(): Promise<Record<string, string>> {
  const { data: s } = await supabase.auth.getSession();
  return { Authorization: `Bearer ${s.session?.access_token ?? ""}`, apikey: SUPABASE_CHAVE };
}

/** Chama a função "email" e devolve a resposta (ou lança erro em português). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function email<T = any>(acao: string, dados: Record<string, unknown> = {}): Promise<T> {
  const r = await fetch(`${SUPABASE_URL}/functions/v1/email`, {
    method: "POST", headers: { ...(await cabecalhos()), "Content-Type": "application/json" },
    body: JSON.stringify({ acao, ...dados }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro ?? "Não foi possível falar com o e-mail da clínica.");
  return j as T;
}

export async function enviarEmail(campos: Record<string, string>, arquivos: File[]): Promise<{ conversa_id: string }> {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  for (const f of arquivos) fd.append("arquivos", f, f.name);
  const r = await fetch(`${SUPABASE_URL}/functions/v1/email`, { method: "POST", headers: await cabecalhos(), body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro ?? (r.status === 413 ? "Anexos grandes demais (máximo 25 MB por e-mail)." : "Não foi possível enviar o e-mail."));
  return j;
}

/** Busca o arquivo do anexo (o tipo vem acertado pelo nome, para o navegador saber mostrar PDF/foto). */
export async function lerAnexo(mensagemId: string, indice: number, nome: string): Promise<Blob> {
  const r = await fetch(`${SUPABASE_URL}/functions/v1/email`, {
    method: "POST", headers: { ...(await cabecalhos()), "Content-Type": "application/json" },
    body: JSON.stringify({ acao: "anexo", mensagem_id: mensagemId, indice }),
  });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error(j.erro ?? "Não foi possível abrir o anexo.");
  }
  const b = await r.blob();
  const tipo = tipoPrevia(nome, b.type);
  return tipo && b.type !== tipo ? new Blob([b], { type: tipo }) : b;
}

/** Tipo que o navegador consegue mostrar sem baixar (PDF ou foto); null = só baixando. (04/12) */
export function tipoPrevia(nome: string, tipo?: string | null): string | null {
  const t = (tipo ?? "").toLowerCase(), ext = (nome.split(".").pop() ?? "").toLowerCase();
  if (t === "application/pdf" || ext === "pdf") return "application/pdf";
  if (/^image\/(png|jpe?g|gif|webp|bmp)$/.test(t)) return t.replace("jpg", "jpeg");
  const img: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", bmp: "image/bmp" };
  return img[ext] ?? null;
}

export async function abrirAnexo(mensagemId: string, indice: number, nome: string): Promise<void> {
  const url = URL.createObjectURL(await lerAnexo(mensagemId, indice, nome));
  const a = document.createElement("a");
  a.href = url; a.download = nome; a.target = "_blank"; a.rel = "noopener";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Baixa um anexo e devolve como "data:" (para mostrar imagens embutidas no corpo do e-mail). */
export async function anexoComoDataUrl(mensagemId: string, indice: number): Promise<string> {
  const r = await fetch(`${SUPABASE_URL}/functions/v1/email`, {
    method: "POST", headers: { ...(await cabecalhos()), "Content-Type": "application/json" },
    body: JSON.stringify({ acao: "anexo", mensagem_id: mensagemId, indice }),
  });
  if (!r.ok) throw new Error("imagem indisponível");
  const blob = await r.blob();
  return await new Promise<string>((ok, falha) => {
    const fr = new FileReader();
    fr.onload = () => ok(String(fr.result)); fr.onerror = () => falha(fr.error);
    fr.readAsDataURL(blob);
  });
}

/** Imagens "grudadas" no e-mail (cid:...): qual anexo é cada uma. Pelo nome do arquivo, ex.: cid:filesQi0.PNG → i0.PNG. */
export function imagensEmbutidas(html: string | null, anexos: AnexoEmail[]): Map<string, number> {
  const mapa = new Map<string, number>();
  if (!html || !/cid:/i.test(html)) return mapa;
  const cids = new Set([...html.matchAll(/cid:([^"'\s>)]+)/gi)].map((x) => x[1]));
  for (const cid of cids) {
    const base = decodeURIComponent(cid).split("@")[0].toLowerCase();
    const i = anexos.findIndex((a) => {
      if (!/^image\//i.test(a.tipo) && !/\.(png|jpe?g|gif|bmp|webp)$/i.test(a.nome)) return false;
      const nome = a.nome.toLowerCase(), semExt = nome.replace(/\.[^.]+$/, "");
      return base === nome || base.endsWith(nome) || nome.startsWith(base) || base === semExt || base.endsWith(semExt);
    });
    if (i >= 0) mapa.set(cid, i);
  }
  return mapa;
}

/** Só o nome de "Fulano <fulano@x.com>" (ou o e-mail, se não tiver nome). */
export function nomeContato(s: string | null): string {
  if (!s) return "—";
  const m = s.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>/);
  if (m) return m[1].trim() || m[2];
  return s.split(",")[0].trim();
}
export function emailsDe(s: string | null): string[] {
  return [...(s ?? "").matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)].map((x) => x[0].toLowerCase());
}

/** Total de e-mails não lidos nas caixas que a pessoa vê (para o menu). */
export function useEmailNaoLidas(ligado: boolean): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!ligado) return;
    let vivo = true;
    const ler = async () => {
      const { data } = await supabase.rpc("email_contagem");
      if (vivo && data) setN((data as Contagem[]).reduce((s, c) => s + Number(c.nao_lidas), 0));
    };
    ler();
    const t = setInterval(ler, 60_000);
    return () => { vivo = false; clearInterval(t); };
  }, [ligado]);
  return n;
}
