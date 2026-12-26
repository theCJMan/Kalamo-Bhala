// Shared quick actions for the binder "+" (New) menu, binder "↓" (Import) menu,
// and the empty-project / empty-folder editor screen, plus auto-naming helpers for new documents.
// Initially ordered alphabetically; as the user selects actions, most-selected float to the top.
import * as fs from './vfs.js';
import { cleanName } from './util.js';

const USAGE_KEY = 'quick_action_counts';
const NEW_USAGE_KEY = 'new_action_counts';
const IMPORT_USAGE_KEY = 'import_action_counts';

// Empty-state 5 actions (alphabetical)
export const QUICK_ACTIONS = [
  { id: 'camera', label: 'Camera', icon: 'camera' },
  { id: 'dictate', label: 'Dictate', icon: 'mic' },
  { id: 'document', label: 'Document', icon: 'doc' },
  { id: 'folder', label: 'Folder', icon: 'folder' },
  { id: 'import', label: 'Import', icon: 'down' },
];

// Binder "+" (New) 4 actions (alphabetical, NO Import button)
export const NEW_ACTIONS = [
  { id: 'camera', label: 'New from Camera', icon: 'camera' },
  { id: 'dictate', label: 'New Dictation', icon: 'mic' },
  { id: 'document', label: 'New Document', icon: 'doc' },
  { id: 'folder', label: 'New Folder', icon: 'folder' },
];

// Binder "↓" (Import) 5 actions (alphabetical, NO second Import button)
export const IMPORT_ACTIONS = [
  { id: 'audio', label: 'Import Audio File', icon: 'mic' },
  { id: 'camera', label: 'Import from Camera', icon: 'camera' },
  { id: 'document', label: 'Import Document', icon: 'doc' },
  { id: 'folder', label: 'Import Folder', icon: 'folder' },
  { id: 'image', label: 'Import Image', icon: 'image' },
];

function sortByUsage(list, key) {
  const counts = fs.kvGet(key, {}) || {};
  return [...list].sort((a, b) => {
    const diff = (Number(counts[b.id]) || 0) - (Number(counts[a.id]) || 0);
    return diff !== 0 ? diff : a.label.localeCompare(b.label);
  });
}

function bumpUsage(key, id) {
  const counts = { ...(fs.kvGet(key, {}) || {}) };
  counts[id] = (Number(counts[id]) || 0) + 1;
  fs.kvSet(key, counts);
}

export const sortedQuickActions = () => sortByUsage(QUICK_ACTIONS, USAGE_KEY);
export const recordQuickAction = (id) => bumpUsage(USAGE_KEY, id);

export const sortedNewActions = () => sortByUsage(NEW_ACTIONS, NEW_USAGE_KEY);
export const recordNewAction = (id) => bumpUsage(NEW_USAGE_KEY, id);

export const sortedImportActions = () => sortByUsage(IMPORT_ACTIONS, IMPORT_USAGE_KEY);
export const recordImportAction = (id) => bumpUsage(IMPORT_USAGE_KEY, id);

/** Next available 4-digit document number ("0001", "0002", ...) inside pid/parent. */
export function nextNumberedName(pid, parent) {
  const dir = parent ? `${pid}/${parent}` : pid;
  for (let n = 1; n < 10000; n++) {
    const stem = String(n).padStart(4, '0');
    if (!fs.exists(`${dir}/${stem}.md`) && !fs.exists(`${dir}/${stem}.txt`)) return stem;
  }
  return String(Date.now()).slice(-4);
}

/** Extract the first 3 plain words from markdown (ignoring images, links, and formatting). */
export function extractFirstThreeWords(md) {
  let s = String(md || '');
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ');
  s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  s = s.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ');
  s = s.replace(/```[\s\S]*?```/g, ' ').replace(/\$\$[\s\S]*?\$\$/g, ' ');
  s = s.replace(/[#*_`~>|]/g, ' ');
  const words = s.trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  if (!words.length) return '';
  const raw = words.slice(0, 3).join(' ');
  try {
    return cleanName(raw).slice(0, 60).trim();
  } catch (e) {
    return raw.replace(/[\\/:*?"<>|]+/g, '').slice(0, 60).trim();
  }
}

/** Return the total count of real words in markdown (ignoring images). */
export function countPlainTextWords(md) {
  let s = String(md || '');
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_`~>|]/g, ' ');
  return s.trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}
