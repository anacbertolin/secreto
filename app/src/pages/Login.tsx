import { useState, type FormEvent } from "react";
import { supabase, msgErro } from "../lib/supabase";
import { Aviso, Campo } from "../components/ui";
import { CLINICA } from "../lib/marca";
import { emailDoLogin } from "../lib/util";

// Usuário lembrado NESTE computador (pedido da dona, 02/12/2026): o navegador da sala do Luciano preenchia o login e a
// senha da Andrea (senha salva pelo Chrome). Com o usuário fixo, o atalho abre sempre no login do dono do computador;
// "Entrar com outro usuário" deixa qualquer pessoa (ex.: a administração) entrar ali sem apagar a lembrança.
const CHAVE_USUARIO = "consumed-usuario-deste-computador";

// Senha SEM o "salvar senha" do navegador (pedido da dona, 02/12/2026): o Chrome dos computadores da clínica guardava a
// senha de todo mundo e qualquer um entrava na conta do outro. O campo não é do tipo "senha" (o Chrome não o reconhece,
// não oferece salvar nem preencher); os pontinhos vêm do CSS. Navegador sem esse CSS usa o campo de senha comum.
const pontinhosOk = typeof CSS !== "undefined" && CSS.supports?.("-webkit-text-security", "disc");
function CampoSenha(props: { value: string; onChange: (v: string) => void; autoFocus?: boolean; required?: boolean }) {
  const [ver, setVer] = useState(false);
  const nome = useState(() => "acesso-" + Math.random().toString(36).slice(2))[0];
  return (
    <div style={{ position: "relative" }}>
      <input type={pontinhosOk ? "text" : "password"} name={nome} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
        data-lpignore="true" data-1p-ignore="true" data-form-type="other"
        style={{ width: "100%", paddingRight: 42, ...(pontinhosOk && !ver ? { WebkitTextSecurity: "disc" } as React.CSSProperties : {}) }}
        value={props.value} onChange={(e) => props.onChange(e.target.value)} required={props.required} autoFocus={props.autoFocus} />
      {pontinhosOk && (
        <button type="button" className="sutil" title={ver ? "Esconder a senha" : "Mostrar a senha"} onClick={() => setVer(!ver)}
          style={{ position: "absolute", right: 4, top: "50%", transform: "translateY(-50%)", padding: "2px 6px" }}>{ver ? "🙈" : "👁️"}</button>
      )}
    </div>
  );
}
const lerLembrado = () => { try { return localStorage.getItem(CHAVE_USUARIO) ?? ""; } catch { return ""; } };

export default function Login() {
  // Link pessoal/primeiro acesso (tela Equipe): ?u=<usuário>; senão, o usuário lembrado neste computador
  const [fixo, setFixo] = useState(() => (new URLSearchParams(window.location.search).get("u") ?? "").trim() || lerLembrado());
  const [lembrar, setLembrar] = useState(() => !!fixo || !!lerLembrado());
  const [login, setLogin] = useState(() => fixo);
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  // aviso de saída automática (1 hora sem uso)
  const [aviso] = useState(() => { try { const m = sessionStorage.getItem("consumed-motivo-saida"); sessionStorage.removeItem("consumed-motivo-saida"); return m ?? ""; } catch { return ""; } });
  const [enviando, setEnviando] = useState(false);
  const [esqueci, setEsqueci] = useState(false);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro("");
    const usuario = (fixo || login).trim();
    const { error } = await supabase.auth.signInWithPassword({ email: emailDoLogin(usuario), password: senha });
    if (error) {
      setErro(/Invalid login credentials/i.test(error.message)
        ? "Usuário ou senha incorretos."
        : msgErro(error));
    } else {
      try { if (lembrar) localStorage.setItem(CHAVE_USUARIO, usuario); else if (lerLembrado() === usuario) localStorage.removeItem(CHAVE_USUARIO); } catch { /* sem acesso */ }
    }
    setEnviando(false);
  }

  return (
    <div className="tela-login">
      <form className="caixa-login grade" onSubmit={entrar} autoComplete="off">
        <div style={{ textAlign: "center", marginBottom: 6 }}>
          <img src="/logo-escuro.png" alt={`${CLINICA.nome} · ${CLINICA.subtitulo}`} style={{ width: 240, maxWidth: "100%" }} />
          <p className="muted" style={{ margin: "10px 0 0" }}>Sistema da clínica · acesso da equipe</p>
        </div>
        <Aviso>{erro}</Aviso>
        {aviso && <Aviso tipo="info">{aviso}</Aviso>}
        {fixo ? (
          <div className="painel" style={{ padding: "8px 12px", textAlign: "center" }}>
            Entrando como <b>{fixo}</b>
            <div><button type="button" className="sutil pequeno" onClick={() => { setFixo(""); setLogin(""); setSenha(""); setLembrar(false); }}>
              Não é você? Entrar com outro usuário
            </button></div>
          </div>
        ) : (
          <Campo rotulo="Usuário (ou e-mail da administração)">
            <input type="text" name="usuario-consumed" autoComplete="off" data-lpignore="true" data-1p-ignore="true" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={login} onChange={(e) => setLogin(e.target.value)} required autoFocus />
          </Campo>
        )}
        <Campo rotulo="Senha">
          <CampoSenha value={senha} onChange={setSenha} required autoFocus={!!fixo} />
        </Campo>
        <label className="check pequeno">
          <input type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} /> Este computador é meu: lembrar meu usuário aqui
        </label>
        <button className="primario grande" disabled={enviando}>{enviando ? "Entrando…" : "Entrar"}</button>
        <button type="button" className="sutil" onClick={() => setEsqueci(!esqueci)}>Esqueci minha senha / primeiro acesso</button>
        {esqueci && (
          <Aviso tipo="info">
            Peça à administração da clínica uma <b>senha temporária</b> (tela Cadastros → Equipe).
            No primeiro acesso o sistema pede para você criar a sua própria senha.
          </Aviso>
        )}
      </form>
    </div>
  );
}

export function TrocarSenha({ obrigatoria }: { obrigatoria?: boolean }) {
  const [s1, setS1] = useState("");
  const [s2, setS2] = useState("");
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro("");
    if (s1.length < 8) return setErro("A senha precisa ter pelo menos 8 caracteres.");
    if (s1 !== s2) return setErro("As duas senhas não são iguais.");
    const { error } = await supabase.auth.updateUser({ password: s1, data: { trocar_senha: false } });
    if (error) return setErro(/different from the old/i.test(error.message) ? "A nova senha deve ser diferente da temporária." : msgErro(error));
    setOk("Senha alterada com sucesso.");
    setS1("");
    setS2("");
  }

  const form = (
    <form className={obrigatoria ? "caixa-login grade" : "painel grade"} style={{ maxWidth: 420 }} onSubmit={salvar}>
      <h2>{obrigatoria ? "Crie sua senha" : "Trocar minha senha"}</h2>
      {obrigatoria && <p className="muted" style={{ margin: 0 }}>Este é seu primeiro acesso (ou sua senha foi redefinida). Crie uma senha pessoal, que só você saiba.</p>}
      <Aviso>{erro}</Aviso>
      <Aviso tipo="ok">{ok}</Aviso>
      <Campo rotulo="Nova senha (mínimo 8 caracteres)">
        <CampoSenha value={s1} onChange={setS1} required />
      </Campo>
      <Campo rotulo="Repita a nova senha">
        <CampoSenha value={s2} onChange={setS2} required />
      </Campo>
      <button className="primario">Salvar senha</button>
      {obrigatoria && <button type="button" className="sutil" onClick={() => supabase.auth.signOut({ scope: "local" })}>Sair</button>}
    </form>
  );
  return obrigatoria ? <div className="tela-login">{form}</div> : form;
}
