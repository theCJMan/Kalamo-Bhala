// Send to on the phone (the desktop's Send to / Share, DECISIONS 47): selected text, the open document, a document, a
// folder, the switched-on documents or the whole project go to the phone's own share sheet (WhatsApp, e-mail, Drive…)
// through the Web Share API. Formats as on the desktop, text in the message first; Markdown (.md) or plain text
// (.txt) files, one for all or one per document, optionally packed in one ZIP (zip.js). Word (.docx) is desktop only.
// Only more than 5 MB together asks "Send anyway / Go back" first (owner, 18 Nov 2026). Chrome's share sheet refuses .md
// and .zip files, so those are saved to Downloads instead.
// Without the Web Share API the text is copied to the clipboard instead. The text is built the way the desktop's
// kalamo/export.py merge_text and md_to_text build it.
import { h, sheet, button, toast, confirmSheet, cleanName, docTitle } from './util.js';
import * as L from './library.js';
import { selectedDocs } from './runner.js';
import { filesUnder } from './textjobs.js';
import { makeZip } from './zip.js';

export const MAX_ITEMS = 4;                 // as kalamo/share.py
export const MAX_BYTES = 5 * 1024 * 1024;
const size = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const stem = (p) => docTitle(p.split('/').pop());

// ---------- Markdown -> plain text (kalamo/export.py md_to_text) ----------
const RULE = /^[ \t]*(?:\*[ \t]*){3,}$|^[ \t]*(?:-[ \t]*){3,}$|^[ \t]*(?:_[ \t]*){3,}$/;
const ESCAPED = /\\([\\`*_{}[\]()#+\-.!<>&~|])/g;
const TAG = /(?<!\\)<(\/?)([A-Za-z]+)([^<>]*)>/g;
const pictureText = (alt) => ((alt || '').trim() ? `[Picture: ${alt.trim()}]` : '[Picture]');
function unescapeHtml(s) {
  const t = document.createElement('textarea');
  t.innerHTML = s;   // a detached textarea: entities only, nothing is shown or run
  return t.value;
}
function htmlToText(fragment) {
  return fragment.replace(TAG, (m, close, name, attrs) => {
    const n = name.toLowerCase();
    if (n === 'br') return ' / ';
    if (n === 'img' && !close) { const a = /alt\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs); return pictureText(a ? unescapeHtml(a[1] ?? a[2] ?? '') : ''); }
    return '';
  }).replace(/&[a-z#0-9]+;/gi, (e) => unescapeHtml(e)).trim();
}
export function mdToText(md) {
  const lines = String(md).replace(/\r\n/g, '\n').split('\n');
  const src = [];
  let inCode = false;
  for (let i = 0; i < lines.length; i++) {
    if (!inCode && /^\s*<table[\s>]/i.test(lines[i])) {
      let j = i;
      while (j < lines.length && !/<\/table>\s*$/i.test(lines[j]) && lines[j].trim()) j++;
      src.push(['table', lines.slice(i, j + 1).join('\n')]);
      i = j;
      continue;
    }
    if (lines[i].trim().startsWith('```')) inCode = !inCode;
    src.push(['line', lines[i]]);
  }
  const out = [];
  inCode = false;
  for (const [kind, raw] of src) {
    if (kind === 'table') {
      for (const tr of raw.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) out.push('| ' + [...tr[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) => htmlToText(c[1])).join(' | ') + ' |');
      continue;
    }
    let line = raw;
    if (line.trim().startsWith('```')) { inCode = !inCode; continue; }
    if (inCode) { out.push(line); continue; }
    if (RULE.test(line)) { out.push('* * *'); continue; }
    line = line.replace(/^(\s*)#{1,6}\s+/, '$1').replace(/^(\s*)(?:>\s?)+/, '$1')
      .replace(/^(\s*)[-+*]\s+\[([ xX])\]\s+/, (m, sp, x) => sp + (x !== ' ' ? '[x] ' : '[ ] '))
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, (m, alt) => pictureText(alt))
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
    if (TAG.test(line)) { TAG.lastIndex = 0; line = line.replace(TAG, (m, c, name) => (['br', 'img'].includes(name.toLowerCase()) ? (name.toLowerCase() === 'br' ? ' / ' : htmlToText(m)) : m)); }
    TAG.lastIndex = 0;
    line = line.replace(/(?<!\\)(\*\*\*|\*\*|~~|`)/g, '')
      .replace(/(?<![\\\p{L}\p{N}_])\*(?=\S)|(?<=\S)(?<!\\)\*(?![\p{L}\p{N}_])/gu, '')
      .replace(/(?<![\\\p{L}\p{N}_])_(?=\S)|(?<=\S)(?<!\\)_(?![\p{L}\p{N}_])/gu, '');
    if (line.endsWith('\\')) line = line.slice(0, -1);
    out.push(line.replace(ESCAPED, '$1'));
  }
  return out.join('\n');
}

/** [[title, markdown]] -> one text (kalamo/export.py merge_text): Markdown ('md') or plain text ('txt'). */
export function mergeText(items, fmt, headings = true, separator = true) {
  const parts = items.map(([title, text], i) => {
    let t = String(text).replace(/\r\n/g, '\n').replace(/^\n+|\n+$/g, '');
    if (fmt === 'txt') t = mdToText(t);
    const chunk = [];
    if (i && separator) chunk.push('* * *');
    if (headings && items.length > 1) chunk.push(fmt === 'md' ? `## ${title}` : title.toUpperCase());
    chunk.push(t);
    return chunk.join('\n\n');
  });
  return parts.join('\n\n') + '\n';
}

/** One .md or .txt file (kalamo/export.py merged_file): a .txt has Windows line ends and a BOM, as the desktop's. */
function mergedFile(label, items, fmt) {
  const body = mergeText(items, fmt);
  if (fmt === 'txt') return new File(['﻿' + body.replace(/\n/g, '\r\n')], `${label}.txt`, { type: 'text/plain' });
  return new File([body], `${label}.md`, { type: 'text/markdown' });
}
const labelOf = (title) => { try { return cleanName(title).slice(0, 80) || 'Kalamo'; } catch (e) { return 'Kalamo'; } };

/** kalamo/share.py warning(): many or big -> ask first. */
export function warning(sizes) {
  const count = sizes.length, total = sizes.reduce((a, b) => a + b, 0);
  return { many: count > MAX_ITEMS, big: total > MAX_BYTES, count, total };
}

/**
 * What to send -> {title, text, files}. scope: {what: 'sel', text, title} | {what: 'paths', paths: [binder paths, '' = project]}
 * fmt: 'text' | 'md' | 'txt'; split: one file per document; zip: pack the files in one ZIP.
 */
export function buildShare(pid, scope, fmt, split = false, zip = false) {
  const t = L.tree(pid);
  let items, title;
  if (scope.what === 'sel') {
    if (!String(scope.text || '').trim()) throw new Error('There is no selected text to send.');
    title = scope.title || 'Selected text';
    items = [[title, scope.text]];
  } else {
    const files = [];
    for (const p of scope.paths) {
      const type = !p ? 'project' : L.readDoc(pid, p) != null ? 'file' : 'folder';
      for (const f of filesUnder(pid, p, type)) if (!files.includes(f)) files.push(f);
    }
    if (!files.length) throw new Error('There are no documents to send here.');
    const p0 = scope.paths[0] || '';
    title = scope.paths.length === 1 ? (!p0 ? t.title : stem(p0)) : files.length === 1 ? stem(files[0]) : `${t.title} (${files.length} documents)`;
    items = files.map((f) => [stem(f), L.readDoc(pid, f) || '']);
  }
  const label = labelOf(title);
  if (fmt === 'text') return { title, text: mergeText(items, 'txt').replace(/^\n+|\n+$/g, ''), files: [] };
  let files = split && items.length > 1 ? items.map((it) => mergedFile(labelOf(it[0]), [it], fmt)) : [mergedFile(label, items, fmt)];
  return { title, text: mergeText(items, 'txt').replace(/^\n+|\n+$/g, ''), files, zipNow: zip && files.length > 1, label };
}

async function zipped(r) {
  if (!r.zipNow) return r.files;
  const data = await Promise.all(r.files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })));
  return [new File([makeZip(data)], `${r.label}.zip`, { type: 'application/zip' })];
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* no permission: the old way */ }
  const ta = h('textarea', { style: { position: 'fixed', opacity: '0' } });
  ta.value = text;
  document.body.append(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  ta.remove();
  return ok;
}
export const canShare = () => typeof navigator.share === 'function';

function saveFiles(files) {
  for (const f of files) {
    const a = h('a', { href: URL.createObjectURL(f), download: f.name, style: { display: 'none' } });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
}

/** Only a large send asks first (owner, test round 18 Nov 2026: over 5 MB together; the number of files does not matter). */
function warnFirst(w) {
  if (!w.big) return Promise.resolve(true);
  return confirmSheet('Check before sending', `You are about to send ${w.count} file${w.count === 1 ? '' : 's'}, ${size(w.total)} together. ` +
    `That is more than ${MAX_BYTES / 1048576} MB. Many email services refuse attachments over about ${MAX_BYTES / 1048576} MB. ` +
    'Consider one ZIP, or fewer documents.', { ok: 'Send anyway' });
}

/** Chrome's share sheet refuses .md and .zip files ("Permission denied", owner's phone 18 Nov 2026): those are saved. */
export const SHARE_TYPES = ['txt'];
export const sharable = (fmt, zip) => fmt === 'text' || (SHARE_TYPES.includes(fmt) && !zip);

/**
 * openShare({ pid, item: {path, type} | null, selection: {text, title} | null, beforeSend })
 *   item: a document or folder (from the binder or the ⋯ menu), type 'project' for the whole project.
 * Owner, 18 Nov 2026: what was chosen before Send to is not asked again; one tap sends (no "Ready to share" step);
 * a folder or project has no "Text in the message".
 */
export function openShare({ pid, item = null, selection = null, beforeSend = null }) {
  const onPaths = selectedDocs(pid);
  const projectTitle = L.tree(pid).title;
  const uid = 'sh' + Date.now().toString(36);
  const radio = (name, value, label, hint) => {
    const r = h('input', { type: 'radio', name: uid + name, value, id: `${uid}${name}-${value}` });
    return h('div', { class: 'check' }, r, h('label', { for: r.id }, label, hint ? h('small', { class: 'muted', style: { display: 'block' } }, hint) : null));
  };
  // what to send: fixed when Send to was opened on a selection, a document, a folder or the project
  const fixed = selection ? 'sel' : item ? (item.type === 'project' ? 'all' : 'item') : null;
  const scopes = [];
  if (!fixed) {
    if (onPaths.length) scopes.push(['on', `The ${onPaths.length} document${onPaths.length === 1 ? '' : 's'} switched on for AI`, null]);
    scopes.push(['all', `The whole project "${projectTitle}"`, null]);
  }
  const whatLabel = fixed === 'sel' ? `The selected text from "${selection.title}"` : fixed === 'all' ? `The whole project "${projectTitle}"`
    : fixed === 'item' ? `${item.type === 'folder' ? 'Folder' : 'Document'} "${stem(item.path)}"` : '';
  const zip = h('input', { type: 'checkbox', id: uid + 'zip' });
  const filesBox = h('fieldset', { class: 'job-src share-files' }, h('legend', {}, 'Files'),
    radio('split', 'one', 'One file with all the documents'),
    radio('split', 'each', 'One file per document'),
    h('div', { class: 'check' }, zip, h('label', { for: zip.id }, 'Put the files in one ZIP', h('small', { class: 'muted', style: { display: 'block' } }, 'Saved to the phone (Downloads): the share sheet does not take ZIP files.'))));
  const textRadio = radio('fmt', 'text', 'Text in the message', 'No attachment: the words go into the message itself.');
  const note = h('p', { class: 'muted small share-note' });
  const body = h('div', { class: 'share-dialog' },
    fixed ? h('p', { class: 'share-what' }, h('b', {}, whatLabel)) : h('fieldset', { class: 'job-src' }, h('legend', {}, 'What to send'), scopes.map(([v, l, hint]) => radio('what', v, l, hint))),
    h('fieldset', { class: 'job-src' }, h('legend', {}, 'Format'),
      textRadio,
      radio('fmt', 'txt', 'Plain text (.txt)', 'No formatting marks; opens anywhere.'),
      radio('fmt', 'md', 'Markdown (.md)', 'Keeps headings, bold and italic as marks. Saved to the phone (Downloads): the share sheet does not take .md files.')),
    filesBox, note);
  const q = (name, v) => body.querySelector(`input[name="${uid}${name}"][value="${v}"]`);
  const val = (name) => (name === 'what' && fixed ? fixed : body.querySelector(`input[name="${uid}${name}"]:checked`)?.value);
  if (!fixed) q('what', scopes[0][0]).checked = true;
  q('split', 'one').checked = true;
  const several = () => { const w = val('what'); return w === 'all' || (w === 'item' && item?.type === 'folder') || (w === 'on' && onPaths.length > 1); };
  q('fmt', several() ? 'txt' : 'text').checked = true;   // text in the message first, as the desktop chose; not for many documents
  const copyBtn = button('Copy text', () => send('copy'), 'ghost');
  const shareBtn = button('Share…', () => send('go'), 'primary');
  const update = () => {
    const many = several();
    textRadio.hidden = many;   // a folder or project would be too much text for one message (owner, 18 Nov 2026)
    if (many && val('fmt') === 'text') q('fmt', 'txt').checked = true;
    filesBox.hidden = val('fmt') === 'text' || !many;
    zip.disabled = val('split') !== 'each';
    if (zip.disabled) zip.checked = false;
    const saving = canShare() && !sharable(val('fmt'), zip.checked && !zip.disabled);
    shareBtn.textContent = !canShare() ? 'Copy text' : saving ? 'Save to phone' : 'Share…';
    copyBtn.hidden = !canShare() || many;
    note.textContent = !canShare() ? "This browser cannot open the phone's share sheet, so the text is copied instead. Word files: use Send to on the desktop."
      : saving ? 'The file goes to Downloads on this phone. Attach it from there (e-mail, WhatsApp, Drive…).'
        : "Share… opens your phone's share sheet (WhatsApp, e-mail, Drive and others). Word files: use Send to on the desktop.";
  };
  body.addEventListener('change', update);

  const scope = () => {
    const w = val('what');
    if (w === 'sel') return { what: 'sel', text: selection.text, title: `Selection from ${selection.title}` };
    return { what: 'paths', paths: w === 'item' ? [item.path] : w === 'on' ? onPaths : [''] };
  };
  const s = sheet({ title: 'Send to…', cls: 'share-sheet', tall: true, body, actions: [button('Cancel', () => s.close('done'), 'ghost'), copyBtn, shareBtn] });
  update();

  async function send(how) {
    try {
      if (beforeSend) await beforeSend();
      const fmt = how === 'copy' || !canShare() ? 'text' : val('fmt');
      const wantZip = zip.checked && !zip.disabled;
      const r = buildShare(pid, scope(), fmt, val('split') === 'each', wantZip);
      if (how === 'copy' || !canShare()) {
        if (await copyText(r.text)) {
          s.close('done');
          toast(how === 'copy' ? `Copied "${r.title}" to the clipboard.` : `Sharing is not available here, so "${r.title}" was copied to the clipboard.`);
        } else toast('The text could not be copied.', 'error');
        return;
      }
      if (!sharable(fmt, wantZip)) {   // .md or ZIP: the share sheet refuses them, so they go to Downloads
        const files = await zipped(r);
        if (!(await warnFirst(warning(files.map((f) => f.size))))) return;
        saveFiles(files);
        s.close('done');
        toast(`Saved ${files.map((f) => f.name).join(', ')} to Downloads.`);
        return;
      }
      const files = r.files;
      if (files.length && !(await warnFirst(warning(files.map((f) => f.size))))) return;   // Go back: the sheet stays
      await shareNow(r, files);
    } catch (e) { toast(e.message, 'error'); }
  }

  async function shareNow(r, files) {
    const data = files.length ? { title: r.title, text: r.title, files } : { title: r.title, text: r.text };
    try {
      await navigator.share(data);
      s.close('done');
      toast(`Sent "${r.title}" to the share sheet.`);
    } catch (err) {
      if (err.name === 'AbortError') return;   // the share sheet was closed
      toast('The share sheet could not open: ' + err.message + (files.length ? ' Try Text in the message, or Markdown to save the file.' : ''), 'error');
    }
  }
}
