// All the project's pictures on the phone (DECISIONS 50.3, as the desktop's gallery): every picture in the project's
// images folder (also the ones made on the desktop and synced through Google Drive), newest first, with its
// description from <project>/.kalamo/pictures.json (the desktop's store, so both show the same words). Search by
// description or name. Tap a picture: the big view with its description (changeable), where it is used, Insert in the
// document, Change part…, New picture from this, Rename… (the links in the documents follow) and Delete (to the
// project's trash; lion). Back or × closes each level.
import { h, icon, toast, button, pushLayer, popLayer, ask, confirmSheet, docTitle } from './util.js';
import { galleryList, matches, setPictureInfo, renamePicture, deletePicture } from './picturegen.js';
import * as L from './library.js';
import { requestSync } from './main.js';

let openNow = null;
export const galleryOpen = () => !!openNow;
export function closeGallery() { if (openNow) openNow.close('nav'); }

/**
 * opts: { pid, canInsert() -> bool, onInsert(path, alt), onChangePart(path), onStartFrom(path), title }
 * Each action closes the gallery first, then runs.
 */
export function openGallery(opts) {
  if (openNow) return;
  const { pid } = opts;
  const urls = new Map();
  const urlOf = (p) => { if (!urls.has(p.path)) urls.set(p.path, URL.createObjectURL(p.blob)); return urls.get(p.path); };
  let pics = [];
  const search = h('input', { type: 'search', class: 'field-input gal-search', placeholder: 'Search descriptions and names', 'aria-label': 'Search the pictures', enterkeyhint: 'search' });
  const count = h('p', { class: 'muted small gal-count', role: 'status' });
  const grid = h('div', { class: 'gal-grid', 'aria-label': "The project's pictures" });
  const el = h('div', { class: 'gal-screen', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'All pictures' },
    h('header', { class: 'bar' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close pictures', onclick: () => close() }, icon('close')),
      h('h1', {}, opts.title || 'All pictures')),
    h('div', { class: 'gal-top' }, search, count),
    grid);
  document.body.append(el);
  const layer = pushLayer((reason) => close(reason));
  let big = null;
  openNow = { close };

  function load() { pics = galleryList(pid); draw(); }
  function draw() {
    const shown = pics.filter((p) => matches(p, search.value));
    count.textContent = pics.length ? `${shown.length} of ${pics.length} picture${pics.length === 1 ? '' : 's'}` : '';
    grid.replaceChildren(...shown.map((p) => h('button', { type: 'button', class: 'gal-card', dataset: { path: p.path }, onclick: () => showBig(p) },
      h('img', { src: urlOf(p), alt: p.shown || p.name, loading: 'lazy' }),
      h('span', { class: 'gal-cap' }, p.shown || p.name))));
    if (!pics.length) grid.append(h('p', { class: 'muted gal-empty' }, 'This project has no pictures yet. Make one with /image, or add one with /photo or /camera.'));
    else if (!shown.length) grid.append(h('p', { class: 'muted gal-empty' }, 'No picture matches the search.'));
  }
  search.addEventListener('input', draw);

  // ---------- the big view ----------
  function showBig(p) {
    if (big) return;
    const desc = h('textarea', { class: 'field-input gal-desc', rows: '2', 'aria-label': 'Description', placeholder: p.alt || 'Add a description (what the picture shows)' });
    desc.value = p.description || (p.ai ? p.prompt : '') || '';
    const saved = h('small', { class: 'muted gal-saved', role: 'status' });
    const saveDesc = async () => {
      const v = desc.value.replace(/\s+/g, ' ').trim();
      if (v === (p.description || '')) return;
      try {
        await setPictureInfo(pid, p.path, { description: v });
        p.description = v; p.shown = v || p.alt || p.prompt;
        saved.textContent = 'Description saved.';
        requestSync();
        draw();
      } catch (e) { toast(e.message, 'error'); }
    };
    desc.addEventListener('change', saveDesc);
    const meta = [p.ai ? `Made by AI${p.model ? ` (${p.model})` : ''}` : '', p.edit_of ? `changed from ${p.edit_of.replace(/^images\//, '')}` : '',
      p.used_in.length ? `in ${p.used_in.length} document${p.used_in.length === 1 ? '' : 's'}` : 'not in a document yet'].filter(Boolean).join(' · ');
    const canInsert = opts.canInsert ? opts.canInsert() : false;
    const act = async (fn) => { await saveDesc(); close('done'); fn(); };
    const altText = () => (desc.value || p.alt || p.name.replace(/\.[^.]*$/, '')).replace(/[[\]\\]/g, '').slice(0, 120);
    const box = h('div', { class: 'gal-big', role: 'dialog', 'aria-modal': 'true', 'aria-label': p.name },
      h('header', { class: 'bar' },
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Back to all pictures', onclick: () => closeBig() }, icon('back')),
        h('h1', {}, p.name)),
      h('div', { class: 'gal-big-main' },
        h('div', { class: 'gal-big-pic' }, h('img', { src: urlOf(p), alt: p.shown || p.name })),
        h('div', { class: 'gal-big-side' },
          h('label', { class: 'field-label' }, 'Description'), desc, saved,
          p.prompt && p.prompt !== desc.value ? h('details', { class: 'small gal-prompt' }, h('summary', {}, 'What the AI was asked'), h('p', {}, p.prompt)) : null,
          h('p', { class: 'muted small gal-meta', title: p.used_in.join('\n') }, meta),
          p.used_in.length ? h('details', { class: 'small gal-used' }, h('summary', {}, 'Where it is used'),
            h('ul', {}, p.used_in.map((d) => h('li', {}, docTitle(d))))) : null,
          h('div', { class: 'gal-actions' },
            h('button', { type: 'button', class: 'btn small primary gal-insert', disabled: !canInsert,
              onclick: () => act(() => opts.onInsert(p.path, altText())) }, icon('insert'), 'Insert in document'),
            h('button', { type: 'button', class: 'btn small gal-change', disabled: p.svg,
              onclick: () => act(() => opts.onChangePart(p.path)) }, 'Change part…'),
            h('button', { type: 'button', class: 'btn small gal-start', disabled: p.svg,
              onclick: () => act(() => opts.onStartFrom(p.path)) }, 'New picture from this'),
            h('button', { type: 'button', class: 'btn small gal-rename', onclick: () => renameIt() }, 'Rename…'),
            h('button', { type: 'button', class: 'btn small ghost gal-delete', onclick: () => deleteIt() }, icon('trash'), 'Delete')),
          canInsert ? null : h('p', { class: 'muted small' }, 'Open a document to insert a picture.'),
          p.svg ? h('p', { class: 'muted small' }, 'A drawing (SVG) cannot be sent to a picture model.') : null)));
    async function renameIt() {
      const n = await ask('Rename picture', { value: p.name.replace(/\.[^.]*$/, ''), ok: 'Rename',
        note: p.used_in.length ? `The links in ${p.used_in.length} document${p.used_in.length === 1 ? '' : 's'} change too.` : '' });
      if (n == null) return;
      try {
        await saveDesc();
        const r = await renamePicture(pid, p.path, n);
        requestSync();
        closeBig('done');
        load();
        opts.onChanged?.();
        toast(r.changed.length ? `Renamed to ${r.name}; ${r.changed.length} document${r.changed.length === 1 ? '' : 's'} updated.` : `Renamed to ${r.name || p.name}.`);
      } catch (e) { toast(e.message, 'error'); }
    }
    async function deleteIt() {
      const ok = await confirmSheet(`Delete ${p.name}?`, `${p.used_in.length ? `It is used in ${p.used_in.length} document${p.used_in.length === 1 ? '' : 's'}: those show a missing picture until you restore it. ` : ''}It goes to the project's trash (the binder's Trash restores it).`, { ok: 'Delete', danger: true });
      if (!ok) return;
      try {
        await deletePicture(pid, p.path, L.deleteNode);
        requestSync();
        closeBig('done');
        load();
        opts.onChanged?.();
        toast('Picture moved to the trash.');
      } catch (e) { toast(e.message, 'error'); }
    }
    document.body.append(box);
    const bigLayer = pushLayer((reason) => closeBig(reason));
    big = { close: closeBig };
    function closeBig(reason) {
      if (!big) return;
      big = null;
      if (reason !== 'back') popLayer(bigLayer);
      saveDesc();
      box.remove();
    }
  }

  function close(reason) {
    if (!openNow) return;
    if (big) big.close(reason === 'back' ? 'nav' : reason);
    openNow = null;
    if (reason !== 'back') popLayer(layer);
    el.remove();
    setTimeout(() => { for (const u of urls.values()) URL.revokeObjectURL(u); }, 1000);
    opts.onClose?.();
  }
  load();
  return { close };
}
