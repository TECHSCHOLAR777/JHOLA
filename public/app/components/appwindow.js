// The streamed app window: log in once (family) or pay yourself (parent). Jhola clicks nothing here.
import { html, useEffect, useRef, useState } from '../h.js';
import { post } from '../api.js';
import { useStore, setState, toast, loadAccounts } from '../state.js';
import { appName } from '../util.js';

const KEYS = ['Enter', 'Backspace', 'Tab', 'Escape', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Delete'];

export function AppWindow() {
  const { win } = useStore();
  const dlg = useRef();
  useEffect(() => {
    const d = dlg.current;
    if (win && !d.open) d.showModal();
    if (!win && d.open) d.close();
  }, [win]);
  return html`<dialog ref=${dlg} class="modal win" aria-labelledby="win-title"
      onCancel=${(e) => { e.preventDefault(); }}>
    ${win && html`<${WindowBody} key=${`${win.app}-${win.purpose}`} win=${win} />`}
  </dialog>`;
}

function WindowBody({ win }) {
  const [sess, setSess] = useState(null);
  const [err, setErr] = useState('');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [closing, setClosing] = useState(false);
  const img = useRef();
  const alive = useRef(true);
  const name = appName(win.app);
  const pay = win.purpose === 'pay';

  useEffect(() => {
    alive.current = true;
    let timer;
    let blobUrl = '';
    (async () => {
      try {
        const s = await post(`/api/accounts/${encodeURIComponent(win.app)}/open`, { purpose: win.purpose });
        if (!alive.current) { post(`/api/accounts/window/${encodeURIComponent(s.sessionId)}/close`, { save: false }).catch(() => {}); return; }
        setSess(s);
        const loop = async () => {
          if (!alive.current) return;
          try {
            const res = await fetch(`/api/accounts/window/${encodeURIComponent(s.sessionId)}/frame`, { credentials: 'same-origin' });
            if (res.ok) {
              const next = URL.createObjectURL(await res.blob());
              if (img.current) img.current.src = next;
              if (blobUrl) URL.revokeObjectURL(blobUrl);
              blobUrl = next;
              try { setUrl(decodeURI(res.headers.get('X-Page-Url') || '')); } catch { setUrl(''); }
            } else if (res.status === 410) { alive.current = false; setErr('This window has closed. Please open it again.'); return; }
          } catch {}
          timer = setTimeout(loop, 700);
        };
        loop();
      } catch (e) { setErr(e.message); }
    })();
    return () => { alive.current = false; clearTimeout(timer); if (blobUrl) URL.revokeObjectURL(blobUrl); };
  }, []);

  const send = (ev) => sess && alive.current && post(`/api/accounts/window/${encodeURIComponent(sess.sessionId)}/input`, ev).catch(() => {});
  function click(e) {
    const r = e.currentTarget.getBoundingClientRect();
    send({ type: 'click', x: Math.round(((e.clientX - r.left) / r.width) * (sess?.width || 1000)), y: Math.round(((e.clientY - r.top) / r.height) * (sess?.height || 700)) });
    e.currentTarget.focus();
  }
  function key(e) {
    if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); send({ type: 'type', text: e.key }); }
    else if (KEYS.includes(e.key) && e.key !== 'Tab' && e.key !== 'Escape') { e.preventDefault(); send({ type: 'key', key: e.key }); }
  }
  function sendText(e) { e.preventDefault(); if (text) { send({ type: 'type', text }); setText(''); } }

  async function close(save) {
    if (closing) return;
    setClosing(true);
    alive.current = false;
    if (sess) {
      try {
        await post(`/api/accounts/window/${encodeURIComponent(sess.sessionId)}/close`, { save });
        if (save) toast(`${name} is connected.`, 'good');
      } catch (e) { if (save) toast(e.message, 'bad'); }
    }
    setState({ win: null });
    loadAccounts();
  }

  return html`<div class="win-body">
    <h2 id="win-title">${pay ? `Pay on ${name}` : `Log in to ${name}`}</h2>
    <p class="muted">${pay ? 'Open the cart and pay with your own UPI. Jhola does not click anything here.'
      : 'Tap Login, type the phone number and the OTP, and check the delivery address. Then press Save.'}</p>
    ${err && html`<div class="note bad" role="alert">${err}</div>`}
    <div class="screen">
      ${!sess && !err && html`<div class="screen-wait" aria-live="polite">Opening ${name}… this can take half a minute.</div>`}
      <img ref=${img} alt=${`${name} screen. Click to tap, then type.`} tabIndex="0" onClick=${click} onKeyDown=${key}
        onWheel=${(e) => { e.preventDefault(); send({ type: 'scroll', dy: e.deltaY }); }} />
    </div>
    ${url && html`<p class="muted small url">${url}</p>`}
    <div class="win-tools">
      <button class="btn small" onClick=${() => send({ type: 'back' })}>← Back</button>
      <button class="btn small" onClick=${() => send({ type: 'scroll', dy: -500 })}>Scroll up</button>
      <button class="btn small" onClick=${() => send({ type: 'scroll', dy: 500 })}>Scroll down</button>
      <button class="btn small" onClick=${() => send({ type: 'key', key: 'Backspace' })}>Delete letter</button>
      <button class="btn small" onClick=${() => send({ type: 'key', key: 'Enter' })}>Enter</button>
    </div>
    <form class="win-type" onSubmit=${sendText}>
      <label class="field grow"><span>Type into the app</span>
        <input value=${text} onInput=${(e) => setText(e.currentTarget.value)} autocomplete="off" /></label>
      <button class="btn" type="submit">Send</button>
    </form>
    <div class="actions">
      ${pay ? html`<button class="btn primary" onClick=${() => close(false)} disabled=${closing}>I'm done</button>`
        : html`<button class="btn" onClick=${() => close(false)} disabled=${closing}>Cancel</button>
          <button class="btn primary" onClick=${() => close(true)} disabled=${closing || !sess}>${closing ? 'Saving…' : 'Save and close'}</button>`}
    </div>
  </div>`;
}
