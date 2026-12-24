// Plan screen: "Pay ₹X · saves ₹Y", odd items first, one card per app, sticky "Fill my carts".
import { html, useEffect, useMemo, useState } from '../h.js';
import { optimise } from '/lib/basket.js';
import { addressProblem, addressYes, checkingRupees, worthLine } from '/lib/checks.js';
import { api, post } from '../api.js';
import { useStore, answerJob, confirm, setDraft, toast, rememberJob, watchJob, loadJobList } from '../state.js';
import { navigate } from '../router.js';
import { appName, joinNames, rs, qtyLabel, plural, listText } from '../util.js';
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
  const [cart, setCart] = useState('keep');
  const [yesHere, setYesHere] = useState('');

  const r = useMemo(() => optimise({ items: a.items, offers: a.offers, fees: baseFees, apps: a.apps, choice, pinned, dropped, onlyApps }),
    [a, baseFees, choice, pinned, dropped, onlyApps]);
  const p = r.best;
  const savings = r.savings ?? 0;
  const itemById = Object.fromEntries(a.items.map((i) => [i.id, i]));

  const [usual, setUsual] = useState({});
  useEffect(() => {
    api(`/api/jobs/${encodeURIComponent(job.id)}/usual-prices`).then((d) => setUsual(d?.prices || {}), () => {});
  }, [job.id]);
  // The family's limit stopped this plan: the server's words, and the PIN typed to allow it once (memory only).
  const [blocked, setBlocked] = useState('');
  const [pin, setPin] = useState('');
  useEffect(() => { setBlocked(''); setPin(''); }, [p]);

  const reused = (a.apps || []).map((x) => job.basket?.status?.[x]).filter((s) => s?.source === 'reused' && s.seenAt);
  const age = reused.length ? Math.max(1, Math.round((Date.now() - Math.min(...reused.map((s) => s.seenAt))) / 60000)) : 0;

  async function checkAgain() {
    const ok = await confirm({ title: 'Check prices again?', body: 'This plan closes and I check the same list again. It takes a few minutes. Nothing goes in a cart.', yes: 'Yes, check again', no: 'Keep my plan' });
    if (!ok) return;
    // What was typed and answered, so the server can read it all again.
    const source = job.input?.source || { items: job.input?.items || a.items };
    const items = source.items || job.input?.items || a.items;
    setBusy(true); setErr('');
    try { await answerJob(job.id, false); } catch (e) { setErr(e.message); setBusy(false); return; }
    // This screen closes once the plan is declined, so from here on use only app-wide helpers.
    try {
      const { id } = await post('/api/jhola', { ...source, apps: job.input?.apps || a.apps, fresh: true });
      rememberJob(id);
      watchJob(id);
      loadJobList();
      navigate(`basket/${id}`);
    } catch (e) {
      const text = source.text || listText(items);
      setDraft({ text, items, parsedText: text, answers: source.answers || {} });
      navigate('basket');
      toast(e.message, 'bad');
    }
  }

  const drop = (id) => { setDropped((d) => (d.includes(id) ? d : [...d, id])); setSwapping(null); };
  const restore = (id) => setDropped((d) => d.filter((x) => x !== id));
  // A yes is for one product of one item, so it does not carry over to another one.
  const yesKey = (id, app, o) => `${id}|${app}|${o?.productName}`;
  const accept = (l) => setAccepted((x) => [...x, yesKey(l.itemId, l.app, l.offer)]);
  function swap(id, value) {
    const [app, k] = value.split('|');
    setPinned((x) => ({ ...x, [id]: app }));
    setChoice((x) => ({ ...x, [id]: { ...(x[id] || {}), [app]: Number(k) } }));
    if (onlyApps && !onlyApps.includes(app)) setOnlyApps(null);
    setAccepted((x) => [...x, yesKey(id, app, a.offers[id]?.[app]?.[Number(k)])]);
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
  const said = (l) => !!l && accepted.includes(yesKey(l.itemId, l.app, l.offer));
  const openSwap = p.lines.some((l) => l.offer.matchKind === 'substitute' && !said(l));
  const odd = a.items.filter((it) => !dropped.includes(it.id) && !said(lineOf[it.id])
    && (!lineOf[it.id] || lineOf[it.id].offer.matchKind !== 'exact'));
  const oddIds = new Set(odd.map((i) => i.id));
  const notConnected = p.apps.filter((x) => { const acc = (accounts || []).find((y) => y.app === x); return accounts && (!acc?.connected || acc.expired); });

  // A yes to the address holds only for these apps: moving an item to another app asks again.
  const where = addressProblem(a.addresses, p.apps, a.pincode);
  const yes = addressYes(a.approvalId, p.apps);
  const needsYes = !!where && yesHere !== yes;

  async function approve() {
    const names = joinNames(p.apps.map(appName));
    const ok = await confirm({
      title: 'Fill my carts?',
      body: html`<p>I will put ${plural(p.lines.length, 'item')} in your ${names} cart${p.apps.length > 1 ? 's' : ''}. You will pay about <b>${rs(p.total)}</b>.</p>
        <p class="note warn"><span aria-hidden="true">⚠️</span><span>${cart === 'replace' ? html`Anything already in your ${names} cart will be <b>removed first</b>.` : html`What is already in your ${names} cart will <b>stay</b>, so the bill may be higher.`}</span></p>
        ${odd.length > 0 && html`<p>${plural(odd.length, 'item is', 'items are')} different from what you asked. I will buy ${odd.length === 1 ? 'it' : 'them'} as shown.</p>`}
        <p class="muted">I stop at the cart. I never press Pay. You pay in the app.</p>`,
      yes: 'Yes, fill my carts', no: 'Go back',
    });
    if (!ok) return;
    setBusy(true); setErr('');
    const once = pin;
    setPin('');
    const plan = { apps: p.apps, total: p.total, lines: p.lines.map((l) => ({ itemId: l.itemId, app: l.app, productName: l.offer.productName, packLabel: l.offer.packLabel, packs: l.packs })) };
    const acceptedSwaps = p.lines.filter((l) => l.offer.matchKind === 'substitute' && said(l)).map((l) => l.itemId);
    try { await answerJob(job.id, true, { plan, fees: baseFees, acceptedSwaps, cart, ...(where && { addressYes: yes }) }, once); } catch (e) {
      if (e.code === 'over_limit' || e.code === 'avoid_item') setBlocked(e.data.message || e.message);
      else setErr(e.code === 'bad_pin' ? 'That PIN is not right.' : e.status === 409 ? 'This plan has closed. Go back to Basket and try again.' : e.message);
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
      <p>${worthLine(r.savings, checkingRupees(job))}</p>
      ${!p.proven && html`<p class="muted">This is the cheapest I found.</p>`}
      ${p.missing.length > 0 && html`<p class="muted">${plural(p.missing.length, 'item')} not found on any app.</p>`}
      ${a.expiresAt && html`<p class="muted small">Please decide by ${new Date(a.expiresAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}. After that I cancel and nothing goes in a cart.</p>`}
    </div>

    ${age > 0 && html`<div class="note"><span aria-hidden="true">🕒</span>
      <span>Prices from ${plural(age, 'minute')} ago</span>
      <button class="btn small" onClick=${checkAgain} disabled=${busy}>Check again</button></div>`}

    ${notConnected.length > 0 && html`<div class="note warn"><span aria-hidden="true">🔑</span>
      <span>${joinNames(notConnected.map(appName))} ${notConnected.length > 1 ? 'are' : 'is'} not logged in, so I cannot fill that cart. Ask your family to connect it, or pick another app below.</span></div>`}

    ${odd.length > 0 && html`<div class="card warn-block" role="region" aria-labelledby="odd-title">
      <h2 id="odd-title"><span aria-hidden="true">⚠️</span> Please check ${odd.length === 1 ? 'this item' : `these ${odd.length} items`}</h2>
      ${odd.map((it) => {
        const l = lineOf[it.id];
        return html`<div class="odd" key=${it.id}>
          <p><span class="muted">You asked for</span> <b>${it.name}</b> ${it.unit !== 'pc' || it.quantity > 1 ? qtyLabel(it) : ''}${it.brand ? ` (${it.brand})` : ''}</p>
          ${l ? html`<p><span class="muted">I found</span> <b>${l.offer.productName}</b> ${`${l.offer.packLabel}${l.packs > 1 ? ` × ${l.packs}` : ''} on ${appName(l.app)} for `}<b>${rs(l.offer.lineCost)}</b><${Usual} prices=${usual} line=${l} /> · <span class="tag-warn">${KIND_TEXT[l.offer.matchKind] || 'Different'}</span></p>`
            : html`<p class="tag-bad">Not found on any app.</p>`}
          ${swapping === it.id && html`<${SwapPicker} a=${a} it=${it} line=${l} onPick=${(v) => swap(it.id, v)} onClose=${() => setSwapping(null)} />`}
          <div class="row-btns">
            ${l && html`<button class="btn small primary" onClick=${() => accept(l)}>Accept</button>`}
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
          <span class="line-price">${rs(l.offer.lineCost)}<${Usual} prices=${usual} line=${l} /></span>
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

    <div class=${`card ${where ? 'warn-block' : ''}`} role="region" aria-labelledby="where-title">
      <h2 id="where-title">Where it will be delivered</h2>
      <ul class="clean">${p.apps.map((x) => html`<li key=${x}><b>${appName(x)}:</b> ${a.addresses?.[x] || 'I could not read the address'}</li>`)}</ul>
      ${where && html`<p role="alert">${where.message}</p>
        <label class="check"><input type="checkbox" checked=${!needsYes} onChange=${(e) => setYesHere(e.currentTarget.checked ? yes : '')} /><span>Yes, deliver there</span></label>`}
    </div>

    <fieldset class="card modes"><legend>Things already in your cart</legend>
      <label class="check"><input type="radio" name="cart" checked=${cart === 'keep'} onChange=${() => setCart('keep')} /><span>Keep it and add mine</span></label>
      <label class="check"><input type="radio" name="cart" checked=${cart === 'replace'} onChange=${() => setCart('replace')} /><span>Remove what is in the cart</span></label>
    </fieldset>

    ${blocked && html`<div class="card warn-block" role="alert">
      <p><b>${blocked}</b></p>
      ${settings?.hasPin ? html`<label class="field"><span>Family PIN, to allow it this once</span>
          <input type="password" inputmode="numeric" autocomplete="off" maxlength="6" value=${pin}
            onInput=${(e) => setPin(e.currentTarget.value.replace(/\D/g, ''))} /></label>
        <div class="actions"><button class="btn primary" onClick=${approve} disabled=${busy || openSwap || needsYes || pin.length < 4}>Allow once</button></div>`
        : html`<p>Change the list, or ask your family to change the limit.</p>`}
    </div>`}

    <${ErrorNote} msg=${err} />
    <div class="sticky-bar">
      <${CancelButton} job=${job} disabled=${busy} />
      <button class="btn primary big" onClick=${approve} disabled=${busy || openSwap || needsYes}>${busy ? 'Starting…' : 'Fill my carts'}</button>
    </div>
  </section>`;
}

// Shown only when today's price is 5% or more away from the usual one. Usual prices are per pack.
function Usual({ prices, line }) {
  const o = line.offer;
  const was = prices[`${line.app}|${o.productName}|${o.packLabel || ''}`];
  if (!(was > 0) || Math.abs(o.price - was) < was * 0.05) return null;
  const diff = Math.round((o.price - was) * line.packs);
  if (!diff) return null;
  return html`<span class="usual-price">usually ${rs(was * line.packs)} · <b>${rs(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than usual</b></span>`;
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
