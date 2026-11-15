// Labs (only with ?labs): Order, Compare, Forms. Kept working with a light restyle.
import { html, useEffect, useState } from '../h.js';
import { post } from '../api.js';
import { useStore, watchJob, answerJob, cancelJob, confirm, loadJobList } from '../state.js';
import { navigate } from '../router.js';
import { rs, safeUrl, isActive, needsOk } from '../util.js';
import { ErrorNote, StatusChip } from './ui.js';

const SUBS = [['order', 'Order'], ['compare', 'Compare'], ['forms', 'Forms']];

export function Labs({ sub, id }) {
  return html`<section class="labs">
    <div class="note"><span aria-hidden="true">🧪</span><span>Labs: early tools. They may not work every time.</span></div>
    <div class="subtabs" role="tablist" aria-label="Labs tools">
      ${SUBS.map(([k, l]) => html`<button key=${k} role="tab" aria-selected=${sub === k ? 'true' : 'false'} class=${sub === k ? 'active' : ''}
        onClick=${() => navigate(`labs/${k}`)}>${l}</button>`)}
    </div>
    ${sub === 'order' && html`<${OrderForm} />`}
    ${sub === 'compare' && html`<${CompareForm} />`}
    ${sub === 'forms' && html`<${FormsForm} />`}
    ${id && html`<${LabsJobById} id=${id} />`}
  </section>`;
}

function useStart(sub) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function start(path, body) {
    if (busy) return;
    setBusy(true); setErr('');
    try { const { id } = await post(path, body); watchJob(id); loadJobList(); navigate(`labs/${sub}/${id}`); } catch (e) {
      if (e.code === 'busy' && (e.data?.id || e.data?.jobId)) navigate(`labs/${sub}/${e.data.id || e.data.jobId}`);
      else setErr(e.message);
    }
    setBusy(false);
  }
  return { busy, err, start };
}

const formObj = (f) => Object.fromEntries(new FormData(f).entries());

function OrderForm() {
  const { busy, err, start } = useStart('order');
  return html`<form class="card" onSubmit=${(e) => { e.preventDefault(); start('/api/order', formObj(e.currentTarget)); }}>
    <h1>Order one thing</h1>
    <label class="field"><span>What do you need?</span><textarea name="text" rows="2" maxlength="500" required placeholder="2 Amul butter and a dozen eggs from Blinkit"></textarea></label>
    <${ErrorNote} msg=${err} />
    <div class="actions"><button class="btn primary" disabled=${busy}>${busy ? 'Starting…' : 'Find it'}</button></div>
  </form>`;
}

function CompareForm() {
  const { busy, err, start } = useStart('compare');
  return html`<form class="card grid-form" onSubmit=${(e) => { e.preventDefault(); start('/api/price-hunt', formObj(e.currentTarget)); }}>
    <h1 class="wide">Compare prices</h1>
    <label class="field wide"><span>Product</span><input name="product" required placeholder="Sony WH-1000XM5" /></label>
    <label class="field"><span>Country</span><select name="country">
      ${[['IN', 'India'], ['US', 'United States'], ['GB', 'United Kingdom'], ['CA', 'Canada'], ['DE', 'Germany'], ['AU', 'Australia']].map(([v, l]) => html`<option value=${v}>${l}</option>`)}
    </select></label>
    <label class="field"><span>Stores</span><select name="maxStores">${[2, 3, 4, 5, 6].map((n) => html`<option selected=${n === 3}>${n}</option>`)}</select></label>
    <label class="field"><span>Target price (optional)</span><input name="targetPrice" type="number" min="0" /></label>
    <label class="field"><span>PIN code (optional)</span><input name="pin" inputmode="numeric" maxlength="6" /></label>
    <label class="field wide"><span>Only these stores (optional)</span><input name="stores" placeholder="blinkit, zepto, amazon" /></label>
    <${ErrorNote} msg=${err} />
    <div class="actions wide"><button class="btn primary" disabled=${busy}>${busy ? 'Starting…' : 'Compare'}</button></div>
  </form>`;
}

function FormsForm() {
  const { busy, err, start } = useStart('forms');
  return html`<form class="card" onSubmit=${(e) => { e.preventDefault(); start('/api/form-fill', formObj(e.currentTarget)); }}>
    <h1>Fill a form</h1>
    <label class="field"><span>Form address (https://…)</span><input name="url" type="url" required placeholder="https://forms.gle/…" /></label>
    <label class="field"><span>Anything I should know? (optional)</span><input name="instructions" /></label>
    <${ErrorNote} msg=${err} />
    <div class="actions"><button class="btn primary" disabled=${busy}>${busy ? 'Starting…' : 'Read the form'}</button></div>
  </form>`;
}

function LabsJobById({ id }) {
  const { jobs } = useStore();
  useEffect(() => { watchJob(id); }, [id]);
  const job = jobs[id];
  if (!job) return html`<div class="card"><div class="skel"></div></div>`;
  if (job.missing) return html`<div class="card">This is no longer here.</div>`;
  return html`<${LabsJob} job=${job} />`;
}

export function LabsJob({ job }) {
  const last = [...(job.events || [])].reverse().find((e) => e.kind === 'log' || e.kind === 'stage');
  const [err, setErr] = useState('');
  async function stop() {
    if (!(await confirm({ title: 'Stop this?', body: 'Nothing more will be done.', yes: 'Stop', tone: 'danger' }))) return;
    try { await cancelJob(job.id); } catch (e) { setErr(e.message); }
  }
  return html`<div class="card labs-job">
    <div class="order-top"><h2>${job.title}</h2><${StatusChip} status=${job.status} /></div>
    ${isActive(job) && !needsOk(job) && html`<p aria-live="polite">${last?.msg || 'Working…'}</p>`}
    ${needsOk(job) && html`<${LabsApproval} job=${job} />`}
    ${!isActive(job) && job.result && html`<${LabsResult} job=${job} />`}
    <${ErrorNote} msg=${err} />
    ${isActive(job) && html`<div class="actions"><button class="btn danger-ghost" onClick=${stop}>Cancel</button></div>`}
  </div>`;
}

function LabsApproval({ job }) {
  const a = job.approval;
  const [vals, setVals] = useState(() => (a.fields || []).map((f) => f.proposed_value ?? ''));
  const [busy, setBusy] = useState(false);
  const send = async (approved, data) => { setBusy(true); try { await answerJob(job.id, approved, data); } catch { setBusy(false); } };
  if (a.kind === 'order_match') {
    const p = a.product || {};
    return html`<div class="odd">
      <p>${a.confidence === 'perfect' ? 'Looks like a match' : 'Closest match'} on ${a.storeName}:</p>
      <p><b>${p.product_name}</b> ${p.pack_size || ''} · <b>${rs(p.price)}</b></p>
      <p class="muted">You asked for "${a.item?.name}".</p>
      <div class="row-btns">
        <button class="btn primary" disabled=${busy} onClick=${() => send(true)}>Yes, this one</button>
        <button class="btn" disabled=${busy} onClick=${() => send(false, { action: 'next' })}>No, try another</button>
        <button class="btn ghost" disabled=${busy} onClick=${() => send(false, { action: 'skip' })}>Skip</button>
      </div></div>`;
  }
  if (a.kind === 'form_review') {
    const formUrl = safeUrl(a.url, 'web');
    return html`<div>
      <p>${a.message} ${formUrl && html`<a href=${formUrl} target="_blank" rel="noopener noreferrer">Open the form</a>`}</p>
      ${(a.fields || []).map((f, i) => html`<label class="field" key=${i}><span>${f.label}${f.required ? ' *' : ''}</span>
        ${f.locked ? html`<span class="muted">🔒 ${f.note}</span>` : html`<input value=${vals[i]} onInput=${(e) => { const v = [...vals]; v[i] = e.currentTarget.value; setVals(v); }} />`}</label>`)}
      <div class="actions"><button class="btn" disabled=${busy} onClick=${() => send(false)}>Cancel, send nothing</button>
        <button class="btn primary" disabled=${busy} onClick=${() => send(true, { fields: a.fields.map((f, i) => ({ ...f, value: f.locked ? null : vals[i] || null })) })}>Approve and submit once</button></div>
    </div>`;
  }
  return html`<div class="actions"><button class="btn" onClick=${() => send(false)}>No</button><button class="btn primary" onClick=${() => send(true)}>Yes</button></div>`;
}

function Ext({ url, children }) {
  const u = safeUrl(url, 'web');
  return u ? html`<a href=${u} target="_blank" rel="noopener noreferrer">${children}</a>` : html`<span>${children}</span>`;
}

function LabsResult({ job }) {
  const r = job.result;
  if (r.error) return html`<p class="note bad">${r.error}</p>`;
  if (job.type === 'price_hunt') {
    const b = r.best;
    return html`<div>
      <p>${r.summary || r.message}</p>
      ${b && html`<p><b>${b.product_name}</b> at <${Ext} url=${b.url}>${b.domain}</${Ext}>: <b>${rs(b.price)}</b></p>`}
      ${r.offers?.length > 0 && html`<ul class="clean">${r.offers.map((o, i) => html`<li key=${i}><${Ext} url=${o.url}>${o.domain}</${Ext}>: ${rs(o.price)} · ${o.in_stock ? 'in stock' : 'out of stock'} · ${o.product_name}</li>`)}</ul>`}
    </div>`;
  }
  if (job.type === 'order') {
    if (!r.orders) return html`<p>${r.message}</p>`;
    return html`<div>${r.orders.map((o, i) => html`<div key=${i} class="odd"><h3>Ready on ${o.storeName}</h3>
      <ul class="clean">${o.items.map((it, k) => html`<li key=${k}>${it.qty} × ${it.name} · ${rs(it.price)} <${Ext} url=${it.url}>Open</${Ext}></li>`)}</ul></div>`)}
      ${r.notFound?.length > 0 && html`<p class="muted">Not found: ${r.notFound.map((n) => n.name).join(', ')}</p>`}</div>`;
  }
  return html`<p>${r.message || ''}</p>${r.submitted?.confirmation_text && html`<p class="muted">${r.submitted.confirmation_text}</p>`}`;
}
