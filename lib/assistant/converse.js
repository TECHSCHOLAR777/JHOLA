// One chat message in, one reply out. Order: secrets guard, fixed AIML answers, then the tool loop.
import fs from 'node:fs';
import { loadAiml } from './aiml.js';
import { runTurn } from './agent.js';
import { hasSecret } from '../secrets.js';

const aiml = loadAiml(fs.readFileSync(new URL('./jhola.aiml', import.meta.url), 'utf8'));

// The server refuses secrets at the door; this is the second lock, for anything that calls in directly.
export { hasSecret };

export async function converse({ state, text, tools, callModel, signal, onEvent }) {
  const fixed = hasSecret(text) ? aiml.respond('OTP') : aiml.respond(text, { that: state?.that });
  if (fixed) return { reply: fixed, state: { ...state, that: fixed }, trace: [], source: 'aiml' };
  const out = await runTurn({ state, text, tools, callModel, signal, onEvent });
  return { ...out, state: { ...out.state, that: out.reply }, source: 'agent' };
}
