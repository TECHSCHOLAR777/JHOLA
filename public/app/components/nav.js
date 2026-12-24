// Top tabs on desktop, bottom bar on phones (same element, CSS moves it).
import { html } from '../h.js';
import { navigate, LABS } from '../router.js';

const TABS = [
  ['basket', '🧺', 'Basket'],
  ['chat', '💬', 'Chat'],
  ['orders', '🧾', 'Orders'],
  ['family', '👪', 'Family'],
  ...(LABS ? [['labs', '🧪', 'Labs']] : []),
];

export function Nav({ tab, okCount, demo }) {
  function onKey(e) {
    const i = TABS.findIndex(([k]) => k === tab);
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = TABS[(i + step + TABS.length) % TABS.length][0];
    navigate(next);
    requestAnimationFrame(() => document.getElementById(`tab-${next}`)?.focus());
  }
  return html`<header class="top">
    <a class="brand" href="#/basket"><span class="logo" aria-hidden="true">🛍️</span><span class="name">jhola</span></a>
    <nav class="tabs" role="tablist" aria-label="Sections" onKeyDown=${onKey}>
      ${TABS.map(([k, icon, label]) => html`<button key=${k} id=${`tab-${k}`} role="tab" aria-selected=${tab === k ? 'true' : 'false'}
          aria-controls="main" tabIndex=${tab === k ? 0 : -1} class=${tab === k ? 'active' : ''} onClick=${() => navigate(k)}>
        <span class="tab-icon" aria-hidden="true">${icon}</span><span class="tab-label">${label}</span>
        ${k === 'basket' && okCount > 0 ? html`<span class="dot-badge" aria-label=${`${okCount} waiting for your OK`}>${okCount}</span>` : null}
      </button>`)}
    </nav>
    ${demo && html`<p class="demo-bar">Demo: sample prices, not real. Nothing is bought.</p>`}
  </header>`;
}
