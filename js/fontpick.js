// Font and size on the phone (lion, BACKLOG otter-18; the desktop's font finder and size box, wren-1): pick a font and a
// size for the selected text, or (nothing selected) for what you type next. The codes are the desktop's own
// (<span style="font-family…; font-size…">), so the desktop shows the same. Each document's own font from
// .kalamo/fonts.json (set on the desktop) is shown on the phone too.
import { h, sheet, button } from './util.js';
import * as fs from './vfs.js';

// the desktop's sizes (kalamo/static/js/fonts.js SIZES)
export const SIZES = ['8', '9', '10', '10.5', '11', '12', '13', '14', '15', '16', '18', '20', '22', '24', '26', '28', '32', '36', '40', '48', '60', '72'];
// fonts phones usually have, then the desktop's common ones (a font is listed only when this phone can show it)
const CANDIDATES = [
  'Roboto', 'Noto Sans', 'Noto Serif', 'Droid Sans', 'Droid Serif', 'Droid Sans Mono', 'Cutive Mono', 'Coming Soon', 'Dancing Script', 'Carrois Gothic',
  'Georgia', 'Times New Roman', 'Arial', 'Helvetica', 'Verdana', 'Courier New', 'Palatino Linotype', 'Palatino', 'Book Antiqua', 'Garamond',
  'Baskerville', 'Times', 'Avenir', 'Avenir Next', 'Helvetica Neue', 'Optima', 'Charter', 'Iowan Old Style', 'Menlo', 'Gill Sans',
  'Trebuchet MS', 'Tahoma', 'Calibri', 'Cambria', 'Segoe UI', 'Comic Sans MS', 'Impact', 'Lora', 'Merriweather', 'Literata', 'Open Sans',
  'EB Garamond', 'Libre Baskerville', 'Source Serif Pro', 'Atkinson Hyperlegible', 'OpenDyslexic',
];
let ctx = null;
function installed(name) {
  try {
    ctx = ctx || document.createElement('canvas').getContext('2d');
    if (!ctx) return true;
    const sample = 'mmmmmmmmmmlli WQ@#12 ÅÉ';
    for (const base of ['monospace', 'serif', 'sans-serif']) {
      ctx.font = `72px ${base}`;
      const w0 = ctx.measureText(sample).width;
      ctx.font = `72px '${name}', ${base}`;
      if (ctx.measureText(sample).width !== w0) return true;
    }
    return false;
  } catch (e) { return true; }
}
let known = null;
export function fontList(extra = []) {
  if (!known) known = CANDIDATES.filter(installed);
  return [...new Set([...known, ...extra.filter(Boolean)])].sort((a, b) => a.localeCompare(b));
}

/** The document's font record from .kalamo/fonts.json: { font, size, typing_font, typing_size } ('' = none). */
export function docFont(pid, rel) {
  let files = {};
  try { files = JSON.parse(fs.read(`${pid}/.kalamo/fonts.json`) || '{}').files || {}; } catch (e) { files = {}; }
  const e = files && typeof files === 'object' ? files[rel] : null;
  const s = (k) => (e && typeof e === 'object' ? String(e[k] || '') : '');
  return { font: s('font'), size: s('size'), typing_font: s('typing_font'), typing_size: s('typing_size') };
}
/** Show the document's own font (and its font for new lines) in the editor. */
export function applyDocFont(ed, pid, rel) {
  const f = rel ? docFont(pid, rel) : { font: '', size: '', typing_font: '', typing_size: '' };
  ed.setBaseFont({ family: f.font || null, size: f.size || null });
  ed.setTypingFont({ family: f.typing_font || null, size: f.typing_size || null });
}

/**
 * The Font and size sheet. ed: the editor. hasSelection: true = for the selected text, false = for what you type next.
 * After a choice the sheet closes; onDone() runs (save soon).
 */
export function pickFont(ed, { hasSelection, onDone = () => {} } = {}) {
  const at = ed.fontAt();
  const q = h('input', { type: 'search', class: 'field-input font-q', placeholder: 'Find a font', 'aria-label': 'Find a font', autocomplete: 'off' });
  const list = h('div', { class: 'font-list', role: 'listbox', 'aria-label': 'Fonts' });
  const sizes = h('div', { class: 'size-chips', role: 'listbox', 'aria-label': 'Sizes' });
  const done = () => { s.close('done'); onDone(); };
  const paintFonts = () => {
    const t = q.value.trim().toLowerCase();
    const names = fontList([at.family]).filter((n) => !t || n.toLowerCase().includes(t));
    list.replaceChildren(
      h('button', { type: 'button', role: 'option', class: `font-item${!at.family ? ' on' : ''}`, dataset: { font: '' }, onclick: () => { ed.setFont(''); done(); } }, h('span', {}, "The document's own font")),
      ...names.map((n) => h('button', { type: 'button', role: 'option', class: `font-item${n === at.family ? ' on' : ''}`, dataset: { font: n }, style: { fontFamily: `'${n}', serif` },
        onclick: () => { ed.setFont(n); done(); } }, n)));
  };
  sizes.replaceChildren(
    h('button', { type: 'button', role: 'option', class: `chip size-chip${!at.size ? ' on' : ''}`, dataset: { size: '' }, onclick: () => { ed.setFontSize(''); done(); } }, 'Own'),
    ...SIZES.map((z) => h('button', { type: 'button', role: 'option', class: `chip size-chip${z === String(at.size) ? ' on' : ''}`, dataset: { size: z }, onclick: () => { ed.setFontSize(z); done(); } }, z)));
  q.addEventListener('input', paintFonts);
  paintFonts();
  const s = sheet({
    title: 'Font and size', tall: true, cls: 'font-sheet',
    body: h('div', {}, h('p', { class: 'muted small' }, hasSelection ? 'For the selected text.' : 'For what you type next.'),
      h('h3', { class: 'small-head' }, 'Size (points)'), sizes, h('h3', { class: 'small-head' }, 'Font'), q, list),
    actions: [button('Close', () => s.close('done'), 'ghost')],
  });
  return s;
}
