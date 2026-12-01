// Print colado (Ctrl+V) ou arrastado: pega a imagem/arquivo da área de transferência mesmo quando ela não vem em "files"
// (Win+Shift+S, Print Screen, Ferramenta de Captura) e dá um nome legível ao print (pedido da dona, 01/12/2026).
export function arquivoDaTransferencia(dt: DataTransfer | null): File | null {
  if (!dt) return null;
  let f: File | null = Array.from(dt.files ?? [])[0] ?? null;
  if (!f) for (const it of Array.from(dt.items ?? [])) { if (it.kind === "file") { f = it.getAsFile(); if (f) break; } }
  if (f && f.type.startsWith("image/") && (!f.name || /^image\.\w+$/i.test(f.name))) {
    const h = new Date(); const ext = (f.type.split("/")[1] || "png").replace("jpeg", "jpg");
    f = new File([f], `print-${String(h.getHours()).padStart(2, "0")}h${String(h.getMinutes()).padStart(2, "0")}.${ext}`, { type: f.type });
  }
  return f;
}

/** Ctrl+V em qualquer lugar da tela (fora de outros campos de texto) entrega o arquivo colado */
export function ouvirColar(campo: () => HTMLElement | null, aoColar: (f: File) => void): () => void {
  const fn = (e: ClipboardEvent) => {
    if (e.defaultPrevented) return;
    const alvo = e.target as HTMLElement | null;
    if (alvo && alvo !== campo() && (alvo.tagName === "INPUT" || alvo.tagName === "TEXTAREA" || alvo.isContentEditable)) return;
    const f = arquivoDaTransferencia(e.clipboardData);
    if (f) { e.preventDefault(); aoColar(f); }
  };
  document.addEventListener("paste", fn);
  return () => document.removeEventListener("paste", fn);
}
