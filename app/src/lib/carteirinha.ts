// Formato da carteirinha por convênio (migração 0232, tirado do histórico da Micrologos): quantos números cada convênio usa.
import { supabase } from "./supabase";

let cache: Promise<Map<string, number[]>> | null = null;

export function formatosCarteirinha() {
  if (!cache) {
    cache = Promise.resolve(supabase.from("convenio_carteirinha").select("convenio_id, digitos")).then((r) =>
      new Map(((r.data ?? []) as { convenio_id: string; digitos: number[] }[]).map((x) => [x.convenio_id, x.digitos])));
  }
  return cache;
}

/** Mensagem de erro se a carteirinha não tem a quantidade de números do convênio; null se está ok (ou sem regra). */
export async function conferirCarteirinha(convenioId: string | null | undefined, numero: string | null | undefined): Promise<string | null> {
  if (!convenioId || !numero?.trim()) return null;
  const dig = (await formatosCarteirinha()).get(convenioId);
  const n = numero.replace(/\D/g, "").length;
  if (!dig || dig.includes(n)) return null;
  return `A carteirinha tem ${n} números, mas a deste convênio tem ${dig.join(" ou ")}. Confira com o cartão do paciente.`;
}
