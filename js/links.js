// Links on the phone (otter-31; the editor part is shared with the desktop: editor-src/src/links.js).
// A tap only puts the cursor in the link (so it can be edited like any text); a small bar under it then offers
// Open (in a new tab), Edit and Remove. A web address typed or pasted becomes a link by itself; "Add a link…" in the
// selection's ⋯ turns the selected words into one.
import { h, icon, toast, sheet, button } from './util.js';

export const OPEN_HINT = 'The page opens in a browser window on top of Kalamo. Close it (✕ at the top) to come back; ⋮ → Open in Chrome gives it its own tab.';
const fromHomeScreen = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let openHintShown = false;

/** The sheet to add or change a link. Resolves true when something changed. */
export function editLink(ed) {
  const cur = ed.linkAt();
  return new Promise((resolve) => {
    const href = h('input', { type: 'url', class: 'field-input link-href', value: cur.href, placeholder: 'https://example.com',
      'aria-label': 'Address', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
    const text = h('input', { type: 'text', class: 'field-input link-text', value: cur.text, placeholder: 'Empty: the address itself', 'aria-label': 'Text to show', autocomplete: 'off' });
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      let changed = false;
      if (ok) {
        if (!href.value.trim()) { if (cur.isLink) changed = ed.removeLink(); }
        else if (ed.setLink(href.value, text.value)) changed = true;
        else { toast('That is not a web or e-mail address (for example https://example.com).', 'error'); }
      }
      s.close('done');
      resolve(changed);
    };
    const form = h('form', { class: 'ask link-form', onsubmit: (e) => { e.preventDefault(); finish(true); } },
      h('label', { class: 'field-label' }, 'Address'), href,
      h('label', { class: 'field-label' }, 'Text to show'), text,
      h('p', { class: 'muted small' }, cur.isLink ? 'Clear the address to remove the link (the text stays). Links open in a new tab.' : 'A web or e-mail address. Links open in a new tab.'));
    const s = sheet({ title: cur.isLink ? 'Edit link' : 'Add a link', body: form, cls: 'link-sheet',
      onClose: () => { if (!done) { done = true; resolve(false); } },
      actions: [button('Cancel', () => finish(false), 'ghost'), button(cur.isLink ? 'Save' : 'Add link', () => finish(true), 'primary')] });
    setTimeout(() => href.focus(), 60);
  });
}

/** The bar under a link with the cursor in it: Open, Edit, Remove. allowed() says whether it may show now. */
export function createLinkBar(ed, { allowed, changed }) {
  const btn = (cls, label, kids, run) => h('button', { type: 'button', class: cls, 'aria-label': label, onmousedown: (e) => e.preventDefault(), onclick: run }, ...kids);
  const bar = h('div', { class: 'picbar linkbar hidden', role: 'toolbar', 'aria-label': 'Link' },
    btn('lb-open', 'Open the link', [icon('send'), 'Open'], () => {
      if (!ed.openLink()) { toast('This link cannot be opened (only web and e-mail addresses).', 'error'); return; }
      // owner, 25 Nov 2026 (otter-36): from the home-screen app, Android opens the page in a browser window on top of
      // Kalamo, not in a new Chrome tab, which is confusing; say so (once per visit)
      if (fromHomeScreen() && !openHintShown) { openHintShown = true; toast(OPEN_HINT); }
    }),
    btn('lb-edit', 'Edit the link', ['Edit'], async () => { hide(); if (await editLink(ed)) changed(); update(); }),
    btn('lb-remove', 'Remove the link', ['Remove'], () => { if (ed.removeLink()) changed(); update(); }));
  document.body.append(bar);
  function hide() { bar.classList.add('hidden'); }
  function update() {
    const s = ed.view.state.selection;
    if (!allowed() || !s.empty || !ed.active().link) { hide(); return; }
    let r;
    try { r = ed.view.coordsAtPos(s.from); } catch (e) { hide(); return; }
    bar.classList.remove('hidden');
    const vv = window.visualViewport;
    const vh = vv ? vv.height + vv.offsetTop : innerHeight;
    const w = bar.offsetWidth || 240;
    let top = r.bottom + 10;
    if (top + 52 > vh) top = Math.max(8, r.top - 60);
    bar.style.top = `${top}px`;
    bar.style.left = `${Math.max(w / 2 + 8, Math.min(innerWidth - w / 2 - 8, r.left))}px`;
  }
  return { el: bar, update, hide };
}
