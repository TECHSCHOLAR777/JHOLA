// Orders: past lists with status and "Order again".
import { html, useEffect } from '../h.js';
import { useStore, loadJobList, setDraft } from '../state.js';
import { navigate, LABS } from '../router.js';
import { rs, dateTime, appName, joinNames, listText } from '../util.js';
import { Skeleton, Empty, ErrorNote, StatusChip } from './ui.js';
import { JobView } from './job.js';

export function Orders({ id }) {
  if (id) return html`<${JobView} id=${id} back="#/orders" />`;
  return html`<${OrderList} />`;
}

function OrderList() {
  const { jobList, jobListError, jobs } = useStore();
  useEffect(() => { loadJobList(); }, []);
  if (!jobList && jobListError) return html`<${ErrorNote} msg=${jobListError} onRetry=${loadJobList} />`;
  if (!jobList) return html`<h1>Orders</h1><${Skeleton} lines=${3} label="Loading orders" /><${Skeleton} lines=${3} label="Loading orders" />`;
  const list = jobList.filter((j) => LABS || j.type === 'jhola').map((j) => ({ ...j, ...(jobs[j.id] || {}) }));

  function again(j) {
    const items = (j.input?.items || []).map(({ id, ...i }) => ({ ...i, id }));
    const text = listText(items);
    setDraft({ text, items, parsedText: text, apps: j.input?.apps || null });
    navigate('basket');
  }

  return html`<section class="orders">
    <h1>Orders</h1>
    <${ErrorNote} msg=${jobListError} onRetry=${loadJobList} />
    ${!list.length ? html`<${Empty} icon="🧾" title="No orders yet"
        action=${html`<a class="btn primary" href="#/basket">Type your first list</a>`}>Your lists and carts will show here.</${Empty}>`
      : html`<ul class="order-list">${list.map((j) => {
        const items = j.input?.items || [];
        const total = j.result?.plan?.total ?? j.result?.carts?.reduce((s, c) => s + (Number(c.actual) || 0), 0);
        const apps = j.result?.plan?.apps || j.input?.apps || [];
        return html`<li class="card order" key=${j.id}>
          <div class="order-top">
            <${StatusChip} status=${j.status} />
            <span class="muted">${dateTime(j.createdAt)}</span>
          </div>
          <p class="order-items">${items.length ? items.map((i) => i.name).join(', ') : (j.title || '').replace(/^\w+:\s*/, '')}</p>
          <p class="muted">${apps.length ? joinNames(apps.map(appName)) : ''}${total > 0 ? ` · ${rs(total)}` : ''}</p>
          <div class="row-btns">
            <a class="btn" href=${`#/orders/${encodeURIComponent(j.id)}`}>Open</a>
            ${j.type === 'jhola' && items.length > 0 && html`<button class="btn primary" onClick=${() => again(j)}>Order again</button>`}
          </div>
        </li>`;
      })}</ul>`}
  </section>`;
}
