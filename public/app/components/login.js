// Household password screen. Shown when the server says a login is needed.
import { html, useState, useRef, useEffect } from '../h.js';
import { login } from '../state.js';

export function Login() {
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const input = useRef();
  useEffect(() => input.current?.focus(), []);

  async function submit(e) {
    e.preventDefault();
    if (!pw || busy) return;
    setBusy(true); setErr('');
    try { await login(pw); } catch (ex) {
      if (ex.code === 'bad_password' || ex.status === 401) setErr('That password is not right. Please try again.');
      else if (ex.code === 'rate_limited' || ex.status === 429) {
        const wait = Number(ex.data?.retryAfter);
        setErr(`Too many tries. Please wait ${wait > 0 ? `${Math.ceil(wait / 60)} minute${wait > 60 ? 's' : ''}` : 'a minute'} and try again.`);
      } else setErr(ex.message);
      setBusy(false);
      input.current?.select();
    }
  }

  return html`<main class="center-screen" id="main">
    <form class="card login" onSubmit=${submit}>
      <div class="logo big" aria-hidden="true">🛍️</div>
      <h1>Welcome to Jhola</h1>
      <p class="muted">Enter the family password to continue.</p>
      <label class="field">
        <span>Password</span>
        <input ref=${input} type="password" autocomplete="current-password" value=${pw}
          onInput=${(e) => setPw(e.currentTarget.value)} aria-invalid=${err ? 'true' : 'false'} aria-describedby="login-err" />
      </label>
      <div id="login-err" role="alert" class=${err ? 'note bad' : 'sr-only'}>${err}</div>
      <button class="btn primary big wide" type="submit" disabled=${busy || !pw}>${busy ? 'Checking…' : 'Open Jhola'}</button>
    </form>
  </main>`;
}
