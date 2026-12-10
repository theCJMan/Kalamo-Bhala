// File-level sync reconciliation and conflict/metadata merge helpers for Mobile PWA sync.
import * as fs from './vfs.js';
import { CloudError } from './cloud.js';
import { isDoc, docTitle } from './util.js';

export const LOCKS = '.kalamo/locks.json';
export const PICTURE = /\.(png|jpe?g|gif|webp|svg)$/i;
export const PICTURE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
export const pictureMime = (name) => (PICTURE.test(name) ? PICTURE_TYPES[name.split('.').pop().toLowerCase()] : '');
export const isText = (name) => isDoc(name) || name.endsWith('.json');

/** versions.json of both sides together: every version either side has, newest first (ids are times). */
export function mergeVersions(theirs, mine) {
  let a = [], b = [];
  try { a = JSON.parse(theirs || '[]'); } catch (e) { a = []; }
  try { b = JSON.parse(mine || '[]'); } catch (e) { b = []; }
  if (!Array.isArray(a)) a = [];
  if (!Array.isArray(b)) b = [];
  const byId = new Map();
  for (const v of [...a, ...b]) if (v && typeof v.id === 'string' && !byId.has(v.id)) byId.set(v.id, v);
  return [...byId.values()].sort((x, y) => (x.id < y.id ? 1 : x.id > y.id ? -1 : 0));
}

export function lockSet(pid) {
  try { const j = JSON.parse(fs.read(`${pid}/${LOCKS}`) || '{}'); return new Set(Array.isArray(j.files) ? j.files : []); } catch (e) { return new Set(); }
}

export function conflictName(path) {
  const d = new Date();
  const p = (x) => String(x).padStart(2, '0');
  const when = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}`;
  const name = fs.baseName(path);
  const ext = (name.match(/\.(md|txt)$/i) || ['.md'])[0];
  let out = `${fs.parent(path)}/${docTitle(name)} (phone copy ${when})${ext}`;
  for (let n = 2; fs.exists(out); n++) out = `${fs.parent(path)}/${docTitle(name)} (phone copy ${when} ${n})${ext}`;
  return out;
}

/** Put the phone copy right after the original in the binder. */
export async function addToOrder(copyPath, afterName) {
  const pid = copyPath.split('/')[0];
  const rel = copyPath.slice(pid.length + 1);
  const dirRel = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
  const op = `${pid}/.kalamo/order.json`;
  let o = {};
  try { o = JSON.parse(fs.read(op) || '{}'); } catch (e) { o = {}; }
  const list = o[dirRel] || [];
  const i = list.indexOf(afterName);
  const name = fs.baseName(copyPath);
  if (i >= 0) list.splice(i + 1, 0, name); else list.push(name);
  o[dirRel] = list;
  await fs.write(op, JSON.stringify(o, null, 2));
}

/** Binder order changed on both sides: Drive's order, plus what only the phone had at the end. */
export async function mergeOrder(path, theirs, mine) {
  let a = {}, b = {};
  try { a = JSON.parse(theirs); b = JSON.parse(mine); } catch (e) { return; }
  let changed = false;
  for (const [k, v] of Object.entries(b)) {
    const list = a[k] || [];
    for (const n of v) if (!list.includes(n)) { list.push(n); changed = true; }
    a[k] = list;
  }
  if (changed) await fs.write(path, JSON.stringify(a, null, 2));
  return changed;
}

/** Locks changed on both sides: every lock of both is kept. Returns merged JSON or null when Drive already has all. */
export function mergedLocks(theirs, mine) {
  let a, b;
  try { a = JSON.parse(theirs).files; b = JSON.parse(mine).files; } catch (e) { return null; }
  if (!Array.isArray(a) || !Array.isArray(b)) return null;
  const extra = b.filter((x) => typeof x === 'string' && !a.includes(x));
  if (!extra.length) return null;
  return JSON.stringify({ files: [...a, ...extra].sort() }, null, 2);
}

/** pictures.json changed on both sides: cloud's style + descriptions, plus phone-only picture descriptions. */
export async function mergePictures(path, theirs, mine) {
  let a = {}, b = {};
  try { a = JSON.parse(theirs); b = JSON.parse(mine); } catch (e) { return false; }
  if (!a || typeof a !== 'object' || !b || typeof b !== 'object') return false;
  const mp = b.pictures && typeof b.pictures === 'object' ? b.pictures : {};
  const tp = a.pictures && typeof a.pictures === 'object' ? a.pictures : {};
  let changed = false;
  for (const [k, v] of Object.entries(mp)) if (!(k in tp)) { tp[k] = v; changed = true; }
  if (!changed) return false;
  a.pictures = tp;
  await fs.write(path, JSON.stringify(a, null, 2));
  return true;
}

const LINEAGE_MAX = 40;

export async function sha256Text(str) {
  const bytes = new TextEncoder().encode(String(str ?? ''));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function mergeLineageChains(a, b, finalSha = '') {
  const out = [];
  for (const h of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (typeof h === 'string' && h && !out.includes(h)) out.push(h);
  }
  if (finalSha) {
    const idx = out.indexOf(finalSha);
    if (idx >= 0) out.splice(idx, 1);
    out.push(finalSha);
  }
  return out.slice(-LINEAGE_MAX);
}

export async function readRemoteLineage(P, kalamo) {
  if (!P || !kalamo) return {};
  try {
    const kids = await P.children(kalamo.id);
    const lf = kids.find((k) => !k.folder && k.name === 'sync-lineage.json');
    if (!lf) return {};
    const raw = JSON.parse(await P.downloadText(lf.id));
    return raw && typeof raw === 'object' ? raw : {};
  } catch (e) { return {}; }
}

export async function writeRemoteLineage(P, folderId, ids, data) {
  try {
    const kId = await folderId('.kalamo', ids, true);
    if (!kId) return;
    const kids = await P.children(kId);
    const lf = kids.find((k) => !k.folder && k.name === 'sync-lineage.json');
    const payload = JSON.stringify(data || {});
    if (lf) await P.update(lf.id, 'sync-lineage.json', payload);
    else await P.upload('sync-lineage.json', kId, payload);
  } catch (e) { /* best-effort */ }
}

export function createReconciler({ getProvider, folderId, status, taken, markAgain, getLineage }) {
  const recordSha = (path, sha) => {
    const ctx = getLineage ? getLineage() : null;
    if (!ctx || !sha) return;
    ctx.merged[path] = mergeLineageChains(ctx.local[path], ctx.remote[path], sha);
  };

  async function pull(path, r) {
    const P = getProvider();
    const name = fs.baseName(path);
    const mime = isText(name) ? '' : pictureMime(name) || r.mime;
    const data = isText(name) ? await P.downloadText(r.id) : { blob: await P.downloadBlob(r.id, mime), mime };
    await fs.write(path, data, { synced: true, base: { id: r.id, md5: r.hash || '' } });
    if (isText(name)) recordSha(path, await sha256Text(data));
  }

  async function push(path, e, r, ids, upOnly = false) {
    const P = getProvider();
    const content = e.text != null ? e.text : e.blob;
    const rev = e.rev;
    let f;
    if (r) f = await P.update(r.id, fs.baseName(path), content);
    else {
      try {
        f = await P.upload(fs.baseName(path), await folderId(fs.parent(path), ids, true), content);
      } catch (err) {
        if (!(err instanceof CloudError && err.status === 409)) throw err;
        if (taken.has(path)) throw new CloudError(`"${fs.baseName(path)}" is already in ${P.label} and could not be compared. Rename it on the phone.`, 409);
        taken.add(path);
        if (!upOnly) markAgain();
        return;
      }
    }
    await fs.markSynced(path, { id: f.id, md5: f.hash || '' }, rev);
    if (e.text != null) recordSha(path, await sha256Text(e.text));
  }

  async function syncFile(path, r, ids, meta, lockedThere = false) {
    const P = getProvider();
    const e = fs.get(path);
    if (!e && r) return pull(path, r);
    if (!e) return;
    if (e.kind !== 'file') return;
    if (!r) {
      if (e.base && e.base.id && !e.dirty) { await fs.remove(path, { fromDrive: true }); return; }
      return push(path, e, null, ids);
    }
    const sameFile = e.base && e.base.id === r.id;
    if (sameFile && (r.hash || '') === (e.base.md5 || '') && !(lockedThere && e.dirty)) {
      if (e.dirty) await push(path, e, r, ids);
      else if (e.text != null) recordSha(path, await sha256Text(e.text));
      return;
    }
    if (!e.dirty && (sameFile || !e.base)) {
      if (e.base || e.text == null) return pull(path, r);
    }
    if (isText(fs.baseName(path))) {
      const theirs = await P.downloadText(r.id);
      if (theirs === e.text) {
        await fs.markSynced(path, { id: r.id, md5: r.hash || '' }, e.rev);
        recordSha(path, await sha256Text(theirs));
        return;
      }
      const mine = e.text;
      const lockUnion = fs.baseName(path) === 'locks.json' ? mergedLocks(theirs, mine) : null;
      if (lockUnion != null) {
        await fs.write(path, lockUnion);
        await fs.markSynced(path, { id: r.id, md5: r.hash || '' }, -1);
        status.conflicts.push({ kind: 'settings', path });
        markAgain();
        return;
      }
      // Content-hash lineage fast-forward (owner, 9 Dec 2026): avoid conflict copies across Cloud X <-> Y switches
      if (!meta && !path.includes('/.kalamo/')) {
        const ctx = getLineage ? getLineage() : null;
        if (ctx) {
          const locSha = await sha256Text(mine);
          const remSha = await sha256Text(theirs);
          const remInLocal = (ctx.local[path] || []).includes(remSha);
          const locInRemote = (ctx.remote[path] || []).includes(locSha);
          if (remInLocal && !locInRemote && !lockedThere) {
            await push(path, e, r, ids);
            return;
          }
          if (locInRemote && !remInLocal) {
            await fs.write(path, theirs, { synced: true, base: { id: r.id, md5: r.hash || '' } });
            recordSha(path, remSha);
            return;
          }
        }
      }
      await fs.write(path, theirs, { synced: true, base: { id: r.id, md5: r.hash || '' } });
      recordSha(path, await sha256Text(theirs));
      if (meta || path.includes('/.kalamo/')) {
        if (fs.baseName(path) === 'order.json' && await mergeOrder(path, theirs, mine)) markAgain();
        if (fs.baseName(path) === 'pictures.json' && await mergePictures(path, theirs, mine)) markAgain();
        status.conflicts.push({ kind: 'settings', path });
        return;
      }
      const copy = conflictName(path);
      await fs.write(copy, mine);
      await addToOrder(copy, fs.baseName(path));
      status.conflicts.push({ kind: 'copy', path, copy, locked: lockedThere });
      markAgain();
    } else {
      await pull(path, r);
    }
  }

  return { pull, push, syncFile };
}

const normProvKey = (k) => (k === 'gdrive' ? 'drive' : String(k || '').trim().toLowerCase());

/** Write .kalamo/sync-heartbeat.json to the active cloud provider (best-effort). */
export async function writeHeartbeat(P, folderId, ids, extra = {}) {
  try {
    const kId = await folderId('.kalamo', ids, true);
    if (!kId) return;
    const kids = await P.children(kId);
    const hb = kids.find((k) => !k.folder && k.name === 'sync-heartbeat.json');
    const payload = JSON.stringify({
      provider: P.key === 'drive' ? 'gdrive' : P.key,
      label: P.label,
      device: 'phone',
      at: Date.now(),
      ...extra,
    });
    if (hb) await P.update(hb.id, 'sync-heartbeat.json', payload);
    else await P.upload('sync-heartbeat.json', kId, payload);
  } catch (e) { /* non-critical */ }
}

/** Write a handoff marker on oldP when switching this library from oldP -> newP so Desktop pauses & prompts. */
export async function writeHandoff(oldP, oldFolderId, newP, newFolderName = '') {
  if (!oldP || !oldFolderId || !newP || oldP.key === newP.key || !oldP.signedIn()) return;
  try {
    const kids = await oldP.children(oldFolderId);
    let kalamo = kids.find((k) => k.folder && k.name === '.kalamo');
    if (!kalamo) kalamo = await oldP.createFolder('.kalamo', oldFolderId);
    const kkids = await oldP.children(kalamo.id);
    const hb = kkids.find((k) => !k.folder && k.name === 'sync-heartbeat.json');
    const payload = JSON.stringify({
      provider: oldP.key === 'drive' ? 'gdrive' : oldP.key,
      label: oldP.label,
      device: 'phone',
      at: Date.now(),
      moved_to: newP.key === 'drive' ? 'gdrive' : newP.key,
      moved_to_label: newP.label,
      moved_to_folder: newFolderName || '',
    });
    if (hb) await oldP.update(hb.id, 'sync-heartbeat.json', payload);
    else await oldP.upload('sync-heartbeat.json', kalamo.id, payload);
  } catch (e) { /* best-effort */ }
}

async function readHeartbeat(Q, fid) {
  try {
    const kids = await Q.children(fid);
    const kalamo = kids.find((k) => k.folder && k.name === '.kalamo');
    if (!kalamo) return null;
    const hb = (await Q.children(kalamo.id)).find((k) => !k.folder && k.name === 'sync-heartbeat.json');
    if (!hb) return null;
    const j = JSON.parse(await Q.downloadText(hb.id));
    return j && (j.at || j.moved_to) ? j : null;
  } catch (e) { return null; }
}

/** Check if another device moved this library to another cloud (handoff marker) or has a newer sync heartbeat. */
export async function checkCloudMismatch(cur, curF, lastSync, providers, fsMod) {
  if (!cur || !navigator.onLine) return null;
  let curAt = Number(lastSync || 0);
  let curFp = '';
  if (curF?.id && cur.signedIn()) {
    const hb = await readHeartbeat(cur, curF.id);
    if (hb) {
      curFp = String(hb.fingerprint || '').trim();
      const movedKey = normProvKey(hb.moved_to);
      if (movedKey && movedKey !== cur.key) {
        const targetP = providers[movedKey] || null;
        const targetF = targetP ? fsMod.kvGet(targetP.folderKey, null) : null;
        return {
          reason: 'moved',
          latest: {
            provider: targetP || { key: movedKey, label: hb.moved_to_label || movedKey },
            folder: targetF,
            folderName: hb.moved_to_folder || targetF?.name || '',
            configured: !!(targetP && targetP.signedIn() && targetF?.id),
            at: Number(hb.at || 0),
          },
          current: cur,
        };
      }
      if (Number(hb.at || 0) > curAt) curAt = Number(hb.at);
    }
  }
  let best = null;
  for (const Q of Object.values(providers)) {
    if (Q.key === cur.key || !Q.configured() || !Q.signedIn()) continue;
    const f = fsMod.kvGet(Q.folderKey, null);
    if (!f?.id) continue;
    const hb = await readHeartbeat(Q, f.id);
    if (hb && normProvKey(hb.moved_to) === cur.key) continue;   // that cloud handed off to us
    const remFp = String(hb?.fingerprint || '').trim();
    if (curFp && remFp && curFp === remFp) continue;   // both clouds already hold identical content
    const at = hb ? Number(hb.at || 0) : 0;
    if (at > curAt + 5000 && (!best || at > best.at)) {
      best = { provider: Q, folder: f, folderName: f.name || '', configured: true, at };
    }
  }
  return best ? { reason: 'newer', latest: best, current: cur } : null;
}
