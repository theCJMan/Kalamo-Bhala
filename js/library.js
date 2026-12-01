// Projects, the binder tree and its operations: a port of kalamo/store.py Library onto the phone's copy (vfs.js).
// Same files, same .kalamo/project.json, order.json and trash layout, so the desktop sees exactly what it would write.
import * as fs from './vfs.js';
import { cleanName, fileName, isDoc, natural, countWords, nowIso, stamp, NameError, appData } from './util.js';

const META = '.kalamo';
const TRASH_INFO = '.trashinfo.json';
const HIDDEN_ROOT = ['images', 'originals'];   // shown only while they hold documents (as on the desktop)

const readJson = (p, dflt) => { try { const t = fs.read(p); return t == null ? dflt : JSON.parse(t); } catch (e) { return dflt; } };
const writeJson = (p, obj) => fs.write(p, JSON.stringify(obj, null, 2));

export class LibError extends Error {}
const fail = (m) => { throw new LibError(m); };

// ---------- projects ----------
function meta(pid) {
  const m = readJson(`${pid}/${META}/project.json`, {});
  return { title: m.title || pid, description: m.description || '', created: m.created || '', example: m.example || '', ...m };
}

/** Projects in the library: newest first. `local` = its documents are on this phone. */
export function listProjects(remoteOnly = []) {
  const out = [];
  for (const e of fs.list('')) {
    if (e.kind !== 'folder' || e.name.startsWith('.')) continue;
    const m = meta(e.name);
    const t = tree(e.name);
    out.push({ id: e.name, title: m.title, description: m.description, created: m.created, words: t.words, files: t.files, local: true });
  }
  for (const r of remoteOnly) {
    if (out.some((p) => p.id === r.id)) continue;
    out.push({ id: r.id, title: r.title || r.id, description: '', created: r.created || '', words: null, files: null, local: false });
  }
  out.sort((a, b) => natural(a.title, b.title));
  out.sort((a, b) => String(b.created).localeCompare(String(a.created)));
  return out;
}

export async function createProject(title, description = '') {
  const name = cleanName(title);
  if (fs.exists(name)) fail(`A project called '${name}' already exists.`);
  await fs.mkdirp(name);
  await writeJson(`${name}/${META}/project.json`, { title: name, description, created: nowIso() });
  return name;
}

export async function renameProject(pid, title) {
  const n = cleanName(title);
  if (n !== pid) {
    if (fs.exists(n)) fail(`A project called '${n}' already exists.`);
    await fs.move(pid, n);
  }
  const m = readJson(`${n}/${META}/project.json`, {});
  await writeJson(`${n}/${META}/project.json`, { ...m, title: n });
  return n;
}

/** A copy of the whole project: "<name> (copy)", "<name> (copy 2)", … (the desktop's duplicate_project). Its trash,
 * safety copies and GitHub link are not copied. Returns the new project's name. */
export async function duplicateProject(pid) {
  let name = `${pid} (copy)`;
  for (let n = 2; fs.exists(name); n++) name = `${pid} (copy ${n})`;
  const skip = ['trash', 'safety', 'recovery', 'git', 'github.json'].map((x) => `${pid}/${META}/${x}`);
  await fs.mkdirp(name);
  for (const x of fs.under(pid)) {
    if (x.path === pid || skip.some((k) => x.path === k || x.path.startsWith(k + '/'))) continue;
    const np = name + x.path.slice(pid.length);
    if (x.kind === 'folder') await fs.mkdirp(np);
    else if (x.text != null || x.blob) await fs.write(np, x.text != null ? x.text : { blob: x.blob, mime: x.mime });
  }
  const m = readJson(`${name}/${META}/project.json`, {});
  await writeJson(`${name}/${META}/project.json`, { ...m, title: name, created: nowIso() });
  return name;
}

/** Like the desktop: the project folder moves to <library>/.trash/<when> - <name>. */
export async function deleteProject(pid) {
  await fs.mkdirp('.trash');
  await fs.move(pid, `.trash/${stamp()} - ${pid}`);
}

// ---------- tree ----------
const order = (pid) => readJson(`${pid}/${META}/order.json`, {});
const saveOrder = (pid, o) => writeJson(`${pid}/${META}/order.json`, o);

function visibleNames(dir) {
  const names = {};
  for (const e of fs.list(dir)) {
    if (e.name.startsWith('.')) continue;
    if (e.kind === 'folder') names[e.name] = 'folder';
    else if (isDoc(e.name)) names[e.name] = 'file';
  }
  return names;
}
function ordered(pid, rel, o) {
  const names = visibleNames(rel ? `${pid}/${rel}` : pid);
  const saved = (o[rel] || []).filter((n) => n in names);
  const rest = Object.keys(names).filter((n) => !saved.includes(n))
    .sort((a, b) => ((names[a] !== 'folder') - (names[b] !== 'folder')) || natural(a, b));
  return { list: [...saved, ...rest], names };
}
function walk(pid, rel, o, lk) {
  const kids = [];
  let words = 0, files = 0;
  const { list, names } = ordered(pid, rel, o);
  for (const n of list) {
    const crel = rel ? `${rel}/${n}` : n;
    if (names[n] === 'folder') {
      const w = walk(pid, crel, o, lk);
      if (!rel && HIDDEN_ROOT.includes(n.toLowerCase()) && w.files === 0) continue;
      kids.push({ name: n, path: crel, type: 'folder', words: w.words, files: w.files, children: w.kids });
      words += w.words; files += w.files;
    } else {
      const w = countWords(fs.read(`${pid}/${crel}`) || '');
      kids.push({ name: n, path: crel, type: 'file', words: w, locked: lk.has(crel) });
      words += w; files += 1;
    }
  }
  return { kids, words, files };
}
export function tree(pid) {
  const w = walk(pid, '', order(pid), locks(pid));
  return { title: meta(pid).title, words: w.words, files: w.files, children: w.kids };
}
/** Every document in binder order (for opening the first one). */
export function docsInOrder(pid) {
  const out = [];
  const go = (kids) => kids.forEach((k) => (k.type === 'file' ? out.push(k.path) : go(k.children)));
  go(tree(pid).children);
  return out;
}

const parentRel = (rel) => (rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '');
const abs = (pid, rel) => (rel ? `${pid}/${rel}` : pid);

async function setOrder(pid, rel, names) {
  const o = order(pid);
  o[rel] = names;
  await saveOrder(pid, o);
}

/** kind: 'file' | 'folder'. Returns the new path (relative to the project). */
export async function createNode(pid, parent, kind, name, text = '') {
  const n = kind === 'folder' ? cleanName(name) : fileName(name);
  const dir = abs(pid, parent);
  if (!fs.isFolder(dir)) fail('Parent folder not found.');
  if (fs.exists(`${dir}/${n}`)) fail(`'${n}' already exists here.`);
  const { list } = ordered(pid, parent, order(pid));
  if (kind === 'folder') await fs.mkdirp(`${dir}/${n}`); else await fs.write(`${dir}/${n}`, text);
  await setOrder(pid, parent, [...list, n]);
  return parent ? `${parent}/${n}` : n;
}

/** Point order entries and the AI switches (toggles.json) at the new path after a rename (new = null: remove them),
 * as the desktop's _rewrite does. */
async function rewrite(pid, oldRel, newRel) {
  const tp = `${pid}/${META}/toggles.json`;
  const tog = readJson(tp, null);
  if (tog && Array.isArray(tog.files)) {
    const files = [];
    for (const f of tog.files) {
      if (f === oldRel || f.startsWith(oldRel + '/')) { if (newRel != null) files.push(newRel + f.slice(oldRel.length)); }
      else files.push(f);
    }
    if (JSON.stringify(files) !== JSON.stringify(tog.files)) await writeJson(tp, { ...tog, files: files.sort() });
  }
  // locked documents keep their lock under the new name; a deleted one loses it (the desktop's _rewrite)
  const lk = locks(pid);
  const nlk = new Set();
  for (const f of lk) {
    if (f === oldRel || f.startsWith(oldRel + '/')) { if (newRel != null) nlk.add(newRel + f.slice(oldRel.length)); }
    else nlk.add(f);
  }
  if ([...lk].sort().join('\n') !== [...nlk].sort().join('\n')) await saveLocks(pid, nlk);
  // each document's own font (.kalamo/fonts.json, wren) goes along (lion)
  const fp = `${pid}/${META}/fonts.json`;
  const fj = readJson(fp, null);
  const ff = fj && fj.files && typeof fj.files === 'object' ? fj.files : null;
  if (ff && Object.keys(ff).some((r) => r === oldRel || r.startsWith(oldRel + '/'))) {
    const nf = {};
    for (const [r, v] of Object.entries(ff)) {
      if (r === oldRel || r.startsWith(oldRel + '/')) { if (newRel != null) nf[newRel + r.slice(oldRel.length)] = v; }
      else nf[r] = v;
    }
    await writeJson(fp, { ...fj, files: nf });
  }
  // the version history moves with the document; after a delete it stays (a restored document has it again)
  if (newRel != null) {
    const hOld = `${pid}/${META}/history/${oldRel}`, hNew = `${pid}/${META}/history/${newRel}`;
    if (fs.exists(hOld) && !fs.exists(hNew)) { try { await fs.move(hOld, hNew); } catch (e) { /* kept where it was */ } }
  }
  const o = order(pid);
  const out = {};
  for (const [k, v] of Object.entries(o)) {
    if (k === oldRel || k.startsWith(oldRel + '/')) { if (newRel != null) out[newRel + k.slice(oldRel.length)] = v; }
    else out[k] = v;
  }
  await saveOrder(pid, out);
}

export async function renameNode(pid, rel, newName) {
  const e = fs.get(abs(pid, rel));
  if (!e) fail('Not found.');
  const name = rel.slice(rel.lastIndexOf('/') + 1);
  let n = e.kind === 'folder' ? cleanName(newName) : fileName(newName);
  const ext = name.match(/\.[^.]+$/)?.[0];
  if (e.kind === 'file' && !String(newName).trim().includes('.') && ext) n = cleanName(newName) + ext;
  const pr = parentRel(rel);
  const newRel = pr ? `${pr}/${n}` : n;
  if (newRel === rel) return rel;
  if (fs.exists(abs(pid, newRel))) fail(`'${n}' already exists here.`);
  await fs.move(abs(pid, rel), abs(pid, newRel));
  await rewrite(pid, rel, newRel);
  const { list } = ordered(pid, pr, order(pid));
  await setOrder(pid, pr, list.map((x) => (x === name ? n : x)));
  return newRel;
}

/** Move a document or folder into another folder ('' = the top of the project), at the end (the desktop's move_node).
 * The same files move (on Google Drive too), so nothing is copied. Returns the new path. */
export async function moveNode(pid, rel, dest) {
  const e = fs.get(abs(pid, rel));
  if (!e) fail('Not found.');
  if (dest && !fs.isFolder(abs(pid, dest))) fail('That folder is not there any more.');
  if (e.kind === 'folder' && (dest === rel || dest.startsWith(rel + '/'))) fail('A folder cannot be moved into itself.');
  const name = rel.slice(rel.lastIndexOf('/') + 1);
  const from = parentRel(rel);
  const newRel = dest ? `${dest}/${name}` : name;
  if (from === dest) return rel;
  if (fs.exists(abs(pid, newRel))) fail(`'${name}' already exists in that folder.`);
  const { list: srcList } = ordered(pid, from, order(pid));
  await fs.move(abs(pid, rel), abs(pid, newRel));
  await rewrite(pid, rel, newRel);
  await setOrder(pid, from, srcList.filter((x) => x !== name));
  const { list } = ordered(pid, dest, order(pid));
  await setOrder(pid, dest, [...list.filter((x) => x !== name), name]);
  return newRel;
}

/** Every folder of the project ('' first, then in binder order), for "Move to folder…". */
export function folders(pid) {
  const out = [''];
  const go = (kids) => kids.forEach((k) => { if (k.type === 'folder') { out.push(k.path); go(k.children); } });
  go(tree(pid).children);
  return out;
}

/** A copy next to it ("<name> - Copy", "<name> - Copy 2", …, the desktop's duplicate_item), placed right after the
 * original. A copy keeps the original's font; it has no version history of its own. Returns the copy's path. */
export async function duplicateNode(pid, rel) {
  const e = fs.get(abs(pid, rel));
  if (!e) fail('Not found.');
  const pr = parentRel(rel);
  const name = rel.slice(rel.lastIndexOf('/') + 1);
  const m = e.kind === 'file' ? name.match(/^(.*?)(\.[^.]+)?$/) : [name, name, ''];
  const stem = m[1], ext = m[2] || '';
  let cand = `${stem} - Copy${ext}`;
  for (let n = 2; fs.exists(abs(pid, pr ? `${pr}/${cand}` : cand)); n++) cand = `${stem} - Copy ${n}${ext}`;
  const target = pr ? `${pr}/${cand}` : cand;
  const src = abs(pid, rel), dst = abs(pid, target);
  if (e.kind === 'file') await fs.write(dst, e.text != null ? e.text : { blob: e.blob, mime: e.mime });
  else {
    await fs.mkdirp(dst);
    for (const x of fs.under(src)) {
      const np = dst + x.path.slice(src.length);
      if (x.kind === 'folder') await fs.mkdirp(np);
      else if (x.text != null || x.blob) await fs.write(np, x.text != null ? x.text : { blob: x.blob, mime: x.mime });
    }
    // the folder's own order goes along
    const o = order(pid);
    let changed = false;
    for (const [k, v] of Object.entries(o)) {
      if (k === rel || k.startsWith(rel + '/')) { o[target + k.slice(rel.length)] = v; changed = true; }
    }
    if (changed) await saveOrder(pid, o);
  }
  // the copy keeps the original's font (the desktop's _copy_fonts)
  const fp = `${pid}/${META}/fonts.json`;
  const fj = readJson(fp, null);
  const ff = fj && fj.files && typeof fj.files === 'object' ? fj.files : null;
  if (ff) {
    const add = {};
    for (const [r, v] of Object.entries(ff)) if (r === rel || r.startsWith(rel + '/')) add[target + r.slice(rel.length)] = v;
    if (Object.keys(add).length) await writeJson(fp, { ...fj, files: { ...ff, ...add } });
  }
  const { list } = ordered(pid, pr, order(pid));
  const without = list.filter((x) => x !== cand);
  const i = without.indexOf(name);
  without.splice(i < 0 ? without.length : i + 1, 0, cand);
  await setOrder(pid, pr, without);
  return target;
}

/** Sort a folder's items A to Z ('' = the top of the project): folders first, then documents, numbers in number order
 * ("Chapter 2" before "Chapter 10"), as a new binder order the desktop shows too. */
export async function sortFolder(pid, rel) {
  const names = visibleNames(abs(pid, rel));
  const before = ordered(pid, rel, order(pid)).list;   // the writer's own order, for Undo
  const list = Object.keys(names).sort((a, b) => ((names[a] !== 'folder') - (names[b] !== 'folder')) || natural(a, b));
  await setOrder(pid, rel, list);
  return { list, before };
}

/** Undo Sort A to Z: the order from before (items added since go at the end, items gone are left out). */
export async function restoreOrder(pid, rel, before) {
  const names = visibleNames(abs(pid, rel));
  const list = before.filter((n) => n in names);
  for (const n of ordered(pid, rel, order(pid)).list) if (!list.includes(n)) list.push(n);
  await setOrder(pid, rel, list);
  return list;
}

/** Move up (-1) or down (+1) among its siblings. */
export async function shiftNode(pid, rel, delta) {
  const pr = parentRel(rel);
  const name = rel.slice(rel.lastIndexOf('/') + 1);
  const { list } = ordered(pid, pr, order(pid));
  const i = list.indexOf(name);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.length) return false;
  [list[i], list[j]] = [list[j], list[i]];
  await setOrder(pid, pr, list);
  return true;
}

/** To the project's trash, like the desktop: <project>/.kalamo/trash/<when>/<path> plus .trashinfo.json. */
export async function deleteNode(pid, rel) {
  if (!rel || !fs.exists(abs(pid, rel))) fail('Not found.');
  const when = stamp();
  let batch = `${pid}/${META}/trash/${when}`;
  for (let n = 2; fs.exists(batch); n++) batch = `${pid}/${META}/trash/${when}-${n}`;
  await fs.move(abs(pid, rel), `${batch}/${rel}`);
  await fs.write(`${batch}/${TRASH_INFO}`, JSON.stringify({ path: rel, deleted: nowIso() }, null, 2));
  await rewrite(pid, rel, null);
  const pr = parentRel(rel);
  const o = order(pid);
  const name = rel.slice(rel.lastIndexOf('/') + 1);
  if (o[pr]) { o[pr] = o[pr].filter((x) => x !== name); await saveOrder(pid, o); }
}

/** The project's trash: [{id, path, deleted}] newest first. */
export function trashList(pid) {
  const out = [];
  for (const e of fs.list(`${pid}/${META}/trash`)) {
    if (e.kind !== 'folder') continue;
    const info = readJson(`${e.path}/${TRASH_INFO}`, null);
    if (info && info.path && fs.exists(`${e.path}/${info.path}`)) out.push({ id: e.name, path: info.path, deleted: info.deleted || '' });
  }
  return out.sort((a, b) => b.id.localeCompare(a.id));
}

/** Restore never overwrites: a name that is taken gets " (from trash <when>)". */
export async function trashRestore(pid, tid) {
  const t = trashList(pid).find((x) => x.id === tid);
  if (!t) fail('Not in the trash any more.');
  const src = `${pid}/${META}/trash/${tid}/${t.path}`;
  let rel = t.path;
  if (fs.exists(abs(pid, rel))) {
    const name = rel.slice(rel.lastIndexOf('/') + 1);
    const m = name.match(/^(.*?)(\.[^.]+)?$/);
    const w = tid.slice(0, 8);
    const nn = `${m[1]} (from trash ${w.slice(0, 4)}-${w.slice(4, 6)}-${w.slice(6, 8)})${fs.get(src).kind === 'file' ? (m[2] || '') : ''}`;
    rel = parentRel(rel) ? `${parentRel(rel)}/${nn}` : nn;
  }
  const pr = parentRel(rel);
  if (pr && !fs.isFolder(abs(pid, pr))) await fs.mkdirp(abs(pid, pr));
  const { list } = ordered(pid, pr, order(pid));
  await fs.move(src, abs(pid, rel));
  await fs.remove(`${pid}/${META}/trash/${tid}`);
  await setOrder(pid, pr, [...list, rel.slice(rel.lastIndexOf('/') + 1)]);
  return rel;
}

// ---------- document locks (the desktop's Document Lock): <project>/.kalamo/locks.json = {"files": [sorted paths]} ----------
// A locked document cannot be changed on the phone (saveDoc refuses it, the writing screen is read-only). Renames and
// moves take the lock along; a delete drops it (as on the desktop, a locked document may be deleted: it goes to the trash).
export const LOCKED_MESSAGE = 'This document is locked.';
const locksPath = (pid) => `${pid}/${META}/locks.json`;
/** The project's locked documents (paths relative to the project). */
export function locks(pid) {
  const j = readJson(locksPath(pid), {});
  return new Set(j && Array.isArray(j.files) ? j.files.filter((f) => typeof f === 'string') : []);
}
export const isLocked = (pid, rel) => !!rel && locks(pid).has(rel);
const saveLocks = (pid, s) => writeJson(locksPath(pid), { files: [...s].sort() });

/** Lock or unlock a document, or every document in a folder (the desktop's set_lock). */
export async function setLock(pid, rel, locked) {
  const e = rel ? fs.get(abs(pid, rel)) : null;
  if (!e) fail('Not found.');
  const s = locks(pid);
  const docs = e.kind === 'file' ? [rel]
    : fs.under(abs(pid, rel)).filter((x) => x.kind === 'file' && isDoc(x.path)).map((x) => x.path.slice(pid.length + 1))
      .filter((r) => !r.split('/').some((p) => p.startsWith('.')));
  for (const r of docs) { if (locked) s.add(r); else s.delete(r); }
  await saveLocks(pid, s);
  return !!locked;
}

// ---------- documents ----------
export const readDoc = (pid, rel) => fs.read(abs(pid, rel));
/** opts.force: write even though the document is locked (only for changes made before the lock was known). */
export async function saveDoc(pid, rel, text, opts = {}) {
  if (!fs.get(abs(pid, rel))) fail('This document is gone (deleted or renamed elsewhere).');
  if (!opts.force && isLocked(pid, rel)) fail(LOCKED_MESSAGE);
  await fs.write(abs(pid, rel), text);
}

/** A picture referenced from a document ("../images/map.png", relative to the document). */
export function pictureEntry(pid, docRel, src) {
  if (!src || /^[a-z]+:/i.test(src)) return null;
  const parts = parentRel(docRel).split('/').filter(Boolean);
  for (const seg of decodeURIComponent(src).split('/')) {
    if (seg === '..') parts.pop(); else if (seg && seg !== '.') parts.push(seg);
  }
  return fs.get(`${pid}/${parts.join('/')}`);
}

// ---------- example projects (copied from the built examples.json, kalamo/examples) ----------
let examplesCache = null;
export async function examples() {
  if (!examplesCache) {
    const list = await appData('examples.json');
    if (!Array.isArray(list) || !list.length) throw new Error('The examples are missing from this copy of Kalamo.');
    examplesCache = list;
  }
  return examplesCache;
}
export async function addExample(key) {
  const ex = (await examples()).find((x) => x.key === key);
  if (!ex) fail('That example is not available.');
  let name = cleanName(ex.title);
  for (let n = 2; fs.exists(name); n++) name = `${cleanName(ex.title)} (${n})`;
  await fs.mkdirp(name);
  for (const f of ex.files) {
    if (f.svg) await fs.write(`${name}/${f.path}`, { blob: new Blob([f.text], { type: 'image/svg+xml' }), mime: 'image/svg+xml' });
    else await fs.write(`${name}/${f.path}`, f.text);
  }
  if (ex.order) await writeJson(`${name}/${META}/order.json`, ex.order);
  await writeJson(`${name}/${META}/project.json`, { title: name, description: ex.description || '', created: nowIso(), example: key });
  return name;
}

export { NameError };
