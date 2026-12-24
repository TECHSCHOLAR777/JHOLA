// Entry point: boot, routes, global banners.
import { html, render, useEffect } from './h.js';
import { useStore, getState, boot, lastJobId, watchJob, loadJobList } from './state.js';
import { useRoute, navigate } from './router.js';
import { needsOk, isActive, appName } from './util.js';
import { Nav } from './components/nav.js';
import { Login } from './components/login.js';
import { Home } from './components/home.js';
import { Chat } from './components/chat.js';
import { JobView } from './components/job.js';
import { Orders } from './components/orders.js';
import { Family } from './components/family.js';
import { Labs } from './components/labs.js';
import { AppWindow } from './components/appwindow.js';
import { Toasts, Dialog, Skeleton } from './components/ui.js';

function App() {
  const s = useStore();
  const route = useRoute();

  // Every job we know about, live ones overriding the list copy.
  const known = new Map((s.jobList || []).map((j) => [j.id, j]));
  for (const [id, j] of Object.entries(s.jobs)) if (!j.missing) known.set(id, { ...known.get(id), ...j });
  const waiting = [...known.values()].filter(needsOk);
  const placed = [...known.values()].flatMap((j) => (j.alerts || []).filter((a) => a.code === 'order_placed').map((a) => ({ ...a, id: j.id })));

  useEffect(() => {
    document.title = waiting.length ? `(${waiting.length}) Needs your OK · Jhola` : 'Jhola';
  }, [waiting.length]);

  useEffect(() => { window.scrollTo(0, 0); }, [route.tab, route.id, route.sub]);

  // Reopen the last list if it is still going.
  useEffect(() => {
    if (s.boot !== 'ready' || route.tab !== 'basket' || route.id) return;
    const id = lastJobId();
    const j = id && known.get(id);
    if (j && isActive(j)) navigate(`basket/${id}`, { replace: true });
  }, [s.boot, s.jobList]);

  if (s.boot === 'loading') return html`<main class="center-screen" id="main"><${Skeleton} lines=${4} label="Opening Jhola" /></main>`;
  if (s.boot === 'login') return html`<${Login} />`;
  if (s.boot === 'error') return html`<${BootError} msg=${s.bootError} />`;

  const banners = waiting.filter((j) => j.id !== route.id);
  const alarms = placed.filter((a) => a.id !== route.id);
  return html`
    <a class="skip" href="#main" onClick=${(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
    <${Nav} tab=${route.tab} okCount=${waiting.length} demo=${s.settings?.demo === true} />
    ${alarms.length > 0 && html`<div class="alarm-bar" role="alert">
      <span aria-hidden="true">🚨</span> An order may have been placed${alarms[0].app ? ` on ${appName(alarms[0].app)}` : ''}. Check the app now.
      <a class="btn small" href=${`#/basket/${encodeURIComponent(alarms[0].id)}`}>See what happened</a></div>`}
    ${banners.length > 0 && html`<div class="ok-bar" role="status" aria-live="polite">
      <span aria-hidden="true">✋</span> <span>${banners.length === 1 ? 'Your list needs your OK.' : `${banners.length} lists need your OK.`}</span>
      <a class="btn small primary" href=${`#/basket/${encodeURIComponent(banners[0].id)}`}>Look now</a></div>`}
    <main id="main" tabIndex="-1" class=${`tab-${route.tab}`}>
      ${route.tab === 'basket' && (route.id ? html`<${JobView} id=${route.id} />` : html`<${Home} />`)}
      ${route.tab === 'chat' && html`<${Chat} />`}
      ${route.tab === 'orders' && html`<${Orders} id=${route.id} />`}
      ${route.tab === 'family' && html`<${Family} />`}
      ${route.tab === 'labs' && html`<${Labs} sub=${route.sub} id=${route.id} />`}
    </main>
    <${Toasts} />
    <${Dialog} />
    <${AppWindow} />`;
}

function BootError({ msg }) {
  return html`<main class="center-screen" id="main">
    <div class="card login" role="alert">
      <div class="logo big" aria-hidden="true">😟</div>
      <h1>Jhola could not start</h1>
      <p>${msg || 'Something went wrong.'}</p>
      <p class="muted">Check the internet. If it keeps happening, ask your family to restart Jhola.</p>
      <button class="btn primary big wide" onClick=${boot}>Try again</button>
    </div>
  </main>`;
}

// Old links (#jhola, #history, #setup, #me) land on the new pages.
const OLD = { '#jhola': 'basket', '#order': 'basket', '#history': 'orders', '#setup': 'family', '#me': 'family' };
if (OLD[location.hash]) history.replaceState(null, '', `#/${OLD[location.hash]}`);

window.__jholaBooted = true;
const root = document.getElementById('app');
root.textContent = '';
render(html`<${App} />`, root);
boot();
// Pick up lists started elsewhere (another tab or device) so the "Needs your OK" banner shows.
async function refresh() {
  if (getState().boot !== 'ready' || document.hidden) return;
  await loadJobList();
  for (const j of getState().jobList || []) if (isActive(j)) watchJob(j.id);
}
setInterval(refresh, 60000);
document.addEventListener('visibilitychange', refresh);
