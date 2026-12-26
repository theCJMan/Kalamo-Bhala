// Offline-first sync between the phone's copy (vfs.js) and the library folder in the cloud: Google Drive or
// OneDrive, through the storage provider in use (storage.js; "Drive" below means whichever it is).
// Rules (owner, 13 Nov 2026):
//   * The phone keeps working without internet; changes go up when it is back online.
//   * Nothing is overwritten: when a document changed on the phone AND in Drive since the last sync, Drive's version
//     stays at its place and the phone's version becomes "<name> (phone copy <date time>).md" next to it.
//   * Renames, moves and deletes made on the phone are replayed on the same Drive files (queued operations).
//   * A project's documents are on the phone once it was opened here; the list of projects always comes from Drive.
//   * The desktop's own folders (.kalamo safety copies, history, trash...) are never downloaded. The library's chats
//     (<library>/.kalamo/chats/*.md) are, so old chats can be reopened on the phone (phone test round 17 Nov 2026);
//     their pictures come down only when a chat that shows them is opened.
//   * Document Lock: a project's locks.json is synced before its documents. A document that became locked on the other
//     side while it had changes here keeps the cloud's text in place; the phone's text becomes a phone copy (never
//     pushed into the locked document).
// A listing that fails part-way never deletes anything on the phone.
import * as fs from './vfs.js';
import { provider, cloudFolder, PROVIDERS, findCloudFolderConflict } from './storage.js';
import { NeedSignIn, CloudError } from './cloud.js';
import { isDoc } from './util.js';
import {
  LOCKS, PICTURE, pictureMime, mergeVersions, lockSet, createReconciler, writeHeartbeat, writeHandoff,
  checkCloudMismatch as findMismatch, readRemoteLineage, writeRemoteLineage, mergeLineageChains, sha256Text,
} from './sync_reconcile.js';

export { mergeVersions, writeHandoff };

let P = null;   // the provider of the running sync

// fonts.json: each document's own font (wren), so the phone shows a document in the font the desktop gave it (lion)
const PROJECT_META = ['project.json', 'order.json', 'toggles.json', 'pictures.json', 'imports.json', 'locks.json', 'fonts.json'];
const AI_FILES = ['prompts.json', 'collections.json', 'standard.json'];
const MAX_BYTES = 15 * 1024 * 1024;

// projects: the projects of the running sync that come down or go up: { name: { state: 'waiting' | 'syncing', done, total } }
// (owner, 23 Nov 2026, otter-12: a thin progress bar per project on the Projects page)
const status = { state: 'idle', message: '', last: 0, conflicts: [], projects: {} };
const listeners = new Set();
export const getStatus = () => ({ ...status, projects: Object.fromEntries(Object.entries(status.projects).map(([k, v]) => [k, { ...v }])) });
export function onStatus(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function setStatus(state, message = '') {
  status.state = state; status.message = message;
  if (state === 'done') status.last = Date.now();
  if (state !== 'syncing') status.projects = {};
  emit();
}
function emit() { for (const fn of listeners) { try { fn(getStatus()); } catch (e) { console.error(e); } } }
let lastTick = 0;
/** Progress of one project: told to the screens at most every 150 ms (and always at the start and the end). */
function progress(pid, done, total, force = false) {
  status.projects[pid] = { state: 'syncing', done, total };
  const now = Date.now();
  if (force || now - lastTick > 150) { lastTick = now; emit(); }
}

/** Which paths inside a project take part in the sync (relative to the project). */
function syncableInProject(rel) {
  const parts = rel.split('/');
  if (parts[0] === '.kalamo') return parts.length === 2 && PROJECT_META.includes(parts[1]);
  if (parts.some((p) => p.startsWith('.'))) return false;
  return true;
}
function syncablePath(path) {
  if (path.startsWith('.kalamo/')) return /^\.kalamo\/ai\/[^/]+$/.test(path) && AI_FILES.includes(fs.baseName(path));
  if (path.startsWith('.')) return false;
  const i = path.indexOf('/');
  return i < 0 ? true : syncableInProject(path.slice(i + 1));
}
const wantedFile = (name, size) => (isDoc(name) || PICTURE.test(name) || name.endsWith('.json')) && !(Number(size) > MAX_BYTES);

/** Projects that are on Drive but not (yet) on this phone, from the last sync: [{id, title}] */
export const remoteProjects = () => fs.kvGet('remote_projects', []);

let running = null;
let again = false;
let syncGen = 0;
let priorityProject = '';
let priorityDoc = '';
const mismatchDismissedAt = {};
let lineageCtx = null;

export function dismissMismatch() {
  const curId = fs.kvGet('active_library_id', 'default') || 'default';
  const curP = provider();
  mismatchDismissedAt[`${curId}|${curP?.key || ''}`] = Date.now();
}

/** Record the current active document & project so they ALWAYS sync first (owner, 9 Dec 2026). */
export function setPriority(pid, rel = '') {
  priorityProject = String(pid || '').trim();
  priorityDoc = String(rel || '').trim();
}

/** Cancel any in-flight sync and clear cached status before switching Libraries (B35). */
export async function resetForLibrarySwitch() {
  syncGen += 1;
  again = false;
  firstUp.length = 0;
  for (const list of waiting.values()) for (const done of list) done();
  waiting.clear();
  status.state = 'idle';
  status.message = '';
  status.last = 0;
  status.conflicts = [];
  status.projects = {};
  emit();
  if (running) {
    await Promise.race([running.catch(() => {}), new Promise((r) => setTimeout(r, 2000))]);
  }
}

/** Run a sync now (or once more after the running one). Resolves when done. */
export function syncNow(opts = {}) {
  if (!provider()) return Promise.resolve();
  if (running) { again = true; return running; }
  const gen = syncGen;
  running = (async () => {
    try {
      taken.clear();
      let first = true;
      do {
        again = false;
        if (gen !== syncGen) break;
        await syncOnce({ ...opts, keepConflicts: !first, gen });
        first = false;
      } while (again && gen === syncGen);
    } finally { running = null; }
  })();
  return running;
}
export const isRunning = () => !!running;

// Projects tapped on the Projects page: they jump the queue of the running sync (otter-12)
const firstUp = [];
const waiting = new Map();   // project -> [resolve]: told when that project is on the phone
function projectDone(pid) {
  const i = firstUp.indexOf(pid);
  if (i >= 0) firstUp.splice(i, 1);
  for (const done of waiting.get(pid) || []) done();
  waiting.delete(pid);
}
/** Bring a project that is only on Drive to the phone: it goes first, even in a sync that is already running. Resolves
 * when this project is complete on the phone (or the sync ended without it: offline, sign in, an error), not when the
 * whole library is done. */
export async function fetchProject(pid) {
  const want = new Set(fs.kvGet('deep', []));
  want.add(pid);
  await fs.kvSet('deep', [...want]);
  if (!firstUp.includes(pid)) firstUp.push(pid);
  if (running && !status.projects[pid]) { status.projects[pid] = { state: 'waiting', done: 0, total: 0 }; emit(); }
  const mine =new Promise((resolve) => waiting.set(pid, [...(waiting.get(pid) || []), resolve]));
  const all = syncNow();
  await Promise.race([mine, all]);
}

async function syncOnce(opts) {
  const gen = opts.gen ?? syncGen;
  const stale = () => gen !== syncGen;
  P = provider();
  const root = cloudFolder();
  if (!P || !root || stale()) return;
  if (!navigator.onLine) { setStatus('offline', 'Offline: changes are kept on this phone and go up when you are online.'); return; }
  if (!P.signedIn()) { setStatus('signin', `Tap to sign in to ${P.label} again.`); return; }
  const curLibId = fs.kvGet('active_library_id', 'default') || 'default';
  const conflict = findCloudFolderConflict(P.key, root.id, curLibId);
  if (conflict) {
    setStatus('error', `Sync paused for safety: "${root.name}" is shared with library "${conflict.name}". Choose a separate Cloud Sync folder in Settings.`);
    return;
  }
  const dismissKey = `${curLibId}|${P.key}`;
  const dismissedAt = mismatchDismissedAt[dismissKey] || 0;
  const lastAt = Math.max(Number(fs.kvGet('last_sync', 0) || 0), dismissedAt);
  const mm = await findMismatch(P, root, lastAt, PROVIDERS, fs);
  if (stale()) return;
  if (mm && Number(mm.latest?.at || 0) > dismissedAt) {
    setStatus('error', `Sync paused: latest library sync is on ${mm.latest.provider.label}. Switch cloud or confirm.`);
    window.dispatchEvent(new CustomEvent('kalamo:cloud-mismatch', { detail: mm }));
    return;
  }
  setStatus('syncing');
  if (!opts.keepConflicts) status.conflicts = [];
  const ids = new Map([['', root.id]]);   // library path -> Drive folder id
  try {
    if (opts.beforeSync) await opts.beforeSync();
    if (stale()) return;
    await replayOps(root.id, ids);
    if (stale()) return;
    const top = await P.children(root.id);
    if (stale()) return;
    // Order projects newest-first (most recently worked on first) and immediately save project names
    const projects = top
      .filter((f) => f.folder && !f.name.startsWith('.'))
      .sort((a, b) => String(b.mtime || '').localeCompare(String(a.mtime || '')));
    const localNow = fs.list('').filter((e) => e.kind === 'folder' && !e.name.startsWith('.')).map((e) => e.name);
    const earlyRemote = projects.filter((p) => !localNow.includes(p.name)).map((p) => ({ id: p.name, title: p.name, created: p.mtime || '' }));
    await fs.kvSet('remote_projects', earlyRemote);
    // On a fresh phone connecting to an existing cloud library, auto-prioritize the most recently worked-on project
    if (!localNow.length && projects.length && !fs.kvGet('deep', []).length) {
      await fs.kvSet('deep', [projects[0].name]);
    }
    const kalamo = top.find((f) => f.folder && f.name === '.kalamo');
    // Load local & remote content-hash lineage before reconciling files
    const localLin = fs.kvGet('sync_lineage', {}) || {};
    const remoteLin = await readRemoteLineage(P, kalamo);
    const mergedLin = {};
    for (const k of new Set([...Object.keys(localLin), ...Object.keys(remoteLin)])) {
      const c = mergeLineageChains(localLin[k], remoteLin[k]);
      if (c.length) mergedLin[k] = c;
    }
    lineageCtx = { local: localLin, remote: remoteLin, merged: mergedLin };
    // Push merged ancestor lineage BEFORE uploading project files so another device syncing mid-flight still fast-forwards cleanly
    if (Object.keys(mergedLin).length) await writeRemoteLineage(P, folderId, ids, mergedLin);
    if (stale()) return;
    // shared prompt library and collections
    await syncAi(kalamo, root.id, ids);
    if (stale()) return;
    // the library's chats (both ways)
    await syncChats(kalamo, ids);
    if (stale()) return;
    // projects: those on the phone are synced in full; the others are only listed. A project tapped on the Projects
    // page while this runs goes next (fetchProject), so the writer does not wait for the whole library (otter-12).
    const local = fs.list('').filter((e) => e.kind === 'folder' && !e.name.startsWith('.')).map((e) => e.name);
    const wanted = (name) => local.includes(name) || fs.kvGet('deep', []).includes(name);
    const remoteOnly = [];
    const todo = [...projects];
    for (const p of todo) if (wanted(p.name)) status.projects[p.name] = { state: 'waiting', done: 0, total: 0 };
    emit();
    while (todo.length) {
      if (stale()) return;
      const firstHit = firstUp.find((n) => todo.some((p) => p.name === n));
      const prioIdx = priorityProject ? todo.findIndex((p) => p.name === priorityProject) : -1;
      const next = firstHit || (prioIdx >= 0 ? priorityProject : null);
      const p = todo.splice(next ? todo.findIndex((x) => x.name === next) : 0, 1)[0];
      ids.set(p.name, p.id);
      if (wanted(p.name)) {
        await syncTree(p.name, p.id, ids);
        if (stale()) return;
        delete status.projects[p.name];
        emit();
        projectDone(p.name);
      } else remoteOnly.push({ id: p.name, title: p.name, created: p.mtime || '' });
    }
    const deep = new Set(fs.kvGet('deep', []));
    for (const name of local) {
      if (stale()) return;
      if (projects.some((p) => p.name === name)) continue;
      const e = fs.get(name);
      const dirty = fs.under(name).some((x) => x.dirty && syncablePath(x.path));
      if (e.base && e.base.id && !dirty) {        // deleted (or moved away) on the desktop and not changed here
        await fs.remove(name, { fromDrive: true });
        status.conflicts.push({ kind: 'gone', path: name });
      } else {
        if (e.base) for (const x of fs.under(name)) if (x.base) await fs.markSynced(x.path, null, -1);   // made again on Drive
        await syncTree(name, null, ids);
        if (stale()) return;
        delete status.projects[name];
        emit();
      }
    }
    if (stale()) return;
    await pushExtras(ids);
    if (stale()) return;
    let fp = '';
    if (lineageCtx) {
      await fs.kvSet('sync_lineage', lineageCtx.merged);
      await writeRemoteLineage(P, folderId, ids, lineageCtx.merged);
      const fpItems = Object.entries(lineageCtx.merged)
        .filter(([r, c]) => !r.startsWith('.') && Array.isArray(c) && c.length)
        .map(([r, c]) => `${r}:${c[c.length - 1]}`)
        .sort();
      if (fpItems.length) fp = (await sha256Text(fpItems.join('\n'))).slice(0, 16);
    }
    if (stale()) return;
    await writeHeartbeat(P, folderId, ids, fp ? { fingerprint: fp } : {});
    if (stale()) return;
    await fs.kvSet('remote_projects', remoteOnly);
    await fs.kvSet('deep', [...deep].filter((d) => projects.some((p) => p.name === d) || fs.exists(d)));
    setStatus('done', status.conflicts.length ? `${status.conflicts.length} item(s) need a look.` : '');
    if (!stale()) flushOtherLibraries(gen).catch(() => {});
  } catch (e) {
    if (stale()) return;
    if (e instanceof NeedSignIn) setStatus('signin', e.message);
    else if (!navigator.onLine || (e instanceof CloudError && e.status === 0)) setStatus('offline', 'Offline: changes are kept on this phone.');
    else { console.error(e); setStatus('error', e.message || String(e)); }
  }
}

export const checkCloudMismatch = () => findMismatch(provider(), cloudFolder(), status.last, PROVIDERS, fs);

// ---------- folders on Drive by library path ----------
async function folderId(path, ids, create) {
  if (ids.has(path)) return ids.get(path);
  const parent = fs.parent(path);
  const pid = await folderId(parent, ids, create);
  if (!pid) return null;
  const name = fs.baseName(path);
  const kids = await P.children(pid, true);
  let f = kids.find((k) => k.name === name);
  if (!f && create) f = await P.createFolder(name, pid);
  if (!f) return null;
  ids.set(path, f.id);
  const le = fs.get(path);
  if (le && le.kind === 'folder' && (!le.base || le.base.id !== f.id)) await fs.markSynced(path, { id: f.id }, le.rev);
  return f.id;
}

// ---------- renames, moves and deletes made on the phone ----------
async function replayOps(rootId, ids) {
  let list = fs.ops();
  while (list.length) {
    const op = list[0];
    try {
      if (op.type === 'trash') {
        await P.trash(op.id);
      } else if (op.type === 'move') {
        const parent = await folderId(fs.parent(op.to), ids, true);
        await P.move(op.id, fs.baseName(op.to), parent);
        // the folder's old place is no longer valid in the cache
        for (const k of [...ids.keys()]) if (k === op.from || k.startsWith(op.from + '/')) ids.delete(k);
      }
    } catch (e) {
      if (!(e instanceof CloudError && e.status === 404)) throw e;   // gone on Drive already: nothing to do
    }
    await fs.dropOp(0);
    list = fs.ops();
  }
}

/** Files the phone makes in places that are never downloaded: a project's trash (sent up once) and the phone's chats
 * with their pictures (<library>/.kalamo/chats/, DECISIONS 55.9: sent up again when they change; the desktop's chats are
 * never downloaded). */
const TRASH_FILE = /^[^/.][^/]*\/\.kalamo\/trash\//;
// version history (lion): <project>/.kalamo/history/<document path>/<id>.md and versions.json. The phone's versions go up
// (each .md once: its name is unique); versions.json is merged with the cloud's; the desktop's versions come down only
// for the document whose History is opened (fetchHistory), never the whole history.
const HISTORY_FILE = /^([^/.][^/]*)\/\.kalamo\/history\/(.+)\/(\d{8}-\d{6}(?:-\d+)?\.md|versions\.json)$/;
const CHAT_FILE = /^\.kalamo\/chats\/(?:[0-9]{8}-[0-9]{6}-[0-9a-f]{4}\.md|pictures\/[0-9]{8}-[0-9]{6}-[0-9a-f]{6}\.(?:png|jpg|webp))$/;
async function pushExtras(ids) {
  const histDirs = new Set();
  for (const e of fs.all()) {
    if (e.kind !== 'file' || !e.dirty) continue;
    const hm = HISTORY_FILE.exec(e.path);
    if (hm) { histDirs.add(`${hm[1]}\n${hm[2]}`); continue; }
    if (TRASH_FILE.test(e.path) && !e.base) await pushUpOnly(e.path, e, null, ids);
    else if (CHAT_FILE.test(e.path)) {
      try { await pushUpOnly(e.path, e, e.base && e.base.id ? { id: e.base.id } : null, ids); } catch (err) {
        if (!(err instanceof CloudError && err.status === 404)) throw err;
        await pushUpOnly(e.path, e, null, ids);   // gone on Drive (deleted on the desktop): a new copy
      }
    }
  }
  for (const k of histDirs) { const [pid, rel] = k.split('\n'); await syncHistory(pid, rel, ids, false); }
}

/** One document's history folder, phone against cloud. download: also bring the cloud's versions down. */
async function syncHistory(pid, rel, ids, download) {
  const dir = `${pid}/.kalamo/history/${rel}`;
  const fid = await folderId(dir, ids, !download || fs.under(dir).some((e) => e.kind === 'file'));
  const remote = fid ? await P.children(fid) : [];
  const byName = new Map(remote.filter((f) => !f.folder).map((f) => [f.name, f]));
  // versions.json: merged, then the same list on both sides
  const vp = `${dir}/versions.json`;
  const le = fs.get(vp);
  const r = byName.get('versions.json');
  const theirs = r ? await P.downloadText(r.id) : null;
  const merged = JSON.stringify(mergeVersions(theirs, le && le.text), null, 2);
  if (theirs != null && merged === theirs) {
    if (!le || le.text !== merged) await fs.write(vp, merged, { synced: true, base: { id: r.id, md5: r.hash || '' } });
    else await fs.markSynced(vp, { id: r.id, md5: r.hash || '' }, le.rev);
  } else if (merged !== '[]') {
    const e = await fs.write(vp, merged);
    await push(vp, e, r || null, ids, true);
  }
  // the versions themselves
  for (const e of fs.under(dir)) {
    if (e.kind !== 'file' || !/\.md$/.test(e.path)) continue;
    const f = byName.get(fs.baseName(e.path));
    if (f) { if (!e.base || e.dirty) await fs.markSynced(e.path, { id: f.id, md5: f.hash || '' }, e.rev); }
    else if (e.dirty || !e.base) await pushUpOnly(e.path, e, null, ids);
  }
  if (download) {
    for (const [name, f] of byName) {
      if (!/^\d{8}-\d{6}(?:-\d+)?\.md$/.test(name) || fs.exists(`${dir}/${name}`)) continue;
      await fs.write(`${dir}/${name}`, await P.downloadText(f.id), { synced: true, base: { id: f.id, md5: f.hash || '' } });
    }
  }
}

/** History opened on the phone: bring that document's versions from the cloud (and send the phone's up). Quietly does
 * nothing offline, without a cloud, or when it fails (the phone's own versions still show). Returns true when it ran. */
export async function fetchHistory(pid, rel) {
  P = provider();
  const root = cloudFolder();
  if (!P || !root || !navigator.onLine || !P.signedIn()) return false;
  if (running) { try { await running; } catch (e) { /* the sync reports its own errors */ } }
  try {
    const ids = new Map([['', root.id]]);
    await syncHistory(pid, rel, ids, true);
    return true;
  } catch (e) { console.warn('history', e); return false; }
}
/** Files that only go up are never listed, so a name that is taken (OneDrive, after the phone forgot which files it
 * matched, say on coming back to a folder) cannot wait for a comparison: the file there has the same unique name, so
 * it is the same chat, picture or trash entry. The phone links to it; a chat whose text differs is sent up again
 * (as a chat saved again always is). */
async function pushUpOnly(path, e, r, ids) {
  await push(path, e, r, ids, true);
  if (!taken.has(path)) return;
  taken.delete(path);
  const parent = await folderId(fs.parent(path), ids, true);
  const f = (await P.children(parent)).find((k) => !k.folder && k.name === fs.baseName(path));
  if (!f) throw new CloudError(`"${fs.baseName(path)}" could not be sent to ${P.label}.`, 409);
  if (e.text != null && CHAT_FILE.test(path) && (await P.downloadText(f.id)) !== e.text) return push(path, e, f, ids);
  await fs.markSynced(path, { id: f.id, md5: f.hash || '' }, e.rev);
}

// ---------- .kalamo/chats (the library's chats, made on the desktop or the phone) ----------
const CHAT_MD = /^\.kalamo\/chats\/[0-9]{8}-[0-9]{6}-[0-9a-f]{4}\.md$/;
const CHAT_PIC = /^[0-9]{8}-[0-9]{6}-[0-9a-f]{6}\.(?:png|jpg|webp)$/;
async function syncChats(kalamo, ids) {
  const remote = new Map();
  const pictures = {};
  if (kalamo) {
    const chats = (await P.children(kalamo.id)).find((f) => f.name === 'chats' && f.folder);
    if (chats) {
      ids.set('.kalamo/chats', chats.id);
      for (const f of await P.children(chats.id)) {
        const path = `.kalamo/chats/${f.name}`;
        if (f.folder && f.name === 'pictures') {
          ids.set('.kalamo/chats/pictures', f.id);
          for (const p of await P.children(f.id)) if (CHAT_PIC.test(p.name) && !(Number(p.size) > MAX_BYTES)) pictures[p.name] = { id: p.id, mime: { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[p.name.split('.').pop()], md5: p.hash || '' };
        } else if (CHAT_MD.test(path) && !f.folder && !(Number(f.size) > MAX_BYTES)) remote.set(path, f);
      }
    }
  }
  await fs.kvSet('chat_pictures', pictures);   // fetched when a chat that shows them is opened (fetchChatPicture)
  const local = fs.under('.kalamo/chats').filter((e) => e.kind === 'file' && CHAT_MD.test(e.path));
  for (const p of new Set([...remote.keys(), ...local.map((e) => e.path)])) {
    const e = fs.get(p);
    const r = remote.get(p) || null;
    const same = e && r && e.base && e.base.id === r.id && (r.hash || '') === (e.base.md5 || '');
    if (e && r && e.dirty && !same && e.base) {
      // continued on the phone AND changed on the desktop: the cloud's version stays, the phone's becomes a chat of its own
      const theirs = await P.downloadText(r.id);
      if (theirs === e.text) { await fs.markSynced(p, { id: r.id, md5: r.hash || '' }, e.rev); continue; }
      const mine = e.text;
      await fs.write(p, theirs, { synced: true, base: { id: r.id, md5: r.hash || '' } });
      const copyId = fs.baseName(p).replace(/-[0-9a-f]{4}\.md$/, '') + '-' + Array.from(crypto.getRandomValues(new Uint8Array(2)), (b) => b.toString(16).padStart(2, '0')).join('');
      const copy = mine.replace(/("id":\s*")[^"]*(")/, `$1${copyId}$2`).replace(/^# (.*)$/m, (_, t) => `# ${t} (phone copy)`);
      await fs.write(`.kalamo/chats/${copyId}.md`, copy);
      status.conflicts.push({ kind: 'copy', path: p, copy: `.kalamo/chats/${copyId}.md` });
      continue;
    }
    if (CHAT_MD.test(p)) await syncFile(p, r, ids, true);
  }
}

/** A picture of a chat that came from the desktop: download it now (null when it is not in the cloud or offline). */
export async function fetchChatPicture(file) {
  const path = `.kalamo/chats/pictures/${file}`;
  const have = fs.get(path);
  if (have && have.blob) return have;
  const r = (fs.kvGet('chat_pictures', {}) || {})[file];
  const cloud = provider();
  if (!r || !cloud || !navigator.onLine || !cloud.signedIn()) return null;
  try {
    const blob = await cloud.downloadBlob(r.id, r.mime);
    return await fs.write(path, { blob, mime: r.mime }, { synced: true, base: { id: r.id, md5: r.md5 } });
  } catch (e) { return null; }
}

// ---------- .kalamo/ai (prompts, collections) ----------
async function syncAi(kalamo, rootId, ids) {
  let remote = new Map();
  if (kalamo) {
    ids.set('.kalamo', kalamo.id);
    const ai = (await P.children(kalamo.id)).find((f) => f.name === 'ai' && f.folder);
    if (ai) {
      ids.set('.kalamo/ai', ai.id);
      for (const f of await P.children(ai.id)) if (AI_FILES.includes(f.name) && !f.folder) remote.set(`.kalamo/ai/${f.name}`, f);
    }
  }
  const local = fs.under('.kalamo/ai').filter((e) => e.kind === 'file' && syncablePath(e.path));
  const paths = new Set([...remote.keys(), ...local.map((e) => e.path)]);
  for (const p of paths) await syncFile(p, remote.get(p) || null, ids, true);
}

// ---------- one project ----------
async function listRemote(pid, folder) {
  const out = new Map();   // rel -> drive file
  const queue = [['', folder]];
  while (queue.length) {
    const [rel, id] = queue.shift();
    for (const f of await P.children(id)) {
      const crel = rel ? `${rel}/${f.name}` : f.name;
      if (f.folder) {
        if (crel === '.kalamo') { out.set(crel, f); queue.push([crel, f.id]); continue; }
        if (!syncableInProject(crel)) continue;
        if (out.has(crel)) continue;   // two folders with the same name: the first one is used
        out.set(crel, f);
        queue.push([crel, f.id]);
      } else if (f.skip) {
        continue;   // Google Docs, OneNote...: not Kalamo files
      } else if (syncableInProject(crel) && wantedFile(f.name, f.size) && !out.has(crel)) {
        out.set(crel, f);
      }
    }
  }
  return out;
}

async function syncTree(pid, folder, ids) {
  if (!folder) folder = await folderId(pid, ids, true);
  ids.set(pid, folder);
  const remote = await listRemote(pid, folder);
  const top = fs.get(pid);
  if (!top) await fs.mkdirp(pid, { synced: true });
  if (!fs.get(pid).base) await fs.markSynced(pid, { id: folder }, fs.get(pid).rev);
  // folders first, parents before children
  const localFolders = fs.under(pid).filter((e) => e.kind === 'folder' && e.path !== pid && syncableInProject(e.path.slice(pid.length + 1)));
  const folderRels = new Set([...[...remote].filter(([, f]) => f.folder).map(([r]) => r),
    ...localFolders.map((e) => e.path.slice(pid.length + 1))]);
  for (const rel of [...folderRels].sort((a, b) => a.split('/').length - b.split('/').length)) {
    const path = `${pid}/${rel}`;
    const r = remote.get(rel);
    const l = fs.get(path);
    if (r && r.folder) {
      ids.set(path, r.id);
      if (!l) await fs.mkdirp(path, { synced: true });
      const now = fs.get(path);
      if (now && (!now.base || now.base.id !== r.id)) await fs.markSynced(path, { id: r.id }, now.rev);
    } else if (l && l.kind === 'folder') {
      const dirty = fs.under(path).some((x) => x.dirty);
      if (l.base && l.base.id && !dirty) {
        await fs.remove(path, { fromDrive: true });   // deleted on the desktop
      } else {
        const parent = await folderId(fs.parent(path), ids, true);
        const f = await P.createFolder(fs.baseName(path), parent);
        ids.set(path, f.id);
        await fs.markSynced(path, { id: f.id }, fs.get(path).rev);
      }
    }
  }
  // files
  const localFiles = fs.under(pid).filter((e) => e.kind === 'file' && syncableInProject(e.path.slice(pid.length + 1)));
  const fileRels = new Set([...[...remote].filter(([, f]) => !f.folder).map(([r]) => r),
    ...localFiles.map((e) => e.path.slice(pid.length + 1))]);
  // the locks first, so a document locked on the desktop is known before the phone's changes to it would go up
  const before = lockSet(pid);
  if (fileRels.has(LOCKS)) {
    fileRels.delete(LOCKS);
    const r = remote.get(LOCKS);
    await syncFile(`${pid}/${LOCKS}`, r && !r.folder ? r : null, ids, false);
  }
  const lockedThere = new Set([...lockSet(pid)].filter((x) => !before.has(x)));
  const orderedRels = [...fileRels];
  if (pid === priorityProject && priorityDoc && fileRels.has(priorityDoc)) {
    const idx = orderedRels.indexOf(priorityDoc);
    if (idx > 0) { orderedRels.splice(idx, 1); orderedRels.unshift(priorityDoc); }
  }
  const total = orderedRels.length;
  let done = 0;
  progress(pid, 0, total, true);
  for (const rel of orderedRels) {
    const r = remote.get(rel);
    await syncFile(`${pid}/${rel}`, r && !r.folder ? r : null, ids, false, lockedThere.has(rel));
    progress(pid, ++done, total, done === total);
  }
}

/**
 * Push dirty files from any OTHER cloud-linked library that the user left with unsaved cloud edits,
 * opening its IndexedDB directly in the background without disturbing the active library's UI or DB.
 */
async function flushOtherLibraries(gen) {
  const queue = fs.kvGet('bg_sync_libs', []);
  if (!Array.isArray(queue) || !queue.length) return;
  const activeId = fs.kvGet('active_library_id', 'default') || 'default';
  const libs = fs.kvGet('mobile_libraries', []);
  if (!Array.isArray(libs)) return;
  const remaining = [];
  for (const libId of queue) {
    if (gen !== syncGen) { remaining.push(libId); continue; }
    if (libId === activeId) continue;
    const entry = libs.find((x) => x.id === libId);
    const kv = entry?.kv || {};
    const prov = PROVIDERS[kv.storage];
    const folder = prov ? kv[prov.folderKey] : null;
    if (!prov || !folder || !prov.signedIn()) continue;
    if (findCloudFolderConflict(prov.key, folder.id, libId)) continue;
    try {
      const dbName = (!libId || libId === 'default') ? 'kalamo-mobile' : `kalamo-mobile-lib-${libId}`;
      const odb = await new Promise((resolve, reject) => {
        const r = indexedDB.open(dbName, 1);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      try {
        const all = await new Promise((resolve, reject) => {
          const t = odb.transaction(['entries'], 'readonly');
          const req = t.objectStore('entries').getAll();
          req.onsuccess = () => resolve(req.result || []);
          req.onerror = () => reject(req.error);
        });
        const dirtyFiles = all.filter((e) => e && e.kind === 'file' && e.dirty && syncablePath(e.path));
        if (dirtyFiles.length) {
          const dirCache = new Map([['', folder.id]]);
          const ensureRemoteDir = async (dirPath) => {
            if (dirCache.has(dirPath)) return dirCache.get(dirPath);
            const par = dirPath.includes('/') ? dirPath.slice(0, dirPath.lastIndexOf('/')) : '';
            const name = dirPath.slice(dirPath.lastIndexOf('/') + 1);
            const pid = await ensureRemoteDir(par);
            const kids = await prov.children(pid, true);
            let f = kids.find((k) => k.name === name);
            if (!f) f = await prov.createFolder(name, pid);
            dirCache.set(dirPath, f.id);
            return f.id;
          };
          for (const e of dirtyFiles) {
            if (gen !== syncGen) break;
            const parPath = e.path.includes('/') ? e.path.slice(0, e.path.lastIndexOf('/')) : '';
            const name = e.path.slice(e.path.lastIndexOf('/') + 1);
            const content = e.blob || e.text || '';
            let uploaded;
            if (e.base && e.base.id) {
              uploaded = await prov.update(e.base.id, name, content);
            } else {
              const parId = await ensureRemoteDir(parPath);
              uploaded = await prov.upload(name, parId, content);
            }
            const updated = { ...e, dirty: false, base: { id: uploaded.id, md5: uploaded.hash || '' } };
            await new Promise((resolve, reject) => {
              const t = odb.transaction(['entries'], 'readwrite');
              t.objectStore('entries').put(updated);
              t.oncomplete = () => resolve();
              t.onerror = () => reject(t.error);
            });
          }
        }
      } finally {
        odb.close();
      }
    } catch (e) {
      remaining.push(libId);
    }
  }
  await fs.kvSet('bg_sync_libs', remaining);
}

// Paths whose new upload found the name taken (OneDrive) during this syncNow
const taken = new Set();
const { pull, push, syncFile } = createReconciler({
  getProvider: () => P,
  folderId,
  status,
  taken,
  markAgain: () => { again = true; },
  getLineage: () => lineageCtx,
});

/** Leaving a cloud folder for a different one (or another service): forget which cloud files the phone's copy
 * matched (nothing is deleted). */
export async function forgetDrive() {
  await fs.forgetBase();
  await fs.kvSet('remote_projects', []);
  await fs.kvSet('deep', []);
}
