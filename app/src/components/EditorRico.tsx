// Editor de texto com formatação para os e-mails (pedido da dona, 02/12/2026): negrito, itálico, sublinhado,
// tamanho da letra, fonte, cor, marca-texto, MAIÚSCULAS/minúsculas, listas, alinhamento e limpar formatação.
// Usa o modo de edição do próprio navegador (contentEditable); o HTML sai em formato que os e-mails entendem.
import { useEffect, useRef, useState } from "react";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Texto simples → HTML do editor (linhas citadas com ">" ficam em cinza). */
export function textoParaHtml(texto: string): string {
  return texto.split("\n").map((l) => l.startsWith(">") ? `<span style="color:#777">${esc(l)}</span>` : esc(l)).join("<br>");
}

/** Tira do HTML colado/escrito o que não pode ir num e-mail (scripts, eventos, estilos de página do Word). */
export function limparHtml(html: string): string {
  const d = document.createElement("div");
  d.innerHTML = html;
  d.querySelectorAll("script,style,iframe,object,embed,form,input,button,select,textarea,meta,link,title,xml").forEach((n) => n.remove());
  d.querySelectorAll("*").forEach((n) => {
    for (const a of Array.from(n.attributes)) {
      const nome = a.name.toLowerCase();
      if (nome.startsWith("on") || nome === "class" || nome === "id" || nome.startsWith("data-") || nome === "contenteditable") n.removeAttribute(a.name);
      else if ((nome === "href" || nome === "src") && /^\s*(javascript|vbscript|data:text)/i.test(a.value)) n.removeAttribute(a.name);
    }
  });
  // comentários do Word (<!--[if ...]-->)
  const it = document.createNodeIterator(d, NodeFilter.SHOW_COMMENT);
  const coments: Node[] = []; let c: Node | null;
  while ((c = it.nextNode())) coments.push(c);
  coments.forEach((x) => x.parentNode?.removeChild(x));
  return d.innerHTML;
}

const TAMANHOS = [
  { v: "2", n: "Pequena" }, { v: "3", n: "Normal" }, { v: "4", n: "Média" }, { v: "5", n: "Grande" }, { v: "6", n: "Muito grande" },
];
const FONTES = ["Arial", "Calibri", "Times New Roman", "Georgia", "Verdana", "Courier New"];

export default function EditorRico({ htmlInicial, aoMudar, autoFocus }: {
  htmlInicial: string; aoMudar: (html: string, texto: string) => void; autoFocus?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const selecao = useRef<Range | null>(null);
  const [cor, setCor] = useState("#c00000");
  const [marca, setMarca] = useState("#ffff00");

  useEffect(() => {
    if (!ref.current) return;
    ref.current.innerHTML = htmlInicial;
    if (autoFocus) {
      ref.current.focus();
      const r = document.createRange(); r.setStart(ref.current, 0); r.collapse(true);
      const s = window.getSelection(); s?.removeAllRanges(); s?.addRange(r);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function avisar() {
    if (ref.current) aoMudar(ref.current.innerHTML, ref.current.innerText);
  }
  function guardarSelecao() {
    const s = window.getSelection();
    if (s && s.rangeCount && ref.current?.contains(s.anchorNode)) selecao.current = s.getRangeAt(0).cloneRange();
  }
  function voltarSelecao() {
    ref.current?.focus();
    if (selecao.current) { const s = window.getSelection(); s?.removeAllRanges(); s?.addRange(selecao.current); }
  }
  function cmd(nome: string, valor?: string) {
    voltarSelecao();
    document.execCommand("styleWithCSS", false, "false");
    document.execCommand(nome, false, valor);
    guardarSelecao();
    avisar();
  }
  function caixa(alta: boolean) {
    voltarSelecao();
    const s = window.getSelection();
    const t = s?.toString() ?? "";
    if (!t) return;
    document.execCommand("insertText", false, alta ? t.toLocaleUpperCase("pt-BR") : t.toLocaleLowerCase("pt-BR"));
    avisar();
  }
  function link() {
    voltarSelecao();
    const u = prompt("Endereço do link (ex.: www.site.com.br):");
    if (!u) return;
    cmd("createLink", /^(https?:|mailto:)/i.test(u) ? u : "https://" + u.trim());
  }
  function colar(e: React.ClipboardEvent) {
    const html = e.clipboardData.getData("text/html");
    if (!html) return; // texto simples: o navegador cola normal
    e.preventDefault();
    document.execCommand("insertHTML", false, limparHtml(html));
    avisar();
  }

  // onMouseDown + preventDefault: clicar no botão não tira a seleção do texto
  const B = ({ t, titulo, f, estilo }: { t: React.ReactNode; titulo: string; f: () => void; estilo?: React.CSSProperties }) => (
    <button type="button" className="mini" title={titulo} aria-label={titulo} style={{ minWidth: 30, ...estilo }}
      onMouseDown={(e) => e.preventDefault()} onClick={f}>{t}</button>
  );

  return (
    <div style={{ border: "1px solid var(--borda, #ccc)", borderRadius: 8, overflow: "hidden" }}>
      <div className="linha" style={{ flexWrap: "wrap", gap: 4, padding: 6, background: "var(--fundo-suave, #f4f6f8)", borderBottom: "1px solid var(--borda, #ddd)" }}>
        <select title="Fonte" style={{ width: "auto", padding: "2px 4px" }} onMouseDown={guardarSelecao}
          onChange={(e) => { cmd("fontName", e.target.value); e.target.value = ""; }} defaultValue="">
          <option value="" disabled>Fonte</option>
          {FONTES.map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
        </select>
        <select title="Tamanho da letra" style={{ width: "auto", padding: "2px 4px" }} onMouseDown={guardarSelecao}
          onChange={(e) => { cmd("fontSize", e.target.value); e.target.value = ""; }} defaultValue="">
          <option value="" disabled>Tamanho</option>
          {TAMANHOS.map((t) => <option key={t.v} value={t.v}>{t.n}</option>)}
        </select>
        <B t={<b>N</b>} titulo="Negrito (Ctrl+B)" f={() => cmd("bold")} />
        <B t={<i>I</i>} titulo="Itálico / inclinado (Ctrl+I)" f={() => cmd("italic")} />
        <B t={<u>S</u>} titulo="Sublinhado (Ctrl+U)" f={() => cmd("underline")} />
        <B t={<s>T</s>} titulo="Riscado" f={() => cmd("strikeThrough")} />
        <B t="AA" titulo="MAIÚSCULAS (selecione o texto)" f={() => caixa(true)} />
        <B t="aa" titulo="minúsculas (selecione o texto)" f={() => caixa(false)} />
        <label className="botao mini" title="Cor da letra" style={{ display: "inline-flex", alignItems: "center", gap: 3, cursor: "pointer" }}
          onMouseDown={guardarSelecao}>
          <span style={{ fontWeight: 700, color: cor, textDecoration: `underline 3px ${cor}` }}>A</span>
          <input type="color" value={cor} style={{ width: 22, height: 18, padding: 0, border: 0 }}
            onChange={(e) => { setCor(e.target.value); cmd("foreColor", e.target.value); }} />
        </label>
        <label className="botao mini" title="Marca-texto (cor de fundo)" style={{ display: "inline-flex", alignItems: "center", gap: 3, cursor: "pointer" }}
          onMouseDown={guardarSelecao}>
          <span style={{ background: marca, padding: "0 3px" }}>🖍</span>
          <input type="color" value={marca} style={{ width: 22, height: 18, padding: 0, border: 0 }}
            onChange={(e) => { setMarca(e.target.value); cmd("hiliteColor", e.target.value); }} />
        </label>
        <B t="• Lista" titulo="Lista com marcadores" f={() => cmd("insertUnorderedList")} />
        <B t="1. Lista" titulo="Lista numerada" f={() => cmd("insertOrderedList")} />
        <B t="⇤" titulo="Alinhar à esquerda" f={() => cmd("justifyLeft")} />
        <B t="↔" titulo="Centralizar" f={() => cmd("justifyCenter")} />
        <B t="⇥" titulo="Alinhar à direita" f={() => cmd("justifyRight")} />
        <B t="🔗" titulo="Colocar link no texto selecionado" f={link} />
        <B t="↶" titulo="Desfazer (Ctrl+Z)" f={() => cmd("undo")} />
        <B t="↷" titulo="Refazer (Ctrl+Y)" f={() => cmd("redo")} />
        <B t="⌫ Limpar" titulo="Tirar a formatação do texto selecionado" f={() => cmd("removeFormat")} />
      </div>
      <div ref={ref} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Mensagem"
        onInput={avisar} onKeyUp={guardarSelecao} onMouseUp={guardarSelecao} onBlur={guardarSelecao} onPaste={colar}
        style={{ minHeight: 260, maxHeight: "50vh", overflowY: "auto", padding: 10, outline: "none", background: "var(--fundo, #fff)",
          fontFamily: "Arial, Helvetica, sans-serif", fontSize: 14, lineHeight: 1.5, wordBreak: "break-word" }} />
    </div>
  );
}
