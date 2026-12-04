// Entrega ao Google Ads (upload programado por HTTPS, 1x por dia) as conversões "Consulta marcada (sistema)":
// cliques de anúncio (gclid) cuja conversa no WhatsApp da Central virou consulta marcada. Migração 0344.
// Publicada SEM login do Supabase (quem chama é o Google). Endereço para o Google:
//   .../functions/v1/ads-conversoes/<chave>/conversoes.csv   (usuário/senha pedidos pelo Google: qualquer valor)
// A chave fica em interno.ads_conversoes_chave (nunca no repositório). Também aceita ?chave= ou a chave como senha (Basic),
// mas o cabeçalho Authorization nem sempre chega à função. Sai só gclid + data/hora: nenhum dado de paciente.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

Deno.serve(async (req) => {
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("Método não permitido", { status: 405 });
  const url = new URL(req.url);
  // chave dentro do caminho (.../ads-conversoes/<chave>/conversoes.csv), no ?chave= ou como senha (Basic)
  let chave = url.pathname.match(/\/([0-9a-f]{36})\//)?.[1] ?? url.searchParams.get("chave") ?? "";
  const auth = req.headers.get("authorization") ?? "";
  if (!chave && auth.toLowerCase().startsWith("basic ")) {
    try {
      const [usuario, senha] = atob(auth.slice(6).trim()).split(":");
      // aceita a chave como senha (usuário "consumed") ou, se o Google trocar a ordem, como usuário
      chave = /^[0-9a-f]{36}$/.test(senha ?? "") ? senha : (usuario ?? "");
    } catch { /* cabeçalho inválido */ }
  }
  const negar = () => new Response("Não autorizado", {
    status: 401, headers: {
      "WWW-Authenticate": 'Basic realm="conversoes", charset="UTF-8"',
      "X-Autenticacao-Recebida": auth ? auth.split(" ")[0].toLowerCase() : "nenhuma",
    },
  });
  if (!/^[0-9a-f]{36}$/.test(chave)) return negar();

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const { data, error } = await db.rpc("ads_conversoes_csv", { p_chave: chave });
  if (error) {
    const negado = /chave inv/i.test(error.message);
    return negado ? negar() : new Response("Erro", { status: 500 });
  }
  return new Response(req.method === "HEAD" ? null : String(data ?? ""), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="conversoes-consumed.csv"',
      "Cache-Control": "no-store",
    },
  });
});
