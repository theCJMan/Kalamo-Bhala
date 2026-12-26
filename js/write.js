// The writing screen: a bare page. A small bar appears under selected text (B, I, H, ✦ AI); typing "/" at the start
// of a line opens the list of formatting and prompts; the binder comes in from the left (swipe, ☰, or Back).
// Everything saves by itself to the phone's copy; the sync takes it to Google Drive or OneDrive when there is one.
import { createEditor } from '../vendor/kalamo-editor.js';
import { initPages, pagesSheet } from './pages.js';   // heron-2: page view on the phone
import { h, icon, toast, fmtWords, countWords, docTitle, debounce, actionSheet, sheet, ask, go, closeAllSheets, setScreenBack } from './util.js';
import * as L from './library.js';
import * as fs from './vfs.js';
import * as ai from './ai.js';
import { createBinder } from './binder.js';
import { runPrompt, pickPrompt } from './runner.js';
import { syncChip } from './projects.js';
import { requestSync } from './main.js';
import { setPriority } from './sync.js';
import { provider } from './storage.js';
import { openChat, closeChat, putInDocument, pictureStyleSheet } from './chat.js';
import { openCamera, pickImages } from './camera.js';
import { savePicture, shrinkPhoto, stampStem, linkFrom } from './pictures.js';
import { startImport, onImported, importQuickCameraPhotos } from './imports.js';
import { sortedQuickActions, recordQuickAction, nextNumberedName, extractFirstThreeWords, countPlainTextWords } from './quick_actions.js';
import { openGallery, closeGallery } from './gallery.js';
import { startJob, JOBS } from './textjobs.js';
import { openShare } from './share.js';
import { spellcheckOn, spellLang } from './settings.js';
import * as INS from './insert.js';
import { openDictation } from './dictate.js';
import { startProseDictation, stopProseDictation, isDictating, insertDictatedIntoEditor } from './dictate_prose.js';
import { readAloud, stopReading } from './readaloud.js';
import { createFindBar } from './findbar.js';
import { pickFont, applyDocFont } from './fontpick.js';
import { openHistory, saveVersion, AUTO_GAP } from './history.js';
import { printDocument } from './print.js';
import { openDraw, closeDraw } from './draw.js';
import { createLinkBar, editLink } from './links.js';
import { createLockController, setCanUnlock } from './write_lock.js';
import { createWriteBars } from './write_bars.js';

export { setCanUnlock };

let current = null;   // the mounted screen (for flush before sync / leaving)
export const flushWrite = () => (current ? current.flush() : Promise.resolve());
export function unmountWrite() { if (current) { current.destroy(); current = null; } }

export function mountWrite(root, pid) {
  if (!fs.isFolder(pid) || !fs.exists(pid)) { toast('That project is not on this phone.', 'error'); go('#/'); return; }
  const lastKey = `last_doc:${pid}`;
  fs.kvSet('last_project', pid);   // Settings → Start with: the project open last time
  const S = { rel: null, savedText: '', saving: null, typingTimer: null, locked: false, lockBusy: false, autoName: false, emptyFolder: '' };
  const lockedNote = () => toast(L.LOCKED_MESSAGE);
  /** true (and says so) when the open document is locked: nothing may go into it. */
  const blocked = () => { if (!S.locked) return false; lockedNote(); return true; };

  // ---------- layout ----------
  const title = h('h1', {}, '');
  const chip = syncChip();
  const docNameInput = h('input', {
    type: 'text',
    class: 'doc-name-input hidden',
    placeholder: 'Doc name',
    'aria-label': 'Document name',
    maxlength: '80',
  });
  const host = h('div', { class: 'page-host', style: { flex: '1', display: 'flex', flexDirection: 'column', position: 'relative' } });
  const noDocMsg = h('p', { class: 'no-doc-msg' }, 'This project has no documents yet.');
  const noDocBtns = h('div', { class: 'no-doc-actions' });
  const noDoc = h('div', { class: 'no-doc hidden' }, noDocMsg, noDocBtns);
  const words = h('div', { class: 'wordcount', 'aria-live': 'off' });
  const findSlot = h('div', { class: 'find-slot' });
  const headerBar = h('header', { class: 'bar' },
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Open binder', onclick: () => binder.open() }, icon('menu')),
    title, chip);
  const moreBtn = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'More', onclick: () => more() }, icon('more'));
  const screen = h('div', { class: 'screen write' },
    headerBar,
    findSlot,
    h('main', { class: 'page' }, docNameInput, host, noDoc),
    words);
  root.replaceChildren(screen);

  // ---------- the editor ----------
  const pictureUrls = new Map();
  let linkbar = null;
  let bars = null;
  const ed = createEditor(host, {
    label: 'Document text',
    resolveImage: (src) => {
      const e = S.rel ? L.pictureEntry(pid, S.rel, src) : null;
      if (!e || !e.blob) return '';
      if (!pictureUrls.has(e.path)) pictureUrls.set(e.path, URL.createObjectURL(e.blob));
      return pictureUrls.get(e.path);
    },
    onChange: () => { scheduleSave(); typing(); updateWords(); if (bars) bars.checkSlash(); },
    onSelection: () => { if (bars) { bars.updateSelbar(); bars.updatePicbar(); bars.checkSlash(); } if (linkbar) linkbar.update(); },
    onKeydown: (e) => (bars ? bars.slashKeys(e) : false),
  });
  const pm = host.querySelector('.pm-surface');
  const findbar = createFindBar({ ed, host: findSlot, locked: () => S.locked, changed: () => saveSoon() });
  pm.setAttribute('autocapitalize', 'sentences');
  pm.setAttribute('autocorrect', 'on');
  pm.setAttribute('spellcheck', spellcheckOn() ? 'true' : 'false');
  if (spellLang()) pm.setAttribute('lang', spellLang()); else pm.removeAttribute('lang');
  let lockToastAt = 0;
  pm.addEventListener('click', () => { if (S.locked && Date.now() - lockToastAt > 4000) { lockToastAt = Date.now(); lockedNote(); } });

  function updateWords() { words.textContent = S.rel ? fmtWords(countWords(ed.getMarkdown())) : ''; }
  function typing() {
    document.body.classList.add('typing');
    clearTimeout(S.typingTimer);
    S.typingTimer = setTimeout(() => document.body.classList.remove('typing'), 2500);
  }
  const onBodyScroll = () => document.body.classList.remove('typing');
  addEventListener('scroll', onBodyScroll, { passive: true });

  // ---------- saving & inline Doc name ----------
  async function renameCurrentDoc(rawName, { keepAuto = false } = {}) {
    if (!S.rel || S.locked) return;
    const clean = String(rawName || '').trim();
    if (!clean) return;
    const curStem = docTitle(S.rel.split('/').pop());
    if (clean === curStem) { if (!keepAuto) S.autoName = false; return; }
    const parent = fs.parent(S.rel);
    const dir = parent ? `${pid}/${parent}/` : `${pid}/`;
    let target = clean;
    for (let n = 2; fs.exists(`${dir}${target}.md`) && `${parent ? parent + '/' : ''}${target}.md` !== S.rel; n++) {
      target = `${clean} (${n})`;
    }
    try {
      const nr = await L.renameNode(pid, S.rel, target);
      S.rel = nr;
      S.autoName = !!keepAuto;
      const shown = docTitle(nr.split('/').pop());
      title.textContent = shown;
      if (!keepAuto) docNameInput.value = shown;
      fs.kvSet(lastKey, nr);
      lock.refreshLock(false);
      if (binder.isOpen()) binder.refresh();
    } catch (e) { toast(e.message, 'error'); }
  }

  async function maybeAutoName(md, force = false) {
    if (!S.autoName || !S.rel || S.locked || docNameInput.value.trim()) return;
    const wc = countPlainTextWords(md);
    if (wc === 0) return; // keep 0001, 0002... when there is no text (e.g. images only)
    const candidate = extractFirstThreeWords(md);
    if (candidate) await renameCurrentDoc(candidate, { keepAuto: wc < 3 && !force });
  }

  docNameInput.addEventListener('blur', () => {
    const v = docNameInput.value.trim();
    if (v) renameCurrentDoc(v);
  });
  docNameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const v = docNameInput.value.trim();
      if (v) renameCurrentDoc(v);
      ed.focus();
    }
  });

  const save = async (forceAutoName = false) => {
    if (!S.rel || S.locked) return;
    const md = ed.getMarkdown();
    if (md !== S.savedText) {
      try {
        await L.saveDoc(pid, S.rel, md);
        S.savedText = md;
        setPriority(pid, S.rel);
        requestSync();
        saveVersion(pid, S.rel, 'auto', '', { minGap: AUTO_GAP }).catch(() => {});
      } catch (e) { toast(`Not saved: ${e.message}`, 'error'); return; }
    }
    await maybeAutoName(md, forceAutoName);
  };
  const saveSoon = debounce(() => { S.saving = save(false); }, 700);
  function scheduleSave() { saveSoon(); }
  async function flush() { saveSoon.flush(); if (S.saving) await S.saving; await save(true); }

  // ---------- Prose Dictation (🎙 in header + ⋮ menu) ----------
  let dictSession = null;
  const micBtn = h('button', {
    type: 'button',
    class: 'icon-btn write-mic-btn',
    'aria-label': 'Dictate into document',
    'aria-pressed': 'false',
    title: 'Dictate into document (with spoken punctuation)',
    onclick: () => toggleDictation(),
  }, icon('mic'));
  async function toggleDictation() {
    if (!S.rel) return;
    if (S.locked) { lockedNote(); return; }
    if (dictSession) { dictSession.send(); return; }
    dictSession = await startProseDictation({
      onFinal: (t) => { insertDictatedIntoEditor(ed, t); saveSoon(); },
      onState: (st) => {
        const on = st !== 'idle';
        micBtn.classList.toggle('on', on);
        micBtn.setAttribute('aria-pressed', String(on));
        if (!on) dictSession = null;
      },
    });
  }
  const syncMicBtn = () => micBtn.classList.toggle('hidden', !S.rel || S.locked);

  // ---------- Document Lock ----------
  const lock = createLockController({
    pid, S, ed, pm, screen, flush,
    onLock: () => { docNameInput.readOnly = !!S.locked; if (isDictating()) stopProseDictation(); syncMicBtn(); if (bars) { bars.hideSelbar(); bars.hideSlash(); } },
  });
  headerBar.append(micBtn, lock.lockBtn, moreBtn);

  function paintNoDoc() {
    const folder = S.emptyFolder && fs.isFolder(`${pid}/${S.emptyFolder}`) ? S.emptyFolder : '';
    noDocMsg.textContent = folder ? `"${folder.split('/').pop()}" is empty.` : 'This project has no documents yet.';
    noDocBtns.replaceChildren(...sortedQuickActions().map((act) => h('button', {
      type: 'button',
      class: 'btn no-doc-btn',
      onclick: () => {
        recordQuickAction(act.id);
        runQuickAction(act.id, folder);
      },
    }, icon(act.icon), h('span', {}, act.label))));
  }

  function openDoc(rel, { isNew = false, emptyFolder = '' } = {}) {
    if (S.rel) {
      saveSoon.flush();
      const was = S.rel;
      Promise.resolve(S.saving)
        .then(() => save(true))
        .then(() => (rel !== was ? saveVersion(pid, was, 'switch') : null))
        .catch(() => {});
    }
    if (bars) { bars.hideSelbar(); bars.hidePicbar(); bars.hideSlash(); }
    const text = rel ? L.readDoc(pid, rel) : null;
    if (rel && text == null) { rel = null; }
    S.rel = rel;
    S.savedText = text || '';
    S.autoName = !!(rel && isNew);
    S.emptyFolder = rel ? '' : (emptyFolder || '');
    for (const u of pictureUrls.values()) URL.revokeObjectURL(u);
    pictureUrls.clear();
    ed.setMarkdown(text || '');
    applyDocFont(ed, pid, rel);
    findbar.refresh();
    lock.applyLock(!!rel && L.isLocked(pid, rel));
    lock.lockBtn.classList.toggle('hidden', !rel);
    if (isDictating()) stopProseDictation();
    syncMicBtn();
    const shownTitle = rel ? (isNew ? 'Doc name' : docTitle(rel.split('/').pop())) : (S.emptyFolder ? S.emptyFolder.split('/').pop() : L.tree(pid).title);
    title.textContent = shownTitle;
    docNameInput.classList.toggle('hidden', !rel);
    docNameInput.value = rel ? (isNew ? '' : docTitle(rel.split('/').pop())) : '';
    docNameInput.readOnly = !!S.locked;
    host.classList.toggle('hidden', !rel);
    const showEmpty = !rel && (!!S.emptyFolder || L.docsInOrder(pid).length === 0);
    noDoc.classList.toggle('hidden', !showEmpty);
    if (showEmpty) paintNoDoc();
    if (rel) fs.kvSet(lastKey, rel);
    updateWords();
    window.scrollTo(0, 0);
  }

  async function createQuickDoc(parent = '', { dictate = false } = {}) {
    const dir = parent && fs.isFolder(`${pid}/${parent}`) ? parent : '';
    const numStem = nextNumberedName(pid, dir);
    try {
      const rel = await L.createNode(pid, dir, 'file', numStem, '');
      binder.selectFolder(dir);
      binder.close();
      openDoc(rel, { isNew: true });
      setTimeout(() => {
        ed.focus();
        if (dictate) toggleDictation();
      }, 60);
    } catch (e) { toast(e.message, 'error'); }
  }

  async function runQuickAction(actionId, targetFolder = '') {
    const dir = targetFolder && fs.isFolder(`${pid}/${targetFolder}`) ? targetFolder : '';
    if (actionId === 'document') {
      await createQuickDoc(dir, { dictate: false });
    } else if (actionId === 'dictate') {
      await createQuickDoc(dir, { dictate: true });
    } else if (actionId === 'camera') {
      binder.close();
      await importQuickCameraPhotos(pid, dir, {
        onCreated: (rel) => {
          binder.selectFolder(dir);
          openDoc(rel, { isNew: false });
          if (binder.isOpen()) binder.refresh();
        },
        onUpdated: (oldRel, newRel, md) => {
          if (S.rel === oldRel || S.rel === newRel) {
            S.rel = newRel;
            S.savedText = md;
            ed.setMarkdown(md);
            const shown = docTitle(newRel.split('/').pop());
            title.textContent = shown;
            docNameInput.value = shown;
            fs.kvSet(lastKey, newRel);
            updateWords();
          }
          if (binder.isOpen()) binder.refresh();
        },
      });
    } else if (actionId === 'folder') {
      const created = await binder.newFolder(dir);
      if (created) {
        binder.close();
        openDoc(null, { emptyFolder: created });
      }
    } else if (actionId === 'import') {
      binder.close();
      startImport(pid, dir);
    }
  }

  async function newDoc() {
    await createQuickDoc(binder.selectedFolder(), { dictate: false });
  }

  // a document changed on Drive while open: show Drive's version when nothing here is waiting to be saved
  const offChange = fs.onChange((path, why) => {
    if (path === `${pid}/.kalamo/locks.json`) { lock.refreshLock(why === 'pull'); if (binder.isOpen()) binder.refresh(); return; }
    if (why !== 'pull') { if (why === 'remove' && S.rel && (path === `${pid}/${S.rel}` || `${pid}/${S.rel}`.startsWith(path + '/'))) openDoc(null); return; }
    if (!S.rel || path !== `${pid}/${S.rel}`) { if (binder.isOpen()) binder.refresh(); return; }
    if (saveSoon.pending() || ed.getMarkdown() !== S.savedText) return;
    const text = L.readDoc(pid, S.rel);
    if (text != null && text !== S.savedText) { S.savedText = text; ed.setMarkdown(text); updateWords(); toast(`Updated from ${provider()?.label || 'the cloud'}.`); }
  });

  // ---------- binder ----------
  const binder = createBinder({
    pid, current: () => S.rel, open: (rel) => openDoc(rel),
    renamed: (o, n) => {
      if (S.rel === o) { S.rel = n; const shown = docTitle(n.split('/').pop()); title.textContent = shown; docNameInput.value = shown; S.autoName = false; fs.kvSet(lastKey, n); }
      else if (S.rel && S.rel.startsWith(o + '/')) { S.rel = n + S.rel.slice(o.length); fs.kvSet(lastKey, S.rel); }
      lock.refreshLock(false);
    },
    deleted: (rel) => { if (S.rel && (S.rel === rel || S.rel.startsWith(rel + '/'))) { S.rel = null; openDoc(L.docsInOrder(pid)[0] || null); } },
    onOpen: () => { if (bars) { bars.hideSelbar(); bars.hidePicbar(); bars.hideSlash(); } flush(); },
    onFolderSelect: (folderPath, isEmpty) => {
      if (isEmpty) {
        openDoc(null, { emptyFolder: folderPath });
      } else if (!S.rel) {
        S.emptyFolder = '';
        paintNoDoc();
      }
    },
    onQuickAction: (actionId, targetFolder) => runQuickAction(actionId, targetFolder),
    pictures: () => showPictures(),
    job: (cmd, preset) => startJob(cmd, ctx(), { preset }),
    share: (item) => openShare({ pid, item, beforeSend: flush }),
  });
  document.body.append(binder.shade, binder.el);

  const onBack = () => {
    if (binder.isOpen()) { binder.close(); flush(); return false; }
    binder.open();
    return true;
  };
  setScreenBack(onBack, () => (binder.isOpen() ? 0 : 1));

  // a swipe that starts near the left edge drags the binder in
  let edge = null;
  const tStart = (e) => {
    const t = e.touches[0];
    if (binder.isOpen() || t.clientX > 44 || document.querySelector('.sheet, .chat-screen, .camera, .gal-screen, .mask-screen, .draw-screen')) return;
    edge = { x: t.clientX, y: t.clientY, on: false };
  };
  const tMove = (e) => {
    if (!edge) return;
    const t = e.touches[0];
    if (!edge.on) {
      if (Math.abs(t.clientY - edge.y) > 24) { edge = null; return; }
      if (t.clientX - edge.x > 14) { edge.on = true; binder.dragStart(edge.x); }
    }
    if (edge && edge.on) binder.dragMove(t.clientX);
  };
  const tEnd = (e) => { if (edge && edge.on) binder.dragEnd(e.changedTouches[0].clientX); edge = null; };
  addEventListener('touchstart', tStart, { passive: true });
  addEventListener('touchmove', tMove, { passive: true });
  addEventListener('touchend', tEnd);

  const ctx = () => ({ pid, rel: S.rel, editor: ed, currentText: () => ed.getMarkdown(), changed: () => saveSoon(), locked: () => S.locked,
    refresh: () => { if (binder.isOpen()) binder.refresh(); } });

  // ---------- chat, pictures, alignment & inserts ----------
  function textForReadAloud() {
    const sel = ed.getSelectedMarkdown?.() || '';
    if (sel) return { text: sel, title: 'Selected text' };
    const ba = ed.getBeforeAfter?.();
    const title = docTitle(S.rel.split('/').pop());
    if (ba && ba.before.trim() && ba.after.trim()) return { text: ba.after, title: `${title} (from cursor)` };
    return { text: ed.getMarkdown(), title };
  }

  function runAction(key) {
    if (key === 'chat') return openChat(ctx());
    if (key === 'find') return findbar.open();
    if (key === 'read') { const r = textForReadAloud(); return readAloud(r.text, { title: r.title }); }
    if (key === 'font') { if (!blocked()) pickFont(ed, { hasSelection: false, onDone: () => saveSoon() }); return; }
    if (key === 'align') { if (!blocked()) alignSheet(); return; }
    if (JOBS[key]) return startJob(key, ctx());
    if (blocked()) return;
    if (key === 'image') return openChat(ctx(), { picture: true });
    if (key === 'camera') return cameraPhotos();
    if (key === 'photo') return galleryPhotos();
    if (key === 'pictures') return showPictures();
  }
  function showPictures() {
    if (bars) { bars.hideSelbar(); bars.hidePicbar(); }
    flush();
    openGallery({ pid,
      canInsert: () => !!S.rel,
      onChanged: () => {
        const t = S.rel ? L.readDoc(pid, S.rel) : null;
        if (t != null && t !== S.savedText) { S.savedText = t; ed.setMarkdown(t); applyDocFont(ed, pid, S.rel); updateWords(); }
        if (binder.isOpen()) binder.refresh();
      },
      onInsert: (path, alt) => {
        if (!S.rel) return;
        putInDocument(ed, `![${alt}](${linkFrom(S.rel, path)})`, false);
        saveSoon();
        toast('Picture inserted.');
      },
      onChangePart: (path) => openChat(ctx(), { picture: true, edit: path }),
      onStartFrom: (path) => openChat(ctx(), { picture: true, startFrom: [path] }) });
  }
  async function insertPictures(blobs, stem) {
    if (!S.rel || !blobs.length || blocked()) return;
    const links = [];
    for (const b of blobs) {
      try { links.push(`![](${(await savePicture(pid, S.rel, b, stem)).src})`); } catch (e) { toast(`A picture could not be saved: ${e.message}`, 'error'); }
    }
    if (!links.length) return;
    putInDocument(ed, links.join('\n\n'), false);
    saveSoon();
    toast(links.length === 1 ? 'Photo inserted.' : `${links.length} photos inserted.`);
  }
  async function cameraPhotos() {
    if (blocked()) return;
    const shots = await openCamera({ title: 'Insert photos' });
    if (shots) await insertPictures(shots.map((x) => x.blob), stampStem('photo'));
  }
  async function galleryPhotos() {
    if (blocked()) return;
    const files = await pickImages();
    if (!files.length) return;
    const blobs = [];
    for (const f of files) {
      try { blobs.push(await shrinkPhoto(f)); } catch (e) { toast(`${f.name}: this picture could not be opened.`, 'error'); }
    }
    await insertPictures(blobs, files.length === 1 ? files[0].name : stampStem('photo'));
  }
  function chatOnSelection() {
    const selection = ed.getSelectedMarkdown();
    bars.hideSelbar();
    openChat(ctx(), { selection });
  }
  async function aiOnSelection() {
    if (blocked()) { bars.hideSelbar(); return; }
    try { await ai.loadLibrary(); } catch (e) { toast(e.message, 'error'); return; }
    const sel = ai.lib.prompts.filter((p) => ai.usesVar(p, 'selected_text'));
    const selection = ed.getSelectedMarkdown();
    bars.hideSelbar();
    const jobs = ['summarise', 'past', 'present', 'future'].map((k) => ({ label: JOBS[k].name, hint: k === 'summarise' ? 'a summary of the selection' : `rewrite the selection in the ${JOBS[k].tense} tense`,
      run: () => startJob(k, ctx(), { selection }) }));
    pickPrompt('Prompts for the selection', sel.length ? sel : ai.lib.prompts, (p) => runPrompt(ctx(), p).then(() => saveSoon()), jobs);
  }
  function alignSheet({ picture = false } = {}) {
    if (!S.rel || blocked()) return;
    bars.hideSelbar(); bars.hidePicbar();
    const a = ed.active();
    const cur = a.align || 'left';
    const isPic = picture || !!bars.pictureAt();
    const opts = [
      ['left', 'Left', 'align-left', 'alignLeft'],
      ['center', 'Centre', 'align-center', 'alignCenter'],
      ['right', 'Right', 'align-right', 'alignRight'],
      ...(a.inTable || isPic ? [] : [['justify', 'Justify', 'align-justify', 'alignJustify']]),
    ];
    let s;
    const body = h('div', {},
      a.inTable ? h('p', { class: 'align-sec', style: { marginTop: '0' } }, 'Column text') : null,
      h('div', { class: 'align-grid' }, opts.map(([k, label, ic, cmd]) => h('button', {
        type: 'button', class: `align-opt${cur === k ? ' on' : ''}`, 'aria-pressed': String(cur === k),
        onclick: () => { ed.exec(cmd); saveSoon(); s.close('done'); },
      }, icon(ic), h('span', {}, label)))),
      ...(a.inTable ? [
        h('p', { class: 'align-sec' }, 'Whole table'),
        h('div', { class: 'align-grid' }, [['left', 'Left', 'align-left'], ['center', 'Centre', 'align-center'], ['right', 'Right', 'align-right']].map(([k, label, ic]) => h('button', {
          type: 'button', class: `align-opt${(a.tableAlign || 'left') === k ? ' on' : ''}`, 'aria-pressed': String((a.tableAlign || 'left') === k),
          onclick: () => { ed.setTableAlign(k); saveSoon(); s.close('done'); },
        }, icon(ic), h('span', {}, label)))),
      ] : []));
    s = sheet({ title: isPic ? 'Align picture' : 'Alignment', body });
  }
  function moreOnSelection() {
    const text = ed.getSelectedMarkdown();
    bars.hideSelbar();
    if (!text.trim()) return;
    actionSheet('Selected text', [
      { label: 'Font and size…', icon: 'edit', run: () => { if (!blocked()) pickFont(ed, { hasSelection: true, onDone: () => saveSoon() }); } },
      { label: 'Alignment…', icon: 'align-left', run: () => alignSheet() },
      { label: 'Read aloud', icon: 'chat', run: () => readAloud(text, { title: 'Selected text' }) },
      { label: 'Send to…', icon: 'send', run: () => openShare({ pid, selection: { text, title: docTitle(S.rel.split('/').pop()) } }) },
      { label: 'Copy', icon: 'doc', run: async () => { try { await navigator.clipboard.writeText(text); toast('Copied.'); } catch (e) { toast('Could not copy.', 'error'); } } },
      ...(S.locked ? [] : [{ label: ed.active().link ? 'Edit link…' : 'Add a link…', icon: 'send', run: async () => { if (await editLink(ed)) saveSoon(); } }]),
    ]);
  }

  const mathTools = () => ({
    dictate: () => dictateHere('maths'), graph: () => INS.pickGraph(ed), science: () => INS.pickScience(ed, sciOpts('chemistry')),
    geometry: () => insertMd(INS.GEOMETRY_TABLE), tariff: () => insertMd(INS.TARIFF_TABLE), guide: () => INS.openGuide('math'),
  });
  const sciOpts = (tab) => ({ tab, dictate: () => dictateHere(tab === 'physics' ? 'physics' : 'chemistry'), guide: () => INS.openGuide('sci') });
  function insertMd(md) { ed.insertMarkdown(md); saveSoon(); }
  function drawHere(picture) {
    if (!S.rel || blocked()) return;
    bars.hidePicbar(); bars.hideSelbar();
    openDraw({ pid, rel: S.rel, picture, onSaved: ({ src, path, alt, replaced }) => {
      if (replaced) {
        const full = `${pid}/${path}`;
        const old = pictureUrls.get(full);
        pictureUrls.delete(full);
        const e = L.pictureEntry(pid, S.rel, src);
        const now = e && e.blob ? URL.createObjectURL(e.blob) : '';
        if (now) pictureUrls.set(e.path, now);
        let n = 0;
        if (old && now) for (const img of pm.querySelectorAll('img')) if (img.getAttribute('src') === old) { img.src = now; n++; }
        if (!n) { ed.setMarkdown(ed.getMarkdown()); applyDocFont(ed, pid, S.rel); }
        if (old) URL.revokeObjectURL(old);
      } else { ed.insertImage(src, alt); saveSoon(); }
      requestSync();
    } });
  }
  function dictateHere(subject) {
    INS.keyboardDown();
    openDictation((latex, block) => { if (block) ed.insertMath(latex); else ed.insertMathInline(latex); saveSoon(); }, { subject });
  }
  function runInsert(key, typed = '') {
    if (blocked()) return;
    switch (key) {
      case 'table': INS.insertTable(ed); break;
      case 'math': INS.pickMath(ed, mathTools()); break;
      case 'drawgraph': INS.pickGraph(ed); break;
      case 'geometry': insertMd(INS.GEOMETRY_TABLE); break;
      case 'tariff': insertMd(INS.TARIFF_TABLE); break;
      case 'dictatemath': dictateHere('maths'); break;
      case 'mathguide': INS.openGuide('math'); break;
      case 'science': INS.pickScience(ed, sciOpts(/^ph/.test(typed) ? 'physics' : 'chemistry')); break;
      case 'periodic': INS.pickScience(ed, sciOpts('table')); break;
      case 'molecule': INS.pickMolecule(ed); break;
      case 'circuit': INS.pickCircuit(ed); break;
      case 'forces': INS.pickForces(ed); break;
      case 'motiongraph': INS.pickMotion(ed); break;
      case 'dictatescience': dictateHere(/phys/.test(typed) ? 'physics' : 'chemistry'); break;
      case 'sciguide': INS.openGuide('sci'); break;
      case 'diagram': INS.pickDiagram(ed); break;
      case 'draw': drawHere(null); return;
      default: return;
    }
    saveSoon();
  }

  bars = createWriteBars({
    pid, S, ed, binder, blocked, ctx, alignSheet, showPictures, drawHere,
    runAction, runInsert, aiOnSelection, chatOnSelection, moreOnSelection, saveSoon,
  });
  linkbar = createLinkBar(ed, { allowed: () => !!S.rel && !S.locked && !binder.isOpen() && !document.body.classList.contains('chat-on'), changed: () => saveSoon() });

  function showHistory() {
    if (!S.rel) return;
    openHistory({ pid, rel: S.rel, title: docTitle(S.rel.split('/').pop()), flush, locked: () => S.locked,
      restored: (text) => { S.savedText = text; ed.setMarkdown(text); applyDocFont(ed, pid, S.rel); updateWords(); requestSync(); } });
  }

  function more() {
    actionSheet(S.rel ? docTitle(S.rel.split('/').pop()) : 'Project', [
      { label: 'Binder', icon: 'list', run: () => binder.open() },
      ...(S.rel ? [{ label: 'Rename document', icon: 'edit', run: async () => {
        const n = await ask('Rename', { value: docTitle(S.rel.split('/').pop()), ok: 'Rename' });
        if (n == null) return;
        try { const nr = await L.renameNode(pid, S.rel, n); S.rel = nr; title.textContent = docTitle(nr.split('/').pop()); fs.kvSet(lastKey, nr); lock.refreshLock(false); } catch (e) { toast(e.message, 'error'); }
      } }] : []),
      { label: 'New document', icon: 'plus', run: () => newDoc() },
      ...(S.rel ? [{ label: 'Chat', icon: 'chat', run: () => openChat(ctx()) }] : []),
      ...(S.rel ? [{ label: 'Find in this document', icon: 'list', run: () => findbar.open() }] : []),
      ...(S.rel && !S.locked ? [{ label: isDictating() ? 'Stop dictation' : 'Dictate', icon: 'mic', run: () => toggleDictation() }] : []),
      ...(S.rel ? [{ label: 'Read aloud', icon: 'chat', run: () => { const r = textForReadAloud(); readAloud(r.text, { title: r.title }); } }] : []),
      ...(S.rel && !S.locked ? [{ label: 'Font and size', icon: 'edit', run: () => pickFont(ed, { hasSelection: ed.hasSelection(), onDone: () => saveSoon() }) }] : []),
      ...(S.rel && !S.locked ? [{ label: 'Alignment', icon: 'align-left', run: () => alignSheet() }] : []),
      ...(S.rel ? [{ label: 'Pages', icon: 'doc', run: () => pagesSheet(pages) }] : []),
      ...(S.rel ? [{ label: 'Version history', icon: 'sync', run: () => showHistory() }] : []),
      ...(S.rel ? [{ label: 'Print or save as PDF', icon: 'doc', run: async () => { await flush(); printDocument(ed, docTitle(S.rel.split('/').pop())); } }] : []),
      ...(S.rel ? [{ label: 'Send to…', icon: 'send', run: () => openShare({ pid, item: { path: S.rel, type: 'file' }, beforeSend: flush }) }] : []),
      { label: 'Import into this project…', icon: 'down', run: () => startImport(pid, '') },
      { label: 'All pictures', icon: 'image', run: () => showPictures() },
      { label: 'Picture style', icon: 'image', run: () => pictureStyleSheet(pid) },
      { label: 'All projects', icon: 'book', run: async () => { await flush(); go('#/'); } },
      { label: 'Recycle bin', icon: 'trash', run: () => binder.showTrash() },
      { label: 'Settings', icon: 'gear', run: async () => { await flush(); go('#/settings'); } },
    ]);
  }

  // ---------- start ----------
  const pages = initPages(ed, words);
  ai.loadLibrary().catch(() => {});
  let autoDictateRel = null;
  try {
    const raw = sessionStorage.getItem('kalamo.autostart_dictate');
    if (raw) {
      sessionStorage.removeItem('kalamo.autostart_dictate');
      const d = JSON.parse(raw);
      if (d && d.pid === pid && d.rel && Date.now() - (d.at || 0) < 60000) autoDictateRel = d.rel;
    }
  } catch (e) { /* ignore */ }
  const last = fs.kvGet(lastKey);
  const first = autoDictateRel && L.readDoc(pid, autoDictateRel) != null
    ? autoDictateRel
    : (last && L.readDoc(pid, last) != null ? last : L.docsInOrder(pid)[0] || null);
  openDoc(first, { isNew: !!autoDictateRel });
  if (autoDictateRel) {
    setTimeout(() => { ed.focus(); toggleDictation(); }, 150);
  }

  const offImported = onImported((ipid, rel) => {
    if (ipid !== pid) return;
    if (binder.isOpen()) binder.refresh();
    // When a single imported document finishes while the user is in the binder, open it directly
    if (rel && /\.(md|txt)$/i.test(rel) && L.readDoc(pid, rel) != null && binder.isOpen()) {
      openDoc(rel);
      binder.close();
    }
  });
  const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
  document.addEventListener('visibilitychange', onHide);

  current = {
    flush,
    destroy() {
      saveSoon.flush();
      offChange();
      offImported();
      closeChat();
      stopProseDictation();
      setScreenBack(null);
      removeEventListener('scroll', onBodyScroll);
      removeEventListener('touchstart', tStart); removeEventListener('touchmove', tMove); removeEventListener('touchend', tEnd);
      document.removeEventListener('visibilitychange', onHide);
      binder.el.remove(); binder.shade.remove(); linkbar.el.remove(); bars.destroy();
      stopReading();
      closeGallery();
      closeDraw();
      for (const u of pictureUrls.values()) URL.revokeObjectURL(u);
      ed.destroy();
      document.body.classList.remove('typing');
      closeAllSheets();
    },
  };
}
