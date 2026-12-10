// "@" references in the phone's chat, as on the desktop (DECISIONS 15; kalamo/static/js/mentions.js):
//   @/Folder/Document   in the project that is open
//   @Project/Folder/... in another project
//   @Project            a whole project
// Typing "@" shows a list to pick from; references can also be typed by hand (the longest known name wins). When a
// message is sent, the model gets the message as typed followed by the current text of every referenced document, each
// in a <document name="Project/Folder/Document"> element, in binder order. The chat file keeps the references (the same
// {project, path, type, label} as the desktop), never the text. Only projects whose documents are on this phone can be
// referenced (chosen by me): a project that is only on Google Drive has no text here.
import { h } from './util.js';
import * as fs from './vfs.js';
import * as L from './library.js';
import {
  stripDocExt, sortProjects, projectCandidate, treeCandidates,
  findRefs, unknownRefs, collectTreeFiles, filterCandidates,
  applyMentionPick, isMentionTrigger, isMentionQueryValid,
} from './mentions_core.js';

export { findRefs, unknownRefs };

/** All things that can be referenced: the open project first, then the other projects on this phone. */
export function loadCandidates(currentPid) {
  const out = [];
  const projects = sortProjects(L.listProjects().filter((p) => p.local), currentPid);
  for (const p of projects) {
    out.push(projectCandidate(p, currentPid));
    out.push(...treeCandidates(p, L.tree(p.id).children, currentPid));
  }
  return out;
}

/**
 * The current text of every referenced document: [{name, text}] in binder order, no document twice.
 * live(project, path) may give the text of the document open in the editor (newer than the saved copy).
 */
export function expandRefs(refs, live = () => null) {
  const docs = [];
  const seen = new Set();
  const add = (project, path) => {
    const key = project + '\u0000' + path;
    if (seen.has(key)) return;
    seen.add(key);
    const name = `${project}/${stripDocExt(path)}`;
    const text = live(project, path) ?? L.readDoc(project, path);
    docs.push({ name, text: text != null ? text : '(not on this phone: open the project on the phone once to bring it here)' });
  };
  for (const r of refs || []) {
    if (r.type === 'file') { add(r.project, r.path); continue; }
    if (!fs.isFolder(r.project) || !fs.exists(r.project)) { docs.push({ name: r.project + (r.path ? '/' + stripDocExt(r.path) : ''), text: '(not on this phone)' }); continue; }
    for (const p of collectTreeFiles(L.tree(r.project), r)) add(r.project, p);
  }
  return docs;
}

/** Typing "@" in a text box shows the documents, folders and projects just above it; tapping one puts it in. */
export function mentionList(field, getPid) {
  const box = h('div', { class: 'var-hints mention-hints hidden', role: 'listbox', 'aria-label': 'Documents, folders and projects to reference' });
  document.body.append(box);
  let start = -1, cands = [];
  const hide = () => { box.classList.add('hidden'); start = -1; };
  const query = () => (start < 0 ? '' : field.value.slice(start, field.selectionStart));
  function draw() {
    const items = filterCandidates(cands, query());
    box.replaceChildren(...(items.length ? items.map((c) => h('button', { type: 'button', role: 'option',
      onpointerdown: (e) => e.preventDefault(),   // keeps the keyboard and the cursor in the text box
      onclick: () => pick(c) }, h('b', {}, c.label),
    h('small', {}, `${c.type === 'project' ? 'whole project' : c.type === 'folder' ? 'folder' : 'document'}${c.words != null ? ' · ' + c.words.toLocaleString('en') + ' words' : ''}`)))
      : [h('small', { class: 'none' }, 'Nothing matches.')]));
    const r = field.getBoundingClientRect();
    box.style.left = `${Math.max(8, r.left)}px`;
    box.style.width = `${Math.min(r.width, innerWidth - 16)}px`;
    box.style.bottom = `${Math.max(8, innerHeight - r.top + 6)}px`;
    box.classList.remove('hidden');
  }
  function pick(c) {
    const { value, pos } = applyMentionPick(field.value, start, field.selectionStart, c);
    field.value = value;
    field.setSelectionRange(pos, pos);
    field.focus();
    field.dispatchEvent(new Event('input', { bubbles: true }));
    if (c.type === 'folder') { draw(); return; }   // a folder: the list stays open to go deeper
    hide();
  }
  field.addEventListener('input', () => {
    const pos = field.selectionStart;
    const v = field.value;
    if (start >= 0) {
      const q = v.slice(start, pos);
      if (pos <= start || !isMentionQueryValid(q)) hide(); else draw();
      return;
    }
    if (isMentionTrigger(v, pos)) {
      start = pos - 1;
      cands = loadCandidates(getPid());
      draw();
    }
  });
  field.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== field) hide(); }, 150));
  const gone = new MutationObserver(() => { if (!field.isConnected) { box.remove(); gone.disconnect(); } });
  gone.observe(document.body, { childList: true, subtree: true });
  return { hide, open: () => start >= 0 };
}
