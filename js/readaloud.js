// Read aloud with the phone's own voices (lion, handoff row 8; the desktop's "computer voice"): the selection, the whole
// document or a chat reply. Free, works offline when the phone has its voices downloaded. A strip at the top shows what
// is being read with Pause and Stop. The text is prepared as on the desktop (kalamo/static/js/voice.js plainText):
// formulas are read as words, drawings only say what they are.
import { h, toast } from './util.js';
import { latexToSpoken, graphToSpoken } from './mathvoice.js';
import { kvGet } from './settings.js';

const DIAGRAM_BLOCK = /^ {0,3}(`{3,}|~{3,})[ \t]*mermaid\b[^\n]*\n[\s\S]*?^ {0,3}\1[`~]*[ \t]*\r?$/gim;
const MOLECULE_BLOCK = /^ {0,3}(`{3,}|~{3,})[ \t]*(?:molecule|smiles)\b[^\n]*\n[\s\S]*?^ {0,3}\1[`~]*[ \t]*\r?$/gim;

/** Markdown -> plain text to read (the desktop's plainText). */
export function plainText(md) {
  return String(md || '')
    .replace(/^ {0,3}(?:\${2,}([\s\S]*?)^\s*\${2,}|(`{3,}|~{3,})[ \t]*(?:math|katex|latex)\b[^\n]*\n([\s\S]*?)^ {0,3}\2[`~]*[ \t]*)/gim, (m, d1, f, d2) =>
      '\nEquation: ' + latexToSpoken((d1 || d2 || '').trim()) + '.\n')
    .replace(/^ {0,3}(`{3,}|~{3,})[ \t]*(?:graph|plot)\b[^\n]*\n([\s\S]*?)^ {0,3}\1[`~]*[ \t]*/gim, (m, f, g) => '\n' + graphToSpoken(g) + '.\n')
    .replace(/^ {0,3}(`{3,}|~{3,})[ \t]*(circuit|forces)\b[^\n]*\n([\s\S]*?)^ {0,3}\1[`~]*[ \t]*/gim, (m, f, kind) =>
      (kind.toLowerCase() === 'circuit' ? '\nCircuit diagram.\n' : '\nForce diagram.\n'))
    .replace(DIAGRAM_BLOCK, '\nDiagram.\n')
    .replace(MOLECULE_BLOCK, (m) => { const n = /^[ \t]*name[ \t]*:[ \t]*(.+)$/im.exec(m); return n ? `\nMolecule: ${n[1].trim()}.\n` : '\nMolecule.\n'; })
    .replace(/(?<!\\)\$([^\s$](?:[^$]*?[^\s$])?)\$/g, (m, eq) => (/^\d+(?:[.,]\d+)?$/.test(eq) ? eq + ' dollars' : ' ' + latexToSpoken(eq) + ' '))
    .replace(/(?<!\\)<img\b[^>]*?\balt\s*=\s*"([^"]*)"[^>]*>/gi, '$1')
    .replace(/(?<!\\)<br\s*\/?>/gi, ', ')
    .replace(/(?<!\\)<\/t[hd]>/gi, ', ')
    .replace(/(?<!\\)<\/tr>/gi, '\n')
    .replace(/(?<!\\)<\/?[A-Za-z][^<>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#39);/g, (m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[e]))
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*\|?\s*:?-{3,}.*$/gm, '')
    .replace(/\|/g, ', ')
    .replace(/^\s*([-*+]|\d+\.)\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*(\* \* \*|\*\*\*|---)\s*$/gm, '')
    .replace(/(\*\*|__|~~|\*|_|`)/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Cut a text into pieces of at most `max` characters at sentence ends (Chrome cuts off long pieces). */
export function pieces(text, max = 220) {
  const out = [];
  for (const para of text.split(/\n\s*\n/)) {
    const sentences = para.replace(/\s+/g, ' ').trim().match(/[^.!?…]+[.!?…]+["'”’)]*|\S[^.!?…]*$/g) || [];
    let cur = '';
    for (let s of sentences) {
      s = s.trim();
      while (s.length > max) { out.push(s.slice(0, max)); s = s.slice(max); }
      if (cur && cur.length + 1 + s.length > max) { out.push(cur); cur = ''; }
      cur = cur ? cur + ' ' + s : s;
    }
    if (cur) out.push(cur);
  }
  return out.filter((x) => x.trim());
}

const synth = () => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null);
function voices() {
  const s = synth();
  if (!s) return Promise.resolve([]);
  const now = s.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((res) => {
    const t = setTimeout(() => res(s.getVoices()), 1200);
    s.addEventListener('voiceschanged', () => { clearTimeout(t); res(s.getVoices()); }, { once: true });
  });
}

let reading = null;
export const isReading = () => !!reading;
export function stopReading() { if (reading) reading.stop(); }

/** Read Markdown aloud. opts: { title } */
export async function readAloud(md, { title = 'Text' } = {}) {
  stopReading();
  const s = synth();
  const text = plainText(md);
  if (!text) { toast('There is no text to read.'); return; }
  if (!s) { toast('This phone cannot read aloud in Kalamo.', 'error'); return; }
  const all = await voices();
  const lang = kvGet('spell_lang', '') || navigator.language || 'en';
  const voice = all.find((v) => v.lang && v.lang.toLowerCase().startsWith(lang.toLowerCase().slice(0, 2)) && v.localService)
    || all.find((v) => v.lang && v.lang.toLowerCase().startsWith(lang.toLowerCase().slice(0, 2))) || null;
  const list = pieces(text);
  let i = 0, cur = 0, stopped = false, paused = false, live = null;
  const label = h('span', { class: 'ra-text' });
  const pauseBtn = h('button', { type: 'button', class: 'btn small ra-pause', onclick: () => {
    paused = !paused;
    pauseBtn.textContent = paused ? 'Continue' : 'Pause';
    // phones do not resume a paused voice reliably (Android): Pause stops it, Continue reads the current piece again
    if (paused) { live = null; s.cancel(); }
    else { i = cur; next(); }
  } }, 'Pause');
  const strip = h('div', { class: 'read-strip', role: 'status' }, label, pauseBtn,
    h('button', { type: 'button', class: 'btn small ra-stop', onclick: () => R.stop() }, 'Stop'));
  document.body.append(strip);
  const R = { stop() { stopped = true; live = null; s.cancel(); end(); } };
  reading = R;
  function end() { if (reading === R) reading = null; strip.remove(); }
  function next() {
    if (stopped || paused) return;
    if (i >= list.length) { end(); return; }
    cur = i;
    label.textContent = `Reading “${title}” (${i + 1} of ${list.length})`;
    const u = new SpeechSynthesisUtterance(list[i++]);
    live = u;
    if (voice) { try { u.voice = voice; } catch (e) { /* the default voice reads */ } }
    u.lang = voice?.lang || lang;
    u.onend = () => { if (live === u) next(); };   // a piece stopped by Pause or Stop does not move on
    u.onerror = (e) => { if (live !== u) return; if (e.error !== 'interrupted' && e.error !== 'canceled') { toast('Reading aloud stopped: ' + e.error, 'error'); end(); } };
    s.speak(u);
  }
  s.cancel();
  next();
}
