// Pictures made by AI on the phone, the parts shared by the chat, the gallery and "Change part" (DECISIONS 33, 50, 55.10):
//   * the request, built exactly like the desktop's (kalamo/picturegen.py build_request / _edit_request), so the same
//     description gives the same request on both;
//   * several pictures per request: one request per picture, one after another, each with its own cost; Stop halts
//     the rest; an error stops the rest, a reply without a picture does not (as the desktop's Pictures window);
//   * the project's picture descriptions in <project>/.kalamo/pictures.json under "pictures" (kalamo/picturelib.py),
//     next to the picture style, so the desktop's gallery and the phone's show the same descriptions (synced by Drive);
//   * the gallery's list: every picture in the project's images folder, newest first, with the documents that show it.
import * as fs from './vfs.js';
import * as ai from './ai.js';
import { dataUrl, safeStem } from './pictures.js';
import { isDoc, nowIso } from './util.js';

export const PICTURE_TOKENS = 1120;   // what one picture counted in the desktop's live test (estimate before a run)
export const MAX_COUNT = 4;
export const MAX_START = 3;
const PIC_EXT = /\.(png|jpe?g|gif|webp|svg)$/i;
const FIELDS = { description: 2000, prompt: 10000, model: 200, edit_of: 300 };

// the desktop's EDIT_TEXT (kalamo/picturegen.py), word for word
const EDIT_TEXT = 'Edit the first attached picture. The second attached picture is the same picture with the area to change '
  + 'painted over in a see-through bright magenta. Change ONLY that marked area: {what}\n\n'
  + 'Keep everything outside the marked area exactly as it is in the first picture: the same framing, size, '
  + 'composition, colours, light and style. The result must contain no magenta marking. Reply with the edited picture.';

// ---------- what one picture costs ----------
/** Rough cost of one picture in US dollars, or null when the model's picture price is not known (desktop: estimate). */
export function estimateOne(info) {
  if (!info || info.picture_price == null) return null;
  return info.picture_price * PICTURE_TOKENS + (info.prompt_price || 0) * 300;
}
/** "about $0.07 per picture" / "about $0.20 for 3 pictures ($0.07 each)" (the desktop's totalText). */
export function estimateText(info, n = 1) {
  const one = estimateOne(info);
  if (n <= 1) return one != null ? `about ${ai.money(one)} per picture` : 'the cost is shown after the picture is made';
  return one != null ? `about ${ai.money(one * n)} for ${n} pictures (${ai.money(one)} each)` : 'the cost is shown after the pictures are made';
}

// ---------- .kalamo/pictures.json: the style and the descriptions ----------
const infoPath = (pid) => `${pid}/.kalamo/pictures.json`;
export function readInfo(pid) {
  try {
    const d = JSON.parse(fs.read(infoPath(pid)) || '{}');
    return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
  } catch (e) { return {}; }
}
/** Change only some keys of pictures.json (the style and the descriptions share the file; nothing else is lost). */
export async function updateInfo(pid, fn) {
  const d = readInfo(pid);
  fn(d);
  await fs.write(infoPath(pid), JSON.stringify(d, null, 2));
  return d;
}
export const projectStyle = (pid) => (pid ? String(readInfo(pid).text || '').trim() : '');

/** Record what is known about a picture (as picturelib.set_info): only the fields given change. */
export async function setPictureInfo(pid, rel, fields) {
  let out = null;
  await updateInfo(pid, (d) => {
    const pics = d.pictures && typeof d.pictures === 'object' && !Array.isArray(d.pictures) ? d.pictures : {};
    const cur = { ...(pics[rel] || {}) };
    for (const [k, n] of Object.entries(FIELDS)) {
      if (fields[k] == null) continue;
      const v = String(fields[k]);
      cur[k] = (k === 'prompt' ? v.trim() : v.replace(/\s+/g, ' ').trim()).slice(0, n);
    }
    if (fields.ai) { cur.ai = true; if (!cur.made) cur.made = nowIso(); }
    if (Array.isArray(fields.from)) cur.from = fields.from.slice(0, 4).map((x) => String(x).slice(0, 300));
    for (const k of Object.keys(cur)) if (cur[k] === '' || cur[k] == null || (Array.isArray(cur[k]) && !cur[k].length)) delete cur[k];
    if (Object.keys(cur).length) pics[rel] = cur; else delete pics[rel];
    d.pictures = pics;
    out = cur;
  });
  return out;
}

// ---------- the requests (the same as the desktop's) ----------
const extra = (shape) => ({ modalities: ['image', 'text'], image_config: { aspect_ratio: shape || '1:1' } });

/** A new picture: the description, the style, and up to 3 pictures to start from (data: addresses). */
export function newRequest({ model, description, style = '', shape = '1:1', starts = [] }) {
  let text = description;
  if (style.trim()) text += `\n\nStyle: ${style.trim()}`;
  if (starts.length) {
    text += starts.length === 1 ? '\n\nUse the attached picture as the starting point.'
      : '\n\nUse the attached pictures as the starting point (keep the same people, places and look).';
  }
  const content = [{ type: 'text', text }, ...starts.map((url) => ({ type: 'image_url', image_url: { url } }))];
  return { model, messages: [{ role: 'user', content }], extra: extra(shape) };
}

/** Change part of a picture: the original plus a copy with the painted area in see-through magenta (OpenRouter's
 * picture models have no mask parameter in the chat API); the style is not added to an edit (as on the desktop). */
export function editRequest({ model, instruction, shape, original, marked }) {
  const content = [{ type: 'text', text: EDIT_TEXT.replace('{what}', instruction) },
    { type: 'image_url', image_url: { url: original } }, { type: 'image_url', image_url: { url: marked } }];
  return { model, messages: [{ role: 'user', content }], extra: extra(shape) };
}

const EXT_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' };
/** A picture's type: what it was saved as, or (Drive may say "application/octet-stream") its file name's extension. */
export function pictureMime(rel, e) {
  const m = (e && (e.mime || e.blob?.type)) || '';
  if (m.startsWith('image/')) return m;
  return EXT_MIME[(String(rel).match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase()] || m;
}

/** A picture in the project as a data: address for a picture model (drawings, SVG, cannot be sent). */
export async function pictureData(pid, rel) {
  const e = fs.get(`${pid}/${rel}`);
  if (!e || !e.blob) throw new Error(`${rel} is not on this phone.`);
  const mime = pictureMime(rel, e);
  if (!/^image\/(png|jpeg|webp|gif)$/.test(mime)) throw new Error(`${rel}: picture models take PNG, JPEG, WebP or GIF pictures, not drawings (SVG).`);
  return await dataUrl(e.blob.type === mime ? e.blob : new Blob([e.blob], { type: mime }));
}

/**
 * Make n pictures, one request each. control: { stopped, run } (Stop sets stopped and calls run.stop()).
 * onPicture(pic {mime, blob}, cost share) for each picture; onStatus(i, ev) before each request and on provider news.
 * Returns { made, cost (or null when no request reported one), problems: [text] }.
 */
export async function makePictures({ payload, info, n, control, onPicture, onStatus }) {
  let total = 0, anyCost = false, made = 0;
  const problems = [];
  for (let i = 0; i < n && !control.stopped; i++) {
    onStatus?.(i, null);
    const got = { pics: [], done: null, error: null };
    control.run = ai.startRun(payload, info, (ev) => {
      if (ev.type === 'image') got.pics.push(ev);
      else if (ev.type === 'provider') onStatus?.(i, ev);
      else if (ev.type === 'error') got.error = ev.message;
      else if (ev.type === 'done') got.done = ev;
    });
    await control.run.done;
    control.run = null;
    const cost = got.done?.cost ?? null;
    if (cost != null) { total += cost; anyCost = true; }
    if (got.done?.stopped) control.stopped = true;
    if (!got.pics.length) {
      problems.push(got.done?.stopped ? 'stopped' : got.error || 'the model sent no picture (it may have refused the description)');
      if (got.error) break;   // an error (no credit, a wrong model) would only repeat: the rest are not sent
      continue;
    }
    for (const p of got.pics) { await onPicture(p, cost != null ? cost / got.pics.length : null); made++; }
  }
  return { made, cost: anyCost ? total : null, problems };
}

// ---------- names ----------
/** "images/map.png" -> "map-edit-1" (the first number not taken), for a changed copy (picturelib.next_edit_name). */
export function nextEditName(pid, rel) {
  const name = rel.split('/').pop();
  const stem = safeStem(name).replace(/-edit-\d+$/, '');
  const taken = new Set(fs.list(`${pid}/images`).map((e) => e.name.replace(/\.[^.]*$/, '').toLowerCase()));
  let n = 1;
  while (taken.has(`${stem}-edit-${n}`)) n++;
  return `${stem}-edit-${n}`;
}

// ---------- the gallery: every picture in the images folder ----------
const MD_IMG = /!\[([^\]\n]*)\]\(\s*(<[^>\n]+>|[^)\s]+)(?:\s+"[^"\n]*")?\s*\)/g;
const HTML_IMG = /<img\b[^>]*>/gi;
const ATTR = /\b(src|alt)\s*=\s*("[^"]*"|'[^']*')/gi;

/** Where a link written in document docRel points inside the project ("../images/a.png" -> "images/a.png"), or "". */
export function targetOf(docRel, src) {
  let s = String(src || '').trim();
  if (s.startsWith('<') && s.endsWith('>')) s = s.slice(1, -1);
  if (!s || /^[a-z][a-z0-9+.-]*:/i.test(s)) return '';
  const parts = docRel.split('/').slice(0, -1);
  let segs;
  try { segs = decodeURIComponent(s.split(/[?#]/)[0]).split('/'); } catch (e) { segs = s.split(/[?#]/)[0].split('/'); }
  for (const seg of segs) {
    if (seg === '..') { if (!parts.length) return ''; parts.pop(); } else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

/** {picture path: {docs: [document paths], alt}} for every picture link in the project's documents. */
export function usage(pid) {
  const out = {};
  const note = (doc, src, alt) => {
    const t = targetOf(doc, src);
    if (!t.startsWith('images/')) return;
    const u = out[t] || (out[t] = { docs: [], alt: '' });
    if (!u.docs.includes(doc)) u.docs.push(doc);
    if (alt && !u.alt) u.alt = alt.trim().slice(0, 500);
  };
  for (const e of fs.under(pid)) {
    if (e.kind !== 'file' || e.text == null || !isDoc(e.path)) continue;
    const rel = e.path.slice(pid.length + 1);
    if (rel.split('/').some((p) => p.startsWith('.'))) continue;
    const text = e.text;
    if (!text.includes('](') && !/<img/i.test(text)) continue;
    for (const m of text.matchAll(MD_IMG)) note(rel, m[2], m[1]);
    for (const m of text.matchAll(HTML_IMG)) {
      const a = {};
      for (const x of m[0].matchAll(ATTR)) a[x[1].toLowerCase()] = x[2].slice(1, -1);
      if (a.src) note(rel, a.src, a.alt || '');
    }
  }
  return out;
}

/** Every picture in <project>/images (newest first) with its description, what the AI was asked and where it is used. */
export function galleryList(pid) {
  const info = readInfo(pid).pictures || {};
  const used = usage(pid);
  const out = [];
  for (const it of fs.list(`${pid}/images`)) {
    if (it.kind !== 'file' || !PIC_EXT.test(it.name)) continue;
    const e = fs.get(it.path);
    if (!e || !e.blob) continue;
    const path = `images/${it.name}`;
    const i = info[path] || {};
    const u = used[path] || { docs: [], alt: '' };
    const p = { path, name: it.name, blob: e.blob, mtime: e.mtime || 0, svg: /\.svg$/i.test(it.name),
      description: i.description || '', prompt: i.prompt || '', model: i.model || '', ai: !!i.ai, edit_of: i.edit_of || '',
      alt: u.alt, used_in: u.docs.slice().sort() };
    p.shown = p.description || p.alt || p.prompt;
    out.push(p);
  }
  out.sort((a, b) => b.mtime - a.mtime || a.name.localeCompare(b.name));
  return out;
}

/** Search as the desktop's gallery: every word must be in the name, description, alt text or prompt. */
export function matches(p, query) {
  const hay = `${p.name} ${p.description} ${p.alt} ${p.prompt}`.toLowerCase();
  return String(query || '').toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

/** The shape (aspect ratio) in Kalamo's list nearest to a picture's own (picturemask.js nearestShape). */
const RATIOS = { '1:1': 1, '2:3': 2 / 3, '3:4': 3 / 4, '3:2': 3 / 2, '4:3': 4 / 3, '16:9': 16 / 9, '9:16': 9 / 16 };
export function nearestShape(w, h) {
  const r = w / h;
  let best = '1:1';
  for (const [k, v] of Object.entries(RATIOS)) if (Math.abs(Math.log(v / r)) < Math.abs(Math.log(RATIOS[best] / r))) best = k;
  return best;
}

// ---------- rename and delete a picture (lion, handoff row 11; the desktop's picturelib.rename / delete) ----------
/** Point every link to picture `old` ("images/a.png") at `neu` in every document (only the file name changes). The
 * links change even in a locked document (as on the desktop: the picture would go missing otherwise). Returns the
 * documents changed. */
async function relink(pid, old, neu) {
  const newName = neu.split('/').pop();
  const stem = old.split('/').pop().replace(/\.[^.]*$/, '');
  const changed = [];
  const fix = (src, doc) => {
    if (targetOf(doc, src) !== old) return src;
    const wrapped = src.startsWith('<') && src.endsWith('>');
    const s = wrapped ? src.slice(1, -1) : src;
    const head = s.includes('/') ? s.slice(0, s.lastIndexOf('/') + 1) : '';
    const out = head + (wrapped ? newName : encodeURI(newName));
    return wrapped ? `<${out}>` : out;
  };
  for (const e of fs.under(pid)) {
    if (e.kind !== 'file' || e.text == null || !isDoc(e.path)) continue;
    const rel = e.path.slice(pid.length + 1);
    if (rel.split('/').some((p) => p.startsWith('.'))) continue;
    const text = e.text;
    if (!text.includes(stem) && !text.includes(encodeURI(stem))) continue;
    let t = text.replace(/!\[([^\]\n]*)\]\(\s*(<[^>\n]+>|[^)\s]+)((?:\s+"[^"\n]*")?\s*)\)/g, (m, alt, src, rest) => `![${alt}](${fix(src, rel)}${rest})`);
    t = t.replace(HTML_IMG, (tag) => tag.replace(ATTR, (a, k, v) => (k.toLowerCase() === 'src' ? `${k}=${v[0]}${fix(v.slice(1, -1), rel)}${v[0]}` : a)));
    if (t !== text) { await fs.write(e.path, t); changed.push(rel); }
  }
  return changed.sort();
}

/** Rename a picture in the images folder (never over another one); links and descriptions follow. */
export async function renamePicture(pid, rel, newName) {
  const name = rel.split('/').pop();
  const ext = (name.match(/\.[^.]+$/) || [''])[0].toLowerCase();
  let stem = String(newName || '').trim();
  if (stem.toLowerCase().endsWith(ext)) stem = stem.slice(0, -ext.length);
  if (!stem) throw new Error('Type a new name.');
  const nn = safeStem(stem) + (ext === '.jpeg' ? '.jpg' : ext);
  if (nn === name) return { path: rel, changed: [] };
  const neu = `images/${nn}`;
  if (fs.exists(`${pid}/${neu}`)) throw new Error(`There is already a picture called ${nn}.`);
  await fs.move(`${pid}/${rel}`, `${pid}/${neu}`);
  const changed = await relink(pid, rel, neu);
  await updateInfo(pid, (d) => {
    const pics = d.pictures && typeof d.pictures === 'object' && !Array.isArray(d.pictures) ? d.pictures : null;
    if (!pics || !(rel in pics)) return;
    pics[neu] = pics[rel]; delete pics[rel];
    for (const v of Object.values(pics)) if (v && v.edit_of === rel) v.edit_of = neu;
  });
  return { path: neu, name: nn, changed };
}

/** Move a picture to the project's trash (restorable from the binder's Trash). Links to it stay in the documents. */
export async function deletePicture(pid, rel, deleteNode) {
  const used = (usage(pid)[rel] || { docs: [] }).docs.slice().sort();
  await deleteNode(pid, rel);
  const info = readInfo(pid);
  if (info.pictures && rel in info.pictures) await updateInfo(pid, (d) => { delete d.pictures[rel]; });
  return { used_in: used };
}
