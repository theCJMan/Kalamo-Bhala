// The writing screen: a bare page. A small bar appears under selected text (B, I, H, ✦ AI); typing "/" at the start
// of a line opens the list of formatting and prompts; the binder comes in from the left (swipe, ☰, or Back).
// Everything saves by itself to the phone's copy; the sync takes it to Google Drive or OneDrive when there is one.
import { createEditor } from '../vendor/kalamo-editor.js';
import { initPages, pagesSheet } from './pages.js';   // heron-2: page view on the phone
import { h, icon, toast, fmtWords, countWords, docTitle, debounce, actionSheet, ask, go, closeAllSheets, setScreenBack } from './util.js';
import * as L from './library.js';
import * as fs from './vfs.js';
import * as ai from './ai.js';
import { createBinder } from './binder.js';
import { runPrompt, pickPrompt } from './runner.js';
import { syncChip } from './projects.js';
import { requestSync } from './main.js';
import { provider } from './storage.js';
import { openChat, closeChat, putInDocument, pictureStyleSheet } from './chat.js';
import { openCamera, pickImages } from './camera.js';
import { savePicture, shrinkPhoto, stampStem, linkFrom } from './pictures.js';
import { startImport, onImported } from './imports.js';
import { openGallery, closeGallery } from './gallery.js';
import { startJob, JOBS } from './textjobs.js';
import { openShare } from './share.js';
import { spellcheckOn, spellLang, toolOn } from './settings.js';
import * as INS from './insert.js';
import { openDictation } from './dictate.js';
import { readAloud, stopReading } from './readaloud.js';
import { createFindBar } from './findbar.js';
import { pickFont, applyDocFont } from './fontpick.js';
import { openHistory, saveVersion, AUTO_GAP } from './history.js';
import { printDocument } from './print.js';
import { openDraw, closeDraw, isDrawing } from './draw.js';
import { createLinkBar, editLink } from './links.js';

// Kalamo's own commands in the "/" list (DECISIONS 55.6, 55.7, 55.10)
const ACTIONS = [
  { key: 'chat', name: 'Chat', k: '', icon: 'chat', words: 'chat talk ask', online: true },
  { key: 'image', name: 'Image: make a picture', icon: 'image', words: 'image picture draw', online: true },
  { key: 'camera', name: 'Camera: insert photos', icon: 'camera', words: 'camera photo take' },
  { key: 'photo', name: 'Photo from the gallery', icon: 'image', words: 'photo gallery picture' },
  { key: 'pictures', name: "Pictures: all in this project", icon: 'image', words: 'pictures gallery images all change part' },
  // the desktop's text jobs (DECISIONS 17): on the document (or the switched-on documents when it is blank); a selection
  // uses ✦ AI in the selection bar
  { key: 'summarise', name: 'Summarise', icon: 'spark', words: 'summarise summarize summary', online: true },
  { key: 'past', name: 'Past tense', icon: 'spark', words: 'past tense rewrite', online: true },
  { key: 'present', name: 'Present tense', icon: 'spark', words: 'present tense rewrite', online: true },
  { key: 'future', name: 'Future tense', icon: 'spark', words: 'future tense rewrite', online: true },
  { key: 'find', name: 'Find in this document', icon: 'list', words: 'find search replace' },
  { key: 'read', name: 'Read aloud', icon: 'chat', words: 'read aloud speak voice listen' },
  { key: 'font', name: 'Font and size', icon: 'edit', words: 'font size typeface letters' },
];
// things to insert (lion: the desktop's maths, science, graph and diagram tools); all free and offline
const INSERTS = [
  { key: 'table', name: 'Table', k: '▦', words: 'table grid rows columns' },
  { key: 'math', tool: 'math', name: 'Math: formula & symbols', k: '∑', words: 'math maths equation formula latex symbols' },
  { key: 'drawgraph', tool: 'graph', name: 'Math: function graph', k: '📈', words: 'graph drawgraph plot function parabola hyperbola' },
  { key: 'geometry', tool: 'math', name: 'Math: geometry proof table', k: '📐', words: 'geometry proof statement reason meetkunde caps' },
  { key: 'tariff', tool: 'math', name: 'Math: tariff table (Maths Lit)', k: '📊', words: 'tariff mathslit rates water electricity caps' },
  { key: 'dictatemath', tool: 'math', name: 'Math: dictate a formula', k: '🎙', words: 'dictatemath dictate speak voice math' },
  { key: 'mathguide', tool: 'math', name: 'Math: LaTeX & maths guide', k: '📖', words: 'mathguide guide help latex' },
  { key: 'science', tool: 'sci', name: 'Science: chemistry & physics', k: '⚗', words: 'science chem chemistry physics periodic mhchem units' },
  { key: 'periodic', tool: 'sci', name: 'Science: periodic table', k: '⚛', words: 'periodic table elements' },
  { key: 'molecule', tool: 'sci', name: 'Science: molecule', k: '⌬', words: 'molecule smiles structure compound chemistry' },
  { key: 'circuit', tool: 'sci', name: 'Science: circuit', k: '⏚', words: 'circuit electric stroombaan' },
  { key: 'forces', tool: 'sci', name: 'Science: forces / free-body', k: '↗', words: 'forces freebody fbd kragte' },
  { key: 'motiongraph', tool: 'graph', name: 'Science: motion graph', k: '📉', words: 'motiongraph motion xt vt at bestfit' },
  { key: 'dictatescience', tool: 'sci', name: 'Science: dictate chemistry or physics', k: '🎙', words: 'dictatescience dictate speak chem physics' },
  { key: 'sciguide', tool: 'sci', name: 'Science: Physical Sciences guide', k: '📖', words: 'sciguide guide chem physics caps data' },
  { key: 'diagram', tool: 'graph', name: 'Diagram (flowchart, timeline…)', k: '◇', words: 'diagram mermaid flowchart timeline mindmap family' },
  { key: 'draw', tool: 'draw', name: 'Drawing & callouts (Excalidraw)', k: '✎', words: 'draw drawing sketch excalidraw callout callouts annotation' },
];
const FORMATS = [
  { key: 'h1', name: 'Heading 1', k: 'H1', words: 'title heading' },
  { key: 'h2', name: 'Heading 2', k: 'H2', words: 'heading subtitle' },
  { key: 'h3', name: 'Heading 3', k: 'H3', words: 'heading' },
  { key: 'paragraph', name: 'Text', k: '¶', words: 'paragraph normal plain' },
  { key: 'bullet', name: 'Bullet list', k: '•', words: 'list ul' },
  { key: 'ordered', name: 'Numbered list', k: '1.', words: 'list ol number' },
  { key: 'quote', name: 'Quote', k: '❝', words: 'blockquote' },
  { key: 'hr', name: 'Scene break', k: '⁂', words: 'divider rule separator' },
  { key: 'pagebreak', name: 'Page break (new page when printing)', k: '⤓', words: 'pagebreak page break newpage print' },
];

let current = null;   // the mounted screen (for flush before sync / leaving)
export const flushWrite = () => (current ? current.flush() : Promise.resolve());
export function unmountWrite() { if (current) { current.destroy(); current = null; } }

// Document Lock: a pre-hook that may refuse unlocking (the desktop's S.canUnlock; for a later sign-in or password).
// fn({ pid, rel }) -> true / false (or a promise of it). null = anyone may unlock.
let canUnlock = null;
export function setCanUnlock(fn) { canUnlock = typeof fn === 'function' ? fn : null; }

export function mountWrite(root, pid) {
  if (!fs.isFolder(pid) || !fs.exists(pid)) { toast('That project is not on this phone.', 'error'); go('#/'); return; }
  const lastKey = `last_doc:${pid}`;
  fs.kvSet('last_project', pid);   // Settings → Start with: the project open last time
  const S = { rel: null, savedText: '', saving: null, typingTimer: null, locked: false, lockBusy: false };
  const lockedNote = () => toast(L.LOCKED_MESSAGE);
  /** true (and says so) when the open document is locked: nothing may go into it. */
  const blocked = () => { if (!S.locked) return false; lockedNote(); return true; };

  // ---------- layout ----------
  const title = h('h1', {}, '');
  const chip = syncChip();
  // the lock slider (the desktop's Document Lock): left = Unlocked, right = Locked (amber, closed padlock)
  const lockText = h('span', { class: 'lock-text' }, 'Unlocked');
  const lockBtn = h('button', { type: 'button', class: 'doc-lock hidden', role: 'switch', 'aria-checked': 'false',
    'aria-label': 'Lock document', title: 'Unlocked (tap to lock)', onclick: () => toggleLock() },
  icon('unlock', 'ic lock-open'), icon('lock', 'ic lock-shut'),
  h('span', { class: 'lock-track' }, h('span', { class: 'lock-thumb' })), lockText);
  const host = h('div', { class: 'page-host', style: { flex: '1', display: 'flex', flexDirection: 'column', position: 'relative' } });
  const noDoc = h('div', { class: 'no-doc hidden' }, h('p', {}, 'This project has no documents yet.'),
    h('button', { type: 'button', class: 'btn primary', onclick: () => newDoc() }, icon('plus'), 'New document'));
  const words = h('div', { class: 'wordcount', 'aria-live': 'off' });
  const findSlot = h('div', { class: 'find-slot' });
  const screen = h('div', { class: 'screen write' },
    h('header', { class: 'bar' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Open binder', onclick: () => binder.open() }, icon('menu')),
      title, chip, lockBtn,
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'More', onclick: () => more() }, icon('more'))),
    findSlot,
    h('main', { class: 'page' }, host, noDoc),
    words);
  root.replaceChildren(screen);

  // ---------- the editor ----------
  const pictureUrls = new Map();
  let linkbar = null;   // otter-31: Open / Edit / Remove under a link with the cursor in it
  const ed = createEditor(host, {
    label: 'Document text',
    resolveImage: (src) => {
      const e = S.rel ? L.pictureEntry(pid, S.rel, src) : null;
      if (!e || !e.blob) return '';
      if (!pictureUrls.has(e.path)) pictureUrls.set(e.path, URL.createObjectURL(e.blob));
      return pictureUrls.get(e.path);
    },
    onChange: () => { scheduleSave(); typing(); updateWords(); checkSlash(); },
    onSelection: () => { updateSelbar(); updatePicbar(); checkSlash(); if (linkbar) linkbar.update(); },
    onKeydown: (e) => slashKeys(e),
  });
  const pm = host.querySelector('.pm-surface');
  const findbar = createFindBar({ ed, host: findSlot, locked: () => S.locked, changed: () => saveSoon() });
  pm.setAttribute('autocapitalize', 'sentences');
  pm.setAttribute('autocorrect', 'on');
  pm.setAttribute('spellcheck', spellcheckOn() ? 'true' : 'false');   // the phone's own spell checker (Settings → Writing and language)
  if (spellLang()) pm.setAttribute('lang', spellLang()); else pm.removeAttribute('lang');
  // a tap on a locked page says why the keyboard does not come up (at most every few seconds)
  let lockToastAt = 0;
  pm.addEventListener('click', () => { if (S.locked && Date.now() - lockToastAt > 4000) { lockToastAt = Date.now(); lockedNote(); } });

  function updateWords() { words.textContent = S.rel ? fmtWords(countWords(ed.getText())) : ''; }
  function typing() {
    document.body.classList.add('typing');
    clearTimeout(S.typingTimer);
    S.typingTimer = setTimeout(() => document.body.classList.remove('typing'), 2500);
  }
  addEventListener('scroll', () => document.body.classList.remove('typing'), { passive: true });

  // ---------- saving ----------
  const save = async () => {
    if (!S.rel || S.locked) return;   // a locked document is never written
    const md = ed.getMarkdown();
    if (md === S.savedText) return;
    try {
      await L.saveDoc(pid, S.rel, md);
      S.savedText = md;
      requestSync();
      saveVersion(pid, S.rel, 'auto', '', { minGap: AUTO_GAP }).catch(() => {});
    } catch (e) { toast(`Not saved: ${e.message}`, 'error'); }
  };
  const saveSoon = debounce(() => { S.saving = save(); }, 700);
  function scheduleSave() { saveSoon(); }
  async function flush() { saveSoon.flush(); if (S.saving) await S.saving; await save(); }

  function openDoc(rel) {
    if (S.rel) { saveSoon.flush(); const was = S.rel; Promise.resolve(S.saving).then(() => (rel !== was ? saveVersion(pid, was, 'switch') : null)).catch(() => {}); }
    hideSelbar(); hidePicbar(); hideSlash();
    const text = rel ? L.readDoc(pid, rel) : null;
    if (rel && text == null) { rel = null; }
    S.rel = rel;
    S.savedText = text || '';
    for (const u of pictureUrls.values()) URL.revokeObjectURL(u);
    pictureUrls.clear();
    ed.setMarkdown(text || '');
    applyDocFont(ed, pid, rel);
    findbar.refresh();
    applyLock(!!rel && L.isLocked(pid, rel));
    lockBtn.classList.toggle('hidden', !rel);
    title.textContent = rel ? docTitle(rel.split('/').pop()) : L.tree(pid).title;
    host.classList.toggle('hidden', !rel);
    noDoc.classList.toggle('hidden', !!rel || L.docsInOrder(pid).length > 0);
    if (rel) fs.kvSet(lastKey, rel);
    updateWords();
    window.scrollTo(0, 0);
  }
  async function newDoc() {
    const name = await ask('New document', { label: 'Name', ok: 'Create' });
    if (name == null) return;
    try { openDoc(await L.createNode(pid, '', 'file', name)); setTimeout(() => ed.focus(), 50); } catch (e) { toast(e.message, 'error'); }
  }

  // ---------- Document Lock ----------
  function applyLock(locked) {
    S.locked = !!locked;
    ed.setEditable(!S.locked);
    lockBtn.classList.toggle('on', S.locked);
    lockBtn.setAttribute('aria-checked', String(S.locked));
    lockBtn.title = S.locked ? 'Locked (tap to unlock)' : 'Unlocked (tap to lock)';
    lockText.textContent = S.locked ? 'Locked' : 'Unlocked';
    screen.classList.toggle('is-locked', S.locked);
    if (S.locked) { hideSelbar(); hideSlash(); if (pm.contains(document.activeElement)) pm.blur(); }
  }
  async function toggleLock() {
    if (!S.rel || S.lockBusy) return;
    const want = !S.locked;
    if (!want && canUnlock) {
      let ok = false;
      try { ok = await canUnlock({ pid, rel: S.rel }); } catch (e) { ok = false; }
      if (!ok) { toast('Unlocking this document is not allowed.', 'error'); return; }
    }
    S.lockBusy = true;
    try {
      if (want) await flush();   // what was typed so far is saved before the lock
      await L.setLock(pid, S.rel, want);
      applyLock(want);
      requestSync();
      toast(want ? 'Document locked. Accidental edits are prevented.' : 'Document unlocked for editing.');
    } catch (e) { toast(`The lock could not be changed: ${e.message}`, 'error'); } finally { S.lockBusy = false; }
  }
  /** locks.json changed (the sync brought it, or a rename moved a lock): follow it. */
  async function refreshLock(fromDrive) {
    if (!S.rel || S.lockBusy || !fs.get(`${pid}/${S.rel}`)) return;
    const now = L.isLocked(pid, S.rel);
    if (now === S.locked) return;
    applyLock(now);
    if (now) {
      // typed here before the lock was known: kept (the sync turns it into a phone copy if Drive's text differs)
      const md = ed.getMarkdown();
      if (md !== S.savedText) {
        try { await L.saveDoc(pid, S.rel, md, { force: true }); S.savedText = md; requestSync(); } catch (e) { toast(`Not saved: ${e.message}`, 'error'); }
      }
    }
    if (fromDrive) toast(now ? 'This document was locked on another device.' : 'This document was unlocked on another device.');
  }

  // a document changed on Drive while open: show Drive's version when nothing here is waiting to be saved
  const offChange = fs.onChange((path, why) => {
    if (path === `${pid}/.kalamo/locks.json`) { refreshLock(why === 'pull'); if (binder.isOpen()) binder.refresh(); return; }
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
      if (S.rel === o) { S.rel = n; title.textContent = docTitle(n.split('/').pop()); fs.kvSet(lastKey, n); } else if (S.rel && S.rel.startsWith(o + '/')) { S.rel = n + S.rel.slice(o.length); fs.kvSet(lastKey, S.rel); }
      refreshLock(false);
    },
    deleted: (rel) => { if (S.rel && (S.rel === rel || S.rel.startsWith(rel + '/'))) { S.rel = null; openDoc(L.docsInOrder(pid)[0] || null); } },
    onOpen: () => { hideSelbar(); hidePicbar(); hideSlash(); flush(); },
    pictures: () => showPictures(),
    job: (cmd, preset) => startJob(cmd, ctx(), { preset }),
    share: (item) => openShare({ pid, item, beforeSend: flush }),
  });
  document.body.append(binder.shade, binder.el);

  // Back on this screen opens the binder; Back with the binder open goes to the projects (owner: swipe from the left
  // opens the binder; on Android that swipe is the system's Back gesture).
  const onBack = () => {
    if (binder.isOpen()) { binder.close(); flush(); return false; }
    binder.open();
    return true;
  };
  setScreenBack(onBack, () => (binder.isOpen() ? 0 : 1));   // Back steps of this screen: open the binder, then up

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

  // ---------- selection bar ----------
  const selbar = h('div', { class: 'selbar hidden', role: 'toolbar', 'aria-label': 'Selection' });
  const bB = h('button', { type: 'button', 'aria-label': 'Bold', onmousedown: (e) => e.preventDefault(), onclick: () => { ed.exec('bold'); updateSelbar(); } }, h('b', {}, 'B'));
  const bI = h('button', { type: 'button', 'aria-label': 'Italic', onmousedown: (e) => e.preventDefault(), onclick: () => { ed.exec('italic'); updateSelbar(); } }, h('i', {}, 'I'));
  const bU = h('button', { type: 'button', class: 'sel-u', 'aria-label': 'Underline', onmousedown: (e) => e.preventDefault(), onclick: () => { ed.exec('underline'); updateSelbar(); } }, h('u', {}, 'U'));
  const bH = h('button', { type: 'button', 'aria-label': 'Heading', onmousedown: (e) => e.preventDefault(), onclick: () => {
    const a = ed.active();
    ed.exec(a.h1 ? 'h2' : a.h2 ? 'h3' : a.h3 ? 'paragraph' : 'h1');
    updateSelbar();
  } }, 'H');
  const bAI = h('button', { type: 'button', class: 'ai', 'aria-label': 'AI prompts for the selection', onmousedown: (e) => e.preventDefault(), onclick: () => aiOnSelection() }, icon('spark'), 'AI');
  // Chat with the selection kept, so {{selected_text}} has text to use (phone test round 17 Nov 2026: typing /chat
  // clears the selection)
  const bChat = h('button', { type: 'button', class: 'chat-sel', 'aria-label': 'Chat about the selection', onmousedown: (e) => e.preventDefault(), onclick: () => chatOnSelection() }, icon('chat'), 'Chat');
  // more for the selection (the bar has no room for more buttons): Send to…, Copy
  const bMore = h('button', { type: 'button', class: 'sel-more', 'aria-label': 'More for the selection', onmousedown: (e) => e.preventDefault(), onclick: () => moreOnSelection() }, icon('more'));
  selbar.append(bB, bI, bU, bH, bAI, bChat, bMore);
  const paintNet = () => { bAI.classList.toggle('hidden', !navigator.onLine); bChat.classList.toggle('hidden', !navigator.onLine); };   // AI needs the internet
  paintNet();
  addEventListener('online', paintNet);
  addEventListener('offline', paintNet);
  document.body.append(selbar);
  function hideSelbar() { selbar.classList.add('hidden'); }

  // ---------- a picture selected in the document (tap on it): Change part, New picture from this, All pictures ----------
  const pbDraw = h('button', { type: 'button', class: 'pb-draw', onmousedown: (e) => e.preventDefault(), onclick: () => { const p = pictureAt(); if (p) drawHere(p.path); } }, 'Callouts');
  const picbar = h('div', { class: 'picbar hidden', role: 'toolbar', 'aria-label': 'Picture' },
    pbDraw,
    h('button', { type: 'button', class: 'pb-change', onmousedown: (e) => e.preventDefault(), onclick: () => { const p = selectedPicture(); hidePicbar(); if (p) openChat(ctx(), { picture: true, edit: p }); } }, 'Change part'),
    h('button', { type: 'button', class: 'pb-start', onmousedown: (e) => e.preventDefault(), onclick: () => { const p = selectedPicture(); hidePicbar(); if (p) openChat(ctx(), { picture: true, startFrom: [p] }); } }, 'New from this'),
    h('button', { type: 'button', class: 'pb-all', 'aria-label': 'All pictures', onmousedown: (e) => e.preventDefault(), onclick: () => showPictures() }, icon('image')));
  document.body.append(picbar);
  linkbar = createLinkBar(ed, { allowed: () => !!S.rel && !S.locked && !binder.isOpen() && !document.body.classList.contains('chat-on'), changed: () => saveSoon() });
  function hidePicbar() { picbar.classList.add('hidden'); }
  /** The picture selected in the document: { path ("images/x.png"), svg, drawing (an Excalidraw drawing) }, or null. */
  function pictureAt() {
    const sel = ed.view.state.selection;
    if (!S.rel || !sel.node || sel.node.type.name !== 'image') return null;
    const e = L.pictureEntry(pid, S.rel, sel.node.attrs.src);
    if (!e || !e.blob) return null;
    const path = e.path.slice(pid.length + 1);
    return { path, svg: /svg/.test(e.mime || e.blob.type || '') || /\.svg$/i.test(path), drawing: isDrawing(path) };
  }
  /** The selected picture for the AI (a photo or picture, not a drawing), as a path in the project, or null. */
  function selectedPicture() {
    const p = pictureAt();
    return p && !p.svg ? p.path : null;
  }
  let lastPicAt = -1;   // where the picture bar last came up (the keyboard goes away once per picture)
  function updatePicbar() {
    const pa = !binder.isOpen() && !document.body.classList.contains('chat-on') && !S.locked ? pictureAt() : null;
    // an SVG that is not an Excalidraw drawing has nothing to offer here
    const p = pa && (!pa.svg || pa.drawing) ? pa.path : null;
    if (!p) { hidePicbar(); lastPicAt = -1; return; }
    // the owner's test (25 Nov 2026): tapping a drawing also brought up the keyboard, over Edit drawing: a picture
    // just tapped puts the keyboard away (tap the text to type again)
    const at = ed.view.state.selection.from;
    if (at !== lastPicAt) { lastPicAt = at; INS.keyboardDown(); }
    const ai = navigator.onLine && !pa.svg;
    pbDraw.textContent = pa.drawing ? 'Edit drawing' : 'Callouts';
    picbar.querySelector('.pb-change').classList.toggle('hidden', !ai);
    picbar.querySelector('.pb-start').classList.toggle('hidden', !ai);
    let r;
    try { r = ed.view.nodeDOM(ed.view.state.selection.from)?.getBoundingClientRect(); } catch (e) { r = null; }
    picbar.classList.remove('hidden');
    const vv = window.visualViewport;
    const vh = vv ? vv.height + vv.offsetTop : innerHeight;
    const w = picbar.offsetWidth || 260;
    let top = r ? r.bottom + 10 : vh / 2;
    if (top + 52 > vh) top = Math.max(8, (r ? r.top : vh) - 60);
    picbar.style.top = `${Math.max(8, Math.min(top, vh - 56))}px`;
    picbar.style.left = `${Math.max(w / 2 + 8, Math.min(innerWidth - w / 2 - 8, r ? (r.left + r.right) / 2 : innerWidth / 2))}px`;
  }
  function updateSelbar() {
    updateTablebar();
    if (!S.rel || S.locked || !ed.hasSelection() || binder.isOpen() || document.body.classList.contains('chat-on')) { hideSelbar(); return; }
    const a = ed.active();
    bB.classList.toggle('on', a.bold); bI.classList.toggle('on', a.italic); bU.classList.toggle('on', a.underline);
    bH.classList.toggle('on', a.h1 || a.h2 || a.h3);
    bH.textContent = a.h1 ? 'H1' : a.h2 ? 'H2' : a.h3 ? 'H3' : 'H';
    const v = ed.view;
    const { from, to } = v.state.selection;
    let end, start;
    try { end = v.coordsAtPos(to); start = v.coordsAtPos(from); } catch (e) { hideSelbar(); return; }
    selbar.classList.remove('hidden');
    // Docked at the bottom of the visible screen (just above the keyboard), centred: the phone's own copy/paste bar
    // floats next to the selection and used to cover ours (owner, test round 18 Nov 2026). When the selection reaches
    // down there, the bar goes to the top of the screen instead.
    const vv = window.visualViewport;
    const vtop = vv ? vv.offsetTop : 0;
    const vh = vv ? vv.height + vv.offsetTop : innerHeight;
    const hBar = selbar.offsetHeight || 48;
    let top = vh - hBar - 10;
    if (Math.max(start.bottom, end.bottom) + 70 > top) top = vtop + 10;
    selbar.style.top = `${top}px`;
    selbar.style.left = `${innerWidth / 2}px`;
  }
  addEventListener('scroll', () => { if (!selbar.classList.contains('hidden')) updateSelbar(); }, { passive: true });
  window.visualViewport?.addEventListener('resize', () => { updateSelbar(); placeSlash(); });

  const ctx = () => ({ pid, rel: S.rel, editor: ed, currentText: () => ed.getMarkdown(), changed: () => saveSoon(), locked: () => S.locked,
    refresh: () => { if (binder.isOpen()) binder.refresh(); } });

  // ---------- chat, pictures and photos ----------
  function runAction(key) {
    if (key === 'chat') return openChat(ctx());
    if (key === 'find') return findbar.open();
    if (key === 'read') return readAloud(ed.getMarkdown(), { title: docTitle(S.rel.split('/').pop()) });
    if (key === 'font') { if (!blocked()) pickFont(ed, { hasSelection: false, onDone: () => saveSoon() }); return; }
    if (JOBS[key]) return startJob(key, ctx());   // nothing goes into the document until the writer chooses
    if (blocked()) return;   // pictures and photos go into the document
    if (key === 'image') return openChat(ctx(), { picture: true });
    if (key === 'camera') return cameraPhotos();
    if (key === 'photo') return galleryPhotos();
    if (key === 'pictures') return showPictures();
  }
  /** All the project's pictures (gallery.js): insert at the cursor, or Change part / New picture from this in the chat. */
  function showPictures() {
    hideSelbar(); hidePicbar();
    flush();   // a rename in the gallery may change the links in this document: what was typed is saved first
    openGallery({ pid,
      canInsert: () => !!S.rel,
      // a picture renamed: its links in the open document changed on the phone's copy, so show that text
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
  /** Pictures into the document at the cursor, one after the other (saved in the project's images folder). */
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
    hideSelbar();
    openChat(ctx(), { selection });
  }
  async function aiOnSelection() {
    if (blocked()) { hideSelbar(); return; }
    try { await ai.loadLibrary(); } catch (e) { toast(e.message, 'error'); return; }
    const sel = ai.lib.prompts.filter((p) => ai.usesVar(p, 'selected_text'));
    const selection = ed.getSelectedMarkdown();
    hideSelbar();
    const jobs = ['summarise', 'past', 'present', 'future'].map((k) => ({ label: JOBS[k].name, hint: k === 'summarise' ? 'a summary of the selection' : `rewrite the selection in the ${JOBS[k].tense} tense`,
      run: () => startJob(k, ctx(), { selection }) }));
    pickPrompt('Prompts for the selection', sel.length ? sel : ai.lib.prompts, (p) => runPrompt(ctx(), p).then(() => saveSoon()), jobs);
  }
  function moreOnSelection() {
    const text = ed.getSelectedMarkdown();
    hideSelbar();
    if (!text.trim()) return;
    actionSheet('Selected text', [
      { label: 'Font and size…', icon: 'edit', run: () => { if (!blocked()) pickFont(ed, { hasSelection: true, onDone: () => saveSoon() }); } },
      { label: 'Read aloud', icon: 'chat', run: () => readAloud(text, { title: 'Selected text' }) },
      { label: 'Send to…', icon: 'send', run: () => openShare({ pid, selection: { text, title: docTitle(S.rel.split('/').pop()) } }) },
      { label: 'Copy', icon: 'doc', run: async () => { try { await navigator.clipboard.writeText(text); toast('Copied.'); } catch (e) { toast('Could not copy.', 'error'); } } },
      ...(S.locked ? [] : [{ label: ed.active().link ? 'Edit link…' : 'Add a link…', icon: 'send', run: async () => { if (await editLink(ed)) saveSoon(); } }]),   // otter-31
    ]);
  }

  // ---------- inserting (lion): tables, maths, science, graphs, diagrams ----------
  const mathTools = () => ({
    dictate: () => dictateHere('maths'), graph: () => INS.pickGraph(ed), science: () => INS.pickScience(ed, sciOpts('chemistry')),
    geometry: () => insertMd(INS.GEOMETRY_TABLE), tariff: () => insertMd(INS.TARIFF_TABLE), guide: () => INS.openGuide('math'),
  });
  const sciOpts = (tab) => ({ tab, dictate: () => dictateHere(tab === 'physics' ? 'physics' : 'chemistry'), guide: () => INS.openGuide('sci') });
  function insertMd(md) { ed.insertMarkdown(md); saveSoon(); }
  /** Excalidraw: a new sketch (picture = null), callouts on a photo, or a drawing changed (the same file). */
  function drawHere(picture) {
    if (!S.rel || blocked()) return;
    hidePicbar(); hideSelbar();
    openDraw({ pid, rel: S.rel, picture, onSaved: ({ src, path, alt, replaced }) => {
      if (replaced) {
        // the owner's test (25 Nov 2026): the page kept the old drawing until the document was opened again. The
        // editor keeps the same <img> when the text is the same, so point those pictures at the changed file here.
        const full = `${pid}/${path}`;
        const old = pictureUrls.get(full);
        pictureUrls.delete(full);
        const e = L.pictureEntry(pid, S.rel, src);
        const now = e && e.blob ? URL.createObjectURL(e.blob) : '';
        if (now) pictureUrls.set(e.path, now);
        let n = 0;
        if (old && now) for (const img of pm.querySelectorAll('img')) if (img.getAttribute('src') === old) { img.src = now; n++; }
        if (!n) { ed.setMarkdown(ed.getMarkdown()); applyDocFont(ed, pid, S.rel); }   // not found: draw the whole page again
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

  // ---------- a table at the cursor: add / remove rows and columns ----------
  const tbtn = (label, aria, cmd) => h('button', { type: 'button', class: `tb-${cmd}`, 'aria-label': aria, onmousedown: (e) => e.preventDefault(),
    onclick: () => { if (blocked()) return; ed.exec(cmd); saveSoon(); updateTablebar(); } }, label);
  const tablebar = h('div', { class: 'tablebar hidden', role: 'toolbar', 'aria-label': 'Table' },
    tbtn('+ Row', 'Add a row below', 'rowAfter'), tbtn('+ Col', 'Add a column to the right', 'colAfter'),
    tbtn('− Row', 'Delete this row', 'delRow'), tbtn('− Col', 'Delete this column', 'delCol'), tbtn('Delete table', 'Delete the table', 'delTable'));
  document.body.append(tablebar);
  function updateTablebar() {
    const show = !!S.rel && !S.locked && !binder.isOpen() && !document.body.classList.contains('chat-on') && !ed.hasSelection() && ed.active().inTable;
    tablebar.classList.toggle('hidden', !show);
    if (!show) return;
    const vv = window.visualViewport;
    const vh = vv ? vv.height + vv.offsetTop : innerHeight;
    tablebar.style.top = `${vh - (tablebar.offsetHeight || 48) - 10}px`;
  }

  // ---------- the "/" list ----------
  const slash = h('div', { class: 'slash hidden', role: 'listbox', 'aria-label': 'Commands and prompts' });
  document.body.append(slash);
  let slashState = null;   // {from, to, query, items, index}
  function hideSlash() { slash.classList.add('hidden'); slashState = null; }
  function placeSlash() {
    if (slash.classList.contains('hidden')) return;
    const vv = window.visualViewport;
    const bottomGap = vv ? Math.max(0, innerHeight - (vv.height + vv.offsetTop)) : 0;
    slash.style.bottom = `${bottomGap + 8}px`;
    slash.style.maxHeight = `${Math.min(innerHeight * 0.46, (vv ? vv.height : innerHeight) * 0.5)}px`;
  }
  function checkSlash() {
    if (!S.rel || S.locked || document.body.classList.contains('chat-on')) return hideSlash();
    const st = ed.view.state;
    const { $from, empty } = st.selection;
    if (!empty || !$from.parent.isTextblock) return hideSlash();
    const before = $from.parent.textBetween(0, $from.parentOffset, null, '￼');
    const m = before.match(/^\/([^\s/]{0,40})$/);
    if (!m) return hideSlash();
    const q = m[1].toLowerCase();
    // no internet (owner): what needs it (prompts, Chat, Image) is left out and the list says so
    const online = navigator.onLine;
    const prompts = online ? ai.lib.prompts.map((p) => ({ type: 'prompt', p, name: p.name, hint: ai.runSettings(p).model })) : [];
    const fmts = FORMATS.map((f) => ({ type: 'format', f, name: f.name, k: f.k, words: f.words }));
    const acts = ACTIONS.filter((a) => online || !a.online).map((a) => ({ type: 'action', a, name: a.name, icon: a.icon, words: `${a.key} ${a.words}` }));
    const ins = INSERTS.filter((x) => !x.tool || toolOn(x.tool)).map((x) => ({ type: 'insert', x, name: x.name, k: x.k, words: `${x.key} ${x.words}` }));
    const match = (it) => !q || it.name.toLowerCase().includes(q) || (it.words || '').includes(q);
    const items = [...acts.filter(match), ...prompts.filter(match), ...ins.filter(match), ...fmts.filter(match)];
    slashState = { from: $from.start(), to: $from.pos, query: q, items, index: 0, offline: !online };
    renderSlash();
  }
  function renderSlash() {
    const st = slashState;
    slash.replaceChildren();
    const as = st.items.filter((i) => i.type === 'action');
    const ps = st.items.filter((i) => i.type === 'prompt');
    const fs2 = st.items.filter((i) => i.type === 'format');
    const is = st.items.filter((i) => i.type === 'insert');
    let n = 0;
    const btn = (it) => {
      const i = n++;
      return h('button', { type: 'button', role: 'option', class: i === st.index ? 'active' : '', 'aria-selected': String(i === st.index),
        onmousedown: (e) => e.preventDefault(), onclick: () => pickSlash(it) },
      h('span', { class: 'k' }, it.type === 'prompt' ? icon('spark') : it.type === 'action' ? icon(it.icon) : it.k),
      h('span', {}, it.name, it.hint ? h('small', {}, it.hint) : null));
    };
    if (st.offline) slash.append(h('div', { class: 'no-signal' }, icon('cloud-off'), h('span', {}, 'No signal: AI prompts, Chat and Image come back when you are online.')));
    if (as.length) slash.append(h('h3', {}, 'Kalamo'), ...as.map(btn));
    if (ps.length) slash.append(h('h3', {}, 'Prompts'), ...ps.map(btn));
    if (is.length) slash.append(h('h3', {}, 'Insert'), ...is.map(btn));
    if (fs2.length) slash.append(h('h3', {}, 'Format'), ...fs2.map(btn));
    if (!st.items.length) slash.append(h('div', { class: 'none' }, `Nothing called “${st.query}”. Keep typing to write it as text.`));
    slash.classList.remove('hidden');
    placeSlash();
  }
  function slashKeys(e) {
    if (!slashState) return false;
    const st = slashState;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!st.items.length) return false;
      st.index = (st.index + (e.key === 'ArrowDown' ? 1 : -1) + st.items.length) % st.items.length;
      renderSlash(); return true;
    }
    if (e.key === 'Enter' && st.items.length) { e.preventDefault(); pickSlash(st.items[st.index]); return true; }
    if (e.key === 'Escape') { hideSlash(); return true; }
    return false;
  }
  function pickSlash(it) {
    const st = slashState;
    if (!st) return;
    hideSlash();
    if (blocked()) return;
    const v = ed.view;
    v.dispatch(v.state.tr.delete(st.from, st.to));
    if (it.type === 'format') ed.exec(it.f.key);
    else if (it.type === 'insert') runInsert(it.x.key, st.query);
    else if (it.type === 'action') runAction(it.a.key);
    else runPrompt(ctx(), it.p).then(() => saveSoon());
  }

  // ---------- version history (lion) ----------
  function showHistory() {
    if (!S.rel) return;
    openHistory({ pid, rel: S.rel, title: docTitle(S.rel.split('/').pop()), flush, locked: () => S.locked,
      restored: (text) => { S.savedText = text; ed.setMarkdown(text); applyDocFont(ed, pid, S.rel); updateWords(); requestSync(); } });
  }

  // ---------- ⋯ menu ----------
  function more() {
    actionSheet(S.rel ? docTitle(S.rel.split('/').pop()) : 'Project', [
      { label: 'Binder', icon: 'list', run: () => binder.open() },
      ...(S.rel ? [{ label: 'Rename document', icon: 'edit', run: async () => {
        const n = await ask('Rename', { value: docTitle(S.rel.split('/').pop()), ok: 'Rename' });
        if (n == null) return;
        try { const nr = await L.renameNode(pid, S.rel, n); S.rel = nr; title.textContent = docTitle(nr.split('/').pop()); fs.kvSet(lastKey, nr); refreshLock(false); } catch (e) { toast(e.message, 'error'); }
      } }] : []),
      { label: 'New document', icon: 'plus', run: () => newDoc() },
      ...(S.rel ? [{ label: 'Chat', icon: 'chat', run: () => openChat(ctx()) }] : []),
      ...(S.rel ? [{ label: 'Find in this document', icon: 'list', run: () => findbar.open() }] : []),
      ...(S.rel ? [{ label: 'Read aloud', icon: 'chat', run: () => readAloud(ed.getMarkdown(), { title: docTitle(S.rel.split('/').pop()) }) }] : []),
      ...(S.rel && !S.locked ? [{ label: 'Font and size', icon: 'edit', run: () => pickFont(ed, { hasSelection: ed.hasSelection(), onDone: () => saveSoon() }) }] : []),
      ...(S.rel ? [{ label: 'Pages', icon: 'doc', run: () => pagesSheet(pages) }] : []),   // heron-2
      ...(S.rel ? [{ label: 'Version history', icon: 'sync', run: () => showHistory() }] : []),
      ...(S.rel ? [{ label: 'Print or save as PDF', icon: 'doc', run: async () => { await flush(); printDocument(ed, docTitle(S.rel.split('/').pop())); } }] : []),
      ...(S.rel ? [{ label: 'Send to…', icon: 'send', run: () => openShare({ pid, item: { path: S.rel, type: 'file' }, beforeSend: flush }) }] : []),
      { label: 'Import into this project…', icon: 'down', run: () => startImport(pid, '') },
      { label: 'All pictures', icon: 'image', run: () => showPictures() },
      { label: 'Picture style', icon: 'image', run: () => pictureStyleSheet(pid) },
      { label: 'All projects', icon: 'book', run: async () => { await flush(); go('#/'); } },
      { label: 'Settings', icon: 'gear', run: async () => { await flush(); go('#/settings'); } },
    ]);
  }

  // ---------- start ----------
  const pages = initPages(ed, words);   // heron-2: page view (⋯ → Pages)
  ai.loadLibrary().catch(() => {});
  const last = fs.kvGet(lastKey);
  const first = last && L.readDoc(pid, last) != null ? last : L.docsInOrder(pid)[0] || null;
  openDoc(first);

  const offImported = onImported((ipid) => { if (ipid === pid && binder.isOpen()) binder.refresh(); });

  const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
  document.addEventListener('visibilitychange', onHide);

  current = {
    flush,
    destroy() {
      saveSoon.flush();
      offChange();
      offImported();
      closeChat();
      setScreenBack(null);
      removeEventListener('touchstart', tStart); removeEventListener('touchmove', tMove); removeEventListener('touchend', tEnd);
      document.removeEventListener('visibilitychange', onHide);
      binder.el.remove(); binder.shade.remove(); selbar.remove(); picbar.remove(); linkbar.el.remove(); slash.remove(); tablebar.remove();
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
