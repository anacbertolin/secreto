// Recebe do script do Google Ads (Ferramentas → Scripts, 1x por dia) o gasto por dia × campanha × cidade e grava em
// public.ads_custos (migração 0357). Sem login do Supabase (quem chama é o Google). Endereço:
//   POST .../functions/v1/ads-custos/<chave>   corpo: {"linhas":[{dia, campanha_id, campanha_nome, loc_id, cliques, impressoes, custo, conversoes}]}
// A chave é a mesma das conversões (interno.ads_conversoes_chave), nunca no repositório.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Método não permitido", { status: 405 });
  const chave = new URL(req.url).pathname.match(/\/([0-9a-f]{36})(\/|$)/)?.[1] ?? "";
  if (!chave) return new Response("Não autorizado", { status: 401 });
  let corpo: { linhas?: unknown };
  try { corpo = await req.json(); } catch { return new Response("JSON inválido", { status: 400 }); }
  if (!Array.isArray(corpo?.linhas)) return new Response("Faltam as linhas", { status: 400 });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const { data, error } = await db.rpc("ads_custos_gravar", { p_chave: chave, p_linhas: corpo.linhas });
  if (error) {
    const negado = /chave inv/i.test(error.message);
    return new Response(negado ? "Não autorizado" : `Erro: ${error.message}`, { status: negado ? 401 : 400 });
  }
  return Response.json({ gravadas: data });
});
