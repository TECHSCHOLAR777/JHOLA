// Small pure helpers shared by the components.
import { APP_NAMES } from '/lib/basket.js';

export const appName = (a) => APP_NAMES[a] || String(a || '');

export function rs(n) {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  return `₹${Math.round(Number(n)).toLocaleString('en-IN')}`;
}

export function qtyLabel(i) {
  const q = Number(i.quantity) || 1;
  if (i.unit === 'g') return q >= 1000 ? `${+(q / 1000).toFixed(2)} kg` : `${q} g`;
  if (i.unit === 'ml') return q >= 1000 ? `${+(q / 1000).toFixed(2)} L` : `${q} ml`;
  return `${q}`;
}

export function listText(items = []) {
  return items.map((i) => (i.unit === 'pc' ? `${i.name} ${i.quantity}` : `${i.name} ${qtyLabel(i).replace(' ', '')}`)).join(', ');
}

export function joinNames(names) {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export function ago(t) {
  if (!t) return '';
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} hours ago`;
  return new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export const dateTime = (t) => (t ? new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');

export function greeting(name) {
  const h = new Date().getHours();
  const part = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const first = String(name || '').trim().split(/\s+/)[0];
  return first ? `${part}, ${first}` : part;
}

// URL allowlists. Agent- and event-supplied URLs only reach src/href/window.open through here.
const LIVE_HOST = /^[a-z0-9-]+\.[a-z0-9-]+-tinyfish\.unikraft\.app$/;
const APP_HOSTS = ['blinkit.com', 'zeptonow.com', 'zepto.com', 'swiggy.com'];
export function safeUrl(raw, kind = 'live') {
  let u;
  try { u = new URL(String(raw || '')); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (kind === 'web') return u.href; // labs only: any https page, opened with noopener
  if (kind === 'live') return LIVE_HOST.test(host) || ['tinyfish.ai', 'tinyfish.io'].some((d) => host === d || host.endsWith(`.${d}`)) ? u.href : null;
  if (kind === 'app') return APP_HOSTS.some((d) => host === d || host.endsWith(`.${d}`)) ? u.href : null;
  return null;
}

export const isActive = (j) => j && ['running', 'awaiting_approval'].includes(j.status);
export const needsOk = (j) => j && j.status === 'awaiting_approval' && j.approval && !j.approval.answered;

export function plural(n, one, many = `${one}s`) { return `${n} ${n === 1 ? one : many}`; }
