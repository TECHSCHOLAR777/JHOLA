// One basket job: progress -> plan -> carts. Picks the screen from the job's status.
import { html, useEffect, useState } from '../h.js';
import { useStore, watchJob, cancelJob, answerJob, confirm, setDraft, loadJobList } from '../state.js';
import { navigate } from '../router.js';
import { appName, joinNames, rs, safeUrl, isActive, needsOk, ago, dateTime } from '../util.js';
import { Skeleton, Empty, ErrorNote, StateBadge, StatusChip } from './ui.js';
import { Plan } from './plan.js';
import { Carts } from './pay.js';
import { OrderQuestions } from './ordered.js';
import { LabsJob } from './labs.js';

export function JobView({ id, back }) {
  const { jobs } = useStore();
  useEffect(() => { watchJob(id); }, [id]);
  const job = jobs[id];
  if (!job) return html`<${Skeleton} lines=${4} label="Loading your list" />`;
  if (job.missing) {
    return html`<${Empty} icon="🔍" title="This list is no longer here"
      action=${html`<a class="btn primary" href="#/basket">Start a new list</a>`}>It may have been removed.</${Empty}>`;
  }
  if (job.type !== 'jhola') return html`<${LabsJob} job=${job} />`;
  return html`<div class="job">
    ${back && html`<a class="back" href=${back}>← Back</a>`}
    <${Alerts} job=${job} />
    <${JobBody} job=${job} />
  </div>`;
}

function JobBody({ job }) {
  if (needsOk(job)) {
    if (job.approval.kind === 'basket_plan') return html`<${Plan} key=${job.approval.askedAt} job=${job} />`;
    if (job.approval.kind === 'cart_diff') return html`<${PriceCheck} job=${job} />`;
    return html`<${GenericApproval} job=${job} />`;
  }
  if (isActive(job)) return html`<${Progress} job=${job} />`;
  if (job.result?.carts?.length) return html`<${OrderQuestions} job=${job} history=${true} /><${Carts} job=${job} />`;
  return html`<${Outcome} job=${job} />`;
}

// Loud, red, at the top. The backend sends this when an order looks placed.
export function Alerts({ job }) {
  const placed = (job.alerts || []).filter((a) => a.code === 'order_placed');
  if (!placed.length) return null;
  return html`${placed.map((a, i) => html`<div key=${i} class="alarm" role="alert">
    <div class="alarm-icon" aria-hidden="true">🚨</div>
    <div>
      <h2>An order may have been placed${a.app ? ` on ${appName(a.app)}` : ''}</h2>
      <p>Jhola is not allowed to pay, but the app shows an order. Open ${a.app ? appName(a.app) : 'the app'} on your phone now and check "My orders". If you did not want it, cancel it there and call your family.</p>
      ${a.msg && html`<p class="small">${a.msg}</p>`}
    </div>
  </div>`)}`;
}

// ---------- progress ----------
function stageOf(job) {
  const st = [...(job.events || [])].reverse().find((e) => e.kind === 'stage');
  return st?.stage || 'collect';
}

function fillRows(job) {
  const rows = {};
  for (const e of job.events || []) {
    const m = typeof e.tag === 'string' && e.tag.match(/^(.*) cart$/);
    if (!m) continue;
    const app = (job.basket?.apps || []).find((a) => appName(a) === m[1]) || m[1];
    rows[app] = e.liveEnd ? 'filled' : 'filling';
  }
  for (const [app, f] of Object.entries(job.basket?.fill || {})) rows[app] = f.state || rows[app];
  return rows;
}

function liveViews(job) {
  const live = new Map();
  for (const e of job.events || []) {
    if (e.live) { const url = safeUrl(e.live, 'live'); if (url) live.set(e.tag || 'Live', url); }
    if (e.liveEnd) live.delete(e.tag);
  }
  return [...live.entries()];
}

function Progress({ job }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [watch, setWatch] = useState(false);
  const stage = stageOf(job);
  const apps = job.basket?.apps || job.input?.apps || [];
  const names = joinNames(apps.map(appName));
  const filling = stage === 'fill' || stage === 'check';
  const sentence = stage === 'fill' ? 'Putting your items in the cart. I stop before payment.'
    : stage === 'check' ? 'Checking the cart totals.'
    : stage === 'plan' ? 'Your plan is almost ready.'
    : `Checking prices on ${names || 'the apps'}. This usually takes 2 to 4 minutes.`;
  const fill = filling ? fillRows(job) : {};
  const rowApps = filling ? Object.keys(fill) : apps;
  const views = liveViews(job);

  async function stop() {
    const ok = await confirm({
      title: filling ? 'Stop filling the carts?' : 'Stop checking prices?',
      body: filling ? 'Some items may already be in your cart. Nothing will be paid.' : 'Nothing has been added to any cart.',
      yes: 'Yes, stop', no: 'Keep going', tone: 'danger',
    });
    if (!ok) return;
    setBusy(true); setErr('');
    try { await cancelJob(job.id); } catch (e) { setErr(e.status === 404 ? 'Could not stop it from here. It will finish on its own.' : e.message); setBusy(false); }
  }

  return html`<section class="progress">
    <div class="card">
      <div class="progress-head" aria-live="polite">
        <div class="spinner" aria-hidden="true"></div>
        <p class="sentence">${sentence}</p>
      </div>
      <ul class="app-rows" aria-live="polite">
        ${rowApps.map((a) => {
          const st = filling ? { state: fill[a] } : job.basket?.status?.[a] || { state: 'queued' };
          return html`<li key=${a} class="app-row">
            <b>${appName(a)}</b>
            <span><${StateBadge} state=${st.state} text=${st.state === 'done' && st.found != null ? `Found ${st.found} of ${job.basket.items.length}` : null} />
            ${st.note && html`<span class="muted note-line">${st.note}</span>`}</span>
          </li>`;
        })}
        ${filling && !rowApps.length && html`<li class="app-row muted">Starting…</li>`}
      </ul>
      <p class="muted small">Started ${ago(job.createdAt)}. You can leave this page; I will keep going.</p>
      <${ErrorNote} msg=${err} />
      <div class="actions">
        <button class="btn danger-ghost" onClick=${stop} disabled=${busy}>${busy ? 'Stopping…' : 'Cancel'}</button>
      </div>
    </div>
    <details class="watch" onToggle=${(e) => setWatch(e.currentTarget.open)}>
      <summary>Watch live</summary>
      ${watch && (views.length ? html`<div class="live-grid">
        ${views.map(([tag, url]) => html`<figure key=${url} class="live"><figcaption>${tag}</figcaption>
          <iframe src=${url} title=${`Live view: ${tag}`} sandbox="allow-scripts allow-same-origin" referrerpolicy="no-referrer"></iframe></figure>`)}
      </div>` : html`<p class="muted">Nothing to watch right now.</p>`)}
    </details>
  </section>`;
}

// ---------- totals changed after filling ----------
function PriceCheck({ job }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const carts = job.approval.carts || [];
  async function answer(ok) {
    setBusy(true); setErr('');
    try { await answerJob(job.id, ok); } catch (e) { setErr(e.status === 409 ? 'This question has closed. Refresh to see the latest.' : e.message); setBusy(false); }
  }
  return html`<section class="card price-check" aria-labelledby="pc-title">
    <h1 id="pc-title"><span aria-hidden="true">⚠️</span> The price changed</h1>
    <p>Prices or fees changed since I checked.</p>
    <ul class="clean">${carts.map((c) => html`<li key=${c.app}>
      <b>${appName(c.app)}</b>: I planned ${rs(c.planned)}, the cart now says <b>${rs(c.actual)}</b>${` (${c.diff > 0 ? `${rs(c.diff)} more` : `${rs(-c.diff)} less`}).`}</li>`)}</ul>
    <p>Do you still want to go ahead and pay?</p>
    <${ErrorNote} msg=${err} />
    <div class="actions">
      <button class="btn" disabled=${busy} onClick=${() => answer(false)}>Don't pay yet</button>
      <button class="btn primary" disabled=${busy} onClick=${() => answer(true)}>Yes, continue</button>
    </div>
  </section>`;
}

function GenericApproval({ job }) {
  const [busy, setBusy] = useState(false);
  const a = job.approval;
  const answer = async (ok) => { setBusy(true); try { await answerJob(job.id, ok); } catch { setBusy(false); } };
  return html`<section class="card"><h1>✋ I need your OK</h1>
    <p>${a.message || a.title || 'Please confirm to continue.'}</p>
    <div class="actions"><button class="btn" disabled=${busy} onClick=${() => answer(false)}>No</button>
      <button class="btn primary" disabled=${busy} onClick=${() => answer(true)}>Yes</button></div></section>`;
}

// ---------- finished without carts ----------
const OUTCOME = {
  cancelled: ['✖️', 'Stopped', 'Nothing was added to any cart.'],
  failed: ['⚠️', 'That did not work', 'None of the apps answered. Please try again in a little while.'],
  needs_input: ['✋', 'I need a little help', ''],
  interrupted: ['⏸️', 'This list was stopped', 'Jhola restarted while working on it.'],
  timed_out: ['⌛', 'This took too long', 'Nothing was added to any cart.'],
  done: ['✅', 'Done', ''],
  partial: ['🟡', 'Partly done', ''],
};

function Outcome({ job }) {
  const [icon, title, text] = OUTCOME[job.status] || ['ℹ️', 'Finished', ''];
  const msg = job.approval?.timedOut ? 'You did not answer in time, so I stopped. Nothing was added to any cart.' : job.result?.message || text;
  const setup = /setup|log ?in|connect/i.test(msg || '');
  const retryText = (job.input?.items || []).map((i) => i.raw || i.name).join(', ');
  return html`<section class="card outcome">
    <h1><span aria-hidden="true">${icon}</span> ${title}</h1>
    ${msg && html`<p>${msg}</p>`}
    <p class="muted small">${dateTime(job.createdAt)} · <${StatusChip} status=${job.status} /></p>
    <div class="actions">
      ${setup && html`<a class="btn" href="#/family">Ask family to check the apps</a>`}
      <button class="btn primary" onClick=${() => { setDraft({ text: retryText, items: job.input?.items || [], parsedText: retryText }); loadJobList(); navigate('basket'); }}>Use this list again</button>
      <button class="btn" onClick=${() => { setDraft({ text: '', items: [], parsedText: '' }); navigate('basket'); }}>New list</button>
    </div>
  </section>`;
}
