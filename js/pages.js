// Page view on the phone (heron-2, owner 25 Nov 2026: "I want pages on the Mobile as well please"). The desktop's page
// view (heron-1, editor-src/src/pages.js) on the phone: sheets of A4 or Letter with the margins, font and sizes of the
// desktop's Print / Save as PDF, the page count at the foot of the screen, and Show page breaks. The sheets are made
// smaller to fit the width of the screen (Fit the screen), or kept at their real size with sideways scrolling.
// ⋯ → Pages. The choices are kept on this phone (kv "pages"), never in the document.
import { h, sheet, button } from './util.js';
import { kvGet, kvSet } from './vfs.js';

const PAPERS = [['a4', 'A4'], ['letter', 'Letter']];
const SIZES = [['fit', 'Fit the screen'], ['real', 'Real size']];

/** The page view choices: {on, breaks, paper: 'a4'|'letter', size: 'fit'|'real'}. Off by default; page breaks shown. */
export function pagePrefs() {
  const saved = kvGet('pages', null) || {};
  const lang = (navigator.language || '').toLowerCase();
  return {
    on: saved.on === true,
    breaks: saved.breaks !== false,
    paper: PAPERS.some(([k]) => k === saved.paper) ? saved.paper : (lang === 'en-us' ? 'letter' : 'a4'),
    size: saved.size === 'real' ? 'real' : 'fit',
  };
}

/**
 * Turn page view on the editor as chosen, and show "Page 2 of 5 · A4" at the foot of the screen while it is on.
 * after: the element the page count goes after (the word count). Returns {apply(), prefs()}.
 */
export function initPages(ed, after) {
  const stat = h('div', { class: 'pagecount hidden', 'aria-live': 'off' });
  if (after && after.parentNode) after.after(stat);
  let prefs = pagePrefs();
  const show = (info) => {
    if (!info) { stat.classList.add('hidden'); stat.textContent = ''; return; }
    stat.textContent = `Page ${info.page} of ${info.pages} · ${prefs.paper === 'letter' ? 'Letter' : 'A4'}`;
    stat.classList.remove('hidden');
  };
  const me = {
    stat,
    prefs: () => ({ ...prefs }),
    apply(next) {
      if (next) { prefs = { ...prefs, ...next }; kvSet('pages', prefs); }
      if (!ed.setPages) return;   // an older editor bundle
      ed.setPages({ on: prefs.on, breaks: prefs.breaks, paper: prefs.paper, fit: prefs.size !== 'real', onInfo: show });
      document.body.classList.toggle('pages-real', prefs.on && prefs.size === 'real');
      if (!prefs.on) show(null);
    },
  };
  me.apply();
  return me;
}

/** ⋯ → Pages: see the pages, show page breaks, paper and size. pages: what initPages returned. */
export function pagesSheet(pages) {
  const p = pages.prefs();
  const sw = (label, sub, on, cls, onToggle) => {
    const row = h('button', { type: 'button', class: `item set-switch ${cls}`, role: 'switch', 'aria-checked': String(!!on) },
      h('div', { class: 't' }, h('b', {}, label), h('span', {}, sub)), h('span', { class: 'switch', 'aria-hidden': 'true' }, h('i', {})));
    row.addEventListener('click', () => { const v = row.getAttribute('aria-checked') !== 'true'; row.setAttribute('aria-checked', String(v)); onToggle(v); });
    return row;
  };
  const seg = (label, options, value, cls, onPick) => {
    const el = h('div', { class: `seg ${cls}`, role: 'radiogroup', 'aria-label': label });
    const paint = (v) => el.replaceChildren(...options.map(([k, text]) => h('button', { type: 'button', role: 'radio',
      'aria-checked': String(k === v), class: k === v ? 'on' : '', dataset: { value: k }, onclick: () => { onPick(k); paint(k); } }, text)));
    paint(value);
    return el;
  };
  const extra = h('div', { class: `pages-extra${p.on ? '' : ' hidden'}` },
    h('p', { class: 'group' }, 'Paper'),
    seg('Paper', PAPERS, p.paper, 'pages-paper', (k) => pages.apply({ paper: k })),
    h('p', { class: 'group' }, 'Size on the screen'),
    seg('Size on the screen', SIZES, p.size, 'pages-size', (k) => pages.apply({ size: k })),
    h('p', { class: 'muted small' }, 'Fit the screen shows a whole page across. Real size shows the text at its printed size; slide sideways to see the rest of the line.'));
  const body = h('div', { class: 'pages-sheet' },
    h('div', { class: 'list' },
      sw('See the pages', 'Sheets of paper, as the desktop prints them', p.on, 'pages-on', (v) => { pages.apply({ on: v }); extra.classList.toggle('hidden', !v); }),
      sw('Show page breaks', 'The dashed Page break line', p.breaks, 'pages-breaks', (v) => pages.apply({ breaks: v }))),
    extra);
  const s = sheet({ title: 'Pages', body, cls: 'pages-panel', actions: [button('Close', () => s.close('done'), 'ghost')] });
  return s;
}
