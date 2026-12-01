// The projects screen: every project in the library, newest first. New project: empty or from an example.
// Projects that are in the cloud (Google Drive, OneDrive) but not yet on this phone are shown dashed; opening one
// downloads it.
import { h, icon, toast, ask, sheet, actionSheet, confirmSheet, fmtWords, go, closeAllSheets } from './util.js';
import * as L from './library.js';
import * as sync from './sync.js';
import { provider } from './storage.js';
import { longPress } from './binder.js';
import { kvGet, kvSet } from './vfs.js';

// how the Projects page is sorted (lion, handoff row 4; the desktop's column sorting), remembered on this phone
export const SORTS = [
  ['new', 'Newest first (the usual order)'], ['old', 'Oldest first'], ['az', 'Title A to Z'], ['za', 'Title Z to A'], ['words', 'Most words'],
];
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export function sortProjects(list, how) {
  const out = list.slice();
  const t = (a, b) => collator.compare(a.title || '', b.title || '');
  if (how === 'old') out.sort((a, b) => String(a.created).localeCompare(String(b.created)) || t(a, b));
  else if (how === 'az') out.sort(t);
  else if (how === 'za') out.sort((a, b) => t(b, a));
  else if (how === 'words') out.sort((a, b) => (b.words ?? -1) - (a.words ?? -1) || t(a, b));
  return out;   // 'new': the library's own order (newest first)
}

const AGO = (t) => {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
};

/** The small status chip: phone only, synced, syncing, offline, sign in again. Tap: sync now / sign in. */
export function syncChip() {
  const label = h('span', {});
  const chip = h('button', { type: 'button', class: 'sync', 'aria-label': 'Sync status' }, h('i', { class: 'dot' }), label);
  let off = () => {}, timer = 0;
  const paint = (st) => {
    if (chip.dataset.seen && !chip.isConnected) { off(); clearInterval(timer); return; }
    if (chip.isConnected) chip.dataset.seen = '1';
    const P = provider();
    if (!P) { chip.dataset.state = 'phone'; label.textContent = ''; chip.classList.add('hidden'); return; }
    chip.classList.remove('hidden');
    chip.dataset.state = st.state === 'done' || st.state === 'idle' ? 'ok' : st.state;
    const togo = Object.keys(st.projects || {}).length;
    label.textContent = { syncing: togo ? `Syncing… ${togo} to go` : 'Syncing…', offline: 'Offline', signin: 'Sign in', error: 'Sync problem' }[st.state]
      || (st.last ? `Synced ${AGO(st.last)}` : P.short);
    chip.title = st.message || '';
  };
  off = sync.onStatus(paint);
  paint(sync.getStatus());
  timer = setInterval(() => paint(sync.getStatus()), 30000);
  chip.addEventListener('click', async () => {
    const st = sync.getStatus();
    if (st.state === 'signin') { try { await provider()?.signIn({ returnTo: location.hash }); } catch (e) { toast(e.message, 'error'); return; } }
    if (st.state === 'error' && st.message) toast(st.message, 'error');
    sync.syncNow();
  });
  return chip;
}

export function mountProjects(root) {
  const P = provider();
  const list = h('div', { class: 'cards' });
  const sortLabel = h('span', {});
  const sortBtn = h('button', { type: 'button', class: 'sort-btn', 'aria-label': 'Sort projects', onclick: () => chooseSort() }, icon('list'), sortLabel);
  const how = () => (SORTS.some(([k]) => k === kvGet('projects_sort')) ? kvGet('projects_sort') : 'new');
  const paintSort = () => { sortLabel.textContent = SORTS.find(([k]) => k === how())[1]; };
  paintSort();
  function chooseSort() {
    actionSheet('Sort projects', SORTS.map(([k, label]) => ({ label: (k === how() ? '✓ ' : '') + label, run: async () => { await kvSet('projects_sort', k); paintSort(); render(); } })));
  }
  const screen = h('div', { class: 'screen' },
    h('header', { class: 'bar' }, h('span', { style: { flex: '1' } }), syncChip(),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Settings', onclick: () => go('#/settings') }, icon('gear'))),
    h('div', { class: 'brand' }, h('h1', {}, 'Projects'), h('p', {}, P ? `Shared with your desktop through ${P.label}.` : 'Kept on this phone.'),
      sortBtn),
    h('main', { class: 'content' }, list),
    h('button', { type: 'button', class: 'fab', 'aria-label': 'New project', onclick: () => newProject() }, icon('plus')));
  root.replaceChildren(screen);

  function render() {
    const projects = sortProjects(L.listProjects(P ? sync.remoteProjects() : []), how());
    if (!projects.length) {
      list.replaceChildren(h('div', { class: 'empty' }, h('b', {}, 'No projects yet'), 'Tap + to start one, or add an example to look around.'));
      return;
    }
    list.replaceChildren(...projects.map((p) => {
      const card = h('button', { type: 'button', class: `card${p.local ? '' : ' remote'}`, dataset: { project: p.id } },
        icon(p.local ? 'book' : 'cloud'),
        h('div', { class: 't' }, h('b', {}, p.title), h('span', {}, p.local ? `${fmtWords(p.words)} · ${p.files} document${p.files === 1 ? '' : 's'}` : `On ${P?.label} · tap to bring it to this phone`),
          h('small', { class: 'sync-note', hidden: true })),
        icon('chevron'),
        h('i', { class: 'sync-bar', hidden: true, 'aria-hidden': 'true' }, h('b', {})));
      longPress(card, () => (p.local ? menu(p) : null), () => open(p));
      return card;
    }));
    bars(sync.getStatus());
  }

  // a thin bar under each project that is coming down or going up, and "12 of 40 files" (otter-12)
  function bars(st) {
    for (const card of list.querySelectorAll('.card[data-project]')) {
      const pr = (st.projects || {})[card.dataset.project];
      const bar = card.querySelector('.sync-bar'), note = card.querySelector('.sync-note');
      if (!bar || !note) continue;
      const on = st.state === 'syncing' && !!pr;
      bar.hidden = !on; note.hidden = !on;
      card.classList.toggle('syncing', on);
      if (!on) continue;
      const pct = pr.total ? Math.round(100 * pr.done / pr.total) : 0;
      bar.firstChild.style.width = `${pr.state === 'waiting' ? 0 : pct}%`;
      bar.classList.toggle('waiting', pr.state === 'waiting');
      note.textContent = pr.state === 'waiting' ? (fetching.has(card.dataset.project) ? 'Next in line…' : 'Waiting to sync…')
        : `Syncing: ${pr.done} of ${pr.total} file${pr.total === 1 ? '' : 's'}`;
    }
  }

  async function open(p) {
    if (!p.local) {
      if (!navigator.onLine) { toast('You are offline. This project comes to the phone when you are online.', 'error'); return; }
      if (fetching.has(p.id)) { toast(`"${p.title}" is on its way: it opens when it is complete.`); return; }
      fetching.add(p.id);
      toast(`Bringing "${p.title}" to this phone… It goes first; the bar shows how far it got.`);
      const here = location.hash;
      try { await sync.fetchProject(p.id); } finally { fetching.delete(p.id); }
      const arrived = L.listProjects().some((x) => x.id === p.id);
      // the writer went into another project (or Settings) meanwhile: do not pull them away (owner, 23 Nov 2026)
      if (!list.isConnected || location.hash !== here) {
        if (arrived) toast(`"${p.title}" is on this phone now. Open it from Projects when you are ready.`);
        return;
      }
      if (!arrived) { toast(sync.getStatus().message || 'Could not download it.', 'error'); render(); return; }
    }
    go(`#/write/${encodeURIComponent(p.id)}`);
  }

  async function newProject() {
    actionSheet('New project', [
      { label: 'Empty project', icon: 'plus', run: async () => {
        const name = await ask('New project', { label: 'Name', ok: 'Create' });
        if (name == null) return;
        try { const id = await L.createProject(name); go(`#/write/${encodeURIComponent(id)}`); } catch (e) { toast(e.message, 'error'); }
      } },
      { label: 'From an example', icon: 'book', run: () => examples() },
    ]);
  }

  async function examples() {
    let ex = [];
    try { ex = await L.examples(); } catch (e) { toast(`The examples could not be loaded: ${e.message}`, 'error'); return; }
    const s = sheet({
      title: 'Examples',
      body: h('div', {}, h('p', { class: 'muted small' }, 'A ready-made project to look around in. Change it or delete it; the example itself stays.'),
        ...ex.map((x) => h('button', { type: 'button', class: 'choice', onclick: async () => {
          s.close('done');
          try { const id = await L.addExample(x.key); toast(`Added "${id}".`); render(); } catch (e) { toast(e.message, 'error'); }
        } }, icon('book'), h('div', {}, h('b', {}, x.title), h('span', {}, x.description))))),
    });
  }

  function menu(p) {
    actionSheet(p.title, [
      { label: 'Rename', icon: 'edit', run: async () => {
        const n = await ask('Rename project', { value: p.title, ok: 'Rename' });
        if (n == null) return;
        try { await L.renameProject(p.id, n); closeAllSheets(); render(); } catch (e) { toast(e.message, 'error'); }
      } },
      { label: 'Duplicate', icon: 'doc', run: async () => {
        try { const id = await L.duplicateProject(p.id); closeAllSheets(); render(); toast(`Copied as "${id}".`); } catch (e) { toast(e.message, 'error'); }
      } },
      { label: 'Delete', icon: 'trash', danger: true, run: async () => {
        const ok = await confirmSheet(`Delete "${p.title}"?`, P
          ? `It moves to the library's .trash folder (in ${P.label} too), as on the desktop.`
          : "It moves to the library's trash on this phone.", { ok: 'Delete', danger: true });
        if (!ok) return;
        // the project's menu must not stay on screen for a project that is gone (owner, retest 17 Nov 2026)
        try { await L.deleteProject(p.id); closeAllSheets(); render(); toast('Project deleted.'); } catch (e) { toast(e.message, 'error'); }
      } },
    ]);
  }

  const fetching = new Set();
  render();
  const off = sync.onStatus((st) => { if (!list.isConnected) { off(); return; } if (st.state === 'done') render(); else bars(st); });
}
