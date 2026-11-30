// Campo de texto com sugestões do que já foi digitado antes (pedido do Dr. Gelson, 30/11/2026).
// As sugestões vêm da função public.sugestoes(chave) (migração 0252): lista fechada de campos administrativos,
// SECURITY INVOKER (cada pessoa só vê valores de linhas que já pode ver). NUNCA usar em campos de prontuário,
// diagnóstico, medicação, nome/CPF/telefone/e-mail de paciente, senhas, valores ou buscas (LGPD).
// Uso: troque <input value={x} onChange={(e) => setX(e.target.value)} /> por
//      <CampoSugestao chave="caixa.despesa_motivo" value={x} onChange={setX} />
import { useEffect, useState, type InputHTMLAttributes } from "react";
import { supabase } from "../lib/supabase";

interface Sugestao { valor: string; vezes: number }

const cache = new Map<string, Promise<Sugestao[]>>();
function carregar(chave: string): Promise<Sugestao[]> {
  let p = cache.get(chave);
  if (!p) {
    p = Promise.resolve(supabase.rpc("sugestoes", { p_campo: chave }))
      .then(({ data }) => (data ?? []) as Sugestao[])
      .catch(() => [] as Sugestao[]);
    cache.set(chave, p);
    setTimeout(() => cache.delete(chave), 5 * 60_000); // recarrega depois de 5 min
  }
  return p;
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  /** chave da lista fechada em public.sugestoes (ex.: "caixa.despesa_motivo") */
  chave: string;
  value: string;
  onChange: (v: string) => void;
};

export function CampoSugestao({ chave, value, onChange, onFocus, onBlur, onKeyDown, ...resto }: Props) {
  const [lista, setLista] = useState<Sugestao[]>([]);
  const [aberto, setAberto] = useState(false);
  const [marcado, setMarcado] = useState(0);
  useEffect(() => { let vivo = true; carregar(chave).then((l) => vivo && setLista(l)); return () => { vivo = false; }; }, [chave]);

  const termo = semAcento((value ?? "").trim());
  const sugestoes = termo.length < 2 || resto.disabled ? [] : (() => {
    const inicio: string[] = [], contem: string[] = [];
    for (const s of lista) {
      const n = semAcento(s.valor);
      if (n === termo) continue;
      if (n.startsWith(termo) || n.split(/[\s/,.;:()-]+/).some((p) => p.startsWith(termo))) inicio.push(s.valor);
      else if (n.includes(termo)) contem.push(s.valor);
      if (inicio.length >= 8) break;
    }
    return [...inicio, ...contem].slice(0, 8);
  })();

  function escolher(v: string) { onChange(v); setAberto(false); setMarcado(0); }

  return (
    <div style={{ position: "relative" }}>
      <input {...resto} value={value} autoComplete="off"
        onChange={(e) => { onChange(e.target.value); setAberto(true); setMarcado(0); }}
        onFocus={(e) => { setAberto(true); onFocus?.(e); }}
        onBlur={(e) => { setTimeout(() => setAberto(false), 150); onBlur?.(e); }}
        onKeyDown={(e) => {
          if (aberto && sugestoes.length) {
            if (e.key === "ArrowDown") { e.preventDefault(); setMarcado((m) => Math.min(m + 1, sugestoes.length - 1)); return; }
            if (e.key === "ArrowUp") { e.preventDefault(); setMarcado((m) => Math.max(m - 1, 0)); return; }
            if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); escolher(sugestoes[Math.min(marcado, sugestoes.length - 1)]); return; }
            if (e.key === "Escape") { setAberto(false); return; }
          }
          onKeyDown?.(e);
        }} />
      {aberto && sugestoes.length > 0 && (
        <div style={{ position: "absolute", zIndex: 20, left: 0, right: 0, minWidth: 200, top: "100%", background: "var(--fundo, #fff)",
          border: "1px solid var(--borda, #ddd)", borderRadius: 6, boxShadow: "0 4px 12px rgba(0,0,0,.12)", maxHeight: 260, overflowY: "auto",
          color: "var(--texto, inherit)", fontWeight: 400, fontSize: "0.95rem" }}>
          {sugestoes.map((s, i) => (
            <div key={s} onMouseDown={(e) => { e.preventDefault(); escolher(s); }} onMouseEnter={() => setMarcado(i)}
              style={{ padding: "8px 10px", cursor: "pointer", background: i === marcado ? "var(--destaque-suave, #eef4ff)" : undefined }}>
              {s}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
