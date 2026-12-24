// One Claude Messages API call. Errors carry a `code` and never the key or the response body.
const URL = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-haiku-5-5';

export const assistantReady = () => Boolean(process.env.ANTHROPIC_API_KEY);

const fail = (code, message) => Object.assign(new Error(message), { code });

// Rebuilds the message from the stream, handing each piece of text to onText as it lands.
async function readStream(res, onText) {
  const content = [];
  const json = [];
  const decoder = new TextDecoder();
  let buffer = '';
  let stop = null;
  let ended = false;
  for await (const chunk of res.body) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const e = JSON.parse(line.slice(5));
      if (e.type === 'error') throw new Error('stream error');
      if (e.type === 'content_block_start') content[e.index] = { ...e.content_block };
      if (e.type === 'message_delta') stop = e.delta?.stop_reason ?? stop;
      if (e.type === 'message_stop') ended = true;
      if (e.type !== 'content_block_delta') continue;
      const block = content[e.index];
      const d = e.delta;
      if (d.type === 'text_delta') { block.text += d.text; onText(d.text); }
      else if (d.type === 'input_json_delta') json[e.index] = (json[e.index] ?? '') + d.partial_json;
      else if (d.type === 'thinking_delta') block.thinking += d.thinking;
      else if (d.type === 'signature_delta') block.signature = d.signature;
    }
  }
  if (!ended) return null;
  // A cut-off tool call has half an input; the caller drops tool calls unless the reply ended in tool_use.
  json.forEach((s, i) => { if (s && stop === 'tool_use') content[i].input = JSON.parse(s); });
  return { content: content.filter(Boolean), stop_reason: stop };
}

export async function callModel({ system, messages, tools, signal, onText }) {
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
      body: JSON.stringify({ model: MODEL, max_tokens: 4096, system, messages, tools, ...(onText && { stream: true }) }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (res.ok) body = onText ? await readStream(res, onText) : await res.json();
  } catch {
    // The original error is dropped on purpose: a bad header value would quote the key.
    if (timeout.aborted) throw fail('TIMEOUT', 'model call timed out');
    throw fail(signal?.aborted ? 'ABORTED' : 'NETWORK', 'model call failed');
  }
  if (!res.ok) throw fail(`HTTP_${res.status}`, `model call returned ${res.status}`);
  if (!Array.isArray(body?.content)) throw fail('BAD_RESPONSE', 'model reply had no content');
  return { content: body.content, stop_reason: body.stop_reason };
}
