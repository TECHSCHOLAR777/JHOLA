// Family (caretaker) page, behind the optional PIN: apps, address, defaults, text size, fees, PIN, usage.
import { html, useEffect, useState } from '../h.js';
import { APPS } from '/lib/basket.js';
import { del, post } from '../api.js';
import { useStore, setState, unlockFamily, saveProfile, saveSettings, loadAccounts, loadFees, loadJobList, loadWallet, toast, confirm, logout } from '../state.js';
import { appName, ago, rs } from '../util.js';
import { Skeleton, ErrorNote, useHousehold } from './ui.js';
import { KeySteps } from './login.js';

export function Family() {
  const { settings, family, me } = useStore();
  if (!settings) return html`<${Skeleton} />`;
  if (settings.hasPin && !family.unlocked) return html`<${PinGate} />`;
  return html`<section class="family">
    <h1>Family settings</h1>
    <p class="lede">For the person who sets up Jhola. Connect the grocery apps once and add the delivery address.</p>
    ${me.authMode === 'byok' && html`<${KeySection} />`}
    <${Savings} />
    <${Limits} />
    <${Apps} />
    <${Me} />
    <${Prefs} />
    <${Fees} />
    <${Security} />
    <${YourData} />
    <${Usage} />
  </section>`;
}

function PinGate() {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    try { if (!(await unlockFamily(pin))) setErr('That PIN is not right.'); } catch (ex) { setErr(ex.message); }
    setBusy(false);
  }
  return html`<section class="center-screen">
    <form class="card login" onSubmit=${submit}>
      <div class="logo big" aria-hidden="true">👪</div>
      <h1>Family settings</h1>
      <p class="muted">These are for the person who set up Jhola. Enter the family PIN.</p>
      <label class="field"><span>Family PIN</span>
        <input type="password" inputmode="numeric" autocomplete="off" maxlength="6" value=${pin}
          onInput=${(e) => setPin(e.currentTarget.value.replace(/\D/g, ''))} aria-describedby="pin-err" /></label>
      <div id="pin-err" role="alert" class=${err ? 'note bad' : 'sr-only'}>${err}</div>
      <button class="btn primary big wide" disabled=${busy || pin.length < 4}>${busy ? 'Checking…' : 'Open'}</button>
      <a class="btn ghost wide" href="#/basket">Back to Basket</a>
    </form>
  </section>`;
}

function Section({ id, title, children, hint }) {
  return html`<section class="card fam-section" aria-labelledby=${id}>
    <h2 id=${id}>${title}</h2>${hint && html`<p class="muted">${hint}</p>`}${children}</section>`;
}

function Savings() {
  const household = useHousehold();
  const s = household?.savings;
  if (household === null || (household && !s)) return null;
  return html`<${Section} id="fam-save" title="Savings" hint="Counted only for orders you said yes to, against buying everything from one app.">
    ${!s ? html`<div class="skel"></div>` : html`<dl class="stats">
      <div><dt>Saved this month</dt><dd>${rs(s.savedThisMonth)}</dd></div>
      <div><dt>Saved in all</dt><dd>${rs(s.saved)}</dd></div>
      <div><dt>Orders</dt><dd>${s.baskets}</dd></div>
      <div><dt>Checking prices cost</dt><dd>${rs(s.checkingRupees)}</dd></div>
    </dl>
    <p>${s.net < 0 ? `Checking prices has cost ${rs(-s.net)} more than Jhola has saved.` : `After the cost of checking, you are ${rs(s.net)} ahead.`}</p>
    ${s.notComparable > 0 && html`<p class="muted small">${s.notComparable === 1 ? '1 order' : `${s.notComparable} orders`} could not be compared, so no saving is counted for ${s.notComparable === 1 ? 'it' : 'them'}.</p>`}`}
  </${Section}>`;
}

function Limits() {
  const { settings } = useStore();
  const [max, setMax] = useState(settings.limits?.maxTotal ?? '');
  const [avoid, setAvoid] = useState((settings.limits?.avoid || []).join(', '));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function save(e) {
    e.preventDefault();
    const maxTotal = String(max).trim() === '' ? null : Number(max);
    if (maxTotal !== null && !(maxTotal > 0)) return setErr('The amount should be more than 0, or left empty.');
    setBusy(true); setErr('');
    try {
      await saveSettings({ limits: { maxTotal, avoid: avoid.split(/[,\n]+/).map((x) => x.trim()).filter(Boolean) } });
      toast('Limits saved.', 'good');
    } catch (ex) { setErr(ex.message); }
    setBusy(false);
  }
  return html`<${Section} id="fam-limits" title="Limits"
    hint=${settings.hasPin ? 'Jhola stops a basket that breaks these. The family PIN can allow it once.' : 'Jhola stops a basket that breaks these. Set a family PIN below to be able to allow one once.'}>
    <form onSubmit=${save}>
      <label class="field"><span>Most to spend per basket (₹), empty for no limit</span>
        <input type="number" min="1" inputmode="numeric" value=${max} onInput=${(e) => setMax(e.currentTarget.value)} /></label>
      <label class="field"><span>Items to avoid, with commas between them</span>
        <textarea rows="2" maxlength="1000" value=${avoid} placeholder="namkeen, cold drink" onInput=${(e) => setAvoid(e.currentTarget.value)}></textarea></label>
      <${ErrorNote} msg=${err} />
      <div class="actions"><button class="btn primary" disabled=${busy}>${busy ? 'Saving…' : 'Save limits'}</button></div>
    </form>
  </${Section}>`;
}

function Apps() {
  const { accounts } = useStore();
  useEffect(() => { loadAccounts(); }, []);
  async function disconnect(a) {
    const ok = await confirm({ title: `Disconnect ${a.name}?`, body: `This removes the saved ${a.name} login. You can connect again later.`, yes: 'Disconnect', tone: 'danger' });
    if (!ok) return;
    try { await del(`/api/accounts/${encodeURIComponent(a.app)}`); toast(`${a.name} disconnected.`); } catch (e) { toast(e.message, 'bad'); }
    loadAccounts();
  }
  return html`<${Section} id="fam-apps" title="Grocery apps" hint="Log in once with the phone number and OTP. Jhola saves the login, never the OTP.">
    ${!accounts ? html`<div class="skel"></div>` : html`<ul class="acc-list">${accounts.map((a) => {
      const st = a.connected ? (a.expired ? ['🔑', 'Login expired', 'warn'] : ['✅', 'Connected', 'good']) : ['➖', 'Not connected', 'muted'];
      return html`<li key=${a.app} class="acc">
        <div><b>${a.name}</b><br /><span class=${`state ${st[2]}`}><span aria-hidden="true">${st[0]}</span> ${st[1]}</span>
          ${a.connectedAt && html`<span class="muted small"> · saved ${ago(a.connectedAt)}</span>`}</div>
        <div class="row-btns">
          <button class=${`btn ${a.connected && !a.expired ? '' : 'primary'}`} onClick=${() => setState({ win: { app: a.app, purpose: 'login' } })}>
            ${a.connected ? 'Log in again' : 'Connect'}</button>
          ${a.connected && html`<button class="btn ghost" onClick=${() => disconnect(a)}>Disconnect</button>`}
        </div>
      </li>`;
    })}</ul>`}
  </${Section}>`;
}

const ME_FIELDS = [
  ['full_name', 'Name', 'name'], ['phone', 'Phone', 'tel'],
  ['address_line1', 'House / flat, street', 'address-line1'], ['address_line2', 'Area / locality', 'address-line2'],
  ['landmark', 'Landmark (optional)', 'off'], ['city', 'City', 'address-level2'], ['pincode', 'PIN code', 'postal-code'],
];
function Me() {
  const { profile } = useStore();
  const [form, setForm] = useState(() => Object.fromEntries(ME_FIELDS.map(([k]) => [k, profile[k] || ''])));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(e) {
    e.preventDefault();
    setErr('');
    const pin = form.pincode.trim();
    if (pin && !/^\d{6}$/.test(pin)) return setErr('The PIN code should be 6 digits.');
    setBusy(true);
    try {
      const clean = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
      const keep = Object.fromEntries(Object.entries(profile).filter(([k]) => !ME_FIELDS.some(([f]) => f === k)));
      await saveProfile({ ...keep, ...clean });
      toast('Address saved.', 'good');
    } catch (ex) { setErr(ex.message); }
    setBusy(false);
  }
  return html`<${Section} id="fam-me" title="Delivery address" hint="Used when an app asks for the location. Saved only on this Jhola.">
    <form class="grid-form" onSubmit=${save}>
      ${ME_FIELDS.map(([k, label, ac]) => html`<label class=${`field ${k.startsWith('address') ? 'wide' : ''}`} key=${k}><span>${label}</span>
        <input value=${form[k]} autocomplete=${ac} inputmode=${k === 'pincode' ? 'numeric' : k === 'phone' ? 'tel' : undefined}
          maxlength=${k === 'pincode' ? 6 : undefined} onInput=${(e) => setForm({ ...form, [k]: e.currentTarget.value })} /></label>`)}
      <${ErrorNote} msg=${err} />
      <div class="actions wide"><button class="btn primary" disabled=${busy}>${busy ? 'Saving…' : 'Save address'}</button></div>
    </form>
  </${Section}>`;
}

const SIZES = [['normal', 'Normal'], ['large', 'Large'], ['xlarge', 'Extra large']];
function Prefs() {
  const { settings, textSize } = useStore();
  const [apps, setApps] = useState(settings.defaultApps?.length ? settings.defaultApps : APPS);
  const [size, setSize] = useState(settings.textSize || textSize);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(e) {
    e.preventDefault();
    if (!apps.length) return setErr('Pick at least one app.');
    setBusy(true); setErr('');
    try { await saveSettings({ defaultApps: apps, textSize: size }); toast('Saved.', 'good'); } catch (ex) { setErr(ex.message); }
    setBusy(false);
  }
  return html`<${Section} id="fam-prefs" title="Defaults">
    <form onSubmit=${save}>
      <fieldset><legend>Apps to check every time</legend>
        ${APPS.map((a) => html`<label class="check" key=${a}><input type="checkbox" checked=${apps.includes(a)}
          onChange=${() => setApps(apps.includes(a) ? apps.filter((x) => x !== a) : APPS.filter((x) => x === a || apps.includes(x)))} />
          <span>${appName(a)}</span></label>`)}
      </fieldset>
      <fieldset><legend>Text size</legend>
        ${SIZES.map(([v, l]) => html`<label class="check" key=${v}><input type="radio" name="size" checked=${size === v}
          onChange=${() => setSize(v)} /><span class=${`size-${v}`}>${l}</span></label>`)}
      </fieldset>
      <${ErrorNote} msg=${err} />
      <div class="actions"><button class="btn primary" disabled=${busy}>${busy ? 'Saving…' : 'Save defaults'}</button></div>
    </form>
  </${Section}>`;
}

const FEE_FIELDS = [['deliveryFee', 'Delivery fee'], ['freeDeliveryAbove', 'Free delivery above'], ['handlingFee', 'Handling fee'], ['smallCartFee', 'Small cart fee'], ['smallCartThreshold', 'Small cart below']];
function Fees() {
  const { fees, settings } = useStore();
  useEffect(() => { if (!fees) loadFees(); }, []);
  const [over, setOver] = useState(settings.feeOverrides || {});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const setField = (app, k, v) => {
    const n = { ...(over[app] || {}) };
    if (v === '') delete n[k]; else n[k] = Math.max(0, Number(v) || 0);
    setOver({ ...over, [app]: n });
  };
  async function save(e) {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await saveSettings({ feeOverrides: over }); toast('Fees saved.', 'good'); } catch (ex) { setErr(ex.message); }
    setBusy(false);
  }
  return html`<${Section} id="fam-fees" title="Fees (optional)" hint="Jhola learns fees from real carts. Fill these only if a number is wrong. Leave empty to use what Jhola knows.">
    ${!fees ? html`<div class="skel"></div>` : html`<form onSubmit=${save}>
      <details><summary>Change fees</summary>
        ${APPS.map((app) => html`<fieldset key=${app} class="fee-set"><legend>${appName(app)} <span class="muted small">(${fees[app]?.source || 'estimate'})</span></legend>
          <div class="grid-form">${FEE_FIELDS.map(([k, label]) => html`<label class="field" key=${k}><span>${label} (₹)</span>
            <input type="number" min="0" inputmode="numeric" placeholder=${String(fees[app]?.[k] ?? 0)} value=${over[app]?.[k] ?? ''}
              onInput=${(e) => setField(app, k, e.currentTarget.value)} /></label>`)}</div>
        </fieldset>`)}
        <${ErrorNote} msg=${err} />
        <div class="actions"><button type="button" class="btn ghost" onClick=${() => setOver({})}>Clear all</button>
          <button class="btn primary" disabled=${busy}>${busy ? 'Saving…' : 'Save fees'}</button></div>
      </details>
    </form>`}
  </${Section}>`;
}

function Security() {
  const { settings, me } = useStore();
  const [name, setName] = useState(settings.caretakerName || '');
  const [phone, setPhone] = useState(settings.caretakerPhone || '');
  const [newPin, setNewPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function save(e) {
    e.preventDefault();
    if (newPin && !/^\d{4,6}$/.test(newPin)) return setErr('The PIN must be 4 to 6 digits.');
    setBusy(true); setErr('');
    try { await saveSettings({ caretakerName: name, caretakerPhone: phone, ...(newPin ? { newPin } : {}) }); setNewPin(''); toast('Saved.', 'good'); } catch (ex) { setErr(ex.message); }
    setBusy(false);
  }
  async function removePin() {
    if (!(await confirm({ title: 'Remove the family PIN?', body: 'Anyone using this Jhola can then open Family settings.', yes: 'Remove PIN', tone: 'danger' }))) return;
    try { await saveSettings({ clearPin: true }); setState((s) => ({ settings: { ...s.settings, hasPin: false } })); toast('PIN removed.'); } catch (ex) { setErr(ex.message); }
  }
  return html`<${Section} id="fam-sec" title="Family contact and PIN">
    <form class="grid-form" onSubmit=${save}>
      <label class="field"><span>Family member's name</span><input value=${name} autocomplete="off" onInput=${(e) => setName(e.currentTarget.value)} /></label>
      <label class="field"><span>Their phone</span><input value=${phone} inputmode="tel" autocomplete="off" onInput=${(e) => setPhone(e.currentTarget.value)} /></label>
      <label class="field"><span>${settings.hasPin ? 'New PIN (optional)' : 'Set a PIN (optional)'}</span>
        <input type="password" inputmode="numeric" maxlength="6" autocomplete="new-password" value=${newPin}
          onInput=${(e) => setNewPin(e.currentTarget.value.replace(/\D/g, ''))} /></label>
      <${ErrorNote} msg=${err} />
      <div class="actions wide">
        ${settings.hasPin && html`<button type="button" class="btn ghost" onClick=${removePin}>Remove PIN</button>`}
        <button class="btn primary" disabled=${busy}>${busy ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
    ${me.authMode === 'password' && html`<div class="actions"><button class="btn ghost" onClick=${logout}>Sign out of Jhola on this device</button></div>`}
  </${Section}>`;
}

// Download or delete everything Jhola keeps about this person.
function YourData() {
  const { family } = useStore();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function download() {
    setBusy(true); setErr('');
    try {
      const data = await post('/api/export', { pin: family.pin });
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      Object.assign(document.createElement('a'), { href: url, download: 'jhola-my-data.json' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (ex) { setErr(ex.message); }
    setBusy(false);
  }
  async function erase() {
    const ok = await confirm({
      title: 'Delete everything?',
      body: html`<p>This deletes, for good:</p>
        <ul><li>your lists and past orders</li><li>your usual items and remembered words</li><li>your limits, settings and family PIN</li>
          <li>the chat</li><li>your addresses</li><li>saved shop logins and connections</li></ul>
        <p>It cannot be undone. Things already in a shop's cart, and orders you paid for, stay with the shop.</p>`,
      yes: 'Yes, delete everything', no: 'Keep my data', tone: 'danger',
    });
    if (!ok) return;
    setBusy(true); setErr('');
    try {
      await post('/api/delete-everything', { confirm: 'delete', pin: family.pin });
      try { localStorage.clear(); sessionStorage.clear(); } catch {}
      location.replace('/');
    } catch (ex) { setErr(ex.message); setBusy(false); }
  }
  return html`<${Section} id="fam-data" title="Your data" hint="Delivery addresses are removed from lists older than 30 days. Lists from before 25 December 2026 are kept until you delete them.">
    <${ErrorNote} msg=${err} />
    <div class="actions"><button class="btn" onClick=${download} disabled=${busy}>Download my data</button>
      <button class="btn danger-ghost" onClick=${erase} disabled=${busy}>Delete everything</button></div>
  </${Section}>`;
}

const money = (w) => {
  try { return new Intl.NumberFormat('en-IN', { style: 'currency', currency: w.currency || 'USD' }).format(Number(w.balance) || 0); } catch { return `${Number(w.balance).toFixed(2)} ${w.currency || ''}`; }
};

function KeySection() {
  const { wallet, keyValid } = useStore();
  useEffect(() => { loadWallet(); }, []);
  async function disconnect() {
    const ok = await confirm({ title: 'Disconnect the TinyFish key?', body: 'Jhola forgets the key on this device. You will need to paste it again to use Jhola.', yes: 'Disconnect key', tone: 'danger' });
    if (ok) logout();
  }
  const balance = wallet ? ` · balance ${money(wallet)}` : wallet === undefined ? ' · checking balance…' : '';
  return html`<${Section} id="fam-key" title="TinyFish key">
    <p class=${`state ${keyValid ? 'good' : 'warn'}`}><span aria-hidden="true">${keyValid ? '✅' : '⚠️'}</span>${` ${keyValid ? 'Key connected' : 'Key may not be working'}${balance}`}</p>
    <p class="muted small">Price checks and cart fills are billed to this TinyFish account.</p>
    <details><summary>How to get a new key</summary><${KeySteps} /></details>
    <div class="actions"><button class="btn danger-ghost" onClick=${disconnect}>Disconnect key</button></div>
  </${Section}>`;
}

function Usage() {
  const { jobList, wallet } = useStore();
  useEffect(() => { loadJobList(); if (wallet === undefined) loadWallet(); }, []);
  if (!jobList) return html`<${Section} id="fam-use" title="Usage and cost"><div class="skel"></div></${Section}>`;
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const month = jobList.filter((j) => j.createdAt >= monthStart.getTime());
  const cost = month.reduce((s, j) => s + (Number(j.cost) || 0), 0);
  const baskets = month.filter((j) => j.type === 'jhola');
  const ready = baskets.filter((j) => ['done', 'partial'].includes(j.status)).length;
  return html`<${Section} id="fam-use" title="Usage and cost" hint="TinyFish charges for each price check and cart fill. Shown in US dollars.">
    <dl class="stats">
      <div><dt>Lists this month</dt><dd>${baskets.length}</dd></div>
      <div><dt>Carts filled</dt><dd>${ready}</dd></div>
      <div><dt>Cost this month</dt><dd>$${cost.toFixed(2)}</dd></div>
      <div><dt>Average per list</dt><dd>${baskets.length ? `$${(cost / baskets.length).toFixed(2)}` : '—'}</dd></div>
      <div><dt>TinyFish balance</dt><dd>${wallet === undefined ? '…' : wallet ? money(wallet) : 'Unknown'}</dd></div>
    </dl>
  </${Section}>`;
}
