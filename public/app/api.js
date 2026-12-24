// fetch wrapper. Every call goes through here so a lost login shows the login screen.
export class ApiError extends Error {
  constructor(message, status, code, data) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data || {};
  }
}

// Returns true when the session was restored (e.g. a remembered key re-sent) so the call can be retried once.
let onAuthLost = async () => false;
export const setAuthLostHandler = (fn) => { onAuthLost = fn; };

const GENERIC = {
  0: 'Could not reach Jhola. Check the internet and try again.',
  404: 'That is no longer here.',
  409: 'That was already done.',
  429: 'Too many tries. Please wait a minute.',
  502: 'TinyFish is not answering right now. Please try again soon.',
  503: 'Jhola is busy right now. Please try again in a few minutes.',
  500: 'Something went wrong. Please try again.',
};

// Reads the events of a streamed reply; returns the last one, "done".
async function readEvents(res, onEvent) {
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read().catch(() => ({ done: true }));
    if (done) throw new ApiError(GENERIC[0], 0, 'network');
    const events = (buffer + value).split('\n\n');
    buffer = events.pop();
    for (const line of events) {
      const event = JSON.parse(line.slice(line.indexOf('{')));
      if (event.kind === 'done') return event;
      if (event.kind === 'error') throw new ApiError(event.error, 500, 'server');
      onEvent(event);
    }
  }
}

export async function api(path, { method = 'GET', body, signal, onEvent, retried = false } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      signal,
      credentials: 'same-origin',
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(onEvent && { Accept: 'text/event-stream' }),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(GENERIC[0], 0, 'network');
  }
  if (onEvent && res.headers.get('content-type')?.startsWith('text/event-stream')) return readEvents(res, onEvent);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && data.code === 'auth' && !retried && path !== '/api/session') {
      if (await onAuthLost()) return api(path, { method, body, signal, onEvent, retried: true });
    }
    if (data.code === 'server_busy') throw new ApiError(GENERIC[503], res.status, data.code, data);
    const msg = typeof data.error === 'string' && data.error.length < 200 ? data.error : GENERIC[res.status] || GENERIC[500];
    throw new ApiError(msg, res.status, data.code, data);
  }
  return data;
}

export const post = (path, body = {}, opts) => api(path, { ...opts, method: 'POST', body });
export const put = (path, body = {}) => api(path, { method: 'PUT', body });
export const del = (path) => api(path, { method: 'DELETE' });
