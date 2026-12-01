// Version history on the phone (lion, handoff row 6): the desktop's own history (kalamo/history.py) in
// <project>/.kalamo/history/<the document's path>/<id>.md plus versions.json, so versions made on either side show on
// both (the sync carries the .kalamo folder). The phone keeps versions the same way: every 10 minutes while a document
// changes, when another document is opened, before a restore, and "Save a version" with a note. Identical text is
// never kept twice in a row; old versions are thinned out as on the desktop. View any version and restore it: the
// current text is kept as a version first, so a restore can be undone.
import { h, sheet, button, toast, ask, confirmSheet, countWords, fmtWords } from './util.js';
import { createEditor } from '../vendor/kalamo-editor.js';
import * as fs from './vfs.js';
import * as L from './library.js';
import { fetchHistory } from './sync.js';

export const AUTO_GAP = 600;   // seconds between automatic versions of one document
const KEEP_ALL = 2 * 86400e3, KEEP_DAILY = 90 * 86400e3;
export const KINDS = { auto: 'Automatic', switch: 'When you opened another document', change: 'Before an AI change or Replace all',
  manual: 'Saved by you', restore: 'Before restoring an older version' };
const ID = /^\d{8}-\d{6}(-\d+)?$/;
const dir = (pid, rel) => `${pid}/.kalamo/history/${rel}`;
const load = (pid, rel) => { try { const v = JSON.parse(fs.read(`${dir(pid, rel)}/versions.json`) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
const store = (pid, rel, vs) => fs.write(`${dir(pid, rel)}/versions.json`, JSON.stringify(vs, null, 2));
const pad = (n) => String(n).padStart(2, '0');
const idOf = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
export const timeOf = (id) => { const m = /^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)/.exec(id || ''); return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : new Date(0); };
async function sha(text) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
}
const bytes = (text) => new TextEncoder().encode(text).length;

/** The document's versions, newest first: [{id, kind, note, words, label, time}] */
export function versions(pid, rel) {
  return load(pid, rel).filter((v) => ID.test(String(v.id || '')) && fs.exists(`${dir(pid, rel)}/${v.id}.md`))
    .map((v) => ({ ...v, label: KINDS[v.kind] || 'Automatic', time: timeOf(v.id) }));
}
export const readVersion = (pid, rel, vid) => (ID.test(vid || '') ? fs.read(`${dir(pid, rel)}/${vid}.md`) : null);

function thin(pid, rel, vs, now) {
  const keep = [], seen = new Set(), gone = [];
  for (const v of vs) {
    const t = timeOf(v.id), age = now - t;
    if (v.kind === 'manual' || v.note || age <= KEEP_ALL) { keep.push(v); continue; }
    let bucket;
    if (age <= KEEP_DAILY) bucket = `d${t.getFullYear()}-${t.getMonth()}-${t.getDate()}`;
    else { const d = new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())); const day = d.getUTCDay() || 7; d.setUTCDate(d.getUTCDate() + 4 - day);
      const y0 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1)); bucket = `w${d.getUTCFullYear()}-${Math.ceil(((d - y0) / 86400e3 + 1) / 7)}`; }
    if (seen.has(bucket)) { gone.push(v.id); continue; }
    seen.add(bucket); keep.push(v);
  }
  return { keep, gone };
}

/** Keep the document's current text as a version. Returns {saved, id?, reason?}. min_gap (seconds): not when the
 * newest version is younger. Nothing is kept when the text is the same as the newest version. */
export async function saveVersion(pid, rel, kind = 'manual', note = '', { minGap = 0, now = new Date() } = {}) {
  if (!rel || !/\.(md|txt)$/i.test(rel)) return { saved: false, reason: 'not a document' };
  const text = L.readDoc(pid, rel);
  if (text == null) return { saved: false, reason: 'gone' };
  if (!KINDS[kind]) kind = 'auto';
  note = String(note || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const vs = load(pid, rel);
  const hash = await sha(text);
  const newest = vs[0];
  if (newest && newest.hash === hash) {
    if (kind === 'manual' && note && !newest.note) { newest.note = note; newest.kind = 'manual'; await store(pid, rel, vs); return { saved: true, id: newest.id, named: true }; }
    return { saved: false, reason: 'same' };
  }
  if (minGap && newest && (now - timeOf(newest.id)) / 1000 < minGap) return { saved: false, reason: 'recent' };
  let vid = idOf(now);
  for (let n = 2; fs.exists(`${dir(pid, rel)}/${vid}.md`); n++) vid = `${idOf(now)}-${n}`;
  await fs.write(`${dir(pid, rel)}/${vid}.md`, text);
  vs.unshift({ id: vid, kind, note, words: countWords(text), hash, bytes: bytes(text) });
  const { keep, gone } = thin(pid, rel, vs, now);
  for (const g of gone) { try { await fs.remove(`${dir(pid, rel)}/${g}.md`); } catch (e) { /* already gone */ } }
  await store(pid, rel, keep);
  return { saved: true, id: vid };
}

/** Put an older version back as the document's text; the current text is kept as a version first. */
export async function restoreVersion(pid, rel, vid) {
  const old = readVersion(pid, rel, vid);
  if (old == null) throw new Error('That version is no longer kept.');
  await saveVersion(pid, rel, 'restore', '');
  await L.saveDoc(pid, rel, old);
  return old;
}

export async function deleteVersion(pid, rel, vid) {
  const vs = load(pid, rel);
  if (!vs.some((v) => v.id === vid)) throw new Error('Version not found.');
  await store(pid, rel, vs.filter((v) => v.id !== vid));
  try { await fs.remove(`${dir(pid, rel)}/${vid}.md`); } catch (e) { /* gone */ }
}

const when = (d) => {
  const today = new Date(); const y = new Date(today); y.setDate(today.getDate() - 1);
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (d.toDateString() === today.toDateString()) return `Today ${hm}`;
  if (d.toDateString() === y.toDateString()) return `Yesterday ${hm}`;
  return `${d.getDate()} ${d.toLocaleString('en', { month: 'short' })} ${d.getFullYear()} ${hm}`;
};

/**
 * The History sheet for the open document. opts: { pid, rel, title, flush() (save first), locked() -> bool,
 *   restored(text) (show it in the editor) }
 */
export async function openHistory(opts) {
  const { pid, rel } = opts;
  await opts.flush();
  const list = h('div', { class: 'list hist-list' });
  const cur = L.readDoc(pid, rel) || '';
  const paint = () => {
    const vs = versions(pid, rel);
    list.replaceChildren(...(vs.length ? vs.map((v) => h('button', { type: 'button', class: 'item hist-item', dataset: { id: v.id }, onclick: () => view(v) },
      h('div', { class: 't' }, h('b', {}, when(v.time)), h('span', {}, [v.note ? `“${v.note}”` : v.label, fmtWords(v.words)].join(' · '))),
      v.note ? h('span', { class: 'tag' }, 'Kept') : null))
      : [h('p', { class: 'muted small hist-empty' }, 'No earlier versions yet. Kalamo keeps one every 10 minutes while you write, and when you open another document.')]));
  };
  const s = sheet({
    title: `History: ${opts.title}`, tall: true, cls: 'hist-sheet',
    body: h('div', {}, h('p', { class: 'muted small' }, `Now: ${fmtWords(countWords(cur))}. Tap a version to see it and restore it.`), list),
    actions: [button('Save a version…', async () => {
      const note = await ask('Save a version', { label: 'Note (optional)', placeholder: 'e.g. Before the big rewrite', ok: 'Save' });
      if (note == null) return;
      await opts.flush();
      const r = await saveVersion(pid, rel, 'manual', note);
      toast(r.saved ? 'Version saved.' : 'Nothing changed since the newest version.');
      paint();
    }, 'primary hist-save')],
  });
  paint();
  // the desktop's versions of this document come from the cloud now (only this document's)
  fetchHistory(pid, rel).then((ran) => { if (ran && list.isConnected) paint(); });

  function view(v) {
    const text = readVersion(pid, rel, v.id);
    if (text == null) { toast('That version is no longer kept.', 'error'); paint(); return; }
    const host = h('div', { class: 'guide-host hist-view' });
    const vs = sheet({
      title: when(v.time), tall: true, cls: 'hist-view-sheet',
      body: h('div', {}, h('p', { class: 'muted small' }, `${v.note ? `“${v.note}” · ` : ''}${v.label} · ${fmtWords(v.words)}`), host),
      onClose: () => { try { ed.destroy(); } catch (e) { /* gone */ } for (const u of urls) URL.revokeObjectURL(u); },
      actions: [
        button('Delete', async () => {
          if (!(await confirmSheet('Delete this version?', 'It is removed for good.', { ok: 'Delete', danger: true }))) return;
          try { await deleteVersion(pid, rel, v.id); vs.close('done'); paint(); toast('Version deleted.'); } catch (e) { toast(e.message, 'error'); }
        }, 'ghost hist-delete'),
        button('Restore this version', async () => {
          if (opts.locked()) { toast('This document is locked. Unlock it first.'); return; }
          if (!(await confirmSheet('Restore this version?', 'The text you have now is kept as a version first, so you can go back.', { ok: 'Restore' }))) return;
          try {
            await opts.flush();
            const t = await restoreVersion(pid, rel, v.id);
            vs.close('done'); s.close('done');
            opts.restored(t);
            toast('Restored. The text before is in the history.');
          } catch (e) { toast(e.message, 'error'); }
        }, 'primary hist-restore'),
      ],
    });
    // pictures from the phone's copy (a picture that is gone shows as missing; nothing is asked of the server)
    const urls = [];
    const ed = createEditor(host, { label: 'Version text', resolveImage: (src) => {
      const e = L.pictureEntry(pid, rel, src);
      if (!e || !e.blob) return '';
      const u = URL.createObjectURL(e.blob); urls.push(u); return u;
    } });
    ed.setMarkdown(text);
    ed.setEditable(false);
  }
}
