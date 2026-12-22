// Shared Multi-Provider AI Text-to-Speech client (Desktop PWA & Mobile PWA).
// Supports OpenRouter, OpenAI direct, and Google Gemini direct.
// Feeds auto-detected language + Settings fallback into every provider's narrator instructions.
import { buildNarratorPrompt } from './lang_detect.js';

export const AI_VOICES = ['alloy', 'ash', 'ballad', 'coral', 'echo', 'sage', 'shimmer', 'verse', 'marin', 'cedar'];

export const GEMINI_VOICE_MAP = {
  alloy: 'Kore',
  ash: 'Charon',
  ballad: 'Aoede',
  coral: 'Puck',
  echo: 'Fenrir',
  sage: 'Leda',
  shimmer: 'Zephyr',
  verse: 'Orus',
  marin: 'Kore',
  cedar: 'Charon',
};

export const SPEAK_PRESETS = [
  ['openai/gpt-audio-mini', 'OpenRouter: openai/gpt-audio-mini (recommended)'],
  ['openai:gpt-4o-mini-tts', 'OpenAI direct: gpt-4o-mini-tts (fast, language instructions)'],
  ['openai:gpt-audio-mini', 'OpenAI direct: gpt-audio-mini'],
  ['google:gemini-2.5-flash-preview-tts', 'Google Gemini direct: gemini-2.5-flash-preview-tts (strong SA languages)'],
  ['google:gemini-2.5-pro-preview-tts', 'Google Gemini direct: gemini-2.5-pro-preview-tts'],
];

export const DEFAULT_OPENROUTER_SPEAK = 'openai/gpt-audio-mini';
export const DEFAULT_OPENAI_SPEAK = 'openai:gpt-4o-mini-tts';
export const DEFAULT_GOOGLE_SPEAK = 'google:gemini-2.5-flash-preview-tts';
export const AI_SPEAK_PER_MINUTE = 0.004;

export function splitSpeakModel(modelId) {
  const s = String(modelId || '').trim();
  const idx = s.indexOf(':');
  if (idx > 0 && !s.slice(0, idx).includes('/')) {
    return { provider: s.slice(0, idx).toLowerCase(), model: s.slice(idx + 1) };
  }
  return { provider: 'openrouter', model: s };
}

/** Pick a sensible default AI speak model for whichever supported key is configured. */
export function pickDefaultSpeakModel(getKeyFn) {
  if (getKeyFn('openrouter')) return DEFAULT_OPENROUTER_SPEAK;
  if (getKeyFn('openai')) return DEFAULT_OPENAI_SPEAK;
  if (getKeyFn('google')) return DEFAULT_GOOGLE_SPEAK;
  return DEFAULT_OPENROUTER_SPEAK;
}

export function isUnsupportedTtsProvider(provider) {
  return provider === 'anthropic' || provider === 'xai';
}

export const UNSUPPORTED_TTS_MSG =
  'Anthropic (Claude) and xAI (Grok) do not offer a Text-to-Speech API. Choose an OpenRouter, OpenAI, or Google (Gemini) voice model — or use the free device voice or an Offline voice pack.';

/** Decode base64 PCM 16-bit signed little-endian mono -> Float32Array. */
export function pcm16Base64ToFloat32(b64) {
  const bin = atob(b64);
  const n = bin.length >> 1;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
    if (v > 32767) v -= 65536;
    out[i] = v / 32768;
  }
  return out;
}

/** Decode raw ArrayBuffer of PCM 16-bit signed LE mono -> Float32Array. */
export function pcm16BufferToFloat32(buf) {
  const dv = new DataView(buf);
  const n = Math.floor(buf.byteLength / 2);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = dv.getInt16(i * 2, true) / 32768;
  }
  return out;
}

/**
 * Call OpenRouter, OpenAI direct, or Google Gemini direct directly from the browser (PWA).
 * Calls onPcm(Float32Array, sampleRate) with decoded audio chunks and returns { cost }.
 */
export async function speakAiDirect({ text, model, voice = 'alloy', detected = null, getKeyFn, bases = {}, onPcm, signal }) {
  const chosenModel = String(model || '').trim() || pickDefaultSpeakModel(getKeyFn);
  const { provider, model: mid } = splitSpeakModel(chosenModel);

  if (isUnsupportedTtsProvider(provider)) {
    throw new Error(UNSUPPORTED_TTS_MSG);
  }

  const key = getKeyFn(provider);
  if (!key) {
    const label = provider === 'openai' ? 'OpenAI' : provider === 'google' ? 'Google (Gemini)' : 'OpenRouter';
    throw new Error(`Add your ${label} API key in Settings → AI & keys before using AI Read Aloud.`);
  }

  const safeVoice = AI_VOICES.includes(voice) ? voice : 'alloy';
  const prompt = buildNarratorPrompt(detected);

  // 1. OpenAI direct dedicated TTS (/v1/audio/speech)
  if (provider === 'openai' && /^(gpt-4o-mini-tts|tts-1)/i.test(mid)) {
    const base = (bases.openai || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const body = { model: mid, input: text, voice: safeVoice, response_format: 'pcm' };
    if (/gpt-4o-mini-tts/i.test(mid)) body.instructions = prompt;
    const res = await fetch(`${base}/audio/speech`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
    if (!res.ok) {
      let msg = `OpenAI speech failed (${res.status})`;
      try { const j = await res.json(); if (j?.error?.message) msg = j.error.message; } catch {}
      throw new Error(msg);
    }
    const buf = await res.arrayBuffer();
    if (buf.byteLength >= 2) onPcm(pcm16BufferToFloat32(buf), 24000);
    return { cost: null };
  }

  // 2. Google Gemini direct native TTS (generateContent with AUDIO modality)
  if (provider === 'google') {
    const base = (bases.google || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '').replace(/\/openai$/, '');
    const geminiVoice = GEMINI_VOICE_MAP[safeVoice] || 'Kore';
    const url = `${base}/models/${encodeURIComponent(mid)}:generateContent?key=${encodeURIComponent(key)}`;
    const body = {
      systemInstruction: { parts: [{ text: prompt }] },
      contents: [{ role: 'user', parts: [{ text }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: geminiVoice },
          },
        },
      },
    };
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
    if (!res.ok) {
      let msg = `Google Gemini speech failed (${res.status})`;
      try { const j = await res.json(); if (j?.error?.message) msg = j.error.message; } catch {}
      throw new Error(msg);
    }
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    let gotAudio = false;
    for (const p of parts) {
      const inline = p?.inlineData || p?.inline_data;
      if (inline?.data) {
        const rateMatch = String(inline.mimeType || inline.mime_type || '').match(/rate=(\d+)/i);
        const rate = rateMatch ? Number(rateMatch[1]) : 24000;
        onPcm(pcm16Base64ToFloat32(inline.data), rate);
        gotAudio = true;
      }
    }
    if (!gotAudio) throw new Error('Google Gemini returned no audio for this text. Check that you selected a Gemini TTS model (e.g. google:gemini-2.5-flash-preview-tts).');
    return { cost: null };
  }

  // 3. OpenRouter (or OpenAI direct chat-audio e.g. openai:gpt-audio-mini) via SSE /chat/completions
  const base = (provider === 'openai'
    ? (bases.openai || 'https://api.openai.com/v1')
    : (bases.openrouter || 'https://openrouter.ai/api/v1')).replace(/\/+$/, '');
  const headers = {
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  };
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://kalamobhala.com';
    headers['X-Title'] = 'Kalamo Bhala';
  }
  const userMsg = `Read the following text aloud verbatim without adding, inventing, or answering anything:\n<text_to_read>\n${text}\n</text_to_read>`;
  const payload = {
    model: mid,
    stream: true,
    modalities: ['text', 'audio'],
    audio: { voice: safeVoice, format: 'pcm16' },
    messages: [
      { role: 'system', content: prompt },
      { role: 'user', content: userMsg },
    ],
  };
  if (provider === 'openrouter') payload.usage = { include: true };
  else payload.stream_options = { include_usage: true };

  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal,
  });
  if (!res.ok) {
    let msg = `${provider === 'openai' ? 'OpenAI' : 'OpenRouter'} speech failed (${res.status})`;
    try { const j = await res.json(); if (j?.error?.message) msg = j.error.message; } catch {}
    throw new Error(msg);
  }

  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '', cost = null;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const raw = line.slice(5).trim();
      if (!raw || raw === '[DONE]') continue;
      let ev;
      try { ev = JSON.parse(raw); } catch { continue; }
      const d = ev?.choices?.[0]?.delta;
      if (d?.audio?.data) {
        onPcm(pcm16Base64ToFloat32(d.audio.data), 24000);
      }
      if (ev?.usage?.cost != null) cost = Number(ev.usage.cost);
    }
  }
  return { cost };
}
