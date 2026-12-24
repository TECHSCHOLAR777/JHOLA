// One Claude Messages API call. Errors carry a `code` and never the key or the response body.
const URL = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-haiku-5-5';

export const assistantReady = () => Boolean(process.env.ANTHROPIC_API_KEY);

const fail = (code, message) => Object.assign(new Error(message), { code });

export async function callModel({ system, messages, tools, signal }) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw fail('NO_KEY', 'ANTHROPIC_API_KEY is not set');
  const timeout = AbortSignal.timeout(30_000);
  let res;
  let body;
  try {
    res = await fetch(URL, {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      // max_tokens also covers Haiku 5.5's adaptive thinking.
      body: JSON.stringify({ model: MODEL, max_tokens: 4096, system, messages, tools }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (res.ok) body = await res.json();
  } catch {
    // The original error is dropped on purpose: a bad header value would quote the key.
    if (timeout.aborted) throw fail('TIMEOUT', 'model call timed out');
    throw fail(signal?.aborted ? 'ABORTED' : 'NETWORK', 'model call failed');
  }
  if (!res.ok) throw fail(`HTTP_${res.status}`, `model call returned ${res.status}`);
  if (!Array.isArray(body?.content)) throw fail('BAD_RESPONSE', 'model reply had no content');
  return { content: body.content, stop_reason: body.stop_reason };
}
