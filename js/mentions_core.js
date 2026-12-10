// Shared pure "@" mention helpers for Desktop (kalamo/static/js/mentions.js) and Mobile (mobile/js/mentions.js).
// No DOM, no server calls, no storage access.

export const stripDocExt = (p) => String(p || '').replace(/\.(md|txt)$/i, '');

/** Sort projects so the open project comes first, then the rest alphabetically by title. */
export function sortProjects(projects, currentPid) {
  return [...projects].sort((a, b) => (a.id === currentPid ? -1 : b.id === currentPid ? 1 : a.title.localeCompare(b.title)));
}

/** The whole-project candidate entry for a project. */
export function projectCandidate(p, currentPid) {
  return { label: '@' + p.id, project: p.id, path: '', type: 'project', words: p.words, here: p.id === currentPid };
}

/** Walk a project's tree children and return its file/folder mention candidates. */
export function treeCandidates(p, children, currentPid) {
  const out = [];
  const here = p.id === currentPid;
  const walk = (kids) => {
    for (const c of kids || []) {
      const rel = stripDocExt(c.path);
      const type = c.type === 'folder' ? 'folder' : 'file';
      if (here) out.push({ label: '@/' + rel, project: p.id, path: c.path, type, words: c.words, here });
      out.push({ label: `@${p.id}/${rel}`, project: p.id, path: c.path, type, words: c.words, here: false, other: here });
      if (c.type === 'folder') walk(c.children);
    }
  };
  walk(children);
  return out;
}

/** Find the references in a message: at every "@" (at the start or after a space or bracket), the longest known name. */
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

/** "@/…" or "@Something" that did not match anything: to warn the user before sending. */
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

/** Collect every file path under a referenced project or folder in binder order. */
export function collectTreeFiles(tree, ref) {
  if (!tree) return [];
  const find = (kids) => {
    for (const c of kids || []) {
      if (c.path === ref.path) return c;
      const x = find(c.children);
      if (x) return x;
    }
    return null;
  };
  const start = ref.type === 'project' ? tree : (tree.path === ref.path ? tree : find(tree.children));
  const files = [];
  const walk = (n) => {
    if (n.type === 'file') { files.push(n.path); return; }
    for (const c of n.children || []) walk(c);
  };
  if (start) walk(start);
  return files;
}

/** Filter candidates matching the typed "@..." query (at most `limit` results). */
export function filterCandidates(candidates, query, limit = 60) {
  const q = String(query || '').toLowerCase();
  const words = q.replace(/^@\/?/, '').split(/\s+/).filter(Boolean);
  return candidates.filter((c) => !c.other && (q === '@' || q === '@/' ? true : words.every((w) => c.label.toLowerCase().includes(w)))).slice(0, limit);
}

/** Insert a picked candidate into a text value at [start, cursor), returning { value, pos }. */
export function applyMentionPick(value, start, cursor, c) {
  const before = value.slice(0, start);
  const after = value.slice(cursor);
  const ins = c.label + (c.type === 'folder' ? '/' : ' ');
  const next = before + ins + after.replace(/^\s+/, (s) => (c.type === 'folder' ? '' : s.slice(1)));
  return { value: next, pos: before.length + ins.length };
}

/** True when typing "@" at `pos` (after the newly typed char) should open the mention picker. */
export const isMentionTrigger = (value, pos) => value[pos - 1] === '@' && (pos === 1 || /[\s([{"'“‘]/.test(value[pos - 2]));

/** True while an open mention query remains valid. */
export const isMentionQueryValid = (query) => query.startsWith('@') && !/\s\s|\n/.test(query);
