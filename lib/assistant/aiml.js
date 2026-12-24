// Minimal AIML 1.0.1 matcher: category, pattern (* _), that, template, star, srai, random/li.
const MAX_INPUT = 2000;
const MAX_SRAI = 10;
const SEP = '<that>'; // normalise() strips "<", so no input word can equal these
const NONE = '<none>';
const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const CHILDREN = {
  '#doc': ['aiml'], aiml: ['category'], category: ['pattern', 'that', 'template'], pattern: [], that: [],
  template: ['star', 'srai', 'random'], srai: ['star', 'srai', 'random'], random: ['li'], li: ['star', 'srai', 'random'], star: [],
};

const normalise = (s) => String(s ?? '').slice(0, MAX_INPUT).normalize('NFC').toUpperCase()
  .replace(/['’\u200c\u200d]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
const words = (s) => normalise(s).split(' ').filter(Boolean);

const bad = (why) => { throw new Error(`AIML: ${why}`); };
const decode = (s) => s.replace(/&([^&;]*;)?/g, (_, e) => ENTITIES[e?.slice(0, -1)] ?? bad(`malformed entity in "${s.trim().slice(0, 40)}"`));

function parseXml(xml) {
  const root = { tag: '#doc', kids: [] };
  const stack = [root];
  let i = 0;
  while (i < xml.length) {
    const top = stack.at(-1);
    if (xml[i] !== '<') {
      const next = xml.indexOf('<', i);
      const text = decode(xml.slice(i, next < 0 ? xml.length : next));
      if (text.trim() && ['#doc', 'aiml', 'category', 'random', 'star'].includes(top.tag)) bad(`unexpected text in <${top.tag}>`);
      top.kids.push(text);
      i = next < 0 ? xml.length : next;
      continue;
    }
    const close = xml.startsWith('<!--', i) ? '-->' : xml.startsWith('<?', i) ? '?>' : '>';
    const end = xml.indexOf(close, i + 2);
    if (end < 0) bad(`unclosed ${xml.slice(i, i + 20)}`);
    const body = xml.slice(i + 1, end);
    i = end + close.length;
    if (close !== '>') continue;
    const m = /^(\/?)([A-Za-z_][\w.-]*)([\s\S]*)$/.exec(body) ?? bad(`unsupported tag <${body.slice(0, 20)}>`);
    const [, slash, tag] = m;
    let rest = m[3].trim();
    if (slash) {
      if (rest || top.tag !== tag) bad(`mismatched </${tag}>`);
      stack.pop();
      continue;
    }
    const selfClosing = rest.endsWith('/');
    if (selfClosing) rest = rest.slice(0, -1).trim();
    if (!Object.hasOwn(CHILDREN, tag)) bad(`unsupported tag <${tag}>`);
    if (!CHILDREN[top.tag].includes(tag)) bad(`<${tag}> not allowed in <${top.tag}>`);
    if (rest && tag !== 'aiml') bad(`unsupported attribute on <${tag}>`);
    const node = { tag, kids: [] };
    top.kids.push(node);
    if (!selfClosing) stack.push(node);
  }
  if (stack.length > 1) bad(`unclosed <${stack.at(-1).tag}>`);
  return root.kids.find((k) => k.tag === 'aiml') ?? bad('no <aiml> root');
}

function patternWords(node) {
  const out = node.kids.join('').trim().split(/\s+/).flatMap((t) => {
    if (t === '*' || t === '_') return [t];
    if (/[*_]/.test(t)) bad(`wildcard must stand alone in <${node.tag}>: ${t}`);
    return words(t);
  });
  return out.length ? out : bad(`empty <${node.tag}>`);
}

export function loadAiml(xmlText) {
  const graph = { next: new Map() };
  for (const cat of parseXml(String(xmlText)).kids.filter((k) => k.tag)) {
    const part = (tag) => cat.kids.filter((k) => k.tag === tag);
    const [pattern, that, template] = ['pattern', 'that', 'template'].map((t) => (part(t).length > 1 ? bad(`two <${t}> in <category>`) : part(t)[0]));
    if (!pattern || !template) bad('<category> needs <pattern> and <template>');
    let node = graph;
    for (const w of [...patternWords(pattern), SEP, ...(that ? patternWords(that) : ['*'])]) {
      if (!node.next.has(w)) node.next.set(w, { next: new Map() });
      node = node.next.get(w);
    }
    if (node.template) bad(`duplicate <category> ${pattern.kids.join('').trim()}`);
    node.template = template;
  }

  // Graphmaster walk, priority _ then word then *. `failed` stops repeat work, so wildcards cannot blow up.
  function match(tokens) {
    const failed = new Map();
    const walk = (node, i) => {
      if (i === tokens.length) return node.template ? { template: node.template, stars: [] } : null;
      if (failed.get(node)?.has(i)) return null;
      for (const key of ['_', tokens[i], '*']) {
        const child = node.next.get(key);
        if (!child) continue;
        const wild = key === '_' || key === '*';
        for (let j = i + 1; j <= tokens.length; j++) {
          if (wild && tokens[j - 1] === SEP) break;
          const hit = walk(child, j);
          if (hit) {
            // only stars from the input pattern, not from <that>
            if (wild && i < tokens.indexOf(SEP)) hit.stars.unshift(tokens.slice(i, j).join(' '));
            return hit;
          }
          if (!wild) break;
        }
      }
      if (!failed.has(node)) failed.set(node, new Set());
      failed.get(node).add(i);
      return null;
    };
    return walk(graph, 0);
  }

  function reply(input, that, depth) {
    const found = input.length ? match([...input, SEP, ...that]) : null;
    if (!found) return null;
    const run = (node) => {
      if (typeof node === 'string') return node;
      if (node.tag === 'star') return found.stars[0] ?? '';
      if (node.tag === 'random') {
        const items = node.kids.filter((k) => k.tag === 'li');
        return items.length ? run(items[Math.floor(Math.random() * items.length)]) : '';
      }
      const parts = node.kids.map(run);
      if (parts.includes(null)) return null;
      const text = parts.join('');
      if (node.tag !== 'srai') return text;
      return depth < MAX_SRAI ? reply(words(text), that, depth + 1) : null;
    };
    return run(found.template);
  }

  return {
    respond(text, { that } = {}) {
      // AIML 1.0.1: <that> is the last sentence of the previous reply.
      const last = String(that ?? '').slice(-MAX_INPUT).split(/[.!?।]+(?:\s|$)/).map(words).filter((w) => w.length).at(-1);
      return reply(words(text), last ?? [NONE], 0)?.replace(/\s+/g, ' ').trim() || null;
    },
  };
}
