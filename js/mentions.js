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

const strip = (p) => p.replace(/\.(md|txt)$/i, '');

/** All things that can be referenced: the open project first, then the other projects on this phone. */
export function loadCandidates(currentPid) {
  const out = [];
  const projects = L.listProjects().filter((p) => p.local)
    .sort((a, b) => (a.id === currentPid ? -1 : b.id === currentPid ? 1 : a.title.localeCompare(b.title)));
  for (const p of projects) {
    const here = p.id === currentPid;
    out.push({ label: '@' + p.id, project: p.id, path: '', type: 'project', words: p.words, here });
    const walk = (kids) => {
      for (const c of kids || []) {
        const rel = strip(c.path);
        const type = c.type === 'folder' ? 'folder' : 'file';
        if (here) out.push({ label: '@/' + rel, project: p.id, path: c.path, type, words: c.words, here });
        out.push({ label: `@${p.id}/${rel}`, project: p.id, path: c.path, type, words: c.words, here: false, other: here });
        if (c.type === 'folder') walk(c.children);
      }
    };
    walk(L.tree(p.id).children);
  }
  return out;
}

/** The references in a message: at every "@" (at the start or after a space or bracket), the longest known name. */
export function findRefs(text, candidates) {
  const refs = [];
  const seen = new Set();
  const lower = text.toLowerCase();
  const sorted = [...candidates].sort((a, b) => b.label.length - a.label.length);
  for (let i = text.indexOf('@'); i >= 0; i = text.indexOf('@', i + 1)) {
    if (i > 0 && !/[\s([{"'“‘]/.test(text[i - 1])) continue;
    const hit = sorted.find((c) => lower.startsWith(c.label.toLowerCase(), i) && !/[\p{L}\p{N}_]/u.test(text[i + c.label.length] || ''));
    if (!hit) continue;
    const key = hit.project + '\u0000' + hit.path;
    if (seen.has(key)) continue;
    seen.add(key);
    refs.push({ project: hit.project, path: hit.path, type: hit.type, label: text.substr(i, hit.label.length) });
  }
  return refs;
}

/** "@/…" or "@Something" that matched nothing: reported before sending. */
export function unknownRefs(text, refs) {
  const found = refs.map((r) => r.label.toLowerCase());
  const out = [];
  const re = /(^|[\s([{"'“‘])(@\/[^\s,;:!?)]*|@[\p{L}\p{N}][^\s,;:!?)]*)/gu;
  let m;
  while ((m = re.exec(text))) {
    const token = m[2];
    if (!found.some((f) => token.toLowerCase().startsWith(f) || f.startsWith(token.toLowerCase()))) out.push(token);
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
    const name = `${project}/${strip(path)}`;
    const text = live(project, path) ?? L.readDoc(project, path);
    docs.push({ name, text: text != null ? text : '(not on this phone: open the project on the phone once to bring it here)' });
  };
  for (const r of refs || []) {
    if (r.type === 'file') { add(r.project, r.path); continue; }
    if (!fs.isFolder(r.project) || !fs.exists(r.project)) { docs.push({ name: r.project + (r.path ? '/' + strip(r.path) : ''), text: '(not on this phone)' }); continue; }
    const tree = L.tree(r.project);
    const find = (kids) => { for (const c of kids || []) { if (c.path === r.path) return c; const x = find(c.children); if (x) return x; } return null; };
    const start = r.type === 'project' ? { children: tree.children } : find(tree.children);
    const walk = (n) => { for (const c of n.children || []) { if (c.type === 'file') add(r.project, c.path); else walk(c); } };
    if (start) walk(start);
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
    const q = query().toLowerCase();
    const words = q.replace(/^@\/?/, '').split(/\s+/).filter(Boolean);
    const items = cands.filter((c) => !c.other && (q === '@' || q === '@/' ? true : words.every((w) => c.label.toLowerCase().includes(w)))).slice(0, 60);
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
    const before = field.value.slice(0, start);
    const after = field.value.slice(field.selectionStart);
    const ins = c.label + (c.type === 'folder' ? '/' : ' ');
    field.value = before + ins + after.replace(/^\s+/, (s) => (c.type === 'folder' ? '' : s.slice(1)));
    const pos = before.length + ins.length;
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
      if (pos <= start || !q.startsWith('@') || /\s\s|\n/.test(q)) hide(); else draw();
      return;
    }
    if (v[pos - 1] === '@' && (pos === 1 || /[\s([{"'“‘]/.test(v[pos - 2]))) {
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
