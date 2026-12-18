// Floating bars & "/" command list for the mobile writing screen (selection bar, picture bar, table bar, slash popup).
import { h, icon } from './util.js';
import * as L from './library.js';
import * as ai from './ai.js';
import { runPrompt } from './runner.js';
import { openChat } from './chat.js';
import { toolOn } from './settings.js';
import * as INS from './insert.js';
import { isDrawing } from './draw.js';
import { createMobileMathBar } from './math_bar.js';

// Kalamo's own commands in the "/" list (DECISIONS 55.6, 55.7, 55.10)
export const ACTIONS = [
  { key: 'chat', name: 'Chat', k: '', icon: 'chat', words: 'chat talk ask', online: true },
  { key: 'image', name: 'Image: make a picture', icon: 'image', words: 'image picture draw', online: true },
  { key: 'camera', name: 'Camera: insert photos', icon: 'camera', words: 'camera photo take' },
  { key: 'photo', name: 'Photo from the gallery', icon: 'image', words: 'photo gallery picture' },
  { key: 'pictures', name: "Pictures: all in this project", icon: 'image', words: 'pictures gallery images all change part' },
  { key: 'summarise', name: 'Summarise', icon: 'spark', words: 'summarise summarize summary', online: true },
  { key: 'past', name: 'Past tense', icon: 'spark', words: 'past tense rewrite', online: true },
  { key: 'present', name: 'Present tense', icon: 'spark', words: 'present tense rewrite', online: true },
  { key: 'future', name: 'Future tense', icon: 'spark', words: 'future tense rewrite', online: true },
  { key: 'find', name: 'Find in this document', icon: 'list', words: 'find search replace' },
  { key: 'read', name: 'Read aloud', icon: 'chat', words: 'read aloud speak voice listen' },
  { key: 'font', name: 'Font and size', icon: 'edit', words: 'font size typeface letters' },
  { key: 'align', name: 'Alignment', icon: 'align-left', words: 'align alignment left center centre right justify' },
];

// things to insert (lion: the desktop's maths, science, graph and diagram tools); all free and offline
export const INSERTS = [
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

export const FORMATS = [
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

export function createWriteBars({
  pid, S, ed, binder, blocked, ctx, alignSheet, showPictures, drawHere,
  runAction, runInsert, aiOnSelection, chatOnSelection, moreOnSelection, saveSoon,
}) {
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
  const bChat = h('button', { type: 'button', class: 'chat-sel', 'aria-label': 'Chat about the selection', onmousedown: (e) => e.preventDefault(), onclick: () => chatOnSelection() }, icon('chat'), 'Chat');
  const bMore = h('button', { type: 'button', class: 'sel-more', 'aria-label': 'More for the selection', onmousedown: (e) => e.preventDefault(), onclick: () => moreOnSelection() }, icon('more'));
  selbar.append(bB, bI, bU, bH, bAI, bChat, bMore);
  const paintNet = () => { bAI.classList.toggle('hidden', !navigator.onLine); bChat.classList.toggle('hidden', !navigator.onLine); };
  paintNet();
  addEventListener('online', paintNet);
  addEventListener('offline', paintNet);
  document.body.append(selbar);
  function hideSelbar() { selbar.classList.add('hidden'); }

  // ---------- picture bar ----------
  const pbDraw = h('button', { type: 'button', class: 'pb-draw', onmousedown: (e) => e.preventDefault(), onclick: () => { const p = pictureAt(); if (p) drawHere(p.path); } }, 'Callouts');
  const picbar = h('div', { class: 'picbar hidden', role: 'toolbar', 'aria-label': 'Picture' },
    pbDraw,
    h('button', { type: 'button', class: 'pb-align', 'aria-label': 'Align picture', onmousedown: (e) => e.preventDefault(), onclick: () => alignSheet({ picture: true }) }, icon('align-center')),
    h('button', { type: 'button', class: 'pb-change', onmousedown: (e) => e.preventDefault(), onclick: () => { const p = selectedPicture(); hidePicbar(); if (p) openChat(ctx(), { picture: true, edit: p }); } }, 'Change part'),
    h('button', { type: 'button', class: 'pb-start', onmousedown: (e) => e.preventDefault(), onclick: () => { const p = selectedPicture(); hidePicbar(); if (p) openChat(ctx(), { picture: true, startFrom: [p] }); } }, 'New from this'),
    h('button', { type: 'button', class: 'pb-all', 'aria-label': 'All pictures', onmousedown: (e) => e.preventDefault(), onclick: () => showPictures() }, icon('image')));
  document.body.append(picbar);
  function hidePicbar() { picbar.classList.add('hidden'); }

  function pictureAt() {
    const sel = ed.view.state.selection;
    if (!S.rel || !sel.node || sel.node.type.name !== 'image') return null;
    const e = L.pictureEntry(pid, S.rel, sel.node.attrs.src);
    if (!e || !e.blob) return null;
    const path = e.path.slice(pid.length + 1);
    return { path, svg: /svg/.test(e.mime || e.blob.type || '') || /\.svg$/i.test(path), drawing: isDrawing(path) };
  }
  function selectedPicture() {
    const p = pictureAt();
    return p && !p.svg ? p.path : null;
  }

  let lastPicAt = -1;
  function updatePicbar() {
    const pa = !binder.isOpen() && !document.body.classList.contains('chat-on') && !S.locked ? pictureAt() : null;
    const p = pa && (!pa.svg || pa.drawing) ? pa.path : null;
    if (!p) { hidePicbar(); lastPicAt = -1; return; }
    const at = ed.view.state.selection.from;
    if (at !== lastPicAt) { lastPicAt = at; INS.keyboardDown(); }
    const aiOn = navigator.onLine && !pa.svg;
    pbDraw.textContent = pa.drawing ? 'Edit drawing' : 'Callouts';
    picbar.querySelector('.pb-change').classList.toggle('hidden', !aiOn);
    picbar.querySelector('.pb-start').classList.toggle('hidden', !aiOn);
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

  // ---------- table bar ----------
  const tbtn = (label, aria, cmd) => h('button', {
    type: 'button', class: `tb-${cmd}`, 'aria-label': aria, onmousedown: (e) => e.preventDefault(),
    onclick: () => { if (blocked()) return; ed.exec(cmd); saveSoon(); updateTablebar(); },
  }, label);
  const tbBorders = tbtn('Borders', 'Show or hide table borders', 'tableBorders');
  const tablebar = h('div', { class: 'tablebar hidden', role: 'toolbar', 'aria-label': 'Table' },
    h('button', { type: 'button', class: 'tb-align', 'aria-label': 'Table alignment', onmousedown: (e) => e.preventDefault(), onclick: () => alignSheet() }, icon('align-center')),
    tbBorders,
    tbtn('+ Row', 'Add a row below', 'rowAfter'), tbtn('+ Col', 'Add a column to the right', 'colAfter'),
    tbtn('− Row', 'Delete this row', 'delRow'), tbtn('− Col', 'Delete this column', 'delCol'), tbtn('Delete table', 'Delete the table', 'delTable'));
  document.body.append(tablebar);
  const mathbar = createMobileMathBar({ ed, blocked, saveSoon, runInsert });
  const onInlineMath = () => updateTablebar();
  ed.view.dom.addEventListener('kalamo-math-inline-change', onInlineMath);

  function updateTablebar() {
    const a = ed.active();
    const canShow = !!S.rel && !S.locked && !binder.isOpen() && !document.body.classList.contains('chat-on');
    const showMath = canShow && !!a.math;
    mathbar.update({ visible: showMath });
    const show = canShow && !showMath && !ed.hasSelection() && a.inTable;
    tablebar.classList.toggle('hidden', !show);
    if (!show) return;
    const on = !!(a.table && a.table.borders);
    tbBorders.classList.toggle('on', on);
    tbBorders.setAttribute('aria-pressed', String(on));
    const vv = window.visualViewport;
    const vh = vv ? vv.height + vv.offsetTop : innerHeight;
    tablebar.style.top = `${vh - (tablebar.offsetHeight || 48) - 10}px`;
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
    const vv = window.visualViewport;
    const vtop = vv ? vv.offsetTop : 0;
    const vh = vv ? vv.height + vv.offsetTop : innerHeight;
    const hBar = selbar.offsetHeight || 48;
    let top = vh - hBar - 10;
    if (Math.max(start.bottom, end.bottom) + 70 > top) top = vtop + 10;
    selbar.style.top = `${top}px`;
    selbar.style.left = `${innerWidth / 2}px`;
  }

  // ---------- the "/" list ----------
  const slash = h('div', { class: 'slash hidden', role: 'listbox', 'aria-label': 'Commands and prompts' });
  document.body.append(slash);
  let slashState = null;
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
      return h('button', {
        type: 'button', role: 'option', class: i === st.index ? 'active' : '', 'aria-selected': String(i === st.index),
        onmousedown: (e) => e.preventDefault(), onclick: () => pickSlash(it),
      },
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

  const onScroll = () => { if (!selbar.classList.contains('hidden')) updateSelbar(); };
  const onVvResize = () => { updateSelbar(); placeSlash(); };
  addEventListener('scroll', onScroll, { passive: true });
  window.visualViewport?.addEventListener('resize', onVvResize);

  return {
    selbar, picbar, tablebar, slash,
    pictureAt, selectedPicture,
    updateSelbar, updatePicbar, updateTablebar,
    hideSelbar, hidePicbar, hideSlash,
    checkSlash, placeSlash, slashKeys,
    destroy() {
      removeEventListener('online', paintNet);
      removeEventListener('offline', paintNet);
      removeEventListener('scroll', onScroll);
      window.visualViewport?.removeEventListener('resize', onVvResize);
      ed.view.dom.removeEventListener('kalamo-math-inline-change', onInlineMath);
      selbar.remove(); picbar.remove(); slash.remove(); tablebar.remove(); mathbar.destroy();
    },
  };
}
