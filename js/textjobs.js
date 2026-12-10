// Text jobs on the phone (the desktop's /summarise, /past, /present, /future; DECISIONS 17): a summary of, or a tense
// rewrite of, the selection, the open document, the documents switched on in the binder, or a document, folder or the
// whole project (from the binder's press-and-hold menu). The instruction texts are the desktop's own
// (js/jobprompts.js, copied from kalamo/static/js/jobprompts.js by tools/build_mobile.py), and the requests are built
// the same way: folders and projects one request per document (a summary of everything can also be one request),
// tense at temperature 0.3 with no length limit, the starting model is OpenRouter's free router until the writer picks
// another (remembered per command). Estimated cost first, Stop, the real cost after, nothing retried automatically.
// On the phone a job runs at once (owner, test round 18 Nov 2026): Summarise asks only Short / Medium / Long, a tense
// starts straight away; "More options…" under the lengths opens the full sheet (model, instruction, estimate).
// Results come in a sheet; nothing changes in a document until the writer chooses. Writing back skips locked documents
// (Document Lock) and keeps a safety copy of each document first (<project>/.kalamo/safety, on this phone only).
import { h, icon, sheet, button, toast, confirmSheet, ask, varHints, stamp } from './util.js';
import { readAloud } from './readaloud.js';
import * as ai from './ai.js';
import * as fs from './vfs.js';
import * as L from './library.js';
import { getKey, kvGet, kvSet } from './settings.js';
import { selectedDocs } from './runner.js';
import { pickModel } from './modelpick.js';
import { rewriteVars, putInDocument } from './chat.js';
import { mentionList, findRefs, unknownRefs, expandRefs, loadCandidates } from './mentions.js';
import { requestSync } from './main.js';
import { markdownToElement, markdownToDoc } from '../vendor/kalamo-editor.js';
import { JOBS, LENGTHS, TENSE_TEMPERATURE } from './jobprompts.js';

export { JOBS };
const strip = (p) => p.replace(/\.(md|txt)$/i, '');
const baseName = (p) => p.slice(p.lastIndexOf('/') + 1);
const parentOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const words = (t) => (t && t.trim() ? t.trim().split(/\s+/).length : 0);   // as the desktop's dialog counts
const estimateTokens = (t) => Math.ceil(String(t || '').length / 4);
const VAR_RE = /\{\{\s*(before|after|selected_text|selected_documents)\s*\}\}/g;
const varsIn = (t) => [...new Set([...String(t).matchAll(VAR_RE)].map((m) => m[1]))];
const SAFETY_KEEP = 20;

/** The message for one request: exactly the desktop's jobMessage. */
export function jobMessage(instruction, { length, extra, refDocs, text }) {
  let m = instruction.trim();
  if (length) m += `\n\nLength: ${length}.`;
  if (extra) m += `\n\nExtra instructions: ${extra}`;
  if (refDocs && refDocs.length) m += '\n\n' + ai.documentsBlock(refDocs);
  return m + `\n\n<text>\n${text.replace(/\s+$/, '')}\n</text>`;
}

/** The documents under a binder item, in binder order. type: 'file' | 'folder' | 'project'. */
export function filesUnder(pid, path, type) {
  if (type === 'file') return [path];
  const t = L.tree(pid);
  const find = (kids) => { for (const c of kids || []) { if (c.path === path) return c; const x = find(c.children); if (x) return x; } return null; };
  const start = type === 'project' ? t : find(t.children);
  const out = [];
  const walk = (n) => { for (const c of n.children || []) { if (c.type === 'file') out.push(c.path); else walk(c); } };
  if (start) walk(start);
  return out;
}

const collectionFor = (model) => ai.lib.collections.find((c) => c.default_model === model) || ai.lib.collections.find((c) => c.models.some((m) => m.id === model)) || null;

let busy = false;
export const jobBusy = () => busy;

/**
 * Open the job's sheet.
 * ctx: { pid, rel, editor, currentText(), changed(), locked(), refresh() (the binder) }
 * opts: { preset: {path, type} (from the binder), selection: markdown (the selection bar),
 *         quick: run at once with the remembered model (no sheet), length: 'short' | 'medium' | 'long' (summaries) }
 */
export async function openJob(cmd, ctx, opts = {}) {
  const spec = JOBS[cmd];
  if (!spec) return;
  if (busy) { toast('A text job is still running. Stop it first.'); return; }
  if (!navigator.onLine) { toast('Text jobs need the internet.'); return; }
  if (!ai.hasAnyKey()) { toast('Add your AI API key first: Settings → AI & keys.', 'error'); return; }
  try { await ai.loadLibrary(); } catch (e) { toast(e.message, 'error'); return; }
  const { pid } = ctx;
  const ed = ctx.rel ? ctx.editor : null;
  const docName = ctx.rel ? strip(baseName(ctx.rel)) : '';
  const docText = ctx.rel ? ctx.currentText() : '';
  const selection = ed ? (opts.selection ?? ed.getSelectedMarkdown()) : '';
  const ba = ed ? ed.getBeforeAfter() : { before: '', after: '' };
  const onPaths = selectedDocs(pid);
  const preset = opts.preset || null;
  const presetFiles = preset ? filesUnder(pid, preset.path, preset.type) : [];
  const presetLabel = preset ? (preset.type === 'project' ? L.tree(pid).title : strip(baseName(preset.path))) : '';
  const uid = 'job' + Date.now().toString(36);

  // ---------- what the job works on (the desktop's rule: the selection, else the document, else the switched-on documents) ----------
  const radios = {};
  const radio = (value, label, enabled) => {
    const r = h('input', { type: 'radio', name: uid + '-src', value, id: `${uid}-${value}`, disabled: !enabled });
    radios[value] = r;
    return h('div', { class: 'check' + (enabled ? '' : ' muted') }, r, h('label', { for: r.id }, label));
  };
  const presetWords = presetFiles.reduce((n, p) => n + words(p === ctx.rel ? docText : L.readDoc(pid, p) || ''), 0);
  const srcBox = h('fieldset', { class: 'job-src' }, h('legend', {}, spec.kind === 'summary' ? 'What to summarise' : 'What to rewrite'),
    preset ? radio('item', `${preset.type === 'project' ? 'The whole project' : preset.type === 'folder' ? 'The folder' : 'The document'} "${presetLabel}" · ${presetWords.toLocaleString('en')} words${presetFiles.length > 1 ? ` in ${presetFiles.length} documents` : ''}`, presetFiles.length > 0) : null,
    ed ? radio('selection', `The selected text · ${words(selection).toLocaleString('en')} words`, !!selection.trim()) : null,
    ed ? radio('document', `This document, "${docName}" · ${words(docText).toLocaleString('en')} words`, !!docText.trim()) : null,
    radio('on', `The documents switched on for AI · ${onPaths.length} document(s)`, onPaths.length > 0));
  let start = null;
  if (preset && presetFiles.length) start = 'item';
  else if (selection.trim()) start = 'selection';
  else if (docText.trim()) start = 'document';
  else if (onPaths.length) start = 'on';   // a blank document: the switched-on documents (B11.2)
  if (!start) { toast('There is no text to work on.'); return; }
  radios[start].checked = true;
  const source = () => Object.values(radios).find((r) => r.checked)?.value;
  const multi = () => (source() === 'on' && onPaths.length > 0) || (source() === 'item' && preset.type !== 'file');

  // ---------- options ----------
  const modeOne = h('input', { type: 'radio', name: uid + '-mode', value: 'one', id: uid + '-one', checked: true });
  const modeEach = h('input', { type: 'radio', name: uid + '-mode', value: 'each', id: uid + '-each' });
  const modeBox = h('fieldset', { class: 'job-src' }, h('legend', {}, 'More than one document'),
    h('div', { class: 'check' }, modeOne, h('label', { for: modeOne.id }, 'One summary of all of them (one request)')),
    h('div', { class: 'check' }, modeEach, h('label', { for: modeEach.id }, 'A summary of each document (one request per document)')));
  const length = h('select', { class: 'field-input', id: uid + '-len', 'aria-label': 'Length' }, LENGTHS.map(([v, l]) => h('option', { value: v }, l)));
  length.value = kvGet('job.length', '') || 'medium';
  let model = kvGet(`job.${cmd}.model`, '') || ai.FREE_MODEL;
  const modelBtn = h('button', { type: 'button', class: 'btn job-model', 'aria-label': 'Model', onclick: () => pickModel({ title: 'Model for ' + spec.name, current: model,
    onPick: (id) => { model = id; update(); } }) });
  const modelNote = h('small', { class: 'muted job-model-note' });
  const instr = h('textarea', { class: 'field-input mono job-instr', rows: '5', 'aria-label': 'Instruction' });
  instr.value = kvGet(`job.${cmd}.prompt`, '') || spec.prompt;
  const resetBtn = button('Standard text', () => { instr.value = spec.prompt; }, 'ghost small');
  const extra = h('textarea', { class: 'field-input job-extra', rows: '2', 'aria-label': 'Extra instructions',
    placeholder: 'Optional. For example: Use the names in @/Notes/Characters. {{ and @ open lists, as in the chat.' });
  varHints(extra, ai.VARIABLES.filter(([n]) => n !== 'user_input' && (n !== 'selected_text' || selection.trim()) && (n !== 'selected_documents' || onPaths.length)));
  mentionList(extra, () => pid);
  const est = h('div', { class: 'job-est', role: 'status' });
  const lbl = (t) => h('label', { class: 'field-label' }, t);
  const lenBox = h('div', {}, lbl('Length'), length);
  const body = h('div', { class: 'job-dlg' }, srcBox, modeBox,
    spec.kind === 'summary' ? lenBox : null,
    lbl('Model'), modelBtn, modelNote,
    h('details', { class: 'job-instr-box' }, h('summary', {}, 'Instruction sent to the model'), instr, resetBtn),
    lbl('Extra instructions'), extra, est);

  let info = null;
  async function update() {
    modeBox.classList.toggle('hidden', !(spec.kind === 'summary' && multi()));
    modelBtn.textContent = model;
    info = await ai.infoFor(model);
    modelNote.textContent = info ? `Context ${info.context_length?.toLocaleString('en') ?? '?'} tokens · ${ai.perMillion(info.prompt_price)} in / ${ai.perMillion(info.completion_price)} out per million tokens`
      : 'No details known for this model.';
    const s = source();
    let w = 0, n = 1;
    if (s === 'selection') w = words(selection);
    else if (s === 'document') w = words(docText);
    else if (s === 'on') { n = onPaths.length; w = onPaths.reduce((x, p) => x + words(p === ctx.rel ? docText : L.readDoc(pid, p) || ''), 0); }
    else { n = presetFiles.length; w = presetWords; }
    const inTok = Math.round(w * 1.35);
    const outTok = spec.kind === 'tense' ? inTok : Math.min(inTok, length.value === 'long' ? Math.max(600, inTok / 8) : 600);
    const known = info && info.prompt_price != null && info.completion_price != null;
    const lines = [`About ${w.toLocaleString('en')} words${n > 1 ? ` in ${n} documents` : ''}, about ${inTok.toLocaleString('en')} tokens to send.`];
    if (known) lines.push(`Estimated cost: about ${ai.money(inTok * info.prompt_price + outTok * info.completion_price)}` + (spec.kind === 'tense' ? ' (the reply is about as long as the text).' : '.'));
    else lines.push('Price unknown for this model: the cost is shown after the run.');
    const one = !(multi() && (spec.kind === 'tense' || modeEach.checked));
    if (info?.context_length && one && inTok + (spec.kind === 'tense' ? inTok : 0) > info.context_length * 0.9) {
      lines.push(spec.kind === 'summary' && multi() ? 'Too long for this model as one request: choose "A summary of each document" or a model with a larger context.'
        : 'This may be too long for this model. Choose a smaller part or a model with a larger context.');
    } else if (spec.kind === 'tense' && info?.max_completion && inTok > info.max_completion * 0.9) {
      lines.push(`The rewritten text may be longer than this model can reply in one go (${info.max_completion.toLocaleString('en')} tokens), so it may be cut off.`);
    }
    est.replaceChildren(...lines.map((t, i) => h('p', { class: i >= 2 ? 'reply-warn small' : 'muted small' }, t)));
  }
  for (const el of [...Object.values(radios), modeOne, modeEach, length]) el.addEventListener('change', update);

  if (opts.quick) {   // straight to the result sheet: the real cost is shown there
    if (opts.length) length.value = opts.length;
    try {
      const job = await prepare();
      if (!job) return;
      if (opts.length) kvSet('job.length', length.value);
      run(job, ctx);
    } catch (e) { toast(e.message, 'error'); }
    return;
  }

  const runBtn = button('Run', async () => {
    runBtn.disabled = true;
    try {
      const job = await prepare();
      if (!job) { runBtn.disabled = false; return; }
      kvSet(`job.${cmd}.prompt`, instr.value.trim() === spec.prompt ? '' : instr.value);
      kvSet(`job.${cmd}.model`, model);
      kvSet('job.length', length.value);
      dlg.close('done');
      run(job, ctx);
    } catch (e) { toast(e.message, 'error'); runBtn.disabled = false; }
  }, 'primary');
  const dlg = sheet({ title: spec.name, cls: 'job-sheet', tall: true, body, actions: [button('Cancel', () => dlg.close('done'), 'ghost'), runBtn] });
  update();

  // ---------- turning the choices into requests (the desktop's prepare) ----------
  async function prepare() {
    let ex = extra.value.trim(), refDocs = [];
    if (ex) {
      const used = varsIn(ex);
      if (used.length) {
        const docsOn = onPaths.map((p) => ({ name: strip(p), text: p === ctx.rel ? docText : L.readDoc(pid, p) || '' }));
        ex = rewriteVars(ex, { before: ba.before, after: ba.after, selected_text: selection, selected_documents: ai.documentsBlock(docsOn) });
      }
      if (ex.includes('@')) {
        const refs = findRefs(extra.value, loadCandidates(pid));
        const unknown = unknownRefs(extra.value, refs);
        if (unknown.length && !(await confirmSheet('Reference not found', `Kalamo could not find ${unknown.join(', ')}. Type @ to pick from the list. Run without it?`, { ok: 'Run anyway' }))) return null;
        refDocs = expandRefs(refs, (p, path) => (p === pid && path === ctx.rel ? docText : null));
      }
    }
    const s = source();
    let units = [], label = '', target = s;
    const where = { folder: ctx.rel ? parentOf(ctx.rel) : '' };
    if (s === 'selection') { units = [{ name: `${docName} (selection)`, text: selection }]; label = `${docName} (selection)`; }
    else if (s === 'document') { units = [{ name: docName, text: docText, path: ctx.rel }]; label = docName; }
    else {
      let paths = onPaths, base = '';
      if (s === 'item') {
        paths = presetFiles;
        label = presetLabel;
        base = preset.type === 'folder' ? preset.path : '';
        where.folder = preset.type === 'project' ? '' : parentOf(preset.path);
        if (preset.type === 'file') target = 'file';
      } else label = 'the switched-on documents';
      for (const p of paths) {
        const text = p === ctx.rel ? docText : L.readDoc(pid, p);
        if (text != null) units.push({ name: strip(p), text, path: p, rel: base ? p.slice(base.length + 1) : p });
      }
    }
    units = units.filter((u) => u.text.trim());
    if (!units.length) throw new Error('There is no text to work on.');
    const several = target === 'on' || (target === 'item' && units.length > 0);
    const len = spec.kind === 'summary' ? LENGTHS.find(([v]) => v === length.value)[2] : '';
    const reqs = spec.kind === 'summary' && several && !modeEach.checked
      ? [{ label, units, text: ai.documentsBlock(units.map((u) => ({ name: u.name, text: u.text }))) }]
      : units.map((u) => ({ label: u.name, units: [u], text: u.text }));
    for (const r of reqs) r.message = jobMessage(instr.value, { length: len, extra: ex, refDocs, text: r.text });
    const inf = info || await ai.infoFor(model);
    if (inf?.context_length) {
      const tooBig = reqs.filter((r) => estimateTokens(r.message) + (spec.kind === 'tense' ? estimateTokens(r.text) : 0) > inf.context_length * 0.95);
      if (tooBig.length) throw new Error(`Too long for ${inf.name || model}: ${tooBig.slice(0, 3).map((r) => r.label).join(', ')}` +
        `${tooBig.length > 3 ? ` and ${tooBig.length - 3} more` : ''}. Choose a model with a larger context${spec.kind === 'summary' && reqs.length === 1 && several ? ', or "A summary of each document"' : ''}.`);
    }
    const coll = collectionFor(model);
    return { cmd, spec, label, target, several, where, model, info: inf,
      settings: { temperature: spec.kind === 'tense' ? TENSE_TEMPERATURE : (coll?.temperature ?? null), max_tokens: null,
        reasoning_effort: coll?.reasoning_effort || '', use_thinking: !!coll?.use_thinking },
      original: s === 'selection' ? selection : null, reqs };
  }
}

// ---------- running and the result sheet ----------
const STATES = { waiting: 'waiting', running: 'working…', done: 'done', failed: 'failed', skipped: 'not done' };

function run(job, ctx) {
  busy = true;
  const { pid } = ctx;
  for (const r of job.reqs) Object.assign(r, { state: 'waiting', out: '', cost: null, error: '', cut: false, stopped: false });
  const J = { state: 'running', cancelled: false, run: null, shown: 0, kept: false };
  const status = h('p', { class: 'reply-cost job-status', role: 'status', 'aria-live': 'polite' }, 'Starting…');
  const list = h('ol', { class: 'job-list' + (job.reqs.length > 1 ? '' : ' hidden'), 'aria-label': 'Documents' });
  const textEl = h('div', { class: 'reply-text job-out', 'aria-live': 'polite' });
  const meta = h('div', { class: 'reply-meta' }, h('b', {}, `${job.spec.name}: ${job.label}`), h('span', {}, job.model));
  const stopBtn = button([icon('stop'), 'Stop'], () => stop(), 'danger');
  const s = sheet({ title: '', cls: 'reply job-result', tall: true, body: h('div', {}, meta, status, list, textEl), actions: [stopBtn],
    guard: () => {
      if (J.state === 'running') { stop(); return false; }   // Back while running: stop (the results so far stay)
      if (J.kept || !job.reqs.some((r) => r.out.trim())) return true;
      discard();
      return false;
    },
    onClose: () => { if (J.run) J.run.stop(); J.cancelled = true; busy = false; } });
  const foot = s.el.querySelector('.sheet-foot');

  const paintNow = () => {
    const md = J.shown < 0 ? combined() : job.reqs[J.shown]?.out || '';
    try { textEl.replaceChildren(...markdownToElement(md).childNodes); } catch (e) { textEl.textContent = md; }
  };
  let paintT = 0;
  const paint = () => { if (!paintT) paintT = setTimeout(() => { paintT = 0; paintNow(); }, 120); };

  function drawList() {
    if (job.reqs.length < 2) return;
    list.replaceChildren(...job.reqs.map((r, i) => h('li', { class: i === J.shown ? 'current' : '' },
      h('button', { type: 'button', class: 'job-item', onclick: () => { J.shown = i; drawList(); paintNow(); } },
        h('span', {}, r.label), h('span', { class: 'muted small' },
          ` · ${STATES[r.state]}${r.cut ? ' (cut off)' : ''}${r.error ? ': ' + r.error : ''}${r.cost != null ? ' · ' + ai.money(r.cost) : ''}`)))));
  }

  /** All results as one Markdown text (each under a heading when there are several). */
  function combined() {
    if (job.reqs.length === 1) return job.reqs[0].out.trim();
    return job.reqs.filter((r) => r.out.trim() && r.state === 'done').map((r) => `## ${r.label}\n\n${r.out.trim()}`).join('\n\n');
  }

  async function go() {
    J.state = 'running';
    foot.replaceChildren(stopBtn);
    textEl.classList.add('waiting');
    for (let i = 0; i < job.reqs.length; i++) {
      const r = job.reqs[i];
      if (r.state === 'done') continue;
      if (J.cancelled) { r.state = 'skipped'; continue; }
      Object.assign(r, { state: 'running', out: '', error: '', cut: false, stopped: false });
      J.shown = i;
      drawList(); paintNow();
      await runOne(r, i);
    }
    J.state = 'finished';
    textEl.classList.remove('waiting');
    const cost = job.reqs.reduce((n, r) => n + (r.cost || 0), 0);
    const failed = job.reqs.filter((r) => r.state === 'failed').length, skipped = job.reqs.filter((r) => r.state === 'skipped').length;
    const cut = job.reqs.filter((r) => r.cut).length;
    status.textContent = [J.cancelled ? 'Stopped.' : 'Done.', `Cost: ${ai.money(cost)}`,
      failed ? `${failed} failed` : '', skipped ? `${skipped} not done` : '', cut ? `${cut} cut off at the maximum length` : ''].filter(Boolean).join(' · ');
    status.classList.toggle('reply-warn', !!(failed || cut));
    if (job.reqs.length === 1 && job.reqs[0].error) status.textContent += ` · ${job.reqs[0].error}`;
    if (job.spec.kind === 'summary' && job.reqs.length > 1) J.shown = -1;   // all summaries together
    drawList(); paintNow(); drawActions();
  }

  function runOne(r, i) {
    return new Promise((resolve) => {
      const n = job.reqs.length;
      const prefix = n > 1 ? `${i + 1} of ${n}: ${r.label} · ` : '';
      status.textContent = prefix + 'Sending…';
      J.run = ai.startRun({ model: job.model, messages: [{ role: 'user', content: r.message }], ...job.settings }, job.info, (e) => {
        if (e.type === 'delta') { r.out += e.text; if (J.shown === i) paint(); if (!status.textContent.endsWith('Writing…')) status.textContent = prefix + 'Writing…'; }
        else if (e.type === 'thinking') status.textContent = prefix + 'Thinking…';
        else if (e.type === 'provider') status.textContent = prefix + `Writing… (${e.provider}${e.billing_stops === false ? ': keeps billing after Stop' : ''})`;
        else if (e.type === 'error') r.error = e.message;
        else if (e.type === 'done') { r.cost = e.cost ?? null; r.cut = e.finish_reason === 'length'; if (e.stopped) r.stopped = true; }
      });
      J.run.done.catch((err) => { r.error = r.error || err.message; }).finally(() => {
        J.run = null;
        const has = !!r.out.trim();
        if (r.stopped || (J.cancelled && !has)) { r.state = has ? 'failed' : 'skipped'; if (has) r.error = 'stopped before the end'; }
        else if (has && !r.error) r.state = 'done';
        else { r.state = 'failed'; r.error = has ? 'the reply broke off: ' + r.error : (r.error || 'no reply came back'); }
        resolve();
      });
    });
  }

  function stop() {
    if (J.state !== 'running') return;
    J.cancelled = true;
    status.textContent = 'Stopping…';
    if (J.run) J.run.stop();
  }

  // ---------- what to do with the result (the desktop's choices) ----------
  const ed = ctx.rel ? ctx.editor : null;
  const lockedNow = () => !!(ctx.locked && ctx.locked());
  function drawActions() {
    const ok = job.reqs.filter((r) => r.state === 'done');
    const b = (label, fn, cls = 'ghost') => button(label, fn, cls);
    const btns = [];
    if (ok.length) {
      if (job.spec.kind === 'summary') {
        btns.push(b('Save as new document…', () => saveNew(), 'primary'));
        if (ed) btns.push(b('Insert at cursor', () => insertHere()));
      } else if (job.reqs.length === 1) {
        if (job.target === 'selection') btns.push(b('Replace the selection', () => replaceSel(), 'primary'));
        if (job.reqs[0].units[0].path) btns.push(b('Replace the document text', () => replaceDocs(), job.target === 'selection' ? 'ghost' : 'primary'));
        btns.push(b('Save as new document…', () => saveNew()));
        if (ed) btns.push(b('Insert at cursor', () => insertHere()));
      } else {
        btns.push(b('Save as new documents…', () => saveNewFolder(), 'primary'));
        btns.push(b('Replace the originals…', () => replaceDocs()));
      }
      btns.push(button(icon('copy'), () => copy(), 'ghost job-copy', { 'aria-label': 'Copy', title: 'Copy' }));
      btns.push(button(icon('speaker'), () => {
        const text = J.shown >= 0 && job.reqs.length > 1 && job.spec.kind === 'tense' ? job.reqs[J.shown].out : combined();
        if (text.trim()) readAloud(text, { title: job.spec.name });
      }, 'ghost job-read', { 'aria-label': 'Read aloud', title: 'Read aloud' }));
    }
    btns.push(b('Run again…', () => again()));
    btns.push(ok.length
      ? button(icon('discard'), () => discard(), 'danger job-discard', { 'aria-label': 'Discard', title: 'Discard' })
      : b('Close', () => discard(), 'ghost'));
    foot.replaceChildren(...btns);
  }
  const finish = () => { J.kept = true; s.close('done'); };

  async function discard() {
    if (job.reqs.some((r) => r.out.trim()) && !J.kept
      && !(await confirmSheet('Discard the result?', 'It has not been saved or inserted. What it cost is not refunded.', { ok: 'Discard', danger: true }))) return;
    finish();
  }
  async function again() {
    const failed = job.reqs.filter((r) => r.state !== 'done');
    const only = failed.length && failed.length < job.reqs.length;
    if (!(await confirmSheet('Run again?', (only ? `This sends the ${failed.length} request(s) that did not finish again.` : 'This sends everything again and replaces the results.') + ' It is billed again.', { ok: 'Run again' }))) return;
    if (!only) for (const r of job.reqs) r.state = 'waiting';
    J.cancelled = false;
    status.classList.remove('reply-warn');
    go();
  }
  async function copy() {
    const text = J.shown >= 0 && job.reqs.length > 1 && job.spec.kind === 'tense' ? job.reqs[J.shown].out : combined();
    try { await navigator.clipboard.writeText(text); toast('Copied (as Markdown).'); } catch (e) { toast('Could not copy.', 'error'); }
  }
  function insertHere() {
    if (lockedNow()) { toast(L.LOCKED_MESSAGE); return; }
    if (!putInDocument(ed, combined(), false)) { toast('Could not insert here.', 'error'); return; }
    ctx.changed();
    toast('Inserted at the cursor.');
    finish();
  }
  async function replaceSel() {
    if (lockedNow()) { toast(L.LOCKED_MESSAGE); return; }
    const text = job.reqs[0].out.trim();
    if (ed.getSelectedMarkdown() === job.original) {
      ed.insertMarkdown(text);
      ctx.changed();
      toast('Selection replaced. Undo with the keyboard if needed.');
      finish();
      return;
    }
    if (await confirmSheet('The selection has changed', 'The text selected now is not the text that was rewritten. Insert the result at the cursor instead?', { ok: 'Insert at cursor' })) {
      putInDocument(ed, text, false); ctx.changed(); toast('Inserted.'); finish();
    }
  }

  /** Write each result over its document (safety copy first). Failed, cut-off and locked documents are left out. */
  async function replaceDocs() {
    const done = job.reqs.filter((r) => r.state === 'done' && !r.cut && r.units[0].path);
    const isOpen = (u) => u.path === ctx.rel;
    const locked = done.filter((r) => (isOpen(r.units[0]) ? lockedNow() : L.isLocked(pid, r.units[0].path)));
    const ok = done.filter((r) => !locked.includes(r));
    const left = job.reqs.length - done.length;
    const lockNote = locked.length ? ` ${locked.length} locked document(s) are left out (${locked.map((r) => r.label).join(', ')}): This document is locked.` : '';
    if (!ok.length) { toast(locked.length ? `Nothing was replaced.${lockNote}` : 'Nothing can be written back (failed or cut off).', 'error'); return; }
    if (!(await confirmSheet(ok.length > 1 ? `Replace ${ok.length} documents?` : 'Replace the document text?',
      `${ok.length > 1 ? `The text of ${ok.length} documents` : `The text of "${ok[0].label}"`} will be replaced by the rewritten text. ` +
      'A safety copy of each is kept on this phone first (.kalamo/safety in the project).' +
      (left ? ` ${left} result(s) that failed or were cut off are left out.` : '') + lockNote, { ok: 'Replace' }))) return;
    const failed = [];
    for (const r of ok) {
      const u = r.units[0];
      const text = r.out.trim() + '\n';
      try {
        await safetyCopy(pid, u.path, isOpen(u) ? ctx.currentText() : L.readDoc(pid, u.path));
        if (isOpen(u)) {
          const v = ed.view, st = v.state;
          v.dispatch(st.tr.replaceWith(0, st.doc.content.size, markdownToDoc(text).content).scrollIntoView());
          ctx.changed();
        } else await L.saveDoc(pid, u.path, text);
      } catch (e) { failed.push(`${r.label}: ${e.message}`); }
    }
    requestSync();
    ctx.refresh?.();
    const msg = `Replaced ${ok.length - failed.length} document(s).${lockNote}`;
    if (failed.length) toast(`${msg} Not replaced: ${failed.join('; ')}`, 'error');
    else { toast(msg); finish(); }
  }

  async function saveNew() {
    const name = job.spec.kind === 'summary' ? `Summary of ${baseName(job.label)}` : `${baseName(job.label)} (${job.spec.tense} tense)`;
    const n = await ask('Save as new document', { value: name.replace(/[\\/:*?"<>|]/g, '-'), label: 'Name', ok: 'Save',
      note: job.where.folder ? `In the folder "${job.where.folder}".` : 'At the top of the project.' });
    if (n == null) return;
    try {
      const rel = await uniqueNode(pid, job.where.folder, 'file', n.trim() || name, combined() + '\n');
      requestSync();
      ctx.refresh?.();
      toast(`Saved as "${strip(rel)}".`);
      finish();
    } catch (e) { toast(e.message, 'error'); }
  }

  /** Tense of several documents: new documents in a new folder, in the same folder structure. */
  async function saveNewFolder() {
    const ok = job.reqs.filter((r) => r.state === 'done');
    const n = await ask('Save as new documents', { value: `${baseName(job.label)} (${job.spec.tense} tense)`.replace(/[\\/:*?"<>|]/g, '-'), label: 'New folder', ok: 'Save',
      note: `${ok.length} document(s) go into a new folder${job.where.folder ? ` inside "${job.where.folder}"` : ''}. The originals are not changed.` +
        (ok.length < job.reqs.length ? ` ${job.reqs.length - ok.length} that failed are left out.` : '') });
    if (n == null) return;
    try {
      const root = await uniqueNode(pid, job.where.folder, 'folder', n.trim() || 'Rewritten');
      for (const r of ok) {
        const u = r.units[0];
        let parent = root;
        for (const d of parentOf(u.rel || baseName(u.path || r.label)).split('/').filter(Boolean)) {
          const p = `${parent}/${d}`;
          if (!fs.isFolder(`${pid}/${p}`)) await L.createNode(pid, parent, 'folder', d);
          parent = p;
        }
        await uniqueNode(pid, parent, 'file', strip(baseName(u.path || r.label)), r.out.trim() + '\n');
      }
      requestSync();
      ctx.refresh?.();
      toast(`Saved ${ok.length} document(s) in "${root}".${ok.some((r) => r.cut) ? ' Some were cut off at the maximum length: check their ends.' : ''}`);
      finish();
    } catch (e) { toast(e.message, 'error'); }
  }

  drawList();
  go();
}

/** A new document or folder; a name that is taken gets " (2)", " (3)"… */
async function uniqueNode(pid, parent, kind, name, text = '') {
  for (let i = 1; i < 100; i++) {
    try { return await L.createNode(pid, parent, kind, i === 1 ? name : `${name} (${i})`, text); }
    catch (e) { if (!/already exists/.test(e.message)) throw e; }
  }
  throw new Error('Too many documents with this name.');
}

/** The desktop's safety copy, kept on this phone: <project>/.kalamo/safety/<stamp> - <name> (never synced). */
async function safetyCopy(pid, rel, text) {
  if (text == null) return;
  const dir = `${pid}/.kalamo/safety`;
  const suffix = ` - ${baseName(rel)}`;
  const old = fs.list(dir).filter((e) => e.kind === 'file' && e.name.endsWith(suffix)).map((e) => e.name).sort();
  if (old.length && fs.read(`${dir}/${old[old.length - 1]}`) === text) return;
  await fs.write(`${dir}/${stamp()}${suffix}`, text);
  for (const n of [...old, 'new'].slice(0, -SAFETY_KEEP)) await fs.remove(`${dir}/${n}`);
}

/** What a tap on Summarise or a tense does on the phone: lengths first for a summary, then straight to the result. */
export function startJob(cmd, ctx, opts = {}) {
  if (JOBS[cmd]?.kind === 'summary') return pickLength((len) => openJob(cmd, ctx, { ...opts, quick: true, length: len }), () => openJob(cmd, ctx, opts));
  return openJob(cmd, ctx, { ...opts, quick: true });
}

const LENGTH_NAMES = { short: 'Short', medium: 'Medium', long: 'Long' };   // the owner's words for the three buttons
/** Summarise: only the length (owner, 18 Nov 2026). onPick('short' | 'medium' | 'long'); onMore opens the full sheet. */
export function pickLength(onPick, onMore) {
  const s = sheet({ title: 'Summarise', body: h('div', {},
    h('div', { class: 'job-lengths' }, LENGTHS.map(([k, label]) => h('button', { type: 'button', class: 'btn job-length', dataset: { len: k },
      onclick: () => { s.close('done'); onPick(k); } }, h('b', {}, LENGTH_NAMES[k] || k), h('small', { class: 'muted' }, (/\(([^)]*)\)/.exec(label) || ['', ''])[1])))),
    onMore ? h('button', { type: 'button', class: 'btn ghost job-more', onclick: () => { s.close('done'); onMore(); } }, 'More options…') : null) });
  return s;
}

/** Pick one of the three tenses (the binder's "Change the tense…"). */
export function pickTense(onPick) {
  const s = sheet({ title: 'Rewrite in another tense', body: h('div', { class: 'action-list' },
    ['past', 'present', 'future'].map((k) => h('button', { type: 'button', class: 'action', onclick: () => { s.close('done'); onPick(k); } },
      icon('spark'), h('span', {}, JOBS[k].name)))) });
}

