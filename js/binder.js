// The binder: a drawer from the left with the project's folders and documents.
// Tap a document to open it; press and hold any item for Rename, Duplicate, Move to folder…, Move up/down, Sort A to Z
// (folders), New here, Use in AI, Summarise, Change the tense, Send to…, Delete. Press and hold the project's name for
// the whole project's Summarise, tense, Send to… and Sort A to Z.
import { h, icon, ask, confirmSheet, actionSheet, toast, sheet, button, fmtWords, docTitle, go, backChanged } from './util.js';
import * as L from './library.js';
import * as fs from './vfs.js';
import { selectedDocs, setSelected } from './runner.js';
import { startImport, importDocuments, importFolderDirect, importGalleryImagesDirect, importAudioFiles, importQuickCameraPhotos } from './imports.js';
import { pickTense } from './textjobs.js';
import { sortedNewActions, recordNewAction, sortedImportActions, recordImportAction } from './quick_actions.js';

/**
 * opts: { pid, current() -> rel, open(rel), renamed(oldRel, newRel), deleted(rel), pictures() (All pictures),
 *         job(cmd, {path, type}) (a text job), share({path, type}) (Send to…) }
 * Returns { el, shade, open(), close(), isOpen(), refresh(), dragStart(x), dragMove(x), dragEnd(x) }
 */
export function createBinder(opts) {
  const { pid } = opts;
  const openKey = `binder_open:${pid}`;
  const tree = h('div', { class: 'tree', role: 'tree', 'aria-label': 'Binder' });
  const titleB = h('b', {});
  const titleS = h('span', {});
  const titleBtn = h('button', { type: 'button', class: 'title', 'aria-label': 'All projects' },
    h('span', { class: 'small' }, '‹ All projects'), titleB, titleS);
  const shade = h('div', { class: 'drawer-shade' });
  let selectedFolder = '';
  let selectedNode = null; // { path, type: 'file'|'folder', name, locked }
  const addPop = h('div', { class: 'binder-add-pop icons-only', role: 'menu', hidden: true });
  const addBtn = h('button', { type: 'button', class: 'icon-btn binder-add-btn', 'aria-label': 'Add to selected folder', title: 'Add', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
    onclick: (e) => { e.stopPropagation(); closeImpPop(); toggleAddPop(); } }, icon('plus'));
  const addWrap = h('div', { class: 'binder-add-wrap' }, addPop, addBtn);

  const impPop = h('div', { class: 'binder-add-pop icons-only', role: 'menu', hidden: true });
  const impBtn = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Import into selected folder', title: 'Import', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
    onclick: (e) => { e.stopPropagation(); closeAddPop(); toggleImpPop(); } }, icon('down'));
  const impWrap = h('div', { class: 'binder-add-wrap' }, impPop, impBtn);

  function fillNewPop() {
    const target = selectedFolder && fs.isFolder(`${pid}/${selectedFolder}`) ? selectedFolder : '';
    addPop.replaceChildren(...sortedNewActions().map((act) => h('button', {
      type: 'button',
      class: 'binder-add-opt icon-only',
      role: 'menuitem',
      'aria-label': target ? `${act.label} in ${target.split('/').pop()}` : act.label,
      title: act.label,
      onclick: (e) => {
        e.stopPropagation();
        closeAddPop();
        recordNewAction(act.id);
        if (act.id === 'folder') newFolder(target);
        else if (opts.onQuickAction) opts.onQuickAction(act.id, target);
      },
    }, icon(act.icon))));
  }
  function fillImpPop() {
    const target = selectedFolder && fs.isFolder(`${pid}/${selectedFolder}`) ? selectedFolder : '';
    impPop.replaceChildren(...sortedImportActions().map((act) => h('button', {
      type: 'button',
      class: 'binder-add-opt icon-only',
      role: 'menuitem',
      'aria-label': target ? `${act.label} into ${target.split('/').pop()}` : act.label,
      title: act.label,
      onclick: (e) => {
        e.stopPropagation();
        closeImpPop();
        recordImportAction(act.id);
        // Stay in the project binder while importing (never dump back to the old open doc);
        // single-doc imports auto-open as soon as they finish.
        if (act.id === 'document') importDocuments(pid, target);
        else if (act.id === 'folder') importFolderDirect(pid, target);
        else if (act.id === 'image') importGalleryImagesDirect(pid, target);
        else if (act.id === 'camera') importQuickCameraPhotos(pid, target);
        else if (act.id === 'audio') importAudioFiles(pid, target);
      },
    }, icon(act.icon))));
  }
  function closeAddPop() {
    if (addPop.hidden) return;
    addPop.hidden = true;
    addBtn.setAttribute('aria-expanded', 'false');
    addBtn.classList.remove('open');
  }
  function toggleAddPop() {
    const open = addPop.hidden;
    if (open) fillNewPop();
    addPop.hidden = !open;
    addBtn.setAttribute('aria-expanded', String(open));
    addBtn.classList.toggle('open', open);
  }
  function closeImpPop() {
    if (impPop.hidden) return;
    impPop.hidden = true;
    impBtn.setAttribute('aria-expanded', 'false');
    impBtn.classList.remove('open');
  }
  function toggleImpPop() {
    const open = impPop.hidden;
    if (open) fillImpPop();
    impPop.hidden = !open;
    impBtn.setAttribute('aria-expanded', String(open));
    impBtn.classList.toggle('open', open);
  }
  const el = h('aside', { class: 'drawer', 'aria-label': 'Binder', 'aria-hidden': 'true' },
    h('div', { class: 'drawer-head' },
      titleBtn,
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close binder', onclick: () => api.close() }, icon('close'))),
    tree,
    h('p', { class: 'drawer-hint' }, "Press and hold an item (or the project's name) for more."),
    h('div', { class: 'drawer-foot' },
      addWrap,
      impWrap,
      opts.pictures ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'All pictures', title: 'All pictures', onclick: () => { closeAddPop(); closeImpPop(); api.close(); opts.pictures(); } }, icon('image')) : null,
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Delete selected item', title: 'Delete selected', onclick: () => { closeAddPop(); closeImpPop(); deleteSelected(); } }, icon('trash'))));
  el.addEventListener('click', (e) => {
    if (!addWrap.contains(e.target)) closeAddPop();
    if (!impWrap.contains(e.target)) closeImpPop();
  });
  tree.addEventListener('click', (e) => {
    if (e.target === tree && (selectedFolder || selectedNode)) {
      selectedFolder = '';
      selectedNode = null;
      render();
      opts.onFolderSelect?.('', false);
    }
  });
  shade.addEventListener('click', () => api.close());
  longPress(titleBtn, () => projectMenu(), () => { api.close(); go('#/'); });

  /** Text jobs (online only, as every AI item) and Send to… for a document, folder or the project. */
  function jobItems(item) {
    const out = [];
    if (opts.job && navigator.onLine) {
      out.push({ label: 'Summarise', icon: 'spark', run: () => { api.close(); opts.job('summarise', item); } });
      // a tense rewrite of a whole folder or project is too risky (owner, test round 18 Nov 2026): documents only
      if (item.type === 'file') out.push({ label: 'Change the tense…', icon: 'spark', run: () => pickTense((k) => { api.close(); opts.job(k, item); }) });
    }
    if (opts.share) out.push({ label: 'Send to…', icon: 'send', run: () => opts.share(item) });
    return out;
  }
  function projectMenu() {
    actionSheet(L.tree(pid).title, [...jobItems({ path: '', type: 'project' }),
      { label: 'Sort A to Z (top level)', icon: 'list', run: () => sortHere('') },
      ...undoItem(''),
      { label: 'All projects', icon: 'book', run: () => { api.close(); go('#/'); } }]);
  }

  let isOpen = false;
  const openFolders = new Set(fs.kvGet(openKey, []));
  const saveOpen = () => fs.kvSet(openKey, [...openFolders]);

  function row(node, depth) {
    const cur = opts.current();
    const isFile = node.type === 'file';
    // Only ONE item highlighted at a time: if a folder is explicitly selected, only that folder highlights;
    // otherwise the active file highlights.
    const folderActive = selectedNode && selectedNode.type === 'folder';
    const isSelectedFolder = !isFile && folderActive && selectedNode.path === node.path;
    const isCurrentFile = isFile && !folderActive && (selectedNode ? selectedNode.path === node.path : node.path === cur);
    const on = isFile && selectedDocs(pid).includes(node.path);
    const btn = h('button', {
      type: 'button', role: 'treeitem',
      class: `node${isCurrentFile ? ' current' : ''}${isSelectedFolder ? ' selected-folder' : ''}${!isFile && openFolders.has(node.path) ? ' open' : ''}`,
      'aria-expanded': isFile ? null : String(openFolders.has(node.path)),
      'aria-selected': String(isFile ? isCurrentFile : isSelectedFolder),
      dataset: { path: node.path },
    },
    isFile ? icon('doc') : icon('chevron', 'ic chev'),
    isFile ? null : icon('folder'),
    h('span', { class: 'name' }, isFile ? docTitle(node.name) : node.name),
    isFile && node.locked ? h('span', { class: 'lock-mark', title: 'Locked document', role: 'img', 'aria-label': 'Locked' }, '🔒') : null,
    on ? h('i', { class: 'on', title: 'Used by AI prompts' }) : null,
    h('span', { class: 'w' }, node.words ? node.words.toLocaleString('en') : ''));
    longPress(btn, () => menu(node), () => {
      if (isFile) {
        selectedNode = { path: node.path, type: 'file', name: node.name, locked: !!node.locked };
        selectedFolder = fs.parent(node.path);
        opts.open(node.path);
        api.close();
      } else {
        selectedNode = { path: node.path, type: 'folder', name: node.name, locked: false };
        selectedFolder = node.path;
        if (openFolders.has(node.path)) openFolders.delete(node.path); else openFolders.add(node.path);
        saveOpen();
        render();
        opts.onFolderSelect?.(node.path, node.files === 0);
      }
    });
    const wrap = h('div', {}, btn);
    if (!isFile && openFolders.has(node.path)) wrap.append(h('div', { class: 'kids', role: 'group' }, node.children.map((c) => row(c, depth + 1))));
    return wrap;
  }

  async function deleteSelected() {
    let target = selectedNode;
    if (!target) {
      const cur = opts.current();
      if (cur && fs.exists(`${pid}/${cur}`)) {
        target = { path: cur, type: 'file', name: cur.split('/').pop(), locked: L.isLocked(pid, cur) };
      }
    }
    if (!target || !fs.exists(`${pid}/${target.path}`)) {
      toast('Select a file or folder first.');
      return;
    }
    const isFile = target.type === 'file';
    const label = isFile ? docTitle(target.name) : target.name;
    const ok = await confirmSheet(`Delete "${label}"?`, `${isFile && target.locked ? 'It is locked. ' : ''}It goes to the project's trash; you can restore it from there.`, { ok: 'Delete', danger: true });
    if (!ok) return;
    try {
      await L.deleteNode(pid, target.path);
      if (selectedFolder === target.path || selectedFolder.startsWith(target.path + '/')) selectedFolder = '';
      selectedNode = null;
      opts.deleted(target.path);
      render();
      toast('Moved to the trash.');
    } catch (e) { toast(e.message, 'error'); }
  }

  function render() {
    const t = L.tree(pid);
    titleB.textContent = t.title;
    titleS.textContent = fmtWords(t.words);
    tree.replaceChildren(...(t.children.length ? t.children.map((n) => row(n, 0))
      : [h('p', { class: 'empty small' }, 'No documents yet. Add one below.')]));
    // the open document's folders stay open
    const cur = opts.current();
    if (cur && cur.includes('/')) {
      let changed = false;
      const parts = cur.split('/');
      for (let i = 1; i < parts.length; i++) { const f = parts.slice(0, i).join('/'); if (!openFolders.has(f)) { openFolders.add(f); changed = true; } }
      if (changed) { saveOpen(); render(); }
    }
  }

  async function newFolder(parent) {
    const name = await ask('New folder', { label: 'Name', ok: 'Create' });
    if (name == null) return null;
    try {
      const rel = await L.createNode(pid, parent, 'folder', name);
      if (parent) openFolders.add(parent);
      openFolders.add(rel);
      saveOpen();
      selectedFolder = rel;
      render();
      opts.onFolderSelect?.(rel, true);
      return rel;
    } catch (e) { toast(e.message, 'error'); return null; }
  }

  async function newItem(kind, parent) {
    if (kind === 'file' && opts.onQuickAction) {
      opts.onQuickAction('document', parent);
      return;
    }
    if (kind === 'folder') { await newFolder(parent); return; }
    const name = await ask('New document', { label: 'Name', ok: 'Create' });
    if (name == null) return;
    try {
      const rel = await L.createNode(pid, parent, kind, name);
      if (parent) { openFolders.add(parent); saveOpen(); }
      render();
      opts.open(rel); api.close();
    } catch (e) { toast(e.message, 'error'); }
  }

  function menu(node) {
    const isFile = node.type === 'file';
    const parent = isFile ? (node.path.includes('/') ? node.path.slice(0, node.path.lastIndexOf('/')) : '') : node.path;
    const on = isFile && selectedDocs(pid).includes(node.path);
    actionSheet(isFile ? docTitle(node.name) : node.name, [
      { label: 'Rename', icon: 'edit', run: async () => {
        const n = await ask('Rename', { value: isFile ? docTitle(node.name) : node.name, ok: 'Rename' });
        if (n == null) return;
        try {
          const nr = await L.renameNode(pid, node.path, n);
          if (selectedFolder === node.path) selectedFolder = nr;
          else if (selectedFolder.startsWith(node.path + '/')) selectedFolder = nr + selectedFolder.slice(node.path.length);
          opts.renamed(node.path, nr);
          render();
        } catch (e) { toast(e.message, 'error'); }
      } },
      { label: 'Duplicate', icon: 'doc', run: async () => {
        try {
          const nr = await L.duplicateNode(pid, node.path);
          render();
          toast(`Copied as "${isFile ? docTitle(nr.split('/').pop()) : nr.split('/').pop()}".`);
        } catch (e) { toast(e.message, 'error'); }
      } },
      { label: 'Move to folder…', icon: 'folder', run: () => moveTo(node) },
      { label: isFile ? 'New document next to it' : 'New document in this folder', icon: 'plus', run: () => newItem('file', parent) },
      { label: isFile ? 'New folder next to it' : 'New folder in this folder', icon: 'folder', run: () => newItem('folder', parent) },
      ...(isFile ? [] : [{ label: 'Import…', icon: 'down', run: () => startImport(pid, node.path) }]),
      ...jobItems({ path: node.path, type: isFile ? 'file' : 'folder' }),
      ...(isFile ? [{ label: on ? 'Stop using in AI prompts' : 'Use in AI prompts', icon: 'spark', run: async () => { await setSelected(pid, node.path, !on); render(); toast(on ? 'No longer sent with prompts.' : 'Sent with prompts that use {{selected_documents}}.'); } }] : []),
      { label: 'Move up', icon: 'up', run: async () => { await L.shiftNode(pid, node.path, -1); render(); } },
      { label: 'Move down', icon: 'down', run: async () => { await L.shiftNode(pid, node.path, 1); render(); } },
      ...(isFile ? [] : [{ label: 'Sort A to Z', icon: 'list', run: () => sortHere(node.path) }, ...undoItem(node.path)]),
      { label: 'Delete', icon: 'trash', danger: true, run: async () => {
        const ok = await confirmSheet(`Delete "${isFile ? docTitle(node.name) : node.name}"?`, `${isFile && node.locked ? 'It is locked. ' : ''}It goes to the project's trash; you can restore it from there.`, { ok: 'Delete', danger: true });
        if (!ok) return;
        try {
          await L.deleteNode(pid, node.path);
          if (selectedFolder === node.path || selectedFolder.startsWith(node.path + '/')) selectedFolder = '';
          opts.deleted(node.path);
          render();
          toast('Moved to the trash.');
        } catch (e) { toast(e.message, 'error'); }
      } },
    ]);
  }

  /** Sort a folder's items A to Z (folders first, numbers in number order). The order from before is kept on this
   *  phone, so the folder's menu offers "Undo Sort A to Z" (lion test round: "How do I UNSORT the folder"). */
  const undoKey = (rel) => `sort_undo:${pid}:${rel}`;
  async function sortHere(rel) {
    try {
      const { before } = await L.sortFolder(pid, rel);
      await fs.kvSet(undoKey(rel), before);
      render();
      toast((rel ? `"${rel.split('/').pop()}" sorted A to Z.` : 'Sorted A to Z.') + ' Press and hold it → Undo Sort A to Z puts your own order back.');
    } catch (e) { toast(e.message, 'error'); }
  }
  function undoItem(rel) {
    const before = fs.kvGet(undoKey(rel), null);
    return Array.isArray(before) ? [{ label: 'Undo Sort A to Z', icon: 'back', run: async () => {
      try { await L.restoreOrder(pid, rel, before); await fs.kvSet(undoKey(rel), null); render(); toast('Your own order is back.'); } catch (e) { toast(e.message, 'error'); }
    } }] : [];
  }

  /** Move to folder…: the project's folders (not the item itself or what is inside it); the same file moves (also on Drive). */
  function moveTo(node) {
    const isFile = node.type === 'file';
    const here = node.path.includes('/') ? node.path.slice(0, node.path.lastIndexOf('/')) : '';
    const targets = L.folders(pid).filter((f) => isFile || (f !== node.path && !f.startsWith(node.path + '/')));
    const s = sheet({
      title: `Move "${isFile ? docTitle(node.name) : node.name}" to…`,
      body: h('div', { class: 'list move-list' }, targets.map((f) => h('button', { type: 'button', class: 'item move-target', dataset: { folder: f }, disabled: f === here,
        onclick: async () => {
          s.close('done');
          try {
            const nr = await L.moveNode(pid, node.path, f);
            if (f) { openFolders.add(f); saveOpen(); }
            opts.renamed(node.path, nr);
            render();
            toast(`Moved to ${f ? `"${f.split('/').pop()}"` : 'the top of the project'}.`);
          } catch (e) { toast(e.message, 'error'); }
        } },
      icon('folder'),
      h('div', { class: 't', style: { paddingLeft: `${(f ? f.split('/').length - 1 : 0) * 14}px` } },
        h('b', {}, f ? f.split('/').pop() : 'Top of the project'), f === here ? h('span', {}, 'It is here now') : null)))),
    });
  }

  function showTrash() {
    const items = L.trashList(pid);
    const s = sheet({
      title: 'Recycle bin',
      body: items.length ? h('div', { class: 'list' }, items.map((t) => h('button', { type: 'button', class: 'item', onclick: async () => {
        s.close('done');
        try { const rel = await L.trashRestore(pid, t.id); render(); toast(`Restored as "${docTitle(rel.split('/').pop())}".`); } catch (e) { toast(e.message, 'error'); }
      } }, h('div', { class: 't' }, h('b', {}, docTitle(t.path.split('/').pop())), h('span', {}, `${t.path} · deleted ${t.deleted.slice(0, 16).replace('T', ' ')}`)), h('span', { class: 'tag' }, 'Restore'))))
        : h('p', { class: 'muted' }, 'The recycle bin is empty.'),
    });
  }

  // ---------- opening, closing, dragging ----------
  let dragX0 = null, dragOpen0 = false;
  const W = () => el.getBoundingClientRect().width || 320;
  const api = {
    el, shade, refresh: render, isOpen: () => isOpen,
    selectedFolder: () => (selectedFolder && fs.isFolder(`${pid}/${selectedFolder}`) ? selectedFolder : ''),
    selectFolder(path) {
      selectedFolder = path || '';
      selectedNode = selectedFolder ? { path: selectedFolder, type: 'folder', name: selectedFolder.split('/').pop(), locked: false } : null;
      if (selectedFolder) { openFolders.add(selectedFolder); saveOpen(); }
      render();
    },
    newFolder,
    showTrash,
    open() {
      if (isOpen) return;
      render();
      isOpen = true;
      el.classList.add('open'); shade.classList.add('open'); el.setAttribute('aria-hidden', 'false');
      document.activeElement?.blur?.();
      if (opts.onOpen) opts.onOpen();
      backChanged();   // one Back step fewer while the binder is open
      // scroll only the binder's own list to the open document (scrollIntoView could also move the whole screen on a
      // phone while the keyboard closes, pushing the Document / Folder buttons out of sight)
      setTimeout(() => {
        const n = tree.querySelector('.node.current');
        if (!n) return;
        const t = tree.getBoundingClientRect(), r = n.getBoundingClientRect();
        tree.scrollTop += (r.top - t.top) - (t.height - r.height) / 2;
      }, 250);
    },
    close() {
      closeAddPop();
      closeImpPop();
      if (!isOpen) return;
      isOpen = false;
      el.classList.remove('open'); shade.classList.remove('open'); el.setAttribute('aria-hidden', 'true');
      el.style.transform = ''; shade.style.opacity = '';
      if (opts.onClose) opts.onClose();
      backChanged();
    },
    dragStart(x) { dragX0 = x; dragOpen0 = isOpen; if (!isOpen) render(); el.classList.add('dragging'); shade.classList.add('dragging'); },
    dragMove(x) {
      if (dragX0 == null) return;
      const w = W();
      const off = Math.max(-w, Math.min(0, (dragOpen0 ? 0 : -w) + (x - dragX0)));
      el.style.transform = `translateX(${off}px)`;
      shade.style.opacity = String(1 + off / w);
      shade.style.pointerEvents = 'auto';
    },
    dragEnd(x) {
      if (dragX0 == null) return;
      const dx = x - dragX0;
      dragX0 = null;
      el.classList.remove('dragging'); shade.classList.remove('dragging');
      el.style.transform = ''; shade.style.opacity = ''; shade.style.pointerEvents = '';
      if (dragOpen0 ? dx > -60 : dx > 60) { isOpen = false; api.open(); } else { isOpen = true; api.close(); }
    },
  };
  // swipe left on the open drawer closes it
  let sx = null;
  el.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (sx == null) return;
    const dx = e.touches[0].clientX - sx;
    if (dx < -12 && el.dataset.drag !== '1') { el.dataset.drag = '1'; api.dragStart(sx); }
    if (el.dataset.drag === '1') api.dragMove(e.touches[0].clientX);
  }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (el.dataset.drag === '1') { el.dataset.drag = ''; api.dragEnd(e.changedTouches[0].clientX); }
    sx = null;
  });
  return api;
}

/** Tap runs onTap; pressing ~0.5 s (without moving) runs onLong. Right-click also counts as a long press. */
export function longPress(el, onLong, onTap) {
  // One press opens the menu once. The phone's own long-press (contextmenu) can come before or after the timer
  // (Android's long-press time is often shorter than 480 ms): whichever comes first opens it, the other is ignored.
  // Before (17 Nov 2026) the menu could open twice, one over the other, so after Delete the second one stayed on screen.
  // A late contextmenu (after the finger lifted) within a second of the menu opening is the same press: ignored too.
  let t = null, fired = false, touching = false, x0 = 0, y0 = 0, firedAt = 0;
  const long = () => { if (fired) return; fired = true; firedAt = Date.now(); if (t) { clearTimeout(t); t = null; } navigator.vibrate?.(12); onLong(); };
  el.addEventListener('touchstart', (e) => {
    fired = false; touching = true; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
    t = setTimeout(() => { t = null; long(); }, 480);
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (t && (Math.abs(e.touches[0].clientX - x0) > 10 || Math.abs(e.touches[0].clientY - y0) > 10)) { clearTimeout(t); t = null; }
  }, { passive: true });
  const end = () => { touching = false; if (t) { clearTimeout(t); t = null; } };
  el.addEventListener('touchend', end);
  el.addEventListener('touchcancel', end);
  el.addEventListener('click', (e) => { if (fired) { e.preventDefault(); fired = false; return; } onTap(); });
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (touching) { long(); return; }   // during a touch press: once
    if (Date.now() - firedAt < 1000) return;   // the same press, reported after the finger lifted
    onLong();                           // a mouse right-click (desktop browser)
  });
}
