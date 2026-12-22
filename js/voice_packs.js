// Phase 3: In-App Downloadable Offline Neural Voice Packs (PWA & Desktop shared).
// Architecture:
//   - 1 curated Kalamo manifest (`data/voices.json`, optionally refreshed from `catalog_url`)
//   - Fed by multiple vetted commercial-safe upstream sources (Piper, future SADiLaR/CC-BY SA packs)
//   - Single WASM/ONNX runtime (`piper-vits` via onnxruntime-web)
//   - SHA-256 verification via Web Crypto API + local CacheStorage (`kalamo-voice-packs-v1`)
//   - Power-user local `.onnx` + `.onnx.json` import for any language (including custom Afrikaans/isiZulu packs)

const CACHE_NAME = 'kalamo-voice-packs-v1';
const META_KEY = 'kalamo.voicePacks.installed.v1';
const CATALOG_CACHE_KEY = 'kalamo.voicePacks.catalog.v1';

function readMeta() {
  try {
    const raw = localStorage.getItem(META_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeMeta(meta) {
  try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch {}
}

function catalogLocalUrl() {
  // Desktop serves at /data/voices.json; Mobile PWA serves relative to index.html (./data/voices.json)
  if (typeof window !== 'undefined' && window.location && window.location.pathname.includes('/mobile')) {
    return './data/voices.json';
  }
  return './data/voices.json';
}

/** Validate that a catalog entry is commercial-safe and well-formed. */
export function isCommercialSafeVoice(v) {
  return !!(v && typeof v === 'object' && v.id && v.lang && v.commercial_ok === true);
}

/**
 * Load the curated Kalamo voice catalog.
 * Reads bundled `voices.json` first, merges any cached remote update, and optionally
 * fetches the remote `catalog_url` when `refresh: true`.
 */
export async function loadVoiceCatalog({ refresh = false } = {}) {
  let bundled = { schema: 1, updated: '', catalog_url: '', runtime: {}, voices: [] };
  for (const url of [catalogLocalUrl(), '/data/voices.json']) {
    try {
      const r = await fetch(url, { cache: 'no-cache' });
      if (r.ok) {
        bundled = await r.json();
        break;
      }
    } catch {}
  }

  let catalog = bundled;
  if (!refresh) {
    try {
      const saved = JSON.parse(localStorage.getItem(CATALOG_CACHE_KEY) || 'null');
      if (saved && saved.schema === 1 && Array.isArray(saved.voices) && saved.voices.length) {
        catalog = saved;
      }
    } catch {}
  } else if (bundled.catalog_url && navigator.onLine) {
    try {
      const r = await fetch(bundled.catalog_url, { cache: 'no-cache' });
      if (r.ok) {
        const remote = await r.json();
        if (remote && remote.schema === 1 && Array.isArray(remote.voices)) {
          remote.voices = remote.voices.filter(isCommercialSafeVoice);
          localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(remote));
          catalog = remote;
        }
      }
    } catch {
      // Offline or remote catalog not yet published — stay cleanly on bundled catalog
    }
  }

  catalog.voices = (catalog.voices || []).filter(isCommercialSafeVoice);
  return catalog;
}

export function listInstalledPacks() {
  return Object.values(readMeta());
}

export function getInstalledPack(id) {
  return readMeta()[id] || null;
}

export function isPackInstalled(id) {
  return !!readMeta()[id];
}

export function totalInstalledBytes() {
  return listInstalledPacks().reduce((sum, p) => sum + (Number(p.bytes) || 0), 0);
}

async function sha256Hex(arrayBuffer) {
  if (!crypto?.subtle) return '';
  const digest = await crypto.subtle.digest('SHA-256', arrayBuffer);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function packCacheKey(id, kind) {
  return `https://kalamo.local/voice-packs/${encodeURIComponent(id)}/${kind}`;
}

/**
 * Download a vetted voice pack (.onnx + .onnx.json) into CacheStorage with progress & SHA-256 check.
 */
export async function downloadVoicePack(voice, onProgress = () => {}) {
  if (!isCommercialSafeVoice(voice)) throw new Error('This voice pack is not approved for commercial use.');
  if (voice.status !== 'ready' || !voice.model_url || !voice.config_url) {
    throw new Error(voice.note || 'This voice pack is not ready for download yet.');
  }
  if (typeof caches === 'undefined') throw new Error('Offline storage (CacheStorage) is not available in this browser.');

  onProgress({ phase: 'config', done: 0, total: 1 });
  const cfgRes = await fetch(voice.config_url);
  if (!cfgRes.ok) throw new Error(`Could not download voice config (${cfgRes.status}).`);
  const cfgText = await cfgRes.text();
  JSON.parse(cfgText); // validate JSON

  onProgress({ phase: 'model', done: 0, total: (voice.size_mb || 60) * 1024 * 1024 });
  const modRes = await fetch(voice.model_url);
  if (!modRes.ok) throw new Error(`Could not download voice model (${modRes.status}).`);

  const total = Number(modRes.headers.get('content-length')) || (voice.size_mb || 60) * 1024 * 1024;
  let modelBuf;
  if (modRes.body && modRes.body.getReader) {
    const reader = modRes.body.getReader();
    const chunks = [];
    let received = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      onProgress({ phase: 'model', done: received, total: Math.max(total, received) });
    }
    const merged = new Uint8Array(received);
    let offset = 0;
    for (const c of chunks) { merged.set(c, offset); offset += c.byteLength; }
    modelBuf = merged.buffer;
  } else {
    modelBuf = await modRes.arrayBuffer();
    onProgress({ phase: 'model', done: modelBuf.byteLength, total: modelBuf.byteLength });
  }

  onProgress({ phase: 'verify', done: modelBuf.byteLength, total: modelBuf.byteLength });
  const actualSha = await sha256Hex(modelBuf);
  if (voice.sha256 && actualSha && actualSha.toLowerCase() !== voice.sha256.toLowerCase()) {
    throw new Error('Voice pack SHA-256 verification failed. The download may be corrupted.');
  }

  const cache = await caches.open(CACHE_NAME);
  await cache.put(packCacheKey(voice.id, 'model.onnx'), new Response(modelBuf, { headers: { 'Content-Type': 'application/octet-stream' } }));
  await cache.put(packCacheKey(voice.id, 'config.json'), new Response(cfgText, { headers: { 'Content-Type': 'application/json' } }));

  const meta = readMeta();
  meta[voice.id] = {
    id: voice.id,
    lang: voice.lang,
    lang_short: voice.lang_short || voice.lang.split('-')[0].toLowerCase(),
    name: voice.name,
    source: voice.source || 'Kalamo Catalog',
    license: voice.license || '',
    engine: voice.engine || 'piper-vits',
    bytes: modelBuf.byteLength + cfgText.length,
    sha256: actualSha,
    installedAt: new Date().toISOString(),
    localImport: false,
  };
  writeMeta(meta);
  onProgress({ phase: 'done', done: modelBuf.byteLength, total: modelBuf.byteLength });
  return meta[voice.id];
}

/**
 * Power-user local `.onnx` + `.onnx.json` import (stores directly in CacheStorage; never uploaded).
 */
export async function importLocalVoicePack({ modelFile, configFile, name, lang }) {
  if (!modelFile) throw new Error('Choose a .onnx voice model file.');
  if (!configFile) throw new Error('Choose the matching .onnx.json config file.');
  if (typeof caches === 'undefined') throw new Error('Offline storage (CacheStorage) is not available in this browser.');

  const cfgText = await configFile.text();
  let cfg;
  try { cfg = JSON.parse(cfgText); } catch { throw new Error('The config file is not valid JSON.'); }

  const modelBuf = await modelFile.arrayBuffer();
  if (modelBuf.byteLength < 1024) throw new Error('The .onnx file looks empty or invalid.');

  const cleanLang = String(lang || cfg?.language?.code || 'af-ZA').replace('_', '-');
  const langShort = cleanLang.split('-')[0].toLowerCase();
  const baseName = String(name || modelFile.name.replace(/\.onnx$/i, '')).trim() || 'Local Voice';
  const id = 'local_' + baseName.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40) + '_' + Date.now().toString(36);
  const actualSha = await sha256Hex(modelBuf);

  const cache = await caches.open(CACHE_NAME);
  await cache.put(packCacheKey(id, 'model.onnx'), new Response(modelBuf, { headers: { 'Content-Type': 'application/octet-stream' } }));
  await cache.put(packCacheKey(id, 'config.json'), new Response(cfgText, { headers: { 'Content-Type': 'application/json' } }));

  const meta = readMeta();
  meta[id] = {
    id,
    lang: cleanLang,
    lang_short: langShort,
    name: `${baseName} (Local)`,
    source: 'Local .onnx import',
    license: 'User-provided',
    engine: 'piper-vits',
    bytes: modelBuf.byteLength + cfgText.length,
    sha256: actualSha,
    installedAt: new Date().toISOString(),
    localImport: true,
  };
  writeMeta(meta);
  return meta[id];
}

export async function deleteVoicePack(id) {
  if (typeof caches !== 'undefined') {
    const cache = await caches.open(CACHE_NAME);
    await cache.delete(packCacheKey(id, 'model.onnx'));
    await cache.delete(packCacheKey(id, 'config.json'));
  }
  const meta = readMeta();
  delete meta[id];
  writeMeta(meta);
}

/** Find the best installed offline voice pack for a detected language. */
export function findInstalledPackForLang(detected, preferredPackId = '') {
  const installed = listInstalledPacks();
  if (!installed.length) return null;
  const code = String(detected?.lang || 'en').toLowerCase();
  const bcp = String(detected?.bcp47 || code).replace('_', '-').toLowerCase();

  if (preferredPackId) {
    const pref = installed.find((p) => p.id === preferredPackId);
    if (pref && (pref.lang.toLowerCase() === bcp || pref.lang_short === code)) return pref;
  }
  return installed.find((p) => p.lang.toLowerCase() === bcp)
    || installed.find((p) => p.lang_short === code)
    || null;
}

const PIPER_WASM_BASE = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build';

/** Fetch a runtime asset with permanent offline caching in CacheStorage. */
async function fetchCachedRuntimeBlobUrl(url, mime) {
  const key = `https://kalamo.local/voice-runtime/${encodeURIComponent(url)}`;
  if (typeof caches !== 'undefined') {
    const cache = await caches.open(CACHE_NAME);
    let res = await cache.match(key);
    if (!res) {
      res = await fetch(url);
      if (!res.ok) throw new Error(`Could not fetch voice runtime (${res.status}).`);
      await cache.put(key, res.clone());
    }
    const buf = await res.arrayBuffer();
    return URL.createObjectURL(new Blob([buf], { type: mime }));
  }
  return url;
}

const ORT_BASE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';

/** Load ONNX Runtime Web on demand (cached in CacheStorage for 100% offline use). */
async function ensureOnnxRuntime(runtimeUrl) {
  if (typeof window !== 'undefined' && window.ort && window.ort.__kalamoConfigured) return window.ort;
  const url = runtimeUrl || `${ORT_BASE}ort.min.js`;
  const [jsBlob, mjsBlob, wasmBlob] = await Promise.all([
    fetchCachedRuntimeBlobUrl(url, 'application/javascript'),
    fetchCachedRuntimeBlobUrl(`${ORT_BASE}ort-wasm-simd-threaded.mjs`, 'application/javascript'),
    fetchCachedRuntimeBlobUrl(`${ORT_BASE}ort-wasm-simd-threaded.wasm`, 'application/wasm'),
  ]);
  if (!window.ort) {
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = jsBlob;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Could not load the ONNX WebAssembly voice runtime.'));
      document.head.appendChild(s);
    });
  }
  if (!window.ort) throw new Error('ONNX runtime did not initialize.');
  window.ort.env.wasm.numThreads = 1;
  window.ort.env.wasm.wasmPaths = { mjs: mjsBlob, wasm: wasmBlob };
  window.ort.__kalamoConfigured = true;
  return window.ort;
}

let piperPhonemizeReady = null;
let piperModSingleton = null;
let piperPrintSink = null;

/** Load official piper_phonemize (eSpeak-NG WASM) once and cache its .js/.wasm/.data for offline use. */
async function ensurePiperPhonemize() {
  if (piperModSingleton) return piperModSingleton;
  if (!piperPhonemizeReady) {
    piperPhonemizeReady = (async () => {
      const [jsBlob, wasmBlob, dataBlob] = await Promise.all([
        fetchCachedRuntimeBlobUrl(`${PIPER_WASM_BASE}/piper_phonemize.js`, 'application/javascript'),
        fetchCachedRuntimeBlobUrl(`${PIPER_WASM_BASE}/piper_phonemize.wasm`, 'application/wasm'),
        fetchCachedRuntimeBlobUrl(`${PIPER_WASM_BASE}/piper_phonemize.data`, 'application/octet-stream'),
      ]);
      if (typeof window.createPiperPhonemize !== 'function') {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = jsBlob;
          s.async = true;
          s.onload = () => resolve();
          s.onerror = () => reject(new Error('Could not load Piper phonemizer WASM.'));
          document.head.appendChild(s);
        });
      }
      if (typeof window.createPiperPhonemize !== 'function') {
        throw new Error('Piper phonemizer did not initialize.');
      }
      piperModSingleton = await window.createPiperPhonemize({
        print: (line) => { if (piperPrintSink) piperPrintSink(line); },
        printErr: () => {},
        locateFile: (file) => {
          if (file.endsWith('.wasm')) return wasmBlob;
          if (file.endsWith('.data')) return dataBlob;
          return file;
        },
      });
      return piperModSingleton;
    })().catch((e) => {
      piperPhonemizeReady = null;
      piperModSingleton = null;
      throw e;
    });
  }
  return piperPhonemizeReady;
}

/** Phonemize text into exact Piper phoneme IDs using the singleton eSpeak-NG WASM instance. */
async function phonemizeWithEspeak(text, espeakVoice) {
  const mod = await ensurePiperPhonemize();
  const collected = [];
  piperPrintSink = (line) => {
    try {
      const parsed = JSON.parse(line);
      if (Array.isArray(parsed?.phoneme_ids)) collected.push(...parsed.phoneme_ids);
    } catch {}
  };
  try {
    mod.callMain([
      '-l', espeakVoice || 'en-us',
      '--input', JSON.stringify([{ text: String(text || '').trim() }]),
      '--espeak_data', '/espeak-ng-data',
    ]);
  } finally {
    piperPrintSink = null;
  }
  return collected.length ? BigInt64Array.from(collected.map((n) => BigInt(n))) : null;
}

/** Lightweight rule-based IPA fallback if eSpeak-NG WASM is unavailable (e.g. offline before first cache). */
function fallbackTextToPhonemeIds(text, cfg) {
  const map = cfg?.phoneme_id_map || {};
  const bos = map['^'] || [1];
  const eos = map['$'] || [2];
  const pad = map['_'] || [0];
  const space = map[' '] || [3];
  let s = String(text || '').toLowerCase();
  if ((cfg?.espeak?.voice || '').startsWith('af')) {
    // Key Afrikaans digraphs & consonants -> IPA
    s = s.replace(/\b'n\b/g, 'ə')
      .replace(/oe/g, 'u').replace(/ie/g, 'i').replace(/ee/g, 'e').replace(/oo/g, 'o')
      .replace(/aa/g, 'ɑː').replace(/uu/g, 'y').replace(/ui/g, 'œy').replace(/eu/g, 'ø')
      .replace(/ou/g, 'œu').replace(/ei/g, 'əi').replace(/sj/g, 'ʃ').replace(/tj/g, 'c')
      .replace(/ng/g, 'ŋ').replace(/ch/g, 'x').replace(/g/g, 'χ').replace(/v/g, 'f').replace(/w/g, 'v');
  }
  const ids = [...bos, ...pad];
  for (const ch of s) {
    const mapped = map[ch] || (/\s/.test(ch) ? space : null);
    if (mapped) ids.push(...mapped, ...pad);
  }
  ids.push(...eos);
  return BigInt64Array.from(ids.map((n) => BigInt(n)));
}

const sessionCache = new Map();
const cfgCache = new Map();

/**
 * Synthesize one chunk of `text` to Float32Array PCM samples without playing it yet.
 * Enables pipelined look-ahead pre-synthesis while the previous chunk is playing (eliminates gaps).
 */
export async function synthesizeVoicePackChunk(text, { detected, preferredPackId = '', rate = 1, onPack = () => {}, signal } = {}) {
  const pack = findInstalledPackForLang(detected, preferredPackId);
  if (!pack) {
    return {
      ok: false,
      missingPack: true,
      reason: `No offline voice pack is installed for ${detected?.name || 'this language'}.`,
    };
  }
  onPack(pack);
  if (typeof caches === 'undefined') {
    return { ok: false, reason: 'Offline voice storage is unavailable in this browser.' };
  }

  let cfg = cfgCache.get(pack.id);
  let session = sessionCache.get(pack.id);
  if (!cfg || !session) {
    const cache = await caches.open(CACHE_NAME);
    const [modRes, cfgRes] = await Promise.all([
      session ? null : cache.match(packCacheKey(pack.id, 'model.onnx')),
      cfg ? null : cache.match(packCacheKey(pack.id, 'config.json')),
    ]);
    if ((!session && !modRes) || (!cfg && !cfgRes)) {
      return { ok: false, missingPack: true, reason: `Voice pack "${pack.name}" files are missing from cache. Please download it again.` };
    }
    if (!cfg) {
      cfg = await cfgRes.json();
      cfgCache.set(pack.id, cfg);
    }
    if (!session) {
      const catalog = await loadVoiceCatalog();
      const ort = await ensureOnnxRuntime(catalog?.runtime?.onnx_runtime_url);
      if (signal?.aborted) return { ok: false, reason: 'aborted' };
      const modelBytes = new Uint8Array(await modRes.arrayBuffer());
      session = await ort.InferenceSession.create(modelBytes, { executionProviders: ['wasm'] });
      sessionCache.set(pack.id, session);
    }
  }
  if (signal?.aborted) return { ok: false, reason: 'aborted' };

  const ort = window.ort;
  let phonemeIds = null;
  if (cfg?.phoneme_type === 'espeak') {
    try {
      phonemeIds = await phonemizeWithEspeak(text, cfg?.espeak?.voice || pack.lang_short || 'en-us');
    } catch (e) {
      console.warn('[VoicePacks] piper_phonemize fallback:', e);
    }
  }
  if (!phonemeIds || !phonemeIds.length) {
    phonemeIds = fallbackTextToPhonemeIds(text, cfg);
  }
  const lengthScale = (cfg?.inference?.length_scale ?? 1.0) / Math.max(0.5, Math.min(2.0, Number(rate) || 1));
  const noiseScale = cfg?.inference?.noise_scale ?? 0.667;
  const noiseW = cfg?.inference?.noise_w ?? 0.8;

  const feeds = {
    input: new ort.Tensor('int64', phonemeIds, [1, phonemeIds.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(phonemeIds.length)]), [1]),
    scales: new ort.Tensor('float32', Float32Array.from([noiseScale, lengthScale, noiseW]), [3]),
  };
  if (session.inputNames?.includes('sid')) {
    feeds.sid = new ort.Tensor('int64', BigInt64Array.from([0n]), [1]);
  }

  const results = await session.run(feeds);
  const outTensor = results.output || Object.values(results)[0];
  const samples = new Float32Array(outTensor.data);
  const sampleRate = cfg?.audio?.sample_rate || 22050;
  if (signal?.aborted) return { ok: false, reason: 'aborted' };
  return { ok: true, pack, samples, sampleRate };
}

/** Play a synthesized Float32Array PCM buffer via Web Audio API with abort support. */
export async function playPcmSamples(samples, sampleRate, { onAudioNode = () => {}, signal } = {}) {
  if (signal?.aborted) return;
  const ac = new AudioContext({ sampleRate: sampleRate || 22050 });
  const buf = ac.createBuffer(1, samples.length, sampleRate || 22050);
  buf.getChannelData(0).set(samples);
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.connect(ac.destination);
  onAudioNode({ ac, src });

  await new Promise((resolve) => {
    src.onended = () => { ac.close().catch(() => {}); resolve(); };
    if (signal) {
      signal.addEventListener('abort', () => {
        try { src.stop(); } catch {}
        ac.close().catch(() => {});
        resolve();
      }, { once: true });
    }
    src.start();
  });
}

/**
 * Synthesize and play `text` using an installed offline ONNX/VITS voice pack.
 * Returns { ok: true, pack } or { ok: false, reason, missingPack }.
 */
export async function speakWithVoicePack(text, opts = {}) {
  const res = await synthesizeVoicePackChunk(text, opts);
  if (!res.ok) return res;
  await playPcmSamples(res.samples, res.sampleRate, opts);
  return { ok: true, pack: res.pack };
}
