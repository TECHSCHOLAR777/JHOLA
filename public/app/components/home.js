// Basket home: greeting, the big list box, editable rows, "Find cheapest".
import { html, useRef, useState, useEffect } from '../h.js';
import { APPS } from '/lib/basket.js';
import { post } from '../api.js';
import { useStore, getState, setDraft, toast, rememberJob, watchJob, loadJobList } from '../state.js';
import { navigate } from '../router.js';
import { greeting, appName, joinNames, listText } from '../util.js';
import { ErrorNote, useHousehold } from './ui.js';
import { Speak, addWords } from './voice.js';
import { OrderQuestions } from './ordered.js';

const EXAMPLES = ['doodh 2 packet, atta 5kg, maggi 4, dhaniya', 'amul butter 2, anda 12, bread, kela 6', 'chai patti 500g, cheeni 1kg, parle-g 4'];
const UNITS = [['pc', 'pieces'], ['g', 'grams'], ['ml', 'ml']];

export function Home() {
  const s = useStore();
  const { draft, profile, accounts, settings } = s;
  const [pending, setPending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');
  const household = useHousehold();
  const notWorth = household?.notWorth;
  const ctrl = useRef(null);
  const seq = useRef(0);
  const timer = useRef(null);

  // Recent lists only: asking about last month's would be noise.
  const recent = (s.jobList || []).filter((j) => Date.now() - j.finishedAt < 7 * 86400e3);
  const apps = draft.apps || (settings?.defaultApps?.length ? settings.defaultApps.filter((a) => APPS.includes(a)) : APPS);
  const connected = (accounts || []).filter((a) => a.connected && !a.expired);
  const needsSetup = accounts && !connected.length && !profile.pincode;

  // Read the latest text. Older requests are aborted and their replies ignored.
  // `sent` is the list as shown, to read it again after an answer.
  function parse(text, sent) {
    clearTimeout(timer.current);
    ctrl.current?.abort();
    const n = ++seq.current;
    if (!text.trim()) { setPending(false); setDraft({ items: [], parsedText: text, answers: {} }); return Promise.resolve([]); }
    const c = new AbortController();
    ctrl.current = c;
    setPending(true);
    const body = { text, answers: getState().draft.answers || {}, ...(sent ? { items: sent } : {}) };
    return post('/api/jhola/parse', body, { signal: c.signal }).then(({ items }) => {
      if (n !== seq.current) return null;
      const old = new Map(sent ? [] : getState().draft.items.filter((i) => i.edited).map((i) => [i.raw, i]));
      const merged = (items || []).map((i) => old.get(i.raw) || i);
      setDraft({ items: merged, parsedText: text });
      setPending(false);
      return merged;
    }).catch((e) => {
      if (e.name === 'AbortError' || n !== seq.current) return null;
      setPending(false);
      setErr('Could not read the list. Please try again.');
      return null;
    });
  }
  useEffect(() => () => { clearTimeout(timer.current); ctrl.current?.abort(); }, []);

  function changeText(text) {
    setDraft({ text });
    setErr('');
    clearTimeout(timer.current);
    setPending(true);
    timer.current = setTimeout(() => parse(text), 400);
  }
  // A usual already typed or already read from the list is not added again.
  function addUsual(u) {
    const { text, items } = getState().draft;
    const low = (v) => String(v || '').trim().toLowerCase();
    const bare = (v) => low(v).replace(/\d+(\.\d+)?\s*((kg|g|ml|l)(?![a-z]))?/g, ' ').replace(/\s+/g, ' ').trim();
    const full = usualName(u);
    const there = items.some((i) => low(i.name) === low(u.name) && (!i.brand || !u.brand || low(i.brand) === low(u.brand)))
      || text.split(/[,\n]+/).some((part) => [bare(u.name), bare(full)].includes(bare(part)));
    if (there) return toast(`${full} is already in your list.`);
    changeText(addWords(text, listText([{ ...u, name: full }])));
  }
  function useExample(text) { setDraft({ text, items: [] }); parse(text); }

  // An answer given before an edit no longer applies to what the item says now.
  const without = (id) => Object.fromEntries(Object.entries(draft.answers || {}).filter(([key]) => key !== id));
  function editItem(k, patch) {
    setDraft({
      items: draft.items.map((it, i) => (i === k ? { ...it, ...patch, ask: null, note: null, asWritten: false, edited: true } : it)),
      answers: without(draft.items[k].id),
    });
  }
  // One tap on an option (none: take the answer back), then the server reads the list again.
  function answer(id, option) {
    setDraft({ answers: option ? { ...draft.answers, [id]: option } : without(id) });
    const now = getState().draft;
    setErr('');
    parse(now.text, now.text === now.parsedText ? now.items : undefined);
  }
  function removeItem(k) { setDraft({ items: draft.items.filter((_, i) => i !== k) }); }
  function toggleApp(a) {
    const next = apps.includes(a) ? apps.filter((x) => x !== a) : APPS.filter((x) => x === a || apps.includes(x));
    setDraft({ apps: next });
  }

  async function submit(e) {
    e.preventDefault();
    if (submitting) return;
    setErr('');
    setSubmitting(true);
    try {
      let items = s.draft.items;
      if (pending || s.draft.parsedText !== s.draft.text) items = (await parse(s.draft.text)) || [];
      items = items.filter((i) => String(i.name || '').trim());
      const { parsedText, answers = {} } = getState().draft;
      if (!items.length) { setErr('Type what you need first, for example "doodh 2, atta 5kg".'); return; }
      if (items.some((i) => i.ask && !i.leftOut)) { setErr('Please check the questions under your items first.'); return; }
      if (!apps.length) { setErr('Pick at least one app under "Which apps".'); return; }
      const { id } = await post('/api/jhola', { text: parsedText, items, answers, apps });
      // A medicine or allergy question is asked again for the next check.
      setDraft({ answers: {} });
      rememberJob(id);
      watchJob(id);
      loadJobList();
      navigate(`basket/${id}`);
    } catch (ex) {
      if (ex.code === 'needs_answers') {
        setDraft({ items: ex.data.items || [] });
        setErr('Please check the questions under your items first.');
      } else if (ex.code === 'busy' || ex.status === 409) {
        const id = ex.data?.id || ex.data?.jobId;
        toast('Jhola is already working on a list. Showing it now.');
        if (id) { watchJob(id); navigate(`basket/${id}`); }
      } else setErr(ex.message);
    } finally { setSubmitting(false); }
  }

  const items = draft.items;
  const asking = !pending && items.some((i) => i.ask && !i.leftOut);
  const showSkeleton = pending && !items.length && draft.text.trim();
  const usuals = [...(household?.usuals || [])].sort((a, b) => !!b.due - !!a.due);

  return html`<section class="home">
    <h1 class="hello">${greeting(profile.full_name)}</h1>
    ${recent.map((j) => html`<${OrderQuestions} key=${j.id} job=${j} />`)}
    <p class="lede">Type your list the way you would say it. I find the cheapest way to buy it on ${joinNames(apps.map(appName)) || 'your apps'}.</p>

    ${needsSetup && html`<div class="note warn"><span aria-hidden="true">👪</span>
      <span>Ask your family to finish setup first: add your address and connect an app.</span>
      <a class="btn small" href="#/family">Open Family</a></div>`}

    ${usuals.length > 0 && html`<div class="chips" role="group" aria-labelledby="usuals-title">
      <h2 id="usuals-title" class="usuals-title">Your usuals <span class="muted small">Tap to add</span></h2>
      ${usuals.map((u) => html`<button type="button" class=${`chip-btn usual ${u.due ? 'due' : ''}`} key=${`${u.name}|${u.brand}|${u.unit}`} onClick=${() => addUsual(u)}>
        + ${usualName(u)}${u.due && html` <span class="tag-warn">· running low?</span>`}</button>`)}
    </div>`}

    <form class="list-form" onSubmit=${submit}>
      <label class="field big-field">
        <span class="field-title">Your list</span>
        <textarea rows="4" maxlength="2000" value=${draft.text} onInput=${(e) => changeText(e.currentTarget.value)}
          placeholder="doodh 2 packet, atta 5kg, maggi 4, dhaniya" aria-describedby="list-hint"></textarea>
      </label>
      <p id="list-hint" class="muted">Separate items with commas or new lines. Hindi words are fine.</p>
      <${Speak} disabled=${submitting} onWords=${(words) => changeText(addWords(getState().draft.text, words))} />

      <div class="chips" role="group" aria-label="Examples">
        <span class="muted">Try:</span>
        ${EXAMPLES.map((x) => html`<button type="button" class="chip-btn" key=${x} onClick=${() => useExample(x)}>${x}</button>`)}
      </div>

      ${showSkeleton && html`<div class="items" aria-busy="true"><div class="skel"></div><div class="skel" style="width:70%"></div></div>`}
      ${items.length > 0 && html`<div class="items" aria-live="polite">
        <h2 class="items-title">I understood ${items.length === 1 ? '1 item' : `${items.length} items`}</h2>
        ${items.map((it, k) => html`<${ItemRow} key=${it.id || k} it=${it} k=${k} onEdit=${editItem} onRemove=${removeItem} onAnswer=${answer}
          answered=${!!draft.answers?.[it.id]} />`)}
      </div>`}

      <details class="apps-pick">
        <summary>Which apps: ${joinNames(apps.map(appName)) || 'none'}</summary>
        <fieldset><legend class="sr-only">Apps to check</legend>
          ${APPS.map((a) => {
            const acc = (accounts || []).find((x) => x.app === a);
            const st = acc?.connected ? (acc.expired ? 'login expired' : 'connected') : 'not connected';
            return html`<label class="check" key=${a}><input type="checkbox" checked=${apps.includes(a)} onChange=${() => toggleApp(a)} />
              <span>${appName(a)} <span class="muted">(${st})</span></span></label>`;
          })}
        </fieldset>
      </details>

      ${notWorth && html`<p class="note">Lately, checking prices has cost about ₹${notWorth.cost} and saved about ₹${notWorth.saving}. You can still check.</p>`}
      <${ErrorNote} msg=${err} />
      <button class="btn primary big wide" type="submit" disabled=${submitting || pending || asking || !draft.text.trim()}
        aria-describedby=${asking ? 'ask-hint' : undefined}>
        ${submitting ? 'Starting…' : pending ? 'Reading your list…' : 'Find cheapest'}
      </button>
      ${asking && html`<p id="ask-hint" class="tag-warn">First answer the questions under your items.</p>`}
    </form>
  </section>`;
}

const usualName = (u) => (u.brand && !String(u.name).toLowerCase().includes(String(u.brand).toLowerCase()) ? `${u.brand} ${u.name}` : String(u.name));

function ItemRow({ it, k, onEdit, onRemove, onAnswer, answered }) {
  const id = `it-${k}`;
  if (it.leftOut) {
    return html`<div class="item-row"><div class="note"><span aria-hidden="true">➖</span><span>${it.name}: ${it.note || 'Left out.'}</span>
      ${answered && html`<button type="button" class="btn small" aria-label=${`Put back ${it.name}`} onClick=${() => onAnswer(it.id, null)}>Put it back</button>`}</div></div>`;
  }
  return html`<div class="item-row">
    <div class="item-main">
      <label class="field grow"><span>Item</span>
        <input id=${`${id}-name`} value=${it.name} onInput=${(e) => onEdit(k, { name: e.currentTarget.value })} /></label>
      <label class="field qty"><span>How much</span>
        <input type="number" min="1" inputmode="numeric" value=${it.quantity}
          onInput=${(e) => onEdit(k, { quantity: Math.max(1, Number(e.currentTarget.value) || 1) })} /></label>
      <label class="field unit"><span>Unit</span>
        <select value=${it.unit} onChange=${(e) => onEdit(k, { unit: e.currentTarget.value })}>
          ${UNITS.map(([v, l]) => html`<option value=${v}>${l}</option>`)}
        </select></label>
      <button type="button" class="btn ghost icon" aria-label=${`Remove ${it.name}`} onClick=${() => onRemove(k)}>✕</button>
    </div>
    ${it.ask && html`<div class="note warn"><span aria-hidden="true">❓</span><span>${it.ask.text}</span>
      <div class="chips" role="group" aria-label=${`Answers for ${it.name}`}>
        ${it.ask.options.map((o) => html`<button type="button" class="chip-btn" key=${o.id} onClick=${() => onAnswer(it.id, o.id)}>${o.label}</button>`)}
      </div></div>`}
    ${!it.ask && it.note && html`<p class="muted small">${it.note}</p>`}
    <details class="item-more">
      <summary>Details${it.brand ? `: ${it.brand}` : ''}${it.allowSubstitute === false ? ' · exact only' : ''}</summary>
      <div class="item-detail">
        <label class="field"><span>Brand (optional)</span>
          <input value=${it.brand || ''} placeholder="any brand"
            onInput=${(e) => onEdit(k, { brand: e.currentTarget.value.trim().toLowerCase() || null })} /></label>
        <label class="check"><input type="checkbox" checked=${it.allowSubstitute === false}
          onChange=${(e) => onEdit(k, { allowSubstitute: !e.currentTarget.checked })} />
          <span>Only this exact item, no swaps</span></label>
      </div>
    </details>
  </div>`;
}
