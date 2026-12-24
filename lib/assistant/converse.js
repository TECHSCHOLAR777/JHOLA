// One chat message in, one reply out. Order: secrets guard, fixed AIML answers, then the tool loop.
import fs from 'node:fs';
import { loadAiml } from './aiml.js';
import { runTurn } from './agent.js';

const aiml = loadAiml(fs.readFileSync(new URL('./jhola.aiml', import.meta.url), 'utf8'));

// A code or card number typed into the chat: never stored, never sent to a model. "pin code 110001" is an address.
const SECRET = /\b(?:otp|cvv|cvc|password|passcode|upi pin|m?pin(?!\s*-?code))\b\D{0,15}\d{3,8}\b|\b(?:\d[ -]?){13,19}\b|\bpassword\s*(?:is|:)\s*\S+/i;
export const hasSecret = (text) => SECRET.test(String(text ?? ''));

export async function converse({ state, text, tools, callModel, signal, onEvent }) {
  const fixed = hasSecret(text) ? aiml.respond('OTP') : aiml.respond(text, { that: state?.that });
  if (fixed) return { reply: fixed, state: { ...state, that: fixed }, trace: [], source: 'aiml' };
  const out = await runTurn({ state, text, tools, callModel, signal, onEvent });
  return { ...out, state: { ...out.state, that: out.reply }, source: 'agent' };
}
