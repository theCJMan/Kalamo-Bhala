// /dictatemath and /dictatescience on the phone (lion): speak a formula, Kalamo writes it as LaTeX with the desktop's
// free offline rules (kalamo/static/js/mathvoice.js + scivoice.js, copied in by the build), live, while you speak.
// The words can also be typed or corrected in the box (or spoken with the keyboard's own microphone).
// "Convert with AI" (online, with an OpenRouter key) asks a cheap model once: the estimate first, Stop, the real cost
// after, never retried. What comes back is only shown as a formula and put in as text, never run.
import { h, sheet, button, toast } from './util.js';
import { renderMath } from '../vendor/kalamo-editor.js';
import { spokenToLatexBySubject, DEFAULT_FORMULA_MODEL, FORMULA_MAX_TOKENS } from './mathvoice.js';
import { aiFormulaMessages, cleanAiLatex } from './scivoice.js';
import * as ai from './ai.js';
import { getKey, kvGet } from './settings.js';

const SUBJECTS = [['maths', 'Maths'], ['chemistry', 'Chemistry'], ['physics', 'Physics']];
const HINTS = {
  maths: 'For example “x squared minus 4x plus 3 equals 0” or “fraction of a over b”.',
  chemistry: 'For example “two H two plus O two yields two H two O”.',
  physics: 'For example “F net equals m a” or “nine point eight metres per second squared”.',
};
const Recognition = () => (typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null);
export const formulaModel = () => kvGet('formula_model', '') || DEFAULT_FORMULA_MODEL;

/** onPick(latex, isBlock). opts.subject: 'maths' | 'chemistry' | 'physics'. */
export function openDictation(onPick, opts = {}) {
  let subject = SUBJECTS.some(([k]) => k === opts.subject) ? opts.subject : 'maths';
  let latex = '', rec = null, listening = false, run = null;
  const words = h('textarea', { class: 'field-input dict-words', rows: 2, 'aria-label': 'Spoken words', placeholder: 'Your words appear here (you can type or correct them)' });
  const hint = h('p', { class: 'muted small dict-hint' });
  const out = h('textarea', { class: 'field-input mono dict-latex', rows: 2, spellcheck: 'false', autocapitalize: 'off', 'aria-label': 'Formula (LaTeX)' });
  const preview = h('div', { class: 'sci-preview dict-preview', 'aria-live': 'polite' });
  const warn = h('p', { class: 'muted small dict-warn' });
  const status = h('p', { class: 'small dict-status' });
  const micBtn = button('🎙️ Start speaking', () => (listening ? stopMic() : startMic()), 'primary dict-mic');
  const aiBtn = button('✦ Convert with AI', () => convertAi(), 'dict-ai');
  const stopBtn = button('Stop', () => run && run.stop(), 'danger dict-stop hidden');
  const tabs = {};
  const seg = h('div', { class: 'seg dict-subjects', role: 'tablist' }, SUBJECTS.map(([k, label]) => (tabs[k] = h('button', { type: 'button', role: 'tab', class: 'dict-subject', dataset: { subject: k },
    onclick: () => { subject = k; paint(); convert(); } }, label))));
  function paint() {
    for (const [k, b] of Object.entries(tabs)) { b.classList.toggle('on', k === subject); b.setAttribute('aria-selected', String(k === subject)); }
    hint.textContent = HINTS[subject];
    aiBtn.classList.toggle('hidden', !navigator.onLine || !ai.hasKeyFor(formulaModel()));
  }
  let seq = 0;
  async function draw() {
    const src = out.value.trim();
    const n = ++seq;
    if (!src) { preview.replaceChildren(h('span', { class: 'muted' }, 'The formula shows here.')); return; }
    try {
      const r = await renderMath(src, { displayMode: true });
      if (n !== seq) return;
      if (r.error) preview.replaceChildren(h('span', { class: 'sci-error' }, 'Not valid yet: ' + r.error)); else preview.innerHTML = r.html;
    } catch (e) { preview.replaceChildren(h('span', { class: 'muted' }, 'No preview')); }
  }
  /** the free offline rules, live */
  function convert() {
    const r = spokenToLatexBySubject(words.value.trim(), subject);
    latex = r.latex || '';
    out.value = latex;
    warn.textContent = (r.warnings || []).join(' ');
    draw();
  }
  words.addEventListener('input', convert);
  out.addEventListener('input', draw);

  function startMic() {
    const R = Recognition();
    if (!R) { toast('This phone cannot listen here: use the microphone on the keyboard to speak into the box.', 'error'); words.focus(); return; }
    try {
      rec = new R();
      rec.lang = kvGet('spell_lang', '') || navigator.language || 'en-US';
      rec.continuous = true;
      rec.interimResults = true;
      let base = words.value.trim();
      rec.onresult = (e) => {
        let fin = '', interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          if (e.results[i].isFinal) fin += e.results[i][0].transcript; else interim += e.results[i][0].transcript;
        }
        if (fin) base = (base + ' ' + fin).trim();
        words.value = (base + (interim ? ' ' + interim : '')).trim();
        convert();
      };
      rec.onerror = (e) => { status.textContent = e.error === 'not-allowed' ? 'The microphone was not allowed.' : `Listening stopped (${e.error}).`; };
      rec.onend = () => { listening = false; micBtn.textContent = '🎙️ Start speaking'; };
      rec.start();
      listening = true;
      micBtn.textContent = '■ Stop listening';
      status.textContent = 'Listening…';
    } catch (e) { toast(`Could not listen: ${e.message}`, 'error'); }
  }
  function stopMic() { try { rec && rec.stop(); } catch (e) { /* stopped */ } listening = false; micBtn.textContent = '🎙️ Start speaking'; status.textContent = ''; }

  async function convertAi() {
    const spoken = words.value.trim();
    if (!spoken) { toast('Say or type the formula first.'); return; }
    if (!navigator.onLine || !ai.hasKeyFor(formulaModel())) { toast('The AI needs the internet and an AI API key (Settings → AI & keys).', 'error'); return; }
    const model = formulaModel();
    const messages = aiFormulaMessages(spoken, subject);
    let info = null;
    try { info = await ai.infoFor(model); } catch (e) { info = null; }
    const est = ai.estimate(messages, info, FORMULA_MAX_TOKENS);
    status.textContent = `Asking ${model} (at most about ${ai.money(est.max)})…`;
    aiBtn.classList.add('hidden'); stopBtn.classList.remove('hidden');
    let raw = '', error = null;
    run = ai.startRun({ model, messages, max_tokens: FORMULA_MAX_TOKENS, temperature: 0 }, info, (e) => {
      if (e.type === 'delta') { raw += e.text; out.value = cleanAiLatex(raw); draw(); }
      else if (e.type === 'error') error = e.message;
      else if (e.type === 'done') {
        run = null;
        stopBtn.classList.add('hidden'); paint();
        status.textContent = error ? error : `${e.stopped ? 'Stopped. ' : ''}Cost: ${ai.money(e.cost)}.`;
      }
    });
  }

  const take = (block) => {
    const v = out.value.trim();
    if (!v) { toast('There is no formula yet.'); return; }
    s.close('done');
    onPick(v, block);
  };
  const s = sheet({
    title: subject === 'maths' ? 'Dictate maths' : 'Dictate science', tall: true, cls: 'dict-sheet',
    body: h('div', {}, seg, hint, h('div', { class: 'dict-row' }, micBtn, aiBtn, stopBtn), status, words,
      h('label', { class: 'field-label' }, 'Formula (LaTeX, you may change it)'), out, preview, warn),
    actions: [button('Insert in the line ($)', () => take(false), 'dict-inline'), button('Insert as a block ($$)', () => take(true), 'primary dict-block')],
    onClose: () => { stopMic(); if (run) run.stop(); },
  });
  paint(); convert();
  return s;
}
