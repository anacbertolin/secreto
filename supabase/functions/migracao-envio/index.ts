// Envio diário da cópia do banco do Micrologos (sessão "Dados para migração", 04/12/2026).
// Quem chama: o programinha agendado no computador LUCIANO da clínica (C:\CopiaMicrologos\enviar_micrologos.ps1),
// que copia a pasta do Marcio (\\192.168.10.114\BdGelson) às 23h30 e envia os arquivos compactados.
//
// Publicada SEM exigir login (verify_jwt = false). A segurança vem de um token próprio, só deste envio:
//   MIGRACAO_ENVIO_TOKEN (Supabase → Edge Functions → Secrets), o mesmo valor guardado no computador da clínica
//   em C:\CopiaMicrologos\token.txt. O token NÃO dá acesso a nada além disto:
//   - devolve um endereço de envio assinado (vale 2 h) para UM arquivo em migracao-micrologos/diario/<data>/;
//   - só aceita os nomes dos arquivos do Micrologos e o aviso "pronto.json"; não lê, não lista e não apaga nada.
// 05/12/2026: o Marcio passou a deixar na pasta o BACKUP do Micrologos (.zip com os .FBK dentro). O programinha envia
//   o zip mais novo com o nome fixo MICROLOGOS-BACKUP.zip (o lado da nuvem é migracao/diario/preparar_copia.sh).
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const NOMES = /^(MLMASTER|SECURITY|MLCORREIO)\.FDB\.gz$|^MICROLOGOS-BACKUP\.zip$|^pronto\.json$/;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

function igual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Use POST", { status: 405 });
  const esperado = Deno.env.get("MIGRACAO_ENVIO_TOKEN") ?? "";
  if (esperado.length < 32 || !igual(req.headers.get("x-envio-token") ?? "", esperado)) {
    return new Response(JSON.stringify({ erro: "token inválido" }), { status: 401 });
  }
  const b = await req.json().catch(() => ({}));
  const arquivo = String(b.arquivo ?? ""), data = String(b.data ?? "");
  if (!NOMES.test(arquivo) || !DATA.test(data)) {
    return new Response(JSON.stringify({ erro: "arquivo ou data inválidos" }), { status: 400 });
  }
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const caminho = `diario/${data}/${arquivo}`;
  const { data: s, error } = await db.storage.from("migracao-micrologos").createSignedUploadUrl(caminho, { upsert: true });
  if (error || !s) return new Response(JSON.stringify({ erro: error?.message ?? "falhou" }), { status: 500 });
  return new Response(JSON.stringify({ caminho, url: s.signedUrl }), { headers: { "Content-Type": "application/json" } });
});
