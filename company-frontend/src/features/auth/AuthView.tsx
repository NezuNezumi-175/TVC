import { useEffect, useState, type FormEvent } from "react";
import { authStatus, bootstrapCompany, loadDemoAccounts, loginCompany, type CompanySession, type DemoAccount } from "../../shared/api/company-api";
export function AuthView({ roomId, onAuthenticated }: { roomId: string; onAuthenticated: (session: CompanySession) => void }) {
  const [setupAvailable, setSetupAvailable] = useState(false), [mode, setMode] = useState<"login" | "setup">("login"), [loading, setLoading] = useState(false), [error, setError] = useState("");
  const [accounts, setAccounts] = useState<DemoAccount[]>([]), [email, setEmail] = useState(""), [password, setPassword] = useState("");
  useEffect(() => {
    let active = true;
    void loadDemoAccounts(roomId).then((demo) => {
      if (active) setAccounts(demo.enabled ? demo.accounts : []);
    }).catch(() => { if (active) { setAccounts([]); setError("公開デモアカウントを読み込めません。社内ログインは続けて利用できます。"); } });
    void authStatus(roomId).then((status) => {
      if (active) { setSetupAvailable(status.available); if (status.available) setMode("setup"); }
    }).catch(() => { if (active) setSetupAvailable(false); });
    return () => { active = false; };
  }, [roomId]);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setLoading(true); setError("");
    const data = new FormData(event.currentTarget);
    try {
      const session = mode === "setup"
        ? await bootstrapCompany(roomId, String(data.get("email")), String(data.get("name")), String(data.get("password")), String(data.get("setupKey")))
        : await loginCompany(roomId, String(data.get("email")), String(data.get("password")));
      onAuthenticated(session);
    } catch (e) { setError(e instanceof Error ? e.message : "ログインできませんでした"); }
    finally { setLoading(false); }
  };
  return <main className="auth-page"><header className="auth-brand"><span className="brand-mark">N</span><span><b>NTC西日本</b><small>SECURITY WORKSPACE</small></span></header><div className="auth-layout"><section className="auth-card"><div className="auth-emblem">{mode === "setup" ? "✦" : "N"}</div><p className="company-eyebrow">NTC WEST JAPAN · TVC SECURITY</p><h1>{mode === "setup" ? "管理者アカウントを作成" : "社内ポータルへログイン"}</h1><p className="auth-description">{mode === "setup" ? "NTC西日本のルーム別業務ポータルを初期設定します。" : "NTC西日本の社内アカウントでログインしてください。"}</p><div className="auth-room"><i/> ROOM {roomId.toUpperCase()}</div>{error && <p className="company-error" role="alert">{error}</p>}<form onSubmit={(event) => void submit(event)}>{mode === "setup" && <label>氏名<input name="name" autoComplete="name" required placeholder="例：山田 太郎"/></label>}<label>メールアドレス<input name="email" type="email" autoComplete="username" required placeholder="name@company.com" value={email} onChange={(event) => setEmail(event.target.value)}/></label><label>パスワード<input name="password" type="password" autoComplete={mode === "setup" ? "new-password" : "current-password"} minLength={mode === "setup" ? 12 : undefined} required placeholder={mode === "setup" ? "12文字以上" : "パスワード"} value={password} onChange={(event) => setPassword(event.target.value)}/></label>{mode === "setup" && <label>初期設定キー<input name="setupKey" type="password" autoComplete="off" required placeholder="Worker管理者から受け取ったキー"/></label>}<button className="button-primary" disabled={loading}>{loading ? "確認中…" : mode === "setup" ? "管理者を作成して開始" : "ログイン"}<b>→</b></button></form>{setupAvailable && mode === "login" && <button className="auth-switch" onClick={() => setMode("setup")}>初期管理者を設定</button>}<div className="auth-footnote"><span>▣</span>この接続は保護されています</div></section>{accounts.length > 0 && <aside className="demo-account-panel"><div className="demo-heading"><div><span>DEMO ACCOUNTS</span><h2>サンプルアカウント</h2></div><span className="demo-lock">DEMO</span></div><p>アカウントを選ぶとログイン情報を入力できます。</p><div className="demo-account-list">{accounts.map((account) => <button className="demo-account" key={account.email} onClick={() => { setEmail(account.email); setPassword(account.password); setMode("login"); setError(""); }}><span className={`demo-avatar role-${account.role}`}>{account.name.slice(0, 1)}</span><span className="demo-account-info"><span className="demo-account-title"><b>{account.name}</b><i>{account.roleLabel}</i></span><small>アカウント <code>{account.email}</code></small><small>パスワード <code>{account.password}</code></small></span><span className="demo-fill">入力 →</span></button>)}</div><small className="demo-notice">デモ用アカウントです。ログイン情報はこの画面を利用する人に公開されています。</small></aside>}</div><footer className="auth-footer">NTC西日本 · TVC SECURITY WORKSPACE · ROOM {roomId.toUpperCase()}</footer></main>;
}
