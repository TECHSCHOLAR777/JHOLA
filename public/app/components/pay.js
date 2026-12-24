// Pay screen: one card per filled cart, total to pay, "Pay on <app>". Jhola never pays.
import { html } from '../h.js';
import { useStore, setState, setDraft } from '../state.js';
import { navigate } from '../router.js';
import { appName, joinNames, rs, plural } from '../util.js';

const NOT_FILLED = {
  logged_out: ['🔑', 'logged you out', 'Ask your family to log in again on the Family page.'],
  not_connected: ['🔑', 'is not connected', 'Ask your family to connect it on the Family page.'],
  error: ['⚠️', 'cart could not be filled', 'Open the app and check the cart before paying.'],
  wrong_address: ['📍', 'shows a different delivery address', 'Open the app and change the address before you pay.'],
};

// What was in the cart before Jhola touched it, and what happened to it.
function Before({ cart }) {
  if (!cart.existing?.length) return null;
  return html`<p class="muted">${cart.choice === 'replace' ? 'Removed from your cart' : 'Already in your cart'}: ${cart.existing.map((x) => `${x.name} × ${x.qty}`).join(', ')}.${cart.includesExisting ? ' The total includes these.' : ''}</p>`;
}

export function Carts({ job }) {
  const demo = useStore().settings?.demo === true;
  const r = job.result;
  const filled = r.carts.filter((c) => c.state === 'filled');
  const total = filled.reduce((s, c) => s + (Number(c.actual ?? c.planned) || 0), 0);
  const changes = new Map((job.priceChanges || []).map((x) => [x.app, x]));
  const newList = () => { setDraft({ text: '', items: [], parsedText: '' }); navigate('basket'); };

  return html`<section class="pay">
    <div class="card plan-head">
      ${filled.length
        ? html`<p class="muted">Your cart${filled.length > 1 ? 's are' : ' is'} ready</p>
          <h1 class="pay-line">To pay ${rs(total)}</h1>
          <p>Pay in ${joinNames(filled.map((c) => appName(c.app)))} yourself. Jhola never presses Pay.</p>`
        : html`<h1>No cart could be filled</h1><p>${r.message || 'See the notes below.'}</p>`}
    </div>

    ${r.carts.map((c) => {
      const name = appName(c.app);
      if (c.state !== 'filled') {
        const [icon, what, next] = NOT_FILLED[c.state] || NOT_FILLED.error;
        return html`<div class="card app-card" key=${c.app}>
          <h2>${name}</h2>
          <p class="state warn"><span aria-hidden="true">${icon}</span> ${name} ${what}.</p>
          <p>${next}</p>
          <${Before} cart=${c} />
          ${/logged_out|not_connected/.test(c.state) && html`<a class="btn" href="#/family">Open Family</a>`}
        </div>`;
      }
      const k = c.cart || {};
      // The app may report a price per pack or for the whole line; the item total tells which.
      const whole = Math.abs((k.lines || []).reduce((s, l) => s + Number(l.price), 0) - k.item_total) < 1;
      const ch = changes.get(c.app);
      const changed = c.priceChanged || ch || (c.diff != null && Math.abs(c.diff) > 10);
      const diff = ch ? ch.actual - ch.planned : c.diff;
      return html`<div class="card app-card" key=${c.app}>
        <div class="app-card-head"><h2>${name}</h2><span class="price">${rs(c.actual ?? c.planned)}</span></div>
        ${changed && html`<div class="note warn" role="status"><span aria-hidden="true">⚠️</span>
          <span>The price changed. I planned ${rs(ch?.planned ?? c.planned)}, the cart says ${rs(ch?.actual ?? c.actual)}${diff ? ` (${diff > 0 ? `${rs(diff)} more` : `${rs(-diff)} less`})` : ''}. Check it before you pay.</span></div>`}
        <${Before} cart=${c} />
        ${c.addressUnchecked && html`<p class="note warn"><span aria-hidden="true">📍</span><span>I could not check the address on this cart. Look at it before you pay.</span></p>`}
        <ul class="lines">${(k.lines || []).map((l, i) => html`<li key=${i}>
          <div class="line-main"><span>${l.name}</span><span class="muted">${l.qty > 1 ? `${l.qty} × ` : ''}${l.pack || ''}</span></div>
          <span class="line-price">${rs(whole || !(l.qty > 1) ? l.price : l.price * l.qty)}</span></li>`)}</ul>
        ${k.missing?.length > 0 && html`<p class="note bad"><span aria-hidden="true">❗</span><span>Not in the cart: ${k.missing.join(', ')}</span></p>`}
        <details class="fees"><summary>Details: fees</summary>
          <dl class="fee-list">
            <div><dt>Items</dt><dd>${rs(k.item_total)}</dd></div>
            <div><dt>Delivery</dt><dd>${k.delivery_fee ? rs(k.delivery_fee) : 'Free'}</dd></div>
            <div><dt>Handling</dt><dd>${rs(k.handling_fee)}</dd></div>
            ${k.small_cart_fee > 0 && html`<div><dt>Small cart fee</dt><dd>${rs(k.small_cart_fee)}</dd></div>`}
            ${k.other_fees > 0 && html`<div><dt>Other</dt><dd>${rs(k.other_fees)}</dd></div>`}
            <div class="total"><dt>To pay</dt><dd>${rs(c.actual)}</dd></div>
          </dl>
          <p class="muted small">I planned ${rs(c.planned)}.</p>
        </details>
        ${demo ? html`<p class="note"><span aria-hidden="true">🔒</span><span>Payment is off in the demo</span></p>`
          : html`<button class="btn primary big wide" onClick=${() => setState({ win: { app: c.app, purpose: 'pay' } })}>Pay on ${name}</button>
        <p class="muted small">Opens your own ${name} so you can pay with your UPI. You can also open the ${name} app on your phone: the cart is on your account.</p>`}
      </div>`;
    })}

    ${r.plan?.lines && filled.length < r.carts.length && html`<p class="muted">${plural(r.carts.length - filled.length, 'cart')} could not be filled.</p>`}
    <div class="actions"><button class="btn" onClick=${newList}>Start a new list</button></div>
  </section>`;
}
