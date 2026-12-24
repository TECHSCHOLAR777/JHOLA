// Sign-in screens: "Connect your TinyFish key" (byok) or the household password (password mode).
import { html, useState, useRef, useEffect } from '../h.js';
import { useStore, login, connectKey } from '../state.js';

export function Login() {
  const { me } = useStore();
  return me.authMode === 'byok' ? html`<${KeyConnect} />` : html`<${PasswordLogin} />`;
}

const waitText = (ex) => {
  const s = Number(ex.data?.retryAfter);
  const min = s > 0 ? Math.ceil(s / 60) : 1;
  return `Too many tries. Please wait ${min} minute${min > 1 ? 's' : ''} and try again.`;
};

// Steps verified against docs.tinyfish.ai/authentication. Also shown from the Family page.
export const KeySteps = () => html`<ol class="steps">
  <li>Open <a href="https://agent.tinyfish.ai/api-keys" target="_blank" rel="noopener noreferrer">agent.tinyfish.ai/api-keys</a> and sign in or sign up.</li>
  <li>Click <b>Create API Key</b>.</li>
  <li>Copy it right away. It is shown only once.</li>
  <li>Paste it below.</li>
</ol>
<p class="muted small">Lost it? Create a new one on the same page.
  ${' '}<a href="https://docs.tinyfish.ai/authentication" target="_blank" rel="noopener noreferrer">More about TinyFish keys</a></p>`;

function KeyConnect() {
  const [key, setKey] = useState('');
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const input = useRef();
  useEffect(() => input.current?.focus(), []);

  async function submit(e) {
    e.preventDefault();
    const k = key.trim();
    if (!k || busy) return;
    setBusy(true); setErr('');
    try { await connectKey(k, remember); } catch (ex) {
      if (ex.code === 'bad_key' || ex.status === 401) setErr("That key didn't work. Check you copied all of it.");
      else if (ex.code === 'rate_limited' || ex.status === 429) setErr(waitText(ex));
      else if (ex.code === 'upstream' || ex.status === 502) setErr('TinyFish is not answering right now. Please try again in a few minutes.');
      else setErr(ex.message);
      setBusy(false);
    }
  }

  return html`<main class="center-screen" id="main">
    <form class="card login key-login" onSubmit=${submit}>
      <div class="logo big" aria-hidden="true">🛍️</div>
      <h1>Connect your TinyFish key</h1>
      <p>Jhola uses TinyFish browser agents to check prices. They are billed to your own TinyFish account.</p>
      <${KeySteps} />
      <label class="field"><span>Your TinyFish API key</span>
        <span class="key-input">
          <input ref=${input} type=${show ? 'text' : 'password'} autocomplete="off" autocapitalize="off" spellcheck="false"
            value=${key} onInput=${(e) => setKey(e.currentTarget.value)} aria-invalid=${err ? 'true' : 'false'} aria-describedby="key-err key-note" />
          <button type="button" class="btn ghost small" aria-pressed=${show ? 'true' : 'false'} onClick=${() => setShow(!show)}>${show ? 'Hide' : 'Show'}</button>
        </span>
      </label>
      <label class="check"><input type="checkbox" checked=${remember} onChange=${(e) => setRemember(e.currentTarget.checked)} />
        <span>Remember on this device</span></label>
      <div id="key-err" role="alert" class=${err ? 'note bad' : 'sr-only'}>${err}</div>
      <button class="btn primary big wide" type="submit" disabled=${busy || !key.trim()}>${busy ? 'Checking…' : 'Connect'}</button>
      <p id="key-note" class="muted small">Your key goes only to this Jhola server, which uses it to talk to TinyFish. The server never saves it.
        ${remember ? ' It stays in this browser until you disconnect.' : ' It is forgotten when you close this browser.'}</p>
    </form>
  </main>`;
}

function PasswordLogin() {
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
      else if (ex.code === 'rate_limited' || ex.status === 429) setErr(waitText(ex));
      else setErr(ex.message);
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
