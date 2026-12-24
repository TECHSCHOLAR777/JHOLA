// Hash routes: #/chat, #/basket, #/basket/<jobId>, #/orders, #/orders/<jobId>, #/family, #/labs/<order|compare|forms>[/<jobId>]
import { useEffect, useState } from './h.js';

export const LABS = new URLSearchParams(location.search).has('labs');
const TABS = ['basket', 'chat', 'orders', 'family', ...(LABS ? ['labs'] : [])];

export function parseHash(hash = location.hash) {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  let [tab, a, b] = parts;
  if (!TABS.includes(tab)) tab = 'basket';
  if (tab === 'labs') return { tab, sub: ['order', 'compare', 'forms'].includes(a) ? a : 'order', id: b || null };
  return { tab, id: a || null };
}

export function navigate(path, { replace = false } = {}) {
  const hash = `#/${path.replace(/^#?\/?/, '')}`;
  if (location.hash === hash) return;
  if (replace) { history.replaceState(null, '', hash); window.dispatchEvent(new HashChangeEvent('hashchange')); } else location.hash = hash;
}

export function useRoute() {
  const [route, setRoute] = useState(parseHash);
  useEffect(() => {
    const on = () => setRoute(parseHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
