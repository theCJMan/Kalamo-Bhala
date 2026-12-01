// Find (and replace) in the open document on the phone (lion, handoff row 5): a bar under the title with the word to
// find, "2 of 5", previous / next, and a second line for Replace / Replace all. The matches light up in the text.
// The shared editor does the finding (editor-src/src/find.js), so the phone finds exactly what the desktop finds.
import { h, icon, toast } from './util.js';

/** opts: { ed, host (where the bar goes), locked() -> bool, changed() after a replace }. Returns { el, open(), close(), isOpen() }. */
export function createFindBar({ ed, host, locked, changed }) {
  const q = h('input', { type: 'search', class: 'find-q', placeholder: 'Find in this document', 'aria-label': 'Find', autocomplete: 'off', enterkeyhint: 'search' });
  const count = h('span', { class: 'find-count', 'aria-live': 'polite' });
  const r = h('input', { type: 'text', class: 'find-r', placeholder: 'Replace with', 'aria-label': 'Replace with', autocomplete: 'off' });
  const caseBtn = h('button', { type: 'button', class: 'find-case', 'aria-pressed': 'false', 'aria-label': 'Match case', title: 'Match case' }, 'Aa');
  const opts = () => ({ query: q.value, caseSensitive: caseBtn.getAttribute('aria-pressed') === 'true' });
  const paint = (info) => {
    const i = info || ed.findInfo();
    count.textContent = !q.value ? '' : i.count ? `${i.index + 1} of ${i.count}` : 'None';
  };
  const search = () => { paint(ed.find(opts())); if (ed.findInfo().count) ed.findStep(0); };
  const step = (d) => { if (!ed.findInfo().count) return; paint(ed.findStep(d)); };
  const replRow = h('div', { class: 'find-row find-repl hidden' }, r,
    h('button', { type: 'button', class: 'btn small find-one', onclick: () => {
      if (locked()) { toast('This document is locked.'); return; }
      const x = ed.replaceCurrent(r.value);
      if (x.replaced) changed();
      paint(x);
    } }, 'Replace'),
    h('button', { type: 'button', class: 'btn small find-all', onclick: () => {
      if (locked()) { toast('This document is locked.'); return; }
      const n = ed.replaceAll(opts(), r.value);
      if (n) changed();
      paint(ed.find(opts()));
      toast(n === 1 ? '1 replaced.' : `${n} replaced.`);
    } }, 'All'));
  const replToggle = h('button', { type: 'button', class: 'icon-btn find-more', 'aria-label': 'Replace', 'aria-expanded': 'false', title: 'Replace',
    onclick: () => { const on = replRow.classList.toggle('hidden'); replToggle.setAttribute('aria-expanded', String(!on)); if (!on) r.focus(); } }, icon('edit'));
  const el = h('div', { class: 'findbar hidden', role: 'search' },
    h('div', { class: 'find-row' }, q, count,
      h('button', { type: 'button', class: 'icon-btn find-prev', 'aria-label': 'Previous', onmousedown: (e) => e.preventDefault(), onclick: () => step(-1) }, icon('up')),
      h('button', { type: 'button', class: 'icon-btn find-next', 'aria-label': 'Next', onmousedown: (e) => e.preventDefault(), onclick: () => step(1) }, icon('down')),
      caseBtn, replToggle,
      h('button', { type: 'button', class: 'icon-btn find-close', 'aria-label': 'Close find', onclick: () => api.close() }, icon('close'))),
    replRow);
  caseBtn.addEventListener('click', () => { caseBtn.setAttribute('aria-pressed', String(caseBtn.getAttribute('aria-pressed') !== 'true')); search(); });
  q.addEventListener('input', search);
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); q.blur(); } else if (e.key === 'Escape') api.close(); });
  host.prepend(el);
  const api = {
    el,
    isOpen: () => !el.classList.contains('hidden'),
    open() {
      el.classList.remove('hidden');
      const sel = ed.getSelectedMarkdown();
      if (sel && !sel.includes('\n') && sel.length < 80) q.value = sel.replace(/[*_`]/g, '');
      replRow.classList.toggle('hidden', true);
      replToggle.classList.toggle('hidden', locked());
      setTimeout(() => { q.focus(); q.select(); }, 30);
      if (q.value) search(); else paint();
    },
    close() { el.classList.add('hidden'); ed.clearFind(); count.textContent = ''; },
    /** a new document opened: search it again (or nothing) */
    refresh() { if (api.isOpen() && q.value) paint(ed.find(opts())); },
  };
  return api;
}
