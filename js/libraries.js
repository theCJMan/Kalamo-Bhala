// Mobile Multiple Libraries & Library Switcher (B35):
// - Default library stays in 'kalamo-mobile' IndexedDB (100% backwards-compatible)
// - Additional libraries each use their own isolated IndexedDB ('kalamo-mobile-lib-<id>')
// - Cancels/resets in-flight sync BEFORE switching DBs so libraries can NEVER mix
// - Supports copying prompts & model collections (.kalamo/ai/*) when creating a new library
import { h, icon, button, toast, ask, sheet, confirmSheet } from './util.js';
import * as fs from './vfs.js';
import { PROVIDERS, providerFor, findCloudFolderConflict } from './storage.js';
import { chooseCloudFolder } from './setup.js';
import { applyLook } from './settings.js';
import * as sync from './sync.js';
import * as ai from './ai.js';

const SYNC_KV_KEYS = [
  'storage', 'drive_folder', 'onedrive_folder', 'dropbox_folder',
  'ops', 'synced_with', 'remote_projects', 'deep', 'last_sync', 'projects_sort', 'sync_lineage',
];
const DUPLICABLE_KV_KEYS = [
  'openrouter_key', 'openrouter_key_how',
  'provider_key_openai', 'provider_key_anthropic', 'provider_key_google', 'provider_key_xai',
  'scheme', 'theme', 'text_size',
  'spellcheck', 'spell_lang',
  'tools_math', 'tools_sci', 'tools_graph', 'tools_draw',
  'chat_context', 'chat_model', 'import_model', 'picture_model', 'picture_count',
];
const LIB_KV_KEYS = [...SYNC_KV_KEYS, ...DUPLICABLE_KV_KEYS];
const AI_COPY_FILES = ['.kalamo/ai/prompts.json', '.kalamo/ai/collections.json', '.kalamo/ai/standard.json'];

function snapshotCurrentKv() {
  const snap = {};
  for (const k of LIB_KV_KEYS) {
    const v = fs.kvGet(k, undefined);
    if (v !== undefined && v !== null) snap[k] = v;
  }
  return snap;
}

function defaultLibName() {
  const mode = fs.kvGet('storage', null);
  const p = providerFor(mode);
  const f = p ? fs.kvGet(p.folderKey, null) : null;
  if (f && f.name) return f.name.replace(/_CloudSync$/i, '') || f.name;
  return 'Default Library';
}

function rawList() {
  const saved = fs.kvGet('mobile_libraries', null);
  const list = Array.isArray(saved) ? saved.map((x) => ({ ...x })) : [];
  if (!list.length) {
    list.unshift({ id: 'default', name: defaultLibName(), kv: snapshotCurrentKv() });
  }
  return list;
}

export function activeLibraryId() {
  return fs.kvGet('active_library_id', 'default') || 'default';
}

export function listLibraries() {
  const curId = activeLibraryId();
  return rawList().map((lib) => {
    const kv = lib.id === curId ? snapshotCurrentKv() : (lib.kv || {});
    const st = kv.storage || 'phone';
    const p = providerFor(st);
    const folder = p ? (kv[p.folderKey] || null) : null;
    return {
      id: lib.id,
      name: lib.name || 'Library',
      storage: st,
      providerLabel: p ? p.short : 'On phone',
      folderName: folder?.name || '',
      active: lib.id === curId,
    };
  });
}

export function activeLibrary() {
  return listLibraries().find((x) => x.active) || listLibraries()[0];
}

export async function switchLibrary(id) {
  const curId = activeLibraryId();
  const list = rawList();
  const target = list.find((x) => x.id === id);
  if (!target) throw new Error('Library not found.');
  if (id === curId) return target;

  // 0. If the library we are leaving is cloud-linked and has dirty edits, queue it for background flush!
  const leavingProv = providerFor(fs.kvGet('storage', null));
  if (leavingProv && leavingProv.signedIn() && fs.kvGet(leavingProv.folderKey, null)) {
    const hasDirty = fs.all().some((e) => e.kind === 'file' && e.dirty);
    if (hasDirty) {
      const q = new Set(fs.kvGet('bg_sync_libs', []));
      q.add(curId);
      await fs.kvSet('bg_sync_libs', [...q]);
    }
  }

  // 1. Stop any in-flight sync from the old library BEFORE touching kv or IndexedDB
  await sync.resetForLibrarySwitch();

  // 2. Save old library's per-library kv snapshot
  const curEntry = list.find((x) => x.id === curId);
  if (curEntry) curEntry.kv = snapshotCurrentKv();
  await fs.kvSet('mobile_libraries', list);

  // 3. Apply target library's per-library kv snapshot cleanly (clears old remote_projects, deep, folder, etc.)
  const nextKv = target.kv || {};
  for (const k of LIB_KV_KEYS) {
    if (k in nextKv && nextKv[k] !== undefined && nextKv[k] !== null) await fs.kvSet(k, nextKv[k]);
    else await fs.kvDel(k);
  }
  await fs.kvSet('active_library_id', id);

  // 4. Switch isolated IndexedDB entries store, apply appearance & reload AI prompts/collections
  await fs.switchEntriesDb(id);
  applyLook();
  await ai.loadLibrary().catch(() => {});

  // 5. Trigger sync ONLY if the target library is cloud-linked
  const p = providerFor(fs.kvGet('storage', null));
  if (p && p.signedIn() && fs.kvGet(p.folderKey, null)) {
    sync.syncNow().catch(() => {});
  }
  return target;
}

export async function addLibrary({ name, storage = 'phone', folder = null, copyAll = true }) {
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new Error('Library name cannot be empty.');

  // Snapshot ALL duplicable settings + AI prompts & model collections before switching
  const curSnap = snapshotCurrentKv();
  const aiBackup = [];
  if (copyAll) {
    for (const path of AI_COPY_FILES) {
      const txt = fs.read(path);
      if (txt != null) aiBackup.push([path, txt]);
    }
  }

  const list = rawList();
  const curId = activeLibraryId();
  const curEntry = list.find((x) => x.id === curId);
  if (curEntry) curEntry.kv = curSnap;

  const id = 'lib_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  const kv = { storage: storage || 'phone', ops: [], remote_projects: [], deep: [] };
  if (copyAll) {
    for (const k of DUPLICABLE_KV_KEYS) {
      if (k in curSnap && curSnap[k] !== undefined && curSnap[k] !== null) kv[k] = curSnap[k];
    }
  }
  const p = providerFor(storage);
  if (p && folder) {
    const conflict = findCloudFolderConflict(p.key, folder.id);
    if (conflict) {
      throw new Error(`That ${p.short} folder is already used by library "${conflict.name}". Each library must use its own separate Cloud Sync folder.`);
    }
    kv[p.folderKey] = folder;
    kv.synced_with = `${p.key}:${folder.id}`;
  }
  list.push({ id, name: cleanName, kv });
  await fs.kvSet('mobile_libraries', list);
  await switchLibrary(id);

  // Write copied prompts & model collections into the new isolated library DB
  if (aiBackup.length) {
    for (const [path, txt] of aiBackup) {
      await fs.write(path, txt);
    }
    await ai.loadLibrary().catch(() => {});
  }
  return { id, name: cleanName };
}

export async function renameLibrary(id, newName) {
  const clean = String(newName || '').trim();
  if (!clean) throw new Error('Library name cannot be empty.');
  const list = rawList();
  const target = list.find((x) => x.id === id);
  if (!target) throw new Error('Library not found.');
  target.name = clean;
  await fs.kvSet('mobile_libraries', list);
}

export async function removeLibrary(id) {
  if (id === activeLibraryId()) throw new Error('Switch to another library before removing this one.');
  const cur = rawList();
  if (cur.length <= 1) throw new Error('You must keep at least one library.');
  const list = cur.filter((x) => x.id !== id);
  await fs.kvSet('mobile_libraries', list);
  const bg = fs.kvGet('bg_sync_libs', []);
  if (Array.isArray(bg) && bg.includes(id)) await fs.kvSet('bg_sync_libs', bg.filter((x) => x !== id));
  await fs.deleteLibraryDb(id);
}

function openAddLibrarySheet({ onAdded } = {}) {
  const nameInput = h('input', { type: 'text', placeholder: 'e.g. Work Library', autocomplete: 'off' });
  const storageSel = h('select', { 'aria-label': 'Cloud sync storage' },
    h('option', { value: 'phone' }, 'On this phone only'),
    ...Object.values(PROVIDERS).filter((p) => p.configured()).map((p) =>
      h('option', { value: p.key }, `${p.label}${p.signedIn() ? '' : ' (sign in first)'}`)));
  let chosenFolder = null;
  const folderLabel = h('span', { class: 'muted small' }, 'No cloud folder chosen yet.');
  const pickBtn = button([icon('folder'), 'Choose cloud folder…'], async () => {
    const p = providerFor(storageSel.value);
    if (!p) return;
    if (!p.signedIn()) { toast(`Sign in to ${p.label} first in Settings → Start & storage.`, 'error'); return; }
    const f = await chooseCloudFolder(p);
    if (!f) return;
    const conflict = findCloudFolderConflict(p.key, f.id);
    if (conflict) {
      errEl.textContent = `That ${p.short} folder is already used by library "${conflict.name}". Choose or create a separate Cloud Sync folder.`;
      return;
    }
    errEl.textContent = '';
    chosenFolder = f;
    folderLabel.textContent = `Folder: ${f.name}`;
    if (!nameInput.value.trim()) nameInput.value = f.name.replace(/_CloudSync$/i, '') || f.name;
  });
  const cloudRow = h('div', { class: 'field hidden' }, h('label', {}, 'Cloud Sync folder'), pickBtn, folderLabel);
  storageSel.addEventListener('change', () => {
    chosenFolder = null;
    folderLabel.textContent = 'No cloud folder chosen yet.';
    cloudRow.classList.toggle('hidden', storageSel.value === 'phone');
  });

  const copyCb = h('input', { type: 'checkbox', checked: true });
  const errEl = h('p', { class: 'note', style: { color: 'var(--danger)', minHeight: '1.2em' } }, '');

  const s = sheet({
    title: 'New Library',
    body: h('div', { style: { padding: '0 16px', display: 'flex', flexDirection: 'column', gap: '12px' } },
      h('div', { class: 'field' }, h('label', {}, 'Library name'), nameInput),
      h('div', { class: 'field' }, h('label', {}, 'Storage / Cloud Sync'), storageSel),
      cloudRow,
      h('label', { class: 'check' }, copyCb, h('span', {}, 'Duplicate ALL settings, AI keys, tools, appearance, prompts & models from current library')),
      errEl),
    actions: [
      button('Cancel', () => s.close('done'), 'ghost'),
      button('Create Library', async () => {
        const name = nameInput.value.trim();
        const st = storageSel.value;
        errEl.textContent = '';
        if (!name) { errEl.textContent = 'Enter a library name.'; nameInput.focus(); return; }
        if (st !== 'phone' && !chosenFolder) { errEl.textContent = 'Choose a cloud folder first (or switch storage to On this phone only).'; return; }
        try {
          await addLibrary({ name, storage: st, folder: chosenFolder, copyAll: copyCb.checked });
          s.close('done');
          toast(chosenFolder ? `Added "${name}" (${chosenFolder.name}).` : `Created "${name}" on this phone.`);
          if (onAdded) onAdded();
        } catch (e) { errEl.textContent = e.message; }
      }, 'primary'),
    ],
  });
  nameInput.focus();
}

export function openLibrariesSheet({ onSwitched } = {}) {
  const listEl = h('div', { class: 'list' });

  function draw() {
    const libs = listLibraries();
    listEl.replaceChildren(...libs.map((lib) => {
      const sub = lib.folderName ? `${lib.providerLabel} · ${lib.folderName}` : lib.providerLabel;
      const rowMain = h('button', {
        type: 'button',
        class: 'item lib-sheet-main' + (lib.active ? ' active' : ''),
        onclick: async () => {
          if (lib.active) { s.close('done'); return; }
          try {
            await switchLibrary(lib.id);
            s.close('done');
            toast(`Switched to "${lib.name}".`);
            if (onSwitched) onSwitched(lib);
          } catch (e) { toast(e.message, 'error'); }
        },
      },
      icon('folder'),
      h('div', { class: 't' }, h('b', {}, (lib.active ? '✓ ' : '') + lib.name), h('span', {}, sub)));

      const renBtn = h('button', {
        type: 'button',
        class: 'icon-btn',
        'aria-label': `Rename ${lib.name}`,
        onclick: async () => {
          const next = await ask('Rename library', { value: lib.name, okLabel: 'Save' });
          if (!next || next.trim() === lib.name) return;
          try { await renameLibrary(lib.id, next); draw(); toast(`Renamed to "${next.trim()}".`); if (lib.active && onSwitched) onSwitched(lib); }
          catch (e) { toast(e.message, 'error'); }
        },
      }, icon('edit'));

      const rmBtn = (!lib.active && libs.length > 1) ? h('button', {
        type: 'button',
        class: 'icon-btn',
        'aria-label': `Remove ${lib.name}`,
        onclick: async () => {
          const ok = await confirmSheet('Remove library from phone?',
            `Remove "${lib.name}" from this phone? Any files in ${lib.providerLabel} are NOT deleted.`, 'Remove', true);
          if (!ok) return;
          try { await removeLibrary(lib.id); draw(); toast(`Removed "${lib.name}" from phone.`); }
          catch (e) { toast(e.message, 'error'); }
        },
      }, icon('trash')) : null;

      return h('div', { class: 'lib-sheet-row' }, rowMain, renBtn, rmBtn);
    }));
  }

  const s = sheet({
    title: 'Libraries',
    body: h('div', {},
      h('p', { class: 'note', style: { padding: '0 16px 8px' } }, 'Switch between your writing libraries or link another _CloudSync folder from Google Drive, OneDrive, or Dropbox.'),
      listEl),
    actions: [
      button([icon('plus'), 'New library'], () => {
        s.close('done');
        openAddLibrarySheet({ onAdded: onSwitched });
      }, 'primary'),
      button('Close', () => s.close('done'), 'ghost'),
    ],
  });
  draw();
}
