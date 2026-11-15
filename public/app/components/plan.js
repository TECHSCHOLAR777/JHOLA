// Plan screen: "Pay ₹X · saves ₹Y", odd items first, one card per app, sticky "Fill my carts".
import { html, useMemo, useState } from '../h.js';
import { optimise } from '/lib/basket.js';
import { useStore, answerJob, confirm } from '../state.js';
import { appName, joinNames, rs, qtyLabel, plural } from '../util.js';
import { ErrorNote } from './ui.js';

const KIND_TEXT = { substitute: 'A different product', size_variant: 'A different size' };

export function Plan({ job }) {
  const { settings, accounts } = useStore();
  const a = job.approval;
  const baseFees = useMemo(() => {
    const over = settings?.feeOverrides || {};
    return Object.fromEntries((a.apps || []).map((x) => [x, { ...(a.fees?.[x] || {}), ...(over[x] || {}) }]));
  }, [a, settings?.feeOverrides]);

  const [choice, setChoice] = useState({});
  const [pinned, setPinned] = useState({});
  const [dropped, setDropped] = useState([]);
  const [onlyApps, setOnlyApps] = useState(null);
  const [accepted, setAccepted] = useState([]);
  const [swapping, setSwapping] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const r = useMemo(() => optimise({ items: a.items, offers: a.offers, fees: baseFees, apps: a.apps, choice, pinned, dropped, onlyApps }),
    [a, baseFees, choice, pinned, dropped, onlyApps]);
  // optimise() only honours a pin inside combos that contain that app; the user's swap must win.
  const p = useMemo(() => r.plans.find((pl) => Object.entries(pinned).every(([id, app]) =>
    dropped.includes(id) || pl.lines.find((l) => l.itemId === id)?.app === app)) || r.best, [r, pinned, dropped]);
  const savings = r.bestSingle && p ? +(r.bestSingle.total - p.total).toFixed(2) : 0;
  const itemById = Object.fromEntries(a.items.map((i) => [i.id, i]));

  const drop = (id) => { setDropped((d) => (d.includes(id) ? d : [...d, id])); setSwapping(null); };
  const restore = (id) => setDropped((d) => d.filter((x) => x !== id));
  const accept = (id) => setAccepted((x) => [...x, id]);
  function swap(id, value) {
    const [app, k] = value.split('|');
    setPinned((x) => ({ ...x, [id]: app }));
    setChoice((x) => ({ ...x, [id]: { ...(x[id] || {}), [app]: Number(k) } }));
    if (onlyApps && !onlyApps.includes(app)) setOnlyApps(null);
    setAccepted((x) => [...x, id]);
    setSwapping(null);
  }
  function reset() { setChoice({}); setPinned({}); setDropped([]); setOnlyApps(null); setAccepted([]); }

  if (!p) {
    return html`<section class="card"><h1>Nothing to buy with these choices</h1>
      <p>None of the apps had these items, or you removed them all.</p>
      <div class="actions"><button class="btn primary" onClick=${reset}>Start over with all items</button>
        <${CancelButton} job=${job} /></div></section>`;
  }

  const lineOf = Object.fromEntries(p.lines.map((l) => [l.itemId, l]));
  const odd = a.items.filter((it) => !dropped.includes(it.id) && !accepted.includes(it.id)
    && (!lineOf[it.id] || lineOf[it.id].offer.matchKind !== 'exact'));
  const oddIds = new Set(odd.map((i) => i.id));
  const notConnected = p.apps.filter((x) => { const acc = (accounts || []).find((y) => y.app === x); return accounts && (!acc?.connected || acc.expired); });

  async function approve() {
    const names = joinNames(p.apps.map(appName));
    const ok = await confirm({
      title: 'Fill my carts?',
      body: html`<p>I will put ${plural(p.lines.length, 'item')} in your ${names} cart${p.apps.length > 1 ? 's' : ''}. You will pay about <b>${rs(p.total)}</b>.</p>
        <p class="note warn"><span aria-hidden="true">⚠️</span><span>Anything already in your ${names} cart will be <b>removed first</b>.</span></p>
        ${odd.length > 0 && html`<p>${plural(odd.length, 'item is', 'items are')} different from what you asked. I will buy ${odd.length === 1 ? 'it' : 'them'} as shown.</p>`}
        <p class="muted">I stop at the cart. I never press Pay. You pay in the app.</p>`,
      yes: 'Yes, fill my carts', no: 'Go back',
    });
    if (!ok) return;
    setBusy(true); setErr('');
    const plan = { apps: p.apps, total: p.total, lines: p.lines.map((l) => ({ itemId: l.itemId, app: l.app, productName: l.offer.productName, packs: l.packs })) };
    try { await answerJob(job.id, true, { plan, fees: baseFees }); } catch (e) {
      setErr(e.status === 409 ? 'This plan has closed. Go back to Basket and try again.' : e.message);
      setBusy(false);
    }
  }

  const single = r.bestSingle;
  return html`<section class="plan" aria-labelledby="plan-title">
    <div class="plan-head card">
      <p class="muted">Your cheapest basket</p>
      <h1 id="plan-title" class="pay-line">Pay ${rs(p.total)}${savings >= 1 ? html` <span class="save">saves ${rs(savings)}</span>` : ''}</h1>
      <p>on ${joinNames(p.apps.map(appName))}, delivery and other fees included.
        ${single && single.apps.join() !== p.apps.join() ? ` Only ${appName(single.apps[0])} would be ${rs(single.total)}.` : ''}
        ${!single && p.apps.length > 1 ? ' No single app has everything.' : ''}</p>
      ${p.missing.length > 0 && html`<p class="muted">${plural(p.missing.length, 'item')} not found on any app.</p>`}
      ${a.expiresAt && html`<p class="muted small">Please decide by ${new Date(a.expiresAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}. After that I cancel and nothing goes in a cart.</p>`}
    </div>

    ${notConnected.length > 0 && html`<div class="note warn"><span aria-hidden="true">🔑</span>
      <span>${joinNames(notConnected.map(appName))} ${notConnected.length > 1 ? 'are' : 'is'} not logged in, so I cannot fill that cart. Ask your family to connect it, or pick another app below.</span></div>`}

    ${odd.length > 0 && html`<div class="card warn-block" role="region" aria-labelledby="odd-title">
      <h2 id="odd-title"><span aria-hidden="true">⚠️</span> Please check ${odd.length === 1 ? 'this item' : `these ${odd.length} items`}</h2>
      ${odd.map((it) => {
        const l = lineOf[it.id];
        return html`<div class="odd" key=${it.id}>
          <p><span class="muted">You asked for</span> <b>${it.name}</b> ${it.unit !== 'pc' || it.quantity > 1 ? qtyLabel(it) : ''}${it.brand ? ` (${it.brand})` : ''}</p>
          ${l ? html`<p><span class="muted">I found</span> <b>${l.offer.productName}</b> ${`${l.offer.packLabel}${l.packs > 1 ? ` × ${l.packs}` : ''} on ${appName(l.app)} for `}<b>${rs(l.offer.lineCost)}</b> · <span class="tag-warn">${KIND_TEXT[l.offer.matchKind] || 'Different'}</span></p>`
            : html`<p class="tag-bad">Not found on any app.</p>`}
          ${swapping === it.id && html`<${SwapPicker} a=${a} it=${it} line=${l} onPick=${(v) => swap(it.id, v)} onClose=${() => setSwapping(null)} />`}
          <div class="row-btns">
            ${l && html`<button class="btn small primary" onClick=${() => accept(it.id)}>Accept</button>`}
            ${hasOptions(a, it.id) && html`<button class="btn small" onClick=${() => setSwapping(it.id)} aria-expanded=${swapping === it.id ? 'true' : 'false'}>Swap</button>`}
            <button class="btn small danger-ghost" onClick=${() => drop(it.id)}>Drop</button>
          </div>
        </div>`;
      })}
    </div>`}

    ${p.apps.map((app) => {
      const lines = p.lines.filter((l) => l.app === app && !oddIds.has(l.itemId));
      const allLines = p.lines.filter((l) => l.app === app);
      const f = p.feesByApp[app];
      return html`<div class="card app-card" key=${app}>
        <div class="app-card-head"><h2>${appName(app)}</h2><span class="price">${rs(f.subtotal + f.total)}</span></div>
        ${lines.length ? html`<ul class="lines">${lines.map((l) => html`<li key=${l.itemId}>
          <div class="line-main"><span>${l.offer.productName}</span>
            <span class="muted">${l.packs > 1 ? `${l.packs} × ` : ''}${l.offer.packLabel || itemById[l.itemId]?.name}</span></div>
          <span class="line-price">${rs(l.offer.lineCost)}</span>
          ${swapping === l.itemId && html`<${SwapPicker} a=${a} it=${itemById[l.itemId]} line=${l} onPick=${(v) => swap(l.itemId, v)} onClose=${() => setSwapping(null)} />`}
          <div class="row-btns">
            ${hasOptions(a, l.itemId) && html`<button class="btn small ghost" onClick=${() => setSwapping(l.itemId)}>Change</button>`}
            <button class="btn small ghost" aria-label=${`Remove ${l.offer.productName}`} onClick=${() => drop(l.itemId)}>Remove</button>
          </div>
        </li>`)}</ul>` : html`<p class="muted">Only the items above.</p>`}
        <details class="fees">
          <summary>Details: fees and packs</summary>
          <dl class="fee-list">
            <div><dt>Items</dt><dd>${rs(f.subtotal)}</dd></div>
            <div><dt>Delivery</dt><dd>${f.delivery ? rs(f.delivery) : 'Free'}</dd></div>
            <div><dt>Handling</dt><dd>${rs(f.handling)}</dd></div>
            ${f.smallCart > 0 && html`<div><dt>Small cart fee</dt><dd>${rs(f.smallCart)}</dd></div>`}
            ${f.other > 0 && html`<div><dt>Other</dt><dd>${rs(f.other)}</dd></div>`}
            <div class="total"><dt>Total</dt><dd>${rs(f.subtotal + f.total)}</dd></div>
          </dl>
          <p class="muted small">Fees: ${baseFees[app]?.source || 'estimate'}${baseFees[app]?.freeDeliveryAbove ? ` · free delivery above ${rs(baseFees[app].freeDeliveryAbove)}` : ''}</p>
          <ul class="clean small">${allLines.map((l) => html`<li key=${l.itemId}>${l.offer.productName}: ${l.packs} × ${l.offer.packLabel || 'pack'} at ${rs(l.offer.price)}${l.offer.unitPrice ? ` (${l.offer.unitPrice})` : ''}</li>`)}</ul>
        </details>
      </div>`;
    })}

    ${dropped.length > 0 && html`<div class="card dropped"><h2>Not buying</h2>
      <ul class="clean">${dropped.map((id) => html`<li key=${id}><span>${itemById[id]?.name}</span>
        <button class="btn small" onClick=${() => restore(id)}>Put back</button></li>`)}</ul></div>`}

    ${a.apps.length > 1 && html`<details class="card more">
      <summary>More choices</summary>
      <fieldset class="modes"><legend>Buy from</legend>
        <label class="check"><input type="radio" name="mode" checked=${!onlyApps} onChange=${() => setOnlyApps(null)} /><span>Cheapest mix of apps</span></label>
        ${a.apps.map((x) => html`<label class="check" key=${x}><input type="radio" name="mode" checked=${onlyApps?.[0] === x}
          onChange=${() => { setOnlyApps([x]); setPinned({}); }} /><span>Only ${appName(x)}</span></label>`)}
      </fieldset>
    </details>`}

    <${ErrorNote} msg=${err} />
    <div class="sticky-bar">
      <${CancelButton} job=${job} disabled=${busy} />
      <button class="btn primary big" onClick=${approve} disabled=${busy}>${busy ? 'Starting…' : 'Fill my carts'}</button>
    </div>
  </section>`;
}

const hasOptions = (a, id) => a.apps.reduce((n, app) => n + (a.offers[id]?.[app]?.length || 0), 0) > 1;

function SwapPicker({ a, it, line, onPick, onClose }) {
  const opts = a.apps.flatMap((app) => (a.offers[it.id]?.[app] || []).map((o, k) => ({ app, k, o })));
  const cur = line ? `${line.app}|${(a.offers[it.id]?.[line.app] || []).findIndex((o) => o.productName === line.offer.productName)}` : '';
  return html`<div class="swap">
    <label class="field"><span>Pick another for ${it.name}</span>
      <select value=${cur} onChange=${(e) => onPick(e.currentTarget.value)}>
        ${!line && html`<option value="">Choose…</option>`}
        ${opts.map(({ app, k, o }) => html`<option key=${`${app}${k}`} value=${`${app}|${k}`}>
          ${appName(app)}: ${o.productName.slice(0, 50)} ${o.packLabel}${o.packs > 1 ? ` × ${o.packs}` : ''} · ${rs(o.lineCost)}${o.matchKind !== 'exact' ? ` (${KIND_TEXT[o.matchKind] || 'different'})` : ''}
        </option>`)}
      </select></label>
    <button class="btn small ghost" onClick=${onClose}>Close</button>
  </div>`;
}

function CancelButton({ job, disabled }) {
  const [busy, setBusy] = useState(false);
  async function cancel() {
    const ok = await confirm({ title: 'Cancel this list?', body: 'Nothing will be added to any cart.', yes: 'Yes, cancel', no: 'Keep my plan', tone: 'danger' });
    if (!ok) return;
    setBusy(true);
    try { await answerJob(job.id, false); } catch { setBusy(false); }
  }
  return html`<button class="btn danger-ghost" onClick=${cancel} disabled=${disabled || busy}>Cancel</button>`;
}
