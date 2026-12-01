// Project search for the chat on the phone (lion, handoff row 14): a port of the desktop's kalamo/search.py, so both
// find the same passages. A word search (BM25) over the open project's documents on this phone: no AI, nothing sent,
// no cost. Only the best passages (at most 8, about 1,500 words together) go with the message.
import * as L from './library.js';

export const MIN_WORDS = 60, MAX_WORDS = 220, LIMIT = 8, BUDGET = 1500;
const K1 = 1.5, B = 0.75;
const STOP = new Set(`a about above after again against all also am an and any are aren't as at be because been before being below between
both but by can can't cannot could couldn't did didn't do does doesn't doing don't down during each few for from further
had hadn't has hasn't have haven't having he he'd he'll he's her here here's hers herself him himself his how how's i
i'd i'll i'm i've if in into is isn't it it's its itself let's me more most mustn't my myself no nor not of off on once
only or other ought our ours ourselves out over own same shan't she she'd she'll she's should shouldn't so some such
than that that's the their theirs them themselves then there there's these they they'd they'll they're they've this
those through to too under until up very was wasn't we we'd we'll we're we've were weren't what what's when when's
where where's which while who who's whom why why's with won't would wouldn't you you'd you'll you're you've your yours
yourself yourselves tell show find give list explain describe please does did doing done get got make made know`.split(/\s+/));
const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const STYLE_TAG = /(?<!\\)<\/?(?:u|ins|span)\b[^<>]*>/gi;
const ALIGN_WRAPPER = /^<\/?(?:div|center)\b[^>]*>$/i;

function stem(w) {
  w = w.replace(/’/g, "'");
  if (w.endsWith("'s")) w = w.slice(0, -2);
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 4 && /(ches|shes|sses|xes|zes)$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}
/** The search words of a text: lower case, without common words, lightly stemmed. */
export function terms(text) {
  const out = [];
  for (let w of String(text || '').toLowerCase().match(WORD) || []) {
    w = w.replace(/’/g, "'");
    if (STOP.has(w) || (w.length < 2 && !/^\d+$/.test(w))) continue;
    out.push(stem(w));
  }
  return out;
}
const cleanLine = (line) => (line.includes('<') ? line.replace(STYLE_TAG, '') : line).replace(/!\[([^\]]*)\]\([^)]*\)/g, '[picture: $1]');

/** One document as passages: [{heading, text}] in order. */
export function passages(text) {
  const out = [];
  let heading = '', buf = [], words = 0;
  const flush = () => { if (buf.length) out.push({ heading, text: buf.join('\n\n').trim() }); buf = []; words = 0; };
  for (let p of String(text || '').replace(/\r\n/g, '\n').split(/\n\s*\n/)) {
    p = p.trim();
    if (!p || ALIGN_WRAPPER.test(p)) continue;
    const m = HEADING.exec(p.split('\n', 1)[0]);
    if (m) {
      flush();
      heading = m[2].replace(STYLE_TAG, '');
      const rest = p.includes('\n') ? p.slice(p.indexOf('\n') + 1).trim() : '';
      if (!rest) continue;
      p = rest;
    }
    p = p.split('\n').map(cleanLine).join('\n');
    const n = p.split(/\s+/).filter(Boolean).length;
    if (n > MAX_WORDS) {
      flush();
      let part = [], k = 0;
      for (const s of p.split(/(?<=[.!?…])\s+/)) {
        part.push(s);
        k += s.split(/\s+/).filter(Boolean).length;
        if (k >= MAX_WORDS * 0.7) { out.push({ heading, text: part.join(' ') }); part = []; k = 0; }
      }
      if (part.length) { buf = [part.join(' ')]; words = k; }
      continue;
    }
    if (words && words + n > MAX_WORDS) flush();
    buf.push(p);
    words += n;
    if (words >= MIN_WORDS) flush();
  }
  flush();
  return out;
}

const counter = (arr) => { const m = new Map(); for (const t of arr) m.set(t, (m.get(t) || 0) + 1); return m; };

/** The passages of project pid that best match the question, best first: {terms, documents, words, passages}. */
export function search(pid, question, { limit = LIMIT, budget = BUDGET, currentText = null, currentRel = null } = {}) {
  const q = [...new Set(terms(question))];
  const chunks = [];
  let docs = 0;
  for (const rel of L.docsInOrder(pid)) {
    const text = rel === currentRel && currentText != null ? currentText : L.readDoc(pid, rel);
    if (text == null) continue;
    docs++;
    const title = rel.split('/').pop().replace(/\.(md|txt)$/i, '');
    const tt = terms(title);
    for (const p of passages(text)) {
      const toks = [...terms(p.text), ...terms(p.heading), ...tt];
      if (toks.length) chunks.push({ path: rel, title, p, tf: counter(toks), len: toks.length });
    }
  }
  const result = { terms: q, documents: docs, passages: [], words: 0, searched: chunks.length };
  if (!q.length || !chunks.length) return result;
  const n = chunks.length;
  const avg = chunks.reduce((s, c) => s + c.len, 0) / n;
  const idf = {};
  for (const t of q) { const df = chunks.filter((c) => c.tf.has(t)).length; idf[t] = Math.log(1 + (n - df + 0.5) / (df + 0.5)); }
  const scored = [];
  chunks.forEach((c, i) => {
    let s = 0, hit = 0;
    for (const t of q) {
      const f = c.tf.get(t) || 0;
      if (f) { hit++; s += idf[t] * f * (K1 + 1) / (f + K1 * (1 - B + B * c.len / avg)); }
    }
    if (s > 0) scored.push([s * (1 + 0.5 * hit / q.length), i]);
  });
  scored.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  let total = 0;
  for (const [s, i] of scored) {
    if (result.passages.length >= limit) break;
    const c = chunks[i];
    const w = c.p.text.split(/\s+/).filter(Boolean).length;
    if (total && total + w > budget) continue;
    total += w;
    result.passages.push({ path: c.path, title: c.title, heading: c.p.heading, text: c.p.text, words: w, score: Math.round(s * 1000) / 1000 });
  }
  result.words = total;
  return result;
}
