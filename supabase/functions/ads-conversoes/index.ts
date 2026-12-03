// Entrega ao Google Ads (upload programado por HTTPS, 1x por dia) as conversões "Consulta marcada (sistema)":
// cliques de anúncio (gclid) cuja conversa no WhatsApp da Central virou consulta marcada. Migração 0344.
// Publicada SEM login (quem chama é o Google). Protegida pela chave no endereço (?chave=...), guardada em
// interno.ads_conversoes_chave. Sai só gclid + data/hora: nenhum dado de paciente.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

Deno.serve(async (req) => {
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("Método não permitido", { status: 405 });
  const chave = new URL(req.url).searchParams.get("chave") ?? "";
  if (!/^[0-9a-f]{36}$/.test(chave)) return new Response("Não autorizado", { status: 401 });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const { data, error } = await db.rpc("ads_conversoes_csv", { p_chave: chave });
  if (error) {
    const negado = /chave inv/i.test(error.message);
    return new Response(negado ? "Não autorizado" : "Erro", { status: negado ? 401 : 500 });
  }
  return new Response(req.method === "HEAD" ? null : String(data ?? ""), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="conversoes-consumed.csv"',
      "Cache-Control": "no-store",
    },
  });
});
