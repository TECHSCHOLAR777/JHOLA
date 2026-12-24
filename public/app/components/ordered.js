// "Did you order?" after carts are filled. Only a yes counts as saved.
import { html, useState } from '../h.js';
import { filledShops, shopsToAsk, payDiffers, exactRupees } from '/lib/checks.js';
import { post } from '../api.js';
import { setState } from '../state.js';
import { appName, dateTime } from '../util.js';
import { ErrorNote } from './ui.js';

// "Not yet" keeps quiet until Jhola is opened again.
const snoozed = new Set();
// Said yes just now: Home stays long enough to take the price.
const justOrdered = new Set();

const ANSWERED = { yes: (n) => `You ordered from ${n}.`, no: (n) => `You did not order from ${n}.`, later: (n) => `Not yet ordered from ${n}.` };

function Shop({ job, app, orders, onSaved, history }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [changing, setChanging] = useState(false);
  const [paid, setPaid] = useState('');
  const o = orders?.[app];
  const name = appName(app);
  const key = `${job.id}|${app}`;
  const asking = changing || (shopsToAsk({ ...job, orders }).includes(app) && !snoozed.has(key));
  // Home only asks; the list's own page also shows the answer and lets it be changed.
  if (!history && !asking && !justOrdered.has(key)) return null;

  async function send(body) {
    setBusy(true); setErr('');
    try {
      const r = await post(`/api/jobs/${encodeURIComponent(job.id)}/ordered`, { app, ...body });
      if (body.answer === 'later') snoozed.add(key);
      if (body.answer === 'yes') justOrdered.add(key);
      setChanging(false);
      onSaved(r.orders);
    } catch (ex) { setErr(ex.message); }
    setBusy(false);
  }
  function savePaid(e) {
    e.preventDefault();
    const text = paid.trim().replace(/^₹/, '').replace(/,/g, '');
    if (!/^\d+(\.\d{1,2})?$/.test(text)) return setErr('Type what you paid in rupees, for example 431 or 431.50.');
    send({ answer: 'yes', paid: Number(text) });
  }

  return html`<div class="card app-card">
    ${asking ? html`<h2>Did you order from ${name}?</h2>
      <p class="muted small">${dateTime(job.createdAt)}</p>
      <div class="row-btns">
        <button class="btn primary" disabled=${busy} onClick=${() => send({ answer: 'yes' })}>Yes</button>
        <button class="btn" disabled=${busy} onClick=${() => send({ answer: 'no' })}>No</button>
        ${(!o || o.answer === 'later') && html`<button class="btn ghost" disabled=${busy} onClick=${() => send({ answer: 'later' })}>Not yet</button>`}
      </div>`
    : html`<p>${o ? ANSWERED[o.answer](name) : `No answer yet for ${name}.`}
        ${' '}<button class="btn small ghost" onClick=${() => setChanging(true)}>${o ? 'Change' : 'Answer'}</button></p>
      ${o?.answer === 'yes' && (o.paid == null ? html`<form onSubmit=${savePaid}>
          <label class="field"><span>How much did you pay at ${name}? (₹, you can skip this)</span>
            <input inputmode="decimal" autocomplete="off" maxlength="10" value=${paid} onInput=${(e) => setPaid(e.currentTarget.value)} /></label>
          <button class="btn" disabled=${busy || !paid.trim()}>Save</button>
        </form>`
        : html`<p>${payDiffers(o) ? `We expected ${exactRupees(o.planned)}. You paid ${exactRupees(o.paid)}.` : `You paid ${exactRupees(o.paid)}.`}</p>`)}`}
    <${ErrorNote} msg=${err} />
  </div>`;
}

export function OrderQuestions({ job, history = false }) {
  const [saved, setSaved] = useState(null);
  const orders = saved ?? job.orders;
  const onSaved = (next) => {
    setSaved(next);
    setState((s) => ({
      ...(s.jobs[job.id] ? { jobs: { ...s.jobs, [job.id]: { ...s.jobs[job.id], orders: next } } } : {}),
      jobList: s.jobList?.map((j) => (j.id === job.id ? { ...j, orders: next } : j)) ?? s.jobList,
    }));
  };
  return filledShops(job).map((app) => html`<${Shop} key=${`${job.id}|${app}`} job=${job} app=${app} orders=${orders} onSaved=${onSaved} history=${history} />`);
}
