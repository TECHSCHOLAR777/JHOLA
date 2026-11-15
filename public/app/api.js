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

export async function api(path, { method = 'GET', body, signal, retried = false } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      signal,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(GENERIC[0], 0, 'network');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && data.code === 'auth' && !retried && path !== '/api/session') {
      if (await onAuthLost()) return api(path, { method, body, signal, retried: true });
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
