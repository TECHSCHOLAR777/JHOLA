// Shared building blocks: toasts, confirm dialog, skeletons, empty states, status rows.
import { html, useEffect, useRef, useState } from '../h.js';
import { useStore, dismissToast, closeDialog } from '../state.js';
import { api } from '../api.js';

// undefined = loading, null = could not be read (the screen then leaves that part out).
export function useHousehold() {
  const [data, setData] = useState(undefined);
  useEffect(() => { api('/api/household').then(setData, () => setData(null)); }, []);
  return data;
}

export function Toasts() {
  const { toasts } = useStore();
  return html`<div class="toasts" role="status" aria-live="polite">
    ${toasts.map((t) => html`<div key=${t.id} class=${`toast ${t.tone}`}>
      <span>${t.msg}</span>
      <button class="toast-x" aria-label="Close message" onClick=${() => dismissToast(t.id)}>✕</button>
    </div>`)}
  </div>`;
}

export function Dialog() {
  const { dialog } = useStore();
  const ref = useRef();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (dialog && !d.open) d.showModal();
    if (!dialog && d.open) d.close();
  }, [dialog]);
  return html`<dialog ref=${ref} class="modal" aria-labelledby="dlg-title"
      onCancel=${(e) => { e.preventDefault(); closeDialog(false); }}>
    ${dialog && html`<div>
      <h2 id="dlg-title">${dialog.title}</h2>
      <div class="dlg-body">${dialog.body}</div>
      <div class="actions">
        <button class="btn" onClick=${() => closeDialog(false)}>${dialog.no}</button>
        <button class=${`btn ${dialog.tone === 'danger' ? 'danger' : 'primary'}`} onClick=${() => closeDialog(true)}>${dialog.yes}</button>
      </div>
    </div>`}
  </dialog>`;
}

export const Skeleton = ({ lines = 3, label = 'Loading' }) => html`<div class="card skel-card" aria-busy="true" aria-label=${label}>
  ${Array.from({ length: lines }, (_, i) => html`<div key=${i} class="skel" style=${`width:${90 - i * 15}%`}></div>`)}
</div>`;

export const Empty = ({ icon = '🧺', title, children, action }) => html`<div class="card empty">
  <div class="empty-icon" aria-hidden="true">${icon}</div>
  <h2>${title}</h2>
  ${children && html`<p>${children}</p>`}
  ${action}
</div>`;

export const ErrorNote = ({ msg, onRetry }) => (msg ? html`<div class="note bad" role="alert">
  <span aria-hidden="true">⚠️</span><span>${msg}</span>
  ${onRetry && html`<button class="btn small" onClick=${onRetry}>Try again</button>`}
</div>` : null);

// Status shown with an icon and words, never colour alone.
export const STATES = {
  queued: ['⏳', 'Waiting to start', 'muted'],
  searching: ['🔎', 'Checking prices…', 'busy'],
  scanning: ['🔎', 'Trying another way…', 'busy'],
  filling: ['🛒', 'Putting items in the cart…', 'busy'],
  done: ['✅', 'Prices found', 'good'],
  filled: ['✅', 'Cart ready', 'good'],
  logged_out: ['🔑', 'Needs login', 'warn'],
  not_connected: ['🔑', 'Not connected', 'warn'],
  location_needed: ['📍', 'Needs your address', 'warn'],
  unavailable: ['🚫', 'Not available right now', 'bad'],
  error: ['⚠️', 'Something went wrong', 'bad'],
};
export function StateBadge({ state, text }) {
  const [icon, label, tone] = STATES[state] || ['•', state ? String(state).replace(/_/g, ' ') : 'Waiting', 'muted'];
  return html`<span class=${`state ${tone}`}><span aria-hidden="true">${icon}</span> ${text || label}</span>`;
}

export const JOB_STATUS = {
  running: ['⏳', 'Working', 'busy'],
  awaiting_approval: ['✋', 'Needs your OK', 'warn'],
  done: ['✅', 'Carts ready', 'good'],
  partial: ['🟡', 'Partly ready', 'warn'],
  failed: ['⚠️', 'Did not work', 'bad'],
  cancelled: ['✖️', 'Stopped', 'muted'],
  needs_input: ['✋', 'Needs something', 'warn'],
  interrupted: ['⏸️', 'Stopped', 'muted'],
  timed_out: ['⌛', 'Took too long', 'bad'],
};
export function StatusChip({ status }) {
  const [icon, label, tone] = JOB_STATUS[status] || ['•', String(status || ''), 'muted'];
  return html`<span class=${`chip ${tone}`}><span aria-hidden="true">${icon}</span> ${label}</span>`;
}
