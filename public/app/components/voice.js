// "Speak" button: the browser turns speech into words. It only fills the box; the user reads it and sends.
import { html, useEffect, useRef, useState } from '../h.js';

const LANG_KEY = 'jhola:voiceLang';
const LANGS = [['hi-IN', 'Hindi'], ['en-IN', 'English']];
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const PROBLEMS = {
  'not-allowed': 'The microphone is blocked. Allow it in your browser, or type instead.',
  'service-not-allowed': 'The microphone is blocked. Allow it in your browser, or type instead.',
  'audio-capture': 'I could not find a microphone. Please type instead.',
  'no-speech': 'I did not hear anything. Please try again.',
};
const readLang = () => { try { return localStorage.getItem(LANG_KEY) === 'en-IN' ? 'en-IN' : 'hi-IN'; } catch { return 'hi-IN'; } };

// What the box holds after adding the spoken words.
export const addWords = (text, words) => [String(text).replace(/[,\s]+$/, ''), words].filter(Boolean).join(', ').slice(0, 2000);

export function Speak({ onWords, disabled }) {
  const [lang, setLang] = useState(readLang);
  const [listening, setListening] = useState(false);
  const [msg, setMsg] = useState('');
  const rec = useRef(null);
  const cb = useRef(onWords);
  cb.current = onWords; // the newest one, so words are added to what is in the box now

  function stop() {
    const r = rec.current;
    rec.current = null;
    if (r) { r.onresult = r.onerror = r.onend = null; r.abort(); }
    setListening(false);
  }
  useEffect(() => stop, []); // leaving the screen
  useEffect(() => { if (disabled) stop(); }, [disabled]);

  if (!Recognition) return null;

  function start() {
    setMsg('');
    const r = new Recognition();
    r.lang = lang;
    r.onresult = (e) => {
      const words = Array.from(e.results, (x) => x[0].transcript).join(' ').trim();
      if (words) cb.current(words);
    };
    r.onerror = (e) => { if (e.error !== 'aborted') setMsg(PROBLEMS[e.error] || 'I could not listen. Please type instead.'); };
    r.onend = () => { rec.current = null; setListening(false); };
    rec.current = r;
    try { r.start(); setListening(true); } catch { rec.current = null; setMsg('I could not listen. Please type instead.'); }
  }
  function pick(e) {
    const v = e.currentTarget.value;
    stop();
    setLang(v);
    try { localStorage.setItem(LANG_KEY, v); } catch {}
  }

  return html`<div class="voice">
    <div class="voice-row">
      <button type="button" class="btn" disabled=${disabled} onClick=${listening ? stop : start}>
        <span aria-hidden="true">${listening ? '⏹️' : '🎤'}</span> ${listening ? 'Stop listening' : 'Speak'}</button>
      <label class="voice-lang"><span>Speak in</span>
        <select value=${lang} onChange=${pick}>${LANGS.map(([v, l]) => html`<option key=${v} value=${v}>${l}</option>`)}</select></label>
    </div>
    <p class="voice-msg" role="status">${listening ? 'Listening… speak now.' : msg}</p>
    <p class="muted small">If you speak, your browser may send your voice to its maker's servers to turn it into words.</p>
  </div>`;
}
