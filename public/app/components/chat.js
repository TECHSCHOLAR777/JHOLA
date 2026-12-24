// Chat: tell Jhola the list in your own words. The chat lives in the store, so a reply still lands if you switch tabs.
import { html, useEffect, useRef, useState } from '../h.js';
import { api, post, del } from '../api.js';
import { useStore, getState, setState, confirm, watchJob, rememberJob, loadJobList } from '../state.js';
import { qtyLabel } from '../util.js';
import { ErrorNote } from './ui.js';
import { Speak, addWords } from './voice.js';

const STARTERS = ['doodh 2 packet, atta 5kg, maggi 4', 'amul butter 2, anda 12, bread', 'What can you do?'];

const setChat = (patch) => setState((s) => ({ chat: { ...s.chat, ...patch } }));

async function load() {
  setChat({ error: '' });
  try {
    const d = await api('/api/chat');
    setChat({ loaded: true, messages: d.messages || [], items: d.items || null, question: d.question || null, jobId: d.jobId || null });
  } catch (e) { setChat({ error: e.message }); }
}

// typed = the text came from the box, so clear the box once it has been accepted.
async function send(text, typed = false) {
  const { chat } = getState();
  if (chat.busy || !chat.loaded || !text.trim()) return;
  const turn = {}; // a logout or "Start over" replaces busy, so a late answer is dropped
  setChat({ busy: turn, live: null, error: '', messages: [...chat.messages, { role: 'user', text }] });
  try {
    let said = '';
    const onEvent = (e) => {
      if (getState().chat.busy !== turn) return;
      said = e.kind === 'text' ? said + e.delta : '';
      setChat({ live: said || e.text });
    };
    const r = await post('/api/chat', { text }, { onEvent });
    const now = getState().chat;
    if (now.busy !== turn) return;
    setChat({
      busy: false,
      messages: [...now.messages, { role: 'assistant', text: r.reply }],
      items: r.items || null,
      question: r.question || null,
      jobId: r.jobId || now.jobId,
      // Keep what was typed while the answer was coming.
      ...(typed && now.text === text ? { text: '' } : {}),
    });
    if (r.jobId && r.jobId !== now.jobId) {
      rememberJob(r.jobId);
      watchJob(r.jobId);
      loadJobList();
    }
  } catch (e) {
    if (getState().chat.busy !== turn) return;
    // Take the unsent message back out; the typed text is still in the box.
    setChat({ busy: false, error: e.message, messages: chat.messages });
  }
}

export function Chat() {
  const { chat } = useStore();
  const { messages, items, question, jobId, text, busy, live, loaded, error } = chat;
  const [clearing, setClearing] = useState(false);
  const end = useRef(null);
  const seen = useRef(messages.length);
  const waiting = !!busy || clearing;

  useEffect(() => { if (!getState().chat.loaded) load(); }, []);
  // Only follow new messages; on opening the tab the page stays at the top.
  useEffect(() => {
    if (messages.length > seen.current) end.current?.scrollIntoView({ block: 'nearest' });
    seen.current = messages.length;
  }, [messages.length]);
  useEffect(() => { if (busy && live) end.current?.scrollIntoView({ block: 'nearest' }); }, [live]);

  function submit(e) {
    e.preventDefault();
    if (!clearing) send(text, true);
  }
  function onKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) submit(e);
  }
  async function startOver() {
    if (waiting) return;
    if (!(await confirm({ title: 'Start over?', body: 'This clears the chat.', yes: 'Yes, start over' }))) return;
    if (getState().chat.busy) return;
    setClearing(true);
    setChat({ error: '' });
    try {
      await del('/api/chat');
      setChat({ messages: [], items: null, question: null, jobId: null });
    } catch (e) { setChat({ error: e.message }); }
    setClearing(false);
  }

  return html`<section class="chat">
    <h1>Chat with Jhola</h1>
    <p class="lede">Tell me your list the way you would say it.</p>

    <div class="chat-log" role="log" aria-label="Messages">
      ${messages.map((m, k) => html`<div key=${k} class=${`bubble ${m.role === 'user' ? 'me' : 'them'}`}>
        <strong class="who">${m.role === 'user' ? 'You' : 'Jhola'}</strong>
        <p>${m.text}</p>
      </div>`)}
    </div>

    ${items?.length > 0 && html`<div class="card chat-list">
      <h2>Your list</h2>
      <ul class="clean">
        ${items.map((it, k) => html`<li key=${it.id || k}>
          <span>${it.name}</span><strong>${it.leftOut ? 'left out' : qtyLabel(it)}</strong>
          ${it.ask && html`<span class="ask tag-warn">${it.ask.text}</span>`}
          ${!it.ask && it.note && html`<span class="ask muted small">${it.note}</span>`}
        </li>`)}
      </ul>
      ${question && html`<div class="chips" role="group" aria-label=${question.text}>
        <span>${question.text}</span>
        ${question.options.map((o) => html`<button type="button" class="chip-btn" key=${o.id} disabled=${waiting}
          onClick=${() => send(o.label)}>${o.label}</button>`)}
      </div>`}
      ${!items.some((i) => i.ask && !i.leftOut) && html`<button type="button" class="btn primary big wide" disabled=${waiting}
        onClick=${() => send('yes')}>Yes, check prices</button>`}
    </div>`}

    ${jobId && html`<p><a class="btn" href=${`#/basket/${encodeURIComponent(jobId)}`}>See prices</a></p>`}

    ${busy && live && html`<div class="bubble them chat-live" aria-hidden="true">
      <strong class="who">Jhola</strong>
      <p>${live}</p>
    </div>`}

    <p class="muted chat-status" role="status">${busy ? 'Thinking…' : !loaded && !error ? 'Opening the chat…' : ''}</p>
    <${ErrorNote} msg=${error} onRetry=${loaded ? undefined : load} />

    ${loaded && !messages.length && html`<div class="chips" role="group" aria-label="Ways to start">
      <span class="muted">Try:</span>
      ${STARTERS.map((x) => html`<button type="button" class="chip-btn" key=${x} disabled=${waiting} onClick=${() => send(x)}>${x}</button>`)}
    </div>`}

    <form class="chat-form" onSubmit=${submit} ref=${end}>
      <label class="field">
        <span class="field-title">Your message</span>
        <textarea rows="2" maxlength="2000" value=${text} aria-describedby="chat-hint"
          onInput=${(e) => setChat({ text: e.currentTarget.value })} onKeyDown=${onKeyDown}></textarea>
      </label>
      <p id="chat-hint" class="muted small">Press Enter to send. Shift and Enter makes a new line.</p>
      <${Speak} disabled=${waiting} onWords=${(words) => setChat({ text: addWords(getState().chat.text, words) })} />
      <div class="actions">
        ${messages.length > 0 && html`<button type="button" class="btn ghost" disabled=${waiting} onClick=${startOver}>Start over</button>`}
        <button type="submit" class="btn primary big" disabled=${waiting || !loaded || !text.trim()}>Send</button>
      </div>
    </form>
  </section>`;
}
