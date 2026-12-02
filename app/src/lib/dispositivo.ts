// Código deste computador/navegador para a trava "acesso só da clínica" (migração 0300). Fica guardado neste navegador;
// o banco guarda só uma impressão (hash) dele. Apagar os dados do navegador = computador novo (pede liberação de novo).
const CHAVE = "consumed-dispositivo";

export function codigoDoComputador(): string {
  try {
    let c = localStorage.getItem(CHAVE);
    if (!c || c.length < 32) {
      const b = new Uint8Array(24);
      crypto.getRandomValues(b);
      c = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
      localStorage.setItem(CHAVE, c);
    }
    return c;
  } catch {
    return "";
  }
}

/** Descrição curta para a administração reconhecer o computador: "Windows · Chrome" */
export function descricaoDoComputador(): string {
  const ua = navigator.userAgent;
  const so = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Mac/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Outro";
  const nav = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  return `${so} · ${nav}`;
}
