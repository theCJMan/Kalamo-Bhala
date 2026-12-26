// Prose dictation on the phone (PWA, fox):
//   - Free live mode: Chrome/Android Web Speech API (SpeechRecognition)
//   - AI dictation mode: record WAV in-browser -> transcribe via OpenRouter, OpenAI direct, or Google Gemini direct
//   - Spoken-punctuation & safe math/science symbol layer (spoken_punct.js, 10 languages, WASM + JS mirror)
//   - Smart ProseMirror insertion: real paragraph/line splits (\n) and no extra space before attaching punctuation
import { h, icon, toast } from './util.js';
import { applySpokenPunctuation, insertDictatedIntoProseMirror } from './spoken_punct.js';
import { dictationMode, spokenPunctOn, speechLang, spellLang, voiceModel, getKey, getProviderKey } from './settings.js';
import { CONFIG } from './config.js';
import { splitModel, providerBase, providerHeaders } from './ai.js';

const SR = () => (typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null);
const activeLang = () => speechLang() || spellLang() || navigator.language || 'en-ZA';

let currentRun = null;
let barEl = null;

export const isDictating = () => !!currentRun;
export function stopProseDictation() { if (currentRun) currentRun.stop(); }

function showBar(text, buttons = []) {
  if (!barEl) {
    barEl = h('div', { class: 'ra-bar dict-bar', role: 'status', 'aria-live': 'polite' });
    document.body.append(barEl);
  }
  barEl.replaceChildren(
    icon('mic'),
    h('span', { class: 'ra-t' }, text),
    ...buttons,
  );
}
function hideBar() { barEl?.remove(); barEl = null; }

/** Insert dictated text into the ProseMirror editor with real paragraph/line splits and smart spacing. */
export function insertDictatedIntoEditor(ed, text) {
  if (!ed || !ed.view || !text) return;
  insertDictatedIntoProseMirror(ed.view, text);
}

/** Start prose dictation into the active document. Returns { send(), stop(), mode } or null. */
export async function startProseDictation({ onFinal, onState = () => {} }) {
  if (currentRun) currentRun.stop();
  const mode = dictationMode();
  const emit = (raw) => {
    const t = String(raw || '').replace(/^[ \t]+|[ \t]+$/g, '');
    if (!t) return;
    const out = applySpokenPunctuation(t, { lang: activeLang(), enabled: spokenPunctOn(), autoCap: true });
    if (out) onFinal(out);
  };
  if (mode === 'browser') {
    const Rec = SR();
    if (!Rec) {
      toast('This browser has no built-in dictation. Switch to "AI dictation" in Settings → Writing and language, or use your keyboard microphone.', 'error');
      return null;
    }
    currentRun = startBrowser(Rec, emit, onState);
    return currentRun;
  }
  currentRun = await startAi(emit, onState);
  return currentRun;
}

function startBrowser(Rec, emit, onState) {
  const rec = new Rec();
  rec.lang = activeLang();
  rec.continuous = true;
  rec.interimResults = true;
  let stopped = false, ended = false, interim = '';
  const quit = () => { stopped = true; try { rec.abort(); } catch (e) { /* already stopped */ } };
  const done = (why) => {
    if (ended) return;
    ended = true;
    if (currentRun === c) currentRun = null;
    hideBar();
    onState('idle', why);
  };
  const c = {
    mode: 'browser',
    send() { if (ended) return; quit(); const t = interim.replace(/^[ \t]+|[ \t]+$/g, ''); interim = ''; if (t) emit(t); done('sent'); },
    stop() { if (ended) return; quit(); interim = ''; done('stopped'); },
  };
  const btns = () => [
    h('button', { type: 'button', class: 'ra-btn', onclick: () => c.send() }, 'Done'),
    h('button', { type: 'button', class: 'ra-btn', onclick: () => c.stop() }, 'Cancel'),
  ];
  rec.onresult = (e) => {
    if (stopped) return;
    interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) emit(r[0].transcript);
      else interim += r[0].transcript;
    }
    showBar(interim ? `Dictating: ${interim}` : `Listening (${rec.lang})…`, btns());
  };
  rec.onerror = (e) => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    stopped = true;
    toast(e.error === 'not-allowed' || e.error === 'service-not-allowed'
      ? 'Microphone permission was denied. Allow the microphone in Chrome settings and try again.'
      : `Dictation stopped (${e.error}).`, 'error');
    done('error');
  };
  rec.onend = () => { if (!stopped) { try { rec.start(); } catch (e) { done('error'); } } else done('stopped'); };
  try { rec.start(); } catch (e) { toast(`Could not start dictation: ${e.message}`, 'error'); return null; }
  onState('listening');
  showBar(`Listening (${rec.lang})…`, btns());
  return c;
}

async function startAi(emit, onState) {
  if (!navigator.onLine) { toast('AI dictation needs an internet connection.', 'error'); return null; }
  const target = pickAiTranscribeTarget();
  if (!target) {
    toast('Add an OpenRouter, OpenAI, or Google Gemini API key in Settings → AI & keys to use AI dictation.', 'error');
    return null;
  }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (e) { toast('Microphone permission was denied. Allow the microphone and try again.', 'error'); return null; }
  const rec = new MediaRecorder(stream);
  const parts = [];
  let cancelled = false, ctrl = null, why = 'sent';
  const started = Date.now();
  const c = {
    mode: 'ai',
    send() { if (rec.state === 'recording') rec.stop(); },
    stop() { cancelled = true; why = 'stopped'; if (rec.state === 'recording') rec.stop(); else if (ctrl) ctrl.abort(); },
  };
  const btns = () => [
    h('button', { type: 'button', class: 'ra-btn', onclick: () => c.send() }, 'Send'),
    h('button', { type: 'button', class: 'ra-btn', onclick: () => c.stop() }, 'Cancel'),
  ];
  const tick = setInterval(() => {
    const s = Math.round((Date.now() - started) / 1000);
    showBar(`Recording ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} (AI dictation)…`, btns());
  }, 500);
  rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  rec.onstop = async () => {
    clearInterval(tick);
    stream.getTracks().forEach((t) => t.stop());
    if (cancelled) { finish(); return; }
    onState('writing');
    ctrl = new AbortController();
    showBar('Transcribing audio…', [h('button', { type: 'button', class: 'ra-btn', onclick: () => c.stop() }, 'Cancel')]);
    try {
      const wavB64 = await toWav16k(new Blob(parts, { type: rec.mimeType }));
      const text = await transcribeDirect(target, wavB64, activeLang(), ctrl.signal);
      if (text && !cancelled) emit(text);
    } catch (e) {
      if (e.name !== 'AbortError') { toast(`AI dictation failed: ${e.message}`, 'error'); why = 'error'; }
    }
    finish();
  };
  const finish = () => { if (currentRun === c) currentRun = null; hideBar(); onState('idle', why); };
  rec.start(1000);
  onState('recording');
  showBar('Recording 0:00 (AI dictation)…', btns());
  return c;
}

function pickAiTranscribeTarget() {
  const m = voiceModel();
  const { provider, model } = splitModel(m);
  if (provider === 'google' && getProviderKey('google')) return { provider: 'google', model, key: getProviderKey('google') };
  if (provider === 'openai' && getProviderKey('openai')) return { provider: 'openai', model, key: getProviderKey('openai') };
  if (!provider && getKey()) return { provider: 'openrouter', model: m, key: getKey() };
  if (getKey()) return { provider: 'openrouter', model: 'google/gemini-3.1-flash-lite', key: getKey() };
  if (getProviderKey('google')) return { provider: 'google', model: 'gemini-2.5-flash', key: getProviderKey('google') };
  if (getProviderKey('openai')) return { provider: 'openai', model: 'gpt-4o-mini-transcribe', key: getProviderKey('openai') };
  return null;
}

async function transcribeDirect(target, wavB64, lang, signal) {
  const hint = lang ? ` The speaker uses language code ${lang}.` : '';
  const instruction = 'Write out exactly what is said in this recording, in the language spoken, with normal punctuation and ' +
    'paragraphs. When the speaker says a punctuation or symbol command on purpose (comma, full stop, colon, semicolon, ' +
    'question mark, exclamation mark, new line, new paragraph, degrees Celsius, plus or minus, or equivalents in the spoken ' +
    'language), write the mark or symbol instead of the word. Reply with the words only, nothing else.' + hint;

  if (target.provider === 'google') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(target.model)}:generateContent?key=${encodeURIComponent(target.key)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: instruction }, { inlineData: { mimeType: 'audio/wav', data: wavB64 } }] }],
      }),
    });
    const j = await res.json();
    if (!res.ok) throw new Error(j?.error?.message || `HTTP ${res.status}`);
    return (j?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
  }

  if (target.provider === 'openai') {
    const bytes = Uint8Array.from(atob(wavB64), (c) => c.charCodeAt(0));
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: 'audio/wav' }), 'dictation.wav');
    form.append('model', target.model || 'gpt-4o-mini-transcribe');
    if (lang) form.append('language', String(lang).split(/[-_]/)[0].toLowerCase());
    const res = await fetch(`${providerBase('openai')}/audio/transcriptions`, {
      method: 'POST',
      headers: providerHeaders('openai', target.key),
      signal,
      body: form,
    });
    const j = await res.json();
    if (!res.ok) throw new Error(j?.error?.message || `HTTP ${res.status}`);
    return String(j?.text || '').trim();
  }

  // OpenRouter chat/completions with input_audio
  const res = await fetch(`${CONFIG.OPENROUTER_BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${target.key}`,
      'HTTP-Referer': CONFIG.APP_URL,
      'X-Title': 'Kalamo Bhala Mobile',
    },
    signal,
    body: JSON.stringify({
      model: target.model,
      messages: [{ role: 'user', content: [{ type: 'text', text: instruction }, { type: 'input_audio', input_audio: { data: wavB64, format: 'wav' } }] }],
    }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(j?.error?.message || `HTTP ${res.status}`);
  return String(j?.choices?.[0]?.message?.content || '').trim();
}

async function toWav16k(blob) {
  const buf = await blob.arrayBuffer();
  const ac = new AudioContext();
  const audio = await ac.decodeAudioData(buf);
  ac.close();
  const frames = Math.max(1, Math.ceil(audio.duration * 16000));
  const off = new OfflineAudioContext(1, frames, 16000);
  const src = off.createBufferSource();
  src.buffer = audio;
  src.connect(off.destination);
  src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const out = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const str = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); out.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true); out.setUint32(24, 16000, true);
  out.setUint32(28, 32000, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); str(36, 'data'); out.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  const bytes = new Uint8Array(out.buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Transcribe an imported audio File/Blob into plain text with spoken-punctuation cleanup. */
export async function transcribeAudioFile(blob, signal) {
  if (!navigator.onLine) throw new Error('Audio transcription needs an internet connection.');
  const target = pickAiTranscribeTarget();
  if (!target) throw new Error('Add an OpenRouter, OpenAI, or Google Gemini API key in Settings → AI & keys to transcribe audio files.');
  const wavB64 = await toWav16k(blob);
  const raw = await transcribeDirect(target, wavB64, activeLang(), signal);
  return applySpokenPunctuation(raw, { lang: activeLang(), enabled: spokenPunctOn(), autoCap: true }) || raw;
}
