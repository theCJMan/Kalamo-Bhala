// Read aloud on the phone (PWA):
//   - Phase 1: Offline language auto-detection (WASM/JS) + smart phone voice selection + missing-voice notice
//   - Phase 2: Multi-provider AI Read Aloud (OpenRouter, OpenAI direct, Google Gemini direct) with language guidance
//   - Phase 3: Offline downloadable ONNX/VITS voice packs (singleton eSpeak-NG WASM, 2-chunk look-ahead, Loading indicator)
//   - Language Picker popup on Read Aloud (Offline downloaded packs + English; AI up to 5 chosen languages + English)
import { h, toast, confirmSheet, sheet } from './util.js';
import { plainText, pieces } from './speech_text.js';
import { detectLanguage, pickSystemVoice, buildReadAloudLangChoices } from './lang_detect.js';
import { speakAiDirect, AI_SPEAK_PER_MINUTE } from './tts_ai.js';
import { synthesizeVoicePackChunk, playPcmSamples, listInstalledPacks } from './voice_packs.js';
import { kvGet, getProviderKey, readAloudMode, speakModel, aiVoice, aiReadLangs, readRate, offlineVoice } from './settings.js';
import { money } from './ai.js';

export { plainText, pieces };

const synth = () => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null);
const warnedMissingLang = new Set();

function voices() {
  const s = synth();
  if (!s) return Promise.resolve([]);
  const now = s.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((res) => {
    const t = setTimeout(() => res(s.getVoices()), 1200);
    s.addEventListener('voiceschanged', () => { clearTimeout(t); res(s.getVoices()); }, { once: true });
  });
}

let reading = null;
export const isReading = () => !!reading;
export function stopReading() { if (reading) reading.stop(); }

/** Split text with a smaller first chunk (~90 chars) for fast startup, then ~140-char chunks. */
function splitFastChunks(text) {
  const firstBatch = pieces(text, 90);
  if (firstBatch.length <= 1) return firstBatch;
  const head = firstBatch[0];
  const restText = text.slice(head.length).trim();
  return restText ? [head, ...pieces(restText, 140)] : [head];
}

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 35)));

/** Popup sheet asking which language to read aloud in. Returns chosen item or null if cancelled. */
function pickMobileReadLanguage(choices) {
  return new Promise((resolve) => {
    let picked = null;
    const body = h('div', { class: 'list' },
      ...choices.map((c) => h('button', {
        type: 'button',
        class: 'item',
        onclick: () => { picked = c; s.close('picked'); },
      }, h('div', { class: 't' }, h('b', {}, c.name), h('span', {}, c.sub || '')))));
    const s = sheet({
      title: 'Read aloud in which language?',
      body,
      onClose: () => {
        // Wait for the sheet's slide-down animation to clear before heavy WASM/ONNX starts
        setTimeout(() => resolve(picked), 240);
      },
    });
  });
}

/** Read Markdown aloud. opts: { title, mode, skipLangPicker } */
export async function readAloud(md, { title = 'Text', mode, skipLangPicker = false } = {}) {
  stopReading();
  const initialText = plainText(md);
  if (!initialText) { toast('There is no text to read.'); return; }
  const fallbackLang = kvGet('spell_lang', '') || navigator.language || 'en-ZA';
  let detected = detectLanguage(initialText, fallbackLang);
  let chosenMode = mode || readAloudMode();
  let preferredPackId = offlineVoice();

  if (!skipLangPicker && (chosenMode === 'offline' || chosenMode === 'ai')) {
    const choices = buildReadAloudLangChoices({
      mode: chosenMode,
      installedPacks: listInstalledPacks(),
      aiPickedCodes: aiReadLangs(),
    });
    if (choices.length >= 2) {
      const picked = await pickMobileReadLanguage(choices);
      if (!picked) return; // user dismissed popup
      detected = { lang: picked.code, bcp47: picked.bcp47, name: picked.name, confidence: 1, source: 'user' };
      if (picked.packId) preferredPackId = picked.packId;
      if (picked.useDeviceFallback) chosenMode = 'browser';
    } else if (choices.length === 1 && chosenMode === 'offline' && choices[0].useDeviceFallback) {
      detected = { lang: 'en', bcp47: 'en-ZA', name: 'English', confidence: 1, source: 'user' };
      chosenMode = 'browser';
    }
  }

  // Re-render Markdown -> spoken text using the final chosen/detected language (localizes Math/Science for Afrikaans!)
  const text = plainText(md, detected?.lang || '');
  if (chosenMode === 'ai') return aiReadMobile(text, title, detected);
  if (chosenMode === 'offline') return offlinePackReadMobile(text, title, detected, preferredPackId);
  return deviceReadMobile(text, title, detected);
}

async function deviceReadMobile(text, title, detected) {
  const s = synth();
  if (!s) { toast('This phone cannot read aloud with built-in voices. Choose AI voice or an Offline voice pack in Settings.', 'error'); return; }
  const all = await voices();
  const { voice, matched } = pickSystemVoice(all, detected);
  if (!matched && detected?.name && !warnedMissingLang.has(detected.lang)) {
    warnedMissingLang.add(detected.lang);
    toast(`No ${detected.name} voice is installed on this phone — using the default voice. Switch to AI voice or an Offline voice pack in Settings → Writing and language for natural ${detected.name}.`, 'info', 8500);
  }
  const list = pieces(text);
  const rate = Number(readRate()) || 1;
  let i = 0, cur = 0, stopped = false, paused = false, live = null;
  const label = h('span', { class: 'ra-text' });
  const pauseBtn = h('button', { type: 'button', class: 'btn small ra-pause', onclick: () => {
    paused = !paused;
    pauseBtn.textContent = paused ? 'Continue' : 'Pause';
    // phones do not resume a paused voice reliably (Android): Pause stops it, Continue reads the current piece again
    if (paused) { live = null; s.cancel(); }
    else { i = cur; next(); }
  } }, 'Pause');
  const strip = h('div', { class: 'read-strip', role: 'status' }, label, pauseBtn,
    h('button', { type: 'button', class: 'btn small ra-stop', onclick: () => R.stop() }, 'Stop'));
  document.body.append(strip);
  const R = { stop() { stopped = true; live = null; s.cancel(); end(); } };
  reading = R;
  function end() { if (reading === R) reading = null; strip.remove(); }
  const voiceDesc = voice ? voice.name : `default (no ${detected?.name || 'matching'} voice)`;
  function next() {
    if (stopped || paused) return;
    if (i >= list.length) { end(); return; }
    cur = i;
    label.textContent = `Phone voice (${voiceDesc}) · ${i + 1}/${list.length}`;
    const u = new SpeechSynthesisUtterance(list[i++]);
    live = u;
    if (voice) { try { u.voice = voice; } catch (e) { /* the default voice reads */ } }
    u.lang = voice?.lang || detected?.bcp47 || 'en-ZA';
    u.rate = rate;
    u.onend = () => { if (live === u) next(); };
    u.onerror = (e) => { if (live !== u) return; if (e.error !== 'interrupted' && e.error !== 'canceled') { toast('Reading aloud stopped: ' + e.error, 'error'); end(); } };
    s.speak(u);
  }
  s.cancel();
  next();
}

async function offlinePackReadMobile(text, title, detected, preferredPackId = offlineVoice()) {
  const list = splitFastChunks(text);
  const rate = Number(readRate()) || 1;
  let stopped = false, paused = false, curNode = null;
  const ctrl = new AbortController();
  const spin = h('span', { class: 'ra-spin', 'aria-hidden': 'true' });
  const label = h('span', { class: 'ra-text' }, `Loading offline voice (${detected?.name || 'Auto'})…`);
  const pauseBtn = h('button', { type: 'button', class: 'btn small ra-pause', onclick: async () => {
    paused = !paused;
    pauseBtn.textContent = paused ? 'Continue' : 'Pause';
    if (curNode?.ac) { if (paused) await curNode.ac.suspend(); else await curNode.ac.resume(); }
  } }, 'Pause');
  const strip = h('div', { class: 'read-strip', role: 'status' }, spin, label, pauseBtn,
    h('button', { type: 'button', class: 'btn small ra-stop', onclick: () => R.stop() }, 'Stop'));
  document.body.append(strip);
  const R = { stop() { stopped = true; ctrl.abort(); end(); } };
  reading = R;
  function end() { if (reading === R) reading = null; strip.remove(); }

  // Let the browser paint the loading spinner BEFORE starting heavy WASM/ONNX work
  await nextFrame();
  if (stopped) return;

  let packLabel = detected?.name || 'Offline';
  const synthOpts = () => ({
    detected,
    preferredPackId,
    rate,
    onPack: (p) => { packLabel = p.name; },
    signal: ctrl.signal,
  });

  // 2-chunk look-ahead synthesis queue: keeps synthesizing ahead while audio plays!
  const queue = new Map();
  let nextToQueue = 0;
  let synthChain = Promise.resolve();
  const enqueue = () => {
    while (nextToQueue < list.length && queue.size < 2 && !stopped) {
      const idx = nextToQueue++;
      const p = synthChain.then(() => (stopped
        ? { ok: false, reason: 'aborted' }
        : synthesizeVoicePackChunk(list[idx], synthOpts()).catch((e) => ({ ok: false, reason: e.message }))));
      synthChain = p.then(() => {}, () => {});
      queue.set(idx, p);
    }
  };
  enqueue();

  for (let i = 0; i < list.length && !stopped; i++) {
    spin.hidden = false;
    label.textContent = i === 0 ? `Loading offline voice (${packLabel})…` : `Preparing ${i + 1}/${list.length} (${packLabel})…`;
    const p = queue.get(i);
    queue.delete(i);
    let res;
    try {
      res = await p;
    } catch (e) {
      if (stopped) return;
      toast(`Offline voice failed (${e.message}). Falling back to the phone's voice.`, 'error', 7000);
      end();
      return deviceReadMobile(text, title, detected);
    }
    if (!res?.ok) {
      if (stopped || res?.reason === 'aborted') return;
      toast(`${res?.reason || 'Offline voice error'} Falling back to the phone's voice.`, 'error', 7000);
      end();
      return deviceReadMobile(text, title, detected);
    }
    // Refill look-ahead buffer BEFORE playing current chunk
    enqueue();
    spin.hidden = true;
    label.textContent = `Offline (${packLabel}) · ${i + 1}/${list.length}`;
    await playPcmSamples(res.samples, res.sampleRate, { onAudioNode: (n) => { curNode = n; }, signal: ctrl.signal });
  }
  if (!stopped) end();
}

async function aiReadMobile(text, title, detected) {
  const words = text.split(/\s+/).length;
  const est = (words / 150) * AI_SPEAK_PER_MINUTE;
  if (est > 0.05) {
    const ok = await confirmSheet('Read this aloud with AI voice?',
      `About ${words.toLocaleString()} words (roughly ${Math.max(1, Math.round(words / 150))} min of speech, about ${money(est)}).`,
      { ok: 'Read aloud' });
    if (!ok) return;
  }

  const list = pieces(text, 1200);
  const ac = new AudioContext({ sampleRate: 24000 });
  let at = ac.currentTime + 0.15, stopped = false, paused = false, cost = 0, lastSrc = null;
  const ctrl = new AbortController();
  const label = h('span', { class: 'ra-text' }, `⏳ Loading AI voice (${detected?.name || 'Auto'})…`);
  const pauseBtn = h('button', { type: 'button', class: 'btn small ra-pause', onclick: async () => {
    paused = !paused;
    pauseBtn.textContent = paused ? 'Continue' : 'Pause';
    if (paused) await ac.suspend(); else await ac.resume();
  } }, 'Pause');
  const strip = h('div', { class: 'read-strip', role: 'status' }, label, pauseBtn,
    h('button', { type: 'button', class: 'btn small ra-stop', onclick: () => R.stop() }, 'Stop'));
  document.body.append(strip);
  const R = {
    stop() {
      stopped = true;
      ctrl.abort();
      ac.close().catch(() => {});
      end();
    },
  };
  reading = R;
  function end() { if (reading === R) reading = null; strip.remove(); }

  const testBase = typeof globalThis !== 'undefined' ? globalThis.__KALAMO_PROVIDER_BASE__ : null;
  const bases = testBase ? {
    openrouter: `${String(testBase).replace(/\/+$/, '')}/openrouter`,
    openai: `${String(testBase).replace(/\/+$/, '')}/openai`,
    google: `${String(testBase).replace(/\/+$/, '')}/google`,
  } : {};

  for (let i = 0; i < list.length && !stopped; i++) {
    label.textContent = `AI voice (${detected?.name || 'Auto'}) · ${i + 1}/${list.length}`;
    try {
      const res = await speakAiDirect({
        text: list[i],
        model: speakModel(),
        voice: aiVoice(),
        detected,
        getKeyFn: (pid) => getProviderKey(pid),
        bases,
        signal: ctrl.signal,
        onPcm: (samples, sampleRate) => {
          if (stopped) return;
          const buf = ac.createBuffer(1, samples.length, sampleRate || 24000);
          buf.getChannelData(0).set(samples);
          const src = ac.createBufferSource();
          src.buffer = buf;
          src.connect(ac.destination);
          at = Math.max(at, ac.currentTime + 0.05);
          src.start(at);
          at += buf.duration;
          lastSrc = src;
        },
      });
      if (res?.cost != null) cost += res.cost;
    } catch (e) {
      if (stopped || e.name === 'AbortError') return;
      toast(`AI voice stopped: ${e.message}`, 'error', 8500);
      ac.close().catch(() => {});
      end();
      return;
    }
    while (!stopped && at - ac.currentTime > 20) {
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  if (stopped) return;
  if (lastSrc) {
    await new Promise((r) => {
      lastSrc.onended = r;
      setTimeout(r, Math.max(0, (at - ac.currentTime) * 1000) + 500);
    });
  }
  ac.close().catch(() => {});
  if (cost > 0) toast(`Read aloud with AI voice (${money(cost)}).`);
  end();
}
