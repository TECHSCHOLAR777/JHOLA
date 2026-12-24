// Talking to a shop: every request has a deadline, a size limit and no redirects.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { CallToolResultSchema, ListToolsResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { ShopError } from './policy.js';

const MAX_BYTES = 2 * 1024 * 1024;

function asShopError(err) {
  if (err instanceof ShopError) return err;
  if (err?.name === 'TimeoutError' || err?.code === -32001) return new ShopError('timeout');
  if (err?.name === 'SyntaxError' || err?.name === 'ZodError') return new ShopError('bad_data');
  if (err?.name === 'McpError') return new ShopError('shop_error');
  return new ShopError('unreachable');
}

function statusError(res) {
  if (res.status === 401 || res.status === 419) return new ShopError('sign_in_again');
  if (res.status !== 429) return new ShopError('shop_error', { status: res.status });
  const header = res.headers.get('retry-after');
  const wait = header === null ? NaN : /^\d+$/.test(header) ? Number(header) : (Date.parse(header) - Date.now()) / 1000;
  return new ShopError('busy', { retryAfter: Number.isFinite(wait) ? Math.max(0, Math.ceil(wait)) : null });
}

function capped(res, onTooBig) {
  if (!res.body) return res;
  let size = 0;
  const limit = new TransformStream({
    transform(chunk, out) {
      size += chunk.byteLength;
      if (size <= MAX_BYTES) return out.enqueue(chunk);
      const err = new ShopError('too_big');
      onTooBig(err);
      out.error(err);
    },
  });
  return new Response(res.body.pipeThrough(limit), { status: res.status, headers: res.headers });
}

// Plain fetch for sign-in calls.
export const safeFetch = (timeoutMs) => async (url, init = {}) => {
  const res = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
  return capped(res, () => {});
};

// One connection, one job. `run(client, options)` sends it.
// shortcut: a new session per call (two extra round trips), reuse one if a real list is too slow.
export async function withClient(url, token, timeoutMs, run) {
  const abort = new AbortController();
  let fail;
  const failed = new Promise((_, reject) => {
    fail = (err) => { reject(err); abort.abort(); };
  });
  failed.catch(() => {});
  const timer = setTimeout(() => fail(new ShopError('timeout')), timeoutMs);
  const client = new Client({ name: 'jhola', version: '1.0.0' });
  client.onerror = (err) => { if (err?.name === 'SyntaxError' || err?.name === 'ZodError') fail(new ShopError('bad_data')); };
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    requestInit: { headers: { authorization: `Bearer ${token}` } },
    fetch: async (target, init) => {
      // No standing server-to-client stream: we only ask and get answers.
      if (init?.method === 'GET') return new Response(null, { status: 405 });
      const signal = init?.signal ? AbortSignal.any([init.signal, abort.signal]) : abort.signal;
      const res = await fetch(target, { ...init, redirect: 'manual', signal });
      if (res.ok) return capped(res, fail);
      const err = statusError(res);
      await res.body?.cancel();
      fail(err);
      throw err;
    },
  });
  try {
    const work = (async () => {
      const options = { timeout: timeoutMs };
      await client.connect(transport, options);
      return run(client, options);
    })();
    work.catch(() => {});
    return await Promise.race([failed, work]);
  } catch (err) {
    throw asShopError(err);
  } finally {
    clearTimeout(timer);
    client.close().catch(() => {});
  }
}

export const listTools = (client, options) =>
  client.request({ method: 'tools/list', params: {} }, ListToolsResultSchema, options).then((r) => r.tools);

export const callTool = (client, name, args, options) =>
  client.request({ method: 'tools/call', params: { name, arguments: args } }, CallToolResultSchema, options);
