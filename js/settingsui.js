// Settings (otter-20, docs/MOBILE_SETTINGS.md): a top page of groups with a search box; Start & storage, Appearance,
// Writing and language, AI & keys, About & help, each on its own page; prompts and model collections.
// Prompts and collections are the library's own (.kalamo/ai): edited here, they change on the desktop too.
import { h, icon, toast, ask, sheet, button, confirmSheet, go, setLeave, varHints, getSettingsBack } from './util.js';
import * as ai from './ai.js';
import * as sync from './sync.js';
import { provider, providerFor, cloudFolder, takeAfterSignIn } from './storage.js';
import { CONFIG } from './config.js';
import { kvSet, kvGet, storageMode, getKey, setKey, clearKey, keyHow, getProviderKey, setProviderKey, clearProviderKey, configuredProviders, textSize, applyLook, googleClientId, importModel, pictureModel, IMPORT_MODEL, PICTURE_MODEL,
  SCHEMES, TEXT_SIZES, SPELL_LANGS, scheme, startView, multiLibraryOn, spellcheckOn, spellLang, dictationMode, spokenPunctOn, speechLang, readAloudMode, speakModel, aiVoice, aiReadLangs, readRate, chatModel, chatContext, resetSettings, TOOLS, toolOn } from './settings.js';
import { AI_VOICES, SPEAK_PRESETS } from './tts_ai.js';
import { sampleTextForLang, SORTED_LANGUAGES } from './lang_detect.js';
import { loadVoiceCatalog, listInstalledPacks, isPackInstalled, totalInstalledBytes, downloadVoicePack, deleteVoicePack, importLocalVoicePack } from './voice_packs.js';
import { readAloud } from './readaloud.js';
import { startSignIn } from './oauth.js';
import { chooseCloudFolder, useCloudFolder, OTHER_CLOUDS } from './setup.js';
import { checkForUpdate } from './update.js';
import { pickModel } from './modelpick.js';
import { isTestChannel } from './auth_gate.js';

function page(root, titleText, back, ...content) {
  root.replaceChildren(h('div', { class: 'screen' },
    h('header', { class: 'bar' }, h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Back', onclick: () => go(back) }, icon('back')), h('h1', {}, titleText)),
    h('main', { class: 'content' }, ...content)));
}
// Prompts and collections save by themselves (owner: no Save buttons): a moment after typing stops, when a field is
// left or a choice changes, and when the page is left (the Back arrow or the phone's Back). A line under the title
// says Saved, or what is missing (then nothing is saved until it is fixed). Lists wait for the last save.
let saving = Promise.resolve();
function autosave(run, line) {
  let timer = 0, pending = false;
  const now = () => {
    clearTimeout(timer);
    if (!pending) return saving;
    pending = false;
    saving = saving.then(async () => {
      try { await run(); line.textContent = 'Saved.'; line.classList.remove('bad'); }
      catch (e) { line.textContent = `Not saved: ${e.message}`; line.classList.add('bad'); }
    });
    return saving;
  };
  const soon = () => { pending = true; clearTimeout(timer); timer = setTimeout(now, 700); };
  const watch = (...els) => els.forEach((el) => {
    el.addEventListener('input', soon);
    el.addEventListener('change', () => { soon(); now(); });
    el.addEventListener('blur', now);
  });
  setLeave(now);
  return { soon, now, watch };
}
const saveLine = (text) => h('p', { class: 'save-line', role: 'status', 'aria-live': 'polite' }, text);

const item = (label, sub, onclick, right) => h('button', { type: 'button', class: 'item', onclick },
  h('div', { class: 't' }, h('b', {}, label), sub ? h('span', {}, sub) : null), right === undefined ? icon('chevron') : right);
const seg = (options, value, onPick) => {
  const el = h('div', { class: 'seg', role: 'radiogroup' });
  const paint = (v) => el.replaceChildren(...options.map(([k, label]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(k === v), class: k === v ? 'on' : '', onclick: () => { onPick(k); paint(k); } }, label)));
  paint(value);
  return el;
};

// The prompt library could not be loaded: say why on the page (it used to stay on Settings without a word).
async function libraryOrSay(root) {
  try { await ai.loadLibrary(); return true; } catch (e) {
    page(root, 'Prompts', '#/settings/ai', h('div', { class: 'empty' }, h('b', {}, 'The prompts could not be loaded'), h('p', { class: 'muted small' }, e.message)));
    return false;
  }
}

// ---------- the settings pages (otter-20, docs/MOBILE_SETTINGS.md) ----------
// A short top page of groups (each row: icon, name, what is set now) with a search box; each group opens its own page
// (the phone's Back returns). The groups follow the desktop's Settings where the setting is the same. A choice applies
// at once (no Save button), as on the desktop.
const GROUPS = [
  { id: 'folders', section: 'library', icon: 'cloud', name: 'Folders & Reset', words: 'folders storage sync google drive onedrive dropbox account sign out reset folder client id' },
  { id: 'look', section: 'library', icon: 'grid', name: 'Appearance', words: 'appearance colour color scheme theme dark light walnut sand contrast forest lavender sky text size' },
  { id: 'writing', section: 'library', icon: 'edit', name: 'Writing and language', words: 'writing language spell check spelling dictionary save saving autosave font size dictation microphone read aloud' },
  { id: 'ai', section: 'library', icon: 'key', name: 'AI & keys', words: 'ai key openrouter direct provider openai anthropic claude google gemini xai grok chat model memory prompts collections photos scans pictures picture model' },
  { id: 'start', section: 'global', icon: 'phone', name: 'Start', words: 'start open last project projects page' },
  { id: 'libraries', section: 'global', icon: 'folder', name: 'Libraries', words: 'libraries multiple library work personal binder switcher' },
  { id: 'about', section: 'global', icon: 'book', name: 'About & help', words: 'about help version update home screen install guide manual privacy counted goatcounter' },
];
// every setting by name, for the search box: [words shown, group]
const SEARCH = [
  ['Storage', 'folders'], ['Sync now', 'folders'], ['Account (sign in or out)', 'folders'], ['Google client ID', 'folders'], ['Reset library to defaults', 'folders'],
  ['Colour scheme', 'look'], ['Text size', 'look'],
  ['Spell check', 'writing'], ['Spelling language', 'writing'], ['Saving', 'writing'], ['Fonts', 'writing'], ['Dictation and reading aloud', 'writing'],
  ['OpenRouter key', 'ai'], ['Direct AI provider keys', 'ai'], ['Chat model', 'ai'], ['Chat memory', 'ai'], ['Prompts', 'ai'], ['Model collections', 'ai'], ['Reading photos and scans', 'ai'], ['Picture model', 'ai'],
  ['Start with', 'start'],
  ['Multiple Libraries', 'libraries'],
  ['Check for updates', 'about'], ['Add to the home screen', 'about'], ['User guide', 'about'], ['What Kalamo counts', 'about'], ['Privacy: where the key stays', 'about'],
];
const LANG_NAME = Object.fromEntries(SPELL_LANGS);
const groupOf = (id) => GROUPS.find((g) => g.id === id);

// the drawing tool (Excalidraw) on this phone (lion test round F4): shown in Writing, fetched in the background
async function paintDrawState(row, text) {
  const { drawingToolHere, drawingToolProgress } = await import('./draw.js');
  const span = row.querySelector('.t span');
  if (text) { span.textContent = text; return; }
  const p = drawingToolProgress();
  span.textContent = p ? `Downloading… ${p.total ? Math.round(p.done / p.total * 100) : 0}%`
    : (await drawingToolHere()) ? 'On this phone: drawing works offline too.' : 'Not downloaded yet (about 8 MB, the first time Drawing is used). Tap to download it now.';
}
async function getDrawingTool(row) {
  const { drawingToolHere, fetchDrawingTool } = await import('./draw.js');
  if (await drawingToolHere()) { paintDrawState(row); return; }
  if (!navigator.onLine) { paintDrawState(row, 'Not downloaded yet: it needs the internet.'); return; }
  fetchDrawingTool((done, total) => { if (row.isConnected && total) paintDrawState(row, `Downloading… ${Math.round(done / total * 100)}%`); })
    .then(() => { toast('The drawing tool is ready on this phone.'); if (row.isConnected) paintDrawState(row); },
      (e) => { toast(`The drawing tool could not be downloaded (${e.message}).`, 'error'); if (row.isConnected) paintDrawState(row); });
}

// controls (big touch targets; a summary line under the label)
function switchRow(label, sub, on, onToggle) {
  const sw = h('span', { class: 'switch', 'aria-hidden': 'true' }, h('i', {}));
  const row = h('button', { type: 'button', class: 'item set-switch', role: 'switch', 'aria-checked': String(!!on) },
    h('div', { class: 't' }, h('b', {}, label), sub ? h('span', {}, sub) : null), sw);
  row.addEventListener('click', async () => { const v = row.getAttribute('aria-checked') !== 'true'; row.setAttribute('aria-checked', String(v)); await onToggle(v); });
  return row;
}
function choiceRow(label, options, value, onPick, help) {
  const name = (v) => (options.find(([k]) => k === v) || [v, v])[1];
  const sub = h('span', {}, name(value));
  const row = h('button', { type: 'button', class: 'item set-choice' }, h('div', { class: 't' }, h('b', {}, label), sub), icon('chevron'));
  row.addEventListener('click', () => {
    let cur = value;
    const s = sheet({
      title: label,
      body: h('div', { class: 'set-radios', role: 'radiogroup', 'aria-label': label },
        help ? h('p', { class: 'note' }, help) : null,
        ...options.map(([k, text]) => h('button', { type: 'button', role: 'radio', class: `choice set-radio${k === cur ? ' picked' : ''}`, 'aria-checked': String(k === cur),
          onclick: async () => { cur = k; value = k; sub.textContent = name(k); await onPick(k); s.close('done'); } },
        h('i', { class: 'dot', 'aria-hidden': 'true' }), h('div', {}, h('b', {}, text))))),
    });
  });
  return row;
}
function stepperRow(label, sub, value, min, max, onSet) {
  const out = h('output', { class: 'set-num', 'aria-live': 'polite' }, String(value));
  const set = async (v) => { v = Math.max(min, Math.min(max, v)); out.textContent = String(v); value = v; minus.disabled = v <= min; plus.disabled = v >= max; await onSet(v); };
  const minus = h('button', { type: 'button', class: 'icon-btn set-step', 'aria-label': `${label}: fewer`, onclick: () => set(value - 1), disabled: value <= min }, '−');
  const plus = h('button', { type: 'button', class: 'icon-btn set-step', 'aria-label': `${label}: more`, onclick: () => set(value + 1), disabled: value >= max }, '+');
  return h('div', { class: 'item set-stepper' }, h('div', { class: 't' }, h('b', {}, label), sub ? h('span', {}, sub) : null), h('div', { class: 'set-steps' }, minus, out, plus));
}
const infoRow = (label, text) => h('div', { class: 'item set-info' }, h('div', { class: 't' }, h('b', {}, label), h('span', {}, text)));
const linkRow = (label, sub, url) => h('a', { class: 'item', href: url, target: '_blank', rel: 'noopener' }, h('div', { class: 't' }, h('b', {}, label), h('span', {}, sub)), icon('chevron'));
const list = (...rows) => h('div', { class: 'list' }, ...rows.filter(Boolean));
const heading = (text) => h('p', { class: 'group' }, text);

function summary(id) {
  const P = provider(), st = sync.getStatus(), k = getKey();
  switch (id) {
    case 'folders': return `${P ? P.label : 'On this phone'}${P && st.last ? ` · synced ${new Date(st.last).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}`;
    case 'look': return `${(SCHEMES.find(([v]) => v === scheme()) || ['', 'Follow the phone'])[1].replace(/ \(.*\)$/, '')} · ${TEXT_SIZES.find(([v]) => v === textSize())?.[1] || 'Medium'} text`;
    case 'writing': return `Spell check ${spellcheckOn() ? 'on' : 'off'}${spellLang() ? ' · ' + LANG_NAME[spellLang()] : ''}`;
    case 'ai': {
      const directN = configuredProviders(Object.keys(ai.getProviders())).length;
      const keySummary = k ? (directN ? `Key set · ${directN} direct` : 'Key set') : (directN ? `${directN} direct key${directN === 1 ? '' : 's'}` : 'No key yet');
      return `${keySummary} · chat: ${chatModel() || 'openrouter/free'}`;
    }
    case 'start': return `Starts with ${startView() === 'last' ? 'the last project' : 'Projects'}`;
    case 'libraries': return multiLibraryOn() ? 'Multiple Libraries on' : 'Single library (off)';
    case 'about': return `Version ${CONFIG.VERSION}`;
    default: return '';
  }
}

const secOpen = { library: true, global: true };

export function mountSettings(root, group) {
  if (group && groupOf(group)) return mountGroup(root, group);
  const q = h('input', { class: 'field-input set-search', type: 'search', placeholder: 'Search settings', 'aria-label': 'Search settings', autocomplete: 'off', enterkeyhint: 'search' });
  const makeGroupBtn = (g) => h('button', { type: 'button', class: 'item set-group', dataset: { group: g.id }, onclick: () => go(`#/settings/${g.id}`) },
    icon(g.icon), h('div', { class: 't' }, h('b', {}, g.name), h('span', {}, summary(g.id))), icon('chevron'));
  const makeConcertina = (secKey, label) => {
    const body = h('div', { class: `list set-sec-body${secOpen[secKey] ? '' : ' hidden'}` },
      ...GROUPS.filter((g) => g.section === secKey).map(makeGroupBtn));
    const btn = h('button', {
      type: 'button',
      class: `set-sec-toggle${secOpen[secKey] ? ' open' : ''}`,
      'aria-expanded': String(secOpen[secKey]),
      onclick: () => {
        secOpen[secKey] = !secOpen[secKey];
        btn.classList.toggle('open', secOpen[secKey]);
        btn.setAttribute('aria-expanded', String(secOpen[secKey]));
        body.classList.toggle('hidden', !secOpen[secKey]);
      },
    }, label);
    return h('div', { class: 'set-sec', dataset: { section: secKey } }, btn, body);
  };
  const rows = h('div', { class: 'set-groups' },
    makeConcertina('library', 'Library'),
    makeConcertina('global', 'Global'));
  const found = h('div', { class: 'list set-found', hidden: true });
  q.addEventListener('input', () => {
    const t = q.value.trim().toLowerCase();
    rows.hidden = !!t; found.hidden = !t;
    if (!t) return;
    const hits = SEARCH.filter(([w, g]) => w.toLowerCase().includes(t) || groupOf(g).words.includes(t));
    found.replaceChildren(...(hits.length ? hits.map(([w, g]) => h('button', { type: 'button', class: 'item', onclick: () => go(`#/settings/${g}`) },
      h('div', { class: 't' }, h('b', {}, w), h('span', {}, groupOf(g).name)), icon('chevron')))
      : [h('div', { class: 'empty' }, h('b', {}, 'No setting found'), 'Try another word, for example key, colour or sync.')]));
  });
  const testResetBtn = isTestChannel()
    ? h('div', { style: { marginTop: '18px' } },
        button('Reset Test App (Fresh Install)', async () => {
          const ok = await confirmSheet('Reset Kalamo Test?', 'This clears all local test settings, keys, and local projects on this phone so you can test a brand-new install from Screen 0. Cloud Drive files are NOT deleted.', { ok: 'Reset Test App', danger: true });
          if (!ok) return;
          try { sessionStorage.clear(); } catch (e) { /* ignore */ }
          try { localStorage.clear(); } catch (e) { /* ignore */ }
          try {
            if (indexedDB.databases) {
              const dbs = await indexedDB.databases();
              await Promise.all(dbs.map((d) => d.name && new Promise((res) => { const r = indexedDB.deleteDatabase(d.name); r.onsuccess = r.onerror = r.onblocked = res; })));
            } else {
              await new Promise((res) => { const r = indexedDB.deleteDatabase('kalamo'); r.onsuccess = r.onerror = r.onblocked = res; });
            }
          } catch (e) { /* ignore */ }
          location.replace(location.origin + location.pathname + '#/auth');
          location.reload();
        }, 'danger wide'))
    : null;
  page(root, 'Settings', getSettingsBack(), q, rows, found, testResetBtn,
    h('p', { class: 'note', style: { marginTop: '18px' } }, 'Kalamo Bhala mobile. Your writing is plain Markdown files, the same as on the desktop. The OpenRouter key and the Google, Microsoft or Dropbox sign-in stay on this phone.'));
  // back from Microsoft's or Dropbox's sign-in that was started from Storage: carry on with the folder chooser
  const after = takeAfterSignIn();
  if (after.startsWith('choose:') && providerFor(after.slice(7))?.signedIn()) startStorage(root).pickFolder(providerFor(after.slice(7)));
}

function mountGroup(root, id) {
  const g = groupOf(id);
  const again = () => mountGroup(root, id);
  let body = [];
  if (id === 'folders') {
    const S = startStorage(root, again);
    body = [
      heading('Storage & Cloud Sync'), S.rows,
      heading('Reset'),
      list(h('button', { type: 'button', class: 'item set-danger', onclick: async () => {
        if (!(await confirmSheet('Reset library settings to defaults?', 'The look, spelling, tools and AI choices for this library go back to how Kalamo starts. Global settings, your writing, storage, sign-ins and API keys stay.', { ok: 'Reset', danger: true }))) return;
        await resetSettings(); applyLook(); toast('Library settings reset.'); again();
      } }, h('div', { class: 't' }, h('b', {}, 'Reset library to defaults'), h('span', {}, 'Global settings, writing, storage and keys stay.')))),
    ];
  } else if (id === 'start') {
    body = [
      heading('Start'),
      list(
        choiceRow('Start with', [['projects', 'The Projects page'], ['last', 'The project that was open last time']], startView(), (v) => kvSet('start_view', v),
          'What you see when you open Kalamo.')),
    ];
  } else if (id === 'libraries') {
    body = [
      heading('Libraries'),
      list(
        switchRow('Multiple Libraries', 'Enable managing separate libraries (e.g. Work & Personal) from the Projects page. Each library keeps its own settings, tools, AI keys, and Cloud Sync folder.', multiLibraryOn(), (v) => kvSet('multi_library', v ? 'on' : 'off'))),
    ];
  } else if (id === 'look') {
    body = [
      heading('Colours'),
      list(choiceRow('Colour scheme', SCHEMES, scheme(), async (v) => { await kvSet('scheme', v); applyLook(); }, 'Changes as soon as you choose. The same schemes as the desktop.')),
      heading('Text size'),
      h('div', { class: 'set-pad' }, seg(TEXT_SIZES, textSize(), async (v) => { await kvSet('text_size', v); applyLook(); })),
      h('p', { class: 'note set-pad' }, 'The size of the writing and the menus.'),
    ];
  } else if (id === 'writing') {
    // the drawing tool: on this phone, or not yet (8 MB the first time); tap to fetch it now
    const drawState = h('button', { type: 'button', class: 'item set-info draw-state', onclick: () => getDrawingTool(drawState) },
      h('div', { class: 't' }, h('b', {}, 'Drawing tool on this phone'), h('span', {}, 'Checking…')));
    paintDrawState(drawState);
    body = [
      heading('Spelling'),
      list(switchRow('Spell check while typing', 'Your keyboard\'s own dictionary underlines words it does not know.', spellcheckOn(), (v) => kvSet('spellcheck', v ? 'on' : 'off')),
        choiceRow('Spelling language', SPELL_LANGS, spellLang(), (v) => kvSet('spell_lang', v), 'Tells the phone which language the writing is in. The keyboard\'s own language setting also counts.'),
        // otter-32 (owner's test, 24 Nov 2026: "Spell checker seems not to work on the phone"): the red lines
        // come from the phone's own spell checker, which Kalamo can only ask for
        infoRow('No red lines under wrong words?', 'Your phone draws them with its own spell checker, which may be off. On Android: Settings → System → Languages & input (or Keyboard) → Spell checker (and in Gboard → Settings → Text correction → Spell check). On iPhone/iPad: Settings → General → Keyboard → Check Spelling.')),
      // otter-26 (owner's test, 25 Nov 2026: "Still NOT working"): a plain box to try the phone's spell checker in, so
      // it is clear whether the phone draws red lines at all (then it is Kalamo's editor) or not (then it is switched off)
      h('div', { class: 'set-pad spell-try-box' },
        h('label', { class: 'note', for: 'spell-try' }, 'Try it: type teh and a space in this box.'),
        h('textarea', Object.assign({ id: 'spell-try', class: 'spell-try', rows: '2', spellcheck: 'true', autocapitalize: 'sentences', placeholder: 'Type teh here' },
          spellLang() ? { lang: spellLang() } : {})),
        h('p', { class: 'note' }, 'A red line under teh here means the phone\'s spell checker works. If it shows here but not in your documents, please tell us. No red line here: switch the spell checker on as above.')),
      heading('Saving'),
      list(infoRow('Saves as you type', 'About a second after you stop typing, and when you leave the document. Nothing to press.')),
      heading('Fonts'),
      list(infoRow('Fonts and sizes', 'Text keeps the fonts and sizes chosen on the desktop. Select text, then ⋯ → Font and size… to choose them on the phone.')),
      heading('Dictation and reading aloud'),
      (() => {
        const mode = readAloudMode();
        const dMode = dictationMode();
        return list(
          choiceRow('Dictate with (🎙 button)', [
            ['browser', 'Phone\'s built-in speech recognition (free, live)'],
            ['ai', 'AI dictation (record, then AI writes it out — great for Afrikaans & isiZulu)'],
          ], dMode, async (v) => { await kvSet('dictation_mode', v); again(); },
            'Tap the 🎙 icon in the document header to dictate directly into your document. You can also use your keyboard\'s microphone anytime.'),
          switchRow('Spoken punctuation & symbols', 'Convert spoken words like "comma", "full stop", "new line", "colon", "degrees Celsius" into marks (10 languages; say "literal comma" for the word).', spokenPunctOn(), (v) => kvSet('spoken_punct', v ? 'on' : 'off')),
          choiceRow('Dictation language', [['', 'Same as spelling language'], ...SPELL_LANGS.slice(1)], speechLang(), (v) => kvSet('speech_lang', v),
            'Used by Kalamo\'s 🎙 dictation button and spoken punctuation rules.'),
          choiceRow('Read aloud with', [
            ['browser', 'Phone\'s own voice (free, auto-detects language)'],
            ['offline', 'Offline neural voice pack (free, downloaded in Kalamo)'],
            ['ai', 'AI voice (OpenRouter, OpenAI, or Google Gemini — natural Afrikaans & isiZulu)'],
          ], mode, async (v) => { await kvSet('read_aloud', v); again(); },
            'Kalamo automatically detects the language of the text being read and falls back to your language setting.'),
          mode === 'ai' ? choiceRow('AI voice model', [
            ['', 'Auto-pick from my saved keys (recommended)'],
            ...SPEAK_PRESETS,
          ], speakModel(), (v) => kvSet('speak_model', v),
            'Supports OpenRouter, OpenAI direct, and Google Gemini direct. Anthropic and xAI do not offer Text-to-Speech.') : null,
          mode === 'ai' ? choiceRow('AI voice', AI_VOICES.map((v) => [v, v[0].toUpperCase() + v.slice(1)]), aiVoice(), (v) => kvSet('ai_voice', v)) : null,
          mode === 'ai' ? item('AI read-aloud languages (up to 5)', (() => {
            const picked = aiReadLangs();
            if (!picked.length) return 'English (always included) · tap to pick up to 5';
            const names = picked.map((c) => SORTED_LANGUAGES.find((l) => l.code === c)?.name || c);
            return `${names.join(', ')}${picked.includes('en') ? '' : ' + English'}`;
          })(), () => openAiLangsSheet(again)) : null,
          mode === 'offline' ? item('Offline voice packs', `${listInstalledPacks().length} installed · download or manage`, () => openMobileVoicePacksSheet(again)) : null,
          mode !== 'ai' ? choiceRow('Reading speed', [['0.7', 'Slow'], ['0.8', 'A little slower'], ['0.9', 'Slightly slower'], ['1', 'Normal'], ['1.1', 'Slightly faster'], ['1.25', 'Faster'], ['1.5', 'Fast']], readRate(), (v) => kvSet('read_rate', v)) : null,
          (() => {
            const installed = listInstalledPacks();
            let tryLang = spellLang() || navigator.language || 'en-ZA';
            let tryLabel = LANG_NAME[spellLang()] || 'English';
            if (mode === 'offline' && installed.length) {
              const curShort = String(tryLang).split(/[-_]/)[0].toLowerCase();
              const match = installed.find((p) => p.lang_short === curShort) || installed[0];
              tryLang = match.lang;
              tryLabel = match.name;
            }
            return item('Try reading aloud', `Plays a sample (${tryLabel})`, () => readAloud(sampleTextForLang(tryLang), { title: 'Sample', skipLangPicker: true }));
          })());
      })(),
      heading('Tools in the / list'),
      list(...TOOLS.map(([k, label, sub]) => switchRow(label, sub, toolOn(k), async (v) => {
        await kvSet('tools_' + k, v ? 'on' : 'off');
        if (k === 'draw' && v) await getDrawingTool(drawState);   // switched on: the drawing tool comes in the background
      })), drawState),
      h('p', { class: 'note set-pad' }, 'Switched off, a kind of tool is left out of the / list (Insert). Nothing in your documents changes.'),
    ];
  } else if (id === 'ai') {
    const k = getKey();
    const directHost = h('div', { class: 'direct-providers' });
    const renderDirect = () => {
      const provs = ai.getProviders();
      const rows = Object.entries(provs).map(([pid, info]) => {
        const pk = getProviderKey(pid);
        const sub = pk ? (pk.length > 6 ? `Saved · …${pk.slice(-4)}` : 'Saved') : (info.hint ? `Not set · ${info.hint}` : 'Not set');
        return item(info.name || pid, sub, () => providerKeySheet(root, pid, info, renderDirect));
      });
      directHost.replaceChildren(
        heading('Direct AI provider keys'),
        list(...rows),
        h('p', { class: 'note set-pad' }, 'Keys stay only on this phone (never synced to Google Drive, OneDrive, Dropbox or exported). Some providers may restrict direct browser CORS requests from a phone; if one does, use OpenRouter instead.'),
      );
    };
    renderDirect();
    ai.loadData().then(() => { if (directHost.isConnected) renderDirect(); }).catch(() => {});
    body = [
      heading('Key'),
      list(item('OpenRouter key', k ? `${keyHow() === 'signed-in' ? 'Signed in' : 'Pasted'} · …${k.slice(-4)}` : 'No key yet', () => keySheet(root, again))),
      directHost,
      heading('Chat'),
      list(item('Chat model', chatModel() || 'openrouter/free (OpenRouter picks a free model)', () => modelSetting(root, 'chat_model', 'Chat model', 'openrouter/free',
        'The model a new chat starts with. You can still change it in each chat.', null, again)),
        stepperRow('Chat memory', 'Earlier messages sent with each new one (default 6). More remembers more but costs more.', chatContext(), 0, 50, (v) => kvSet('chat_context', v))),
      heading('Prompts'),
      list(item('Prompts', 'The prompts in your / list and ✦ AI', () => go('#/settings/prompts')),
        item('Model collections', 'Which models your prompts use', () => go('#/settings/collections'))),
      heading('Models for pictures'),
      list(item('Reading photos and scans', importModel(), () => modelSetting(root, 'import_model', 'Reading photos and scans', IMPORT_MODEL,
        'The model that writes out photos of notes and PDF pages without text. Only models that read pictures are offered.', (m) => m.reads_pictures, again)),
        item('Picture model', pictureModel(), () => modelSetting(root, 'picture_model', 'Picture model', PICTURE_MODEL,
          'The model that makes pictures with /image (Nano Banana 2 by default, as on the desktop). Only models that make pictures are offered.', (m) => m.makes_pictures, again))),
    ];
  } else if (id === 'about') {
    const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    body = [
      heading('Version'),
      list(item('Check for updates', `Version ${CONFIG.VERSION}`, () => checkForUpdate(true), icon('sync'))),
      heading('Home screen'),
      list(installed ? infoRow('On your home screen', 'Kalamo opens from its own icon, like an app.')
        : item('Add to the home screen', window.__kalamoInstall ? 'Kalamo gets its own icon and opens like an app.' : 'In Chrome (Android): ⋮ → Add to Home screen. In Safari (iPhone/iPad): Share → Add to Home Screen.', async () => {
          const ev = window.__kalamoInstall;
          if (!ev) { toast('In Chrome tap ⋮ → Add to Home screen; in Safari tap Share → Add to Home Screen.'); return; }
          ev.prompt(); try { await ev.userChoice; } catch (e) { /* closed */ } window.__kalamoInstall = null; again();
        }, icon('plus'))),
      heading('Help'),
      list(linkRow('User guide', 'The phone app section of the guide (opens in the browser)', 'https://github.com/theCJMan/Kalamo-Bhala/blob/main/GUIDE.md#13-kalamo-bhala-on-your-phone-preview')),
      heading('Privacy'),
      list(infoRow('What Kalamo counts', 'Each time the app is opened on app.kalamobhala.com it tells GoatCounter (no cookies, no personal data) its version; the first time also that a new phone opened it. Nothing about you, your projects or your writing.'),
        infoRow('Where your key stays', 'The OpenRouter key and the Google, Microsoft or Dropbox sign-in stay on this phone. They never go into your library, the cloud or an export.')),
    ];
  }
  page(root, g.name, '#/settings', ...body);
  // back from Microsoft's or Dropbox's sign-in that was started from Storage: carry on with the folder chooser
  if (id === 'folders') {
    const after = takeAfterSignIn();
    if (after.startsWith('choose:') && providerFor(after.slice(7))?.signedIn()) startStorage(root, again).pickFolder(providerFor(after.slice(7)));
  }
}

// Storage, Sync now and the account (the Folders & Reset page), and the sign-in that returns here
function startStorage(root, again = () => mountGroup(root, 'folders')) {
  const mode = storageMode();
  const P = provider();
  const f = cloudFolder();
  const st = sync.getStatus();
  const back = { returnTo: '#/settings/folders' };
  async function pickFolder(Q, s) {
    try {
      if (!Q.signedIn()) await Q.signIn({ returnTo: '#/settings/folders', then: `choose:${Q.key}` });
      const nf = await chooseCloudFolder(Q);
      if (!nf) return;
      if (s) s.close('done');
      await useCloudFolder(Q, nf);
      again();
    } catch (e) { toast(e.message, 'error'); }
  }
  async function switchSavedFolder(Q, savedF, s) {
    try {
      if (!Q.signedIn()) await Q.signIn({ returnTo: '#/settings/folders', then: `choose:${Q.key}` });
      if (s) s.close('done');
      await useCloudFolder(Q, savedF);
      again();
    } catch (e) { toast(e.message, 'error'); }
  }
  function storageSheet() {
    const busy = sync.isRunning() && P;
    const busyOther = (Q) => busy && Q.key !== P.key;
    const cloudChoice = (Q) => {
      const locked = busyOther(Q);
      const savedF = kvGet(Q.folderKey, null);
      const hasSaved = !!(savedF && savedF.id);
      const isCur = mode === Q.key;
      const canUse = Q.configured() && !locked;
      const mainBtn = h('button', {
        type: 'button',
        class: `choice${isCur ? ' picked' : ''}`,
        disabled: !canUse,
        onclick: () => {
          if (!canUse) return;
          if (!isCur && hasSaved) switchSavedFolder(Q, savedF, s);
          else pickFolder(Q, s);
        },
      },
      icon('cloud'),
      h('div', {},
        h('b', {}, isCur ? `${Q.label}: active (${savedF?.name || 'choose folder'})`
          : hasSaved ? `${Q.label} · ${savedF.name}`
            : Q.label),
        h('span', {}, locked ? `${Q.label} syncing is unavailable until ${P.label} syncing is done.`
          : !Q.configured() ? 'Coming soon.'
            : isCur ? 'Tap to choose another folder.'
              : hasSaved ? 'One tap to switch back to this saved folder.'
                : `Shared with your desktop through ${Q.label}. What is on this phone is added to the folder; nothing is deleted.`)));
      if (canUse && hasSaved && !isCur) {
        return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '2px' } },
          mainBtn,
          h('button', { type: 'button', class: 'btn ghost', style: { alignSelf: 'flex-end', fontSize: '.8rem', padding: '4px 10px' }, onclick: () => pickFolder(Q, s) }, `Change ${Q.short} folder…`));
      }
      return mainBtn;
    };
    const s = sheet({
      title: 'Storage',
      body: h('div', {},
        h('button', { type: 'button', class: `choice${mode === 'phone' ? ' picked' : ''}`, onclick: async () => {
          if (mode === 'phone') { s.close('done'); return; }
          const ok = await confirmSheet('Keep the library on this phone only?', `The phone keeps its copy of every project it has. Nothing is deleted from ${P?.label || 'the cloud'}; changes stop going there.`, { ok: 'Phone only' });
          if (!ok) return;
          await kvSet('storage', 'phone'); s.close('done'); again();
        } }, icon('phone'), h('div', {}, h('b', {}, 'On this phone'), h('span', {}, 'Private to this phone.'))),
        cloudChoice(providerFor('drive')),
        ...OTHER_CLOUDS.map(providerFor).map(cloudChoice),
        h('label', { class: 'field-label' }, 'Google client ID'),
        h('input', { class: 'field-input', type: 'text', value: kvGet('google_client_id', ''), placeholder: CONFIG.GOOGLE_CLIENT_ID || '…apps.googleusercontent.com', 'aria-label': 'Google client ID', autocomplete: 'off',
          onchange: (e) => kvSet('google_client_id', e.target.value.trim()) }),
        h('p', { class: 'note' }, googleClientId() ? 'Set.' : 'Needed once for Google Drive (see the set-up steps).')),
    });
  }
  const rows = list(
    item('Storage', P ? `${P.label} · ${f?.path || f?.name || ''}` : 'On this phone', () => storageSheet()),
    ...(P ? [
      item('Sync now', P.signedIn() ? (st.last ? `Last sync ${new Date(st.last).toLocaleTimeString()}${st.message ? ' · ' + st.message : ''}` : 'Not synced yet') : `Signed out of ${P.company}: tap to sign in`, async () => {
        try { if (!P.signedIn()) await P.signIn(back); } catch (e) { toast(e.message, 'error'); return; }
        await sync.syncNow();
        const s = sync.getStatus();
        toast(s.state === 'done' ? 'Synced.' : s.message || s.state, s.state === 'done' ? '' : 'error');
        again();
      }, icon('sync')),
      item(P.accountLabel, P.account() || (P.signedIn() ? 'Signed in' : 'Not signed in'), async () => {
        if (P.signedIn()) {
          if (await confirmSheet(`Sign out of ${P.company}?`, 'Your writing stays on this phone. Changes go up again after you sign in.', { ok: 'Sign out', danger: true })) { await P.signOut(); again(); }
        } else { try { await P.signIn(back); again(); } catch (e) { toast(e.message, 'error'); } }
      }, null),
    ] : []));
  return { rows, pickFolder };
}

function keySheet(root, again = () => mountGroup(root, 'ai')) {
  const k = getKey();
  const s = sheet({
    title: 'OpenRouter key',
    body: h('div', {}, h('p', { class: 'muted' }, k ? 'A key is saved on this phone.' : 'Prompts need an OpenRouter key. It stays on this phone.')),
    actions: [
      ...(k ? [button('Remove', async () => { if (await confirmSheet('Remove the key?', 'Prompts stop working until you add one again.', { ok: 'Remove', danger: true })) { await clearKey(); s.close('done'); again(); } }, 'ghost')] : []),
      button('Paste a key', async () => {
        const v = await ask('OpenRouter key', { label: 'API key', placeholder: 'sk-or-…', ok: 'Save' });
        if (!v) return;
        const t = await ai.testKey(v.trim());
        if (!t.ok) { toast(t.message, 'error'); return; }
        await setKey(v.trim(), 'pasted'); toast('Key saved.'); s.close('done'); again();
      }),
      button('Sign in', () => startSignIn('#/settings/ai'), 'primary'),
    ],
  });
}

function providerKeySheet(root, pid, info, onDone) {
  const name = info?.name || pid;
  const pk = getProviderKey(pid);
  const input = h('input', {
    id: `provider-key-${pid}`,
    class: 'field-input',
    type: 'password',
    value: pk,
    placeholder: info?.hint || '',
    'aria-label': `${name} API key`,
    autocomplete: 'off',
  });
  const status = h('p', { class: 'note', role: 'status', 'aria-live': 'polite' }, pk ? 'A key is saved on this phone.' : 'No key saved yet.');
  const setStatus = (msg, ok = null) => {
    status.textContent = msg;
    status.style.color = ok === true ? 'var(--ok)' : ok === false ? 'var(--danger)' : '';
  };
  let testBtn;
  const s = sheet({
    title: name,
    body: h('div', {},
      h('label', { class: 'field-label', for: `provider-key-${pid}` }, 'API key'),
      input,
      info?.keys_url ? h('p', { class: 'note' }, 'Get a key: ', h('a', { href: info.keys_url, target: '_blank', rel: 'noopener' }, info.keys_url)) : null,
      status,
      h('p', { class: 'note' }, 'Keys stay only on this phone (never synced or exported). Some providers may restrict direct browser CORS requests; if one does, use OpenRouter instead.')),
    actions: [
      button('Clear', async () => {
        await clearProviderKey(pid);
        input.value = '';
        setStatus('Key cleared.');
        toast(`${name} key removed.`);
        if (onDone) onDone();
      }, 'ghost'),
      (testBtn = button('Test', async () => {
        testBtn.disabled = true;
        setStatus('Testing…');
        const res = await ai.testProviderKey(pid, input.value.trim());
        testBtn.disabled = false;
        setStatus(res.message, res.ok);
        toast(res.message, res.ok ? '' : 'error');
      })),
      button('Save', async () => {
        const v = input.value.trim();
        if (!v) { setStatus('Paste an API key first, or tap Clear to remove.', false); return; }
        await setProviderKey(pid, v);
        toast(`${name} key saved.`);
        s.close('done');
        if (onDone) onDone();
      }, 'primary'),
    ],
  });
  setTimeout(() => input.focus(), 60);
}

// ---------- prompts ----------
export async function mountPrompts(root) {
  await saving;
  if (!(await libraryOrSay(root))) return;
  const rows = ai.lib.prompts.map((p) => item(p.name, `${ai.runSettings(p).model}${p.fixed ? ' · standard' : p.locked ? ' · locked' : ''}`, () => go(`#/settings/prompt/${p.id}`)));
  page(root, 'Prompts', '#/settings/ai',
    h('p', { class: 'note' }, 'The same prompt library as the desktop. Type / at the start of a line, or select text and tap ✦ AI, to run one.'),
    h('div', { class: 'list' }, rows),
    h('div', { style: { height: '14px' } }),
    button([icon('plus'), 'New prompt'], () => go('#/settings/prompt/new'), 'primary wide'));
}

export async function mountPrompt(root, id) {
  if (!(await libraryOrSay(root))) return;
  const p = id === 'new' ? { name: '', template: '{{selected_text}}\n\n', system: '', collection_id: (ai.lib.collections.find((c) => c.standard === 'default') || ai.lib.collections[0])?.id || null, model: '' }
    : ai.lib.prompts.find((x) => x.id === id);
  if (!p) { go('#/settings/prompts'); return; }
  const settingsOnly = !!p.fixed;
  const locked = !!p.locked && !p.fixed;
  const name = h('input', { class: 'field-input', value: p.name || '', 'aria-label': 'Name', disabled: settingsOnly || locked });
  const coll = h('select', { class: 'field-input', 'aria-label': 'Model collection', disabled: locked },
    h('option', { value: '' }, '(none: OpenRouter free router)'),
    ai.lib.collections.map((c) => h('option', { value: c.id, selected: c.id === p.collection_id }, c.name)));
  const model = h('select', { class: 'field-input', 'aria-label': 'Model', disabled: locked });
  const fillModels = () => {
    const c = ai.lib.collections.find((x) => x.id === coll.value);
    const ids = (c?.models || []).map((m) => m.id);
    if (p.model && !ids.includes(p.model)) ids.push(p.model);
    model.replaceChildren(h('option', { value: '' }, `Collection's default${c?.default_model ? ` (${c.default_model})` : ''}`), ...ids.map((m) => h('option', { value: m, selected: m === p.model }, m)));
  };
  coll.onchange = fillModels; fillModels();
  const template = h('textarea', { class: 'field-area', 'aria-label': 'Prompt text', disabled: settingsOnly || locked }, p.template || '');
  const system = h('textarea', { class: 'field-area', style: { minHeight: '90px' }, 'aria-label': 'System message', disabled: settingsOnly || locked }, p.system || '');
  const temp = h('input', { class: 'field-input', type: 'number', step: '0.1', min: '0', max: '2', inputmode: 'decimal', value: p.temperature ?? '', placeholder: 'collection', 'aria-label': 'Temperature', disabled: locked });
  const maxT = h('input', { class: 'field-input', type: 'number', min: '1', inputmode: 'numeric', value: p.max_tokens ?? '', placeholder: 'collection', 'aria-label': 'Max output tokens', disabled: locked });
  const line = saveLine(locked ? '' : 'Changes save by themselves.');
  const auto = autosave(async () => {
    const saved = await ai.savePrompt({ id: p.id, name: name.value, template: template.value, system: system.value, collection_id: coll.value || null, model: model.value,
      temperature: temp.value, max_tokens: maxT.value, reasoning_effort: p.reasoning_effort || '' });
    p.id = saved.id;   // a new prompt: later changes go to the same one
  }, line);
  if (!locked) auto.watch(name, coll, model, template, system, temp, maxT);
  if (!settingsOnly && !locked) { varHints(template, ai.VARIABLES); varHints(system, ai.VARIABLES); }
  page(root, id === 'new' ? 'New prompt' : p.name, '#/settings/prompts',
    settingsOnly ? h('p', { class: 'note' }, 'A standard prompt: its text is fixed, its model settings can change.') : null,
    locked ? h('p', { class: 'note' }, 'Locked on the desktop. Unlock it there to change it.') : null,
    line,
    h('label', { class: 'field-label' }, 'Name'), name,
    h('label', { class: 'field-label' }, 'Model collection'), coll,
    h('label', { class: 'field-label' }, 'Model'), model,
    h('div', { class: 'row2' }, h('div', {}, h('label', { class: 'field-label' }, 'Temperature'), temp), h('div', {}, h('label', { class: 'field-label' }, 'Max output tokens'), maxT)),
    h('label', { class: 'field-label' }, 'Prompt text'), template,
    h('p', { class: 'note' }, 'Type {{ to put in a variable: {{before}} {{after}} {{selected_text}} {{selected_documents}} {{user_input}}'),
    h('label', { class: 'field-label' }, 'System message (optional)'), system,
    h('div', { style: { height: '16px' } }),
    !p.fixed && !locked && id !== 'new' ? h('div', { style: { marginTop: '10px' } }, button('Delete prompt', async () => {
      if (!(await confirmSheet(`Delete "${p.name}"?`, 'It is removed from the library on the desktop too.', { ok: 'Delete', danger: true }))) return;
      setLeave(null);
      try { await ai.deletePrompt(p.id); go('#/settings/prompts'); } catch (e) { toast(e.message, 'error'); }
    }, 'ghost wide')) : null);
}

// ---------- model collections ----------
export async function mountCollections(root) {
  await saving;
  if (!(await libraryOrSay(root))) return;
  const rows = ai.lib.collections.map((c) => item(c.name, `${c.models.length} model${c.models.length === 1 ? '' : 's'} · default ${c.default_model || '—'}`, () => go(`#/settings/collection/${c.id}`),
    c.standard ? h('span', { class: 'tag' }, 'standard') : icon('chevron')));
  page(root, 'Model collections', '#/settings/ai',
    h('p', { class: 'note' }, 'Groups of models your prompts choose from. Shared with the desktop.'),
    rows.length ? h('div', { class: 'list' }, rows) : h('div', { class: 'empty' }, h('b', {}, 'No collections yet'),
      button('Make the standard collections', async () => { const made = await ai.ensureStandardCollections(); toast(made.length ? 'Made Default, Free and Top Weekly.' : 'Could not reach OpenRouter.'); mountCollections(root); }, 'primary')),
    h('div', { style: { height: '14px' } }),
    button([icon('plus'), 'New collection'], () => go('#/settings/collection/new'), 'wide'));
}

export async function mountCollection(root, id) {
  if (!(await libraryOrSay(root))) return;
  const c = id === 'new' ? { name: '', description: '', models: [{ id: ai.FREE_MODEL }], default_model: ai.FREE_MODEL, temperature: 0.7, max_tokens: null }
    : JSON.parse(JSON.stringify(ai.lib.collections.find((x) => x.id === id) || null));
  if (!c) { go('#/settings/collections'); return; }
  const name = h('input', { class: 'field-input', value: c.name, 'aria-label': 'Name' });
  const desc = h('textarea', { class: 'field-input', rows: '2', style: { minHeight: '70px' }, 'aria-label': 'Description' }, c.description || '');
  const temp = h('input', { class: 'field-input', type: 'number', step: '0.1', min: '0', max: '2', inputmode: 'decimal', value: c.temperature ?? '', 'aria-label': 'Temperature' });
  const maxT = h('input', { class: 'field-input', type: 'number', min: '1', inputmode: 'numeric', value: c.max_tokens ?? '', placeholder: "model's maximum", 'aria-label': 'Max output tokens' });
  const modelsEl = h('div', {});
  let paintModels = () => modelsEl.replaceChildren(...(c.models.length ? c.models.map((m) => h('div', { class: 'model-row' },
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Make ${m.id} the default`, onclick: () => { c.default_model = m.id; paintModels(); } }, icon(c.default_model === m.id ? 'check' : 'spark')),
    h('div', { class: 't' }, h('b', {}, m.name || m.id), h('span', {}, `${m.id} · in ${ai.perMillion(m.prompt_price)} / out ${ai.perMillion(m.completion_price)} per M`), c.default_model === m.id ? h('div', { class: 'def' }, 'DEFAULT') : null),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Remove ${m.id}`, onclick: () => { c.models = c.models.filter((x) => x.id !== m.id); if (c.default_model === m.id) c.default_model = c.models[0]?.id || ''; paintModels(); } }, icon('close'))))
    : [h('p', { class: 'note' }, 'No models yet.')]));
  const line = saveLine('Changes save by themselves.');
  const auto = autosave(async () => {
    const saved = await ai.saveCollection({ ...c, name: name.value, description: desc.value, temperature: temp.value, max_tokens: maxT.value });
    c.id = saved.id;   // a new collection: later changes go to the same one
  }, line);
  auto.watch(name, desc, temp, maxT);
  const repaint = paintModels;
  paintModels = () => { repaint(); auto.soon(); };   // adding, removing or choosing the default model saves too
  repaint();
  const add = () => addModelSheet((m) => { if (!c.models.some((x) => x.id === m.id)) c.models.push(m); if (!c.default_model) c.default_model = m.id; paintModels(); });
  page(root, id === 'new' ? 'New collection' : c.name, '#/settings/collections',
    c.standard === 'top-weekly' ? h('p', { class: 'note' }, 'The desktop refreshes Top Weekly once a week and replaces changes to its models.') : null,
    line,
    h('label', { class: 'field-label' }, 'Name'), name,
    h('label', { class: 'field-label' }, 'Description'), desc,
    h('p', { class: 'group' }, 'Models'), h('div', { class: 'list', style: { padding: '0 8px' } }, modelsEl),
    h('div', { style: { height: '10px' } }), button([icon('plus'), 'Add a model'], add, 'wide'),
    h('div', { class: 'row2' }, h('div', {}, h('label', { class: 'field-label' }, 'Temperature'), temp), h('div', {}, h('label', { class: 'field-label' }, 'Max output tokens'), maxT)),
    h('div', { style: { height: '16px' } }),
    id !== 'new' ? h('div', { style: { marginTop: '10px' } }, button('Delete collection', async () => {
      if (!(await confirmSheet(`Delete "${c.name}"?`, 'It is removed on the desktop too.', { ok: 'Delete', danger: true }))) return;
      setLeave(null);
      try { await ai.deleteCollection(c.id); go('#/settings/collections'); } catch (e) { toast(e.message, 'error'); }
    }, 'ghost wide')) : null);
}

function addModelSheet(onPick) {
  const q = h('input', { class: 'field-input', type: 'search', placeholder: 'Search models, e.g. claude, free, gemini', 'aria-label': 'Search models', autocomplete: 'off' });
  const results = h('div', {});
  let t = 0;
  const run = async () => {
    try {
      const hits = await ai.searchModels(q.value, 40);
      results.replaceChildren(...(hits.length ? hits.map((m) => h('button', { type: 'button', class: 'model-row', style: { width: '100%', border: '0', background: 'none', textAlign: 'left' },
        onclick: () => { onPick({ ...m }); s.close('done'); toast(`Added ${m.name}.`); } },
      h('div', { class: 't' }, h('b', {}, m.name), h('span', {}, `${m.id} · in ${ai.perMillion(m.prompt_price)} / out ${ai.perMillion(m.completion_price)} per M`)), icon('plus')))
        : [h('p', { class: 'note' }, 'No models match.')]));
    } catch (e) { results.replaceChildren(h('p', { class: 'note' }, e.message)); }
  };
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 200); });
  const s = sheet({ title: 'Add a model', tall: true, body: h('div', {}, q, h('div', { style: { height: '8px' } }), results) });
  run();
  setTimeout(() => q.focus(), 80);
}

/** One model setting (an OpenRouter model id), with its default: search the models that can do the job. */
function modelSetting(root, key, title, dflt, note, filter, again = () => mountSettings(root, 'ai')) {
  pickModel({ title, current: kvGet(key, '') || dflt, collections: false, filter, note, dflt: { id: dflt, label: 'the default' },
    onPick: async (id) => { await kvSet(key, id === dflt ? '' : id); toast(`${title}: ${id}`); again(); } });
}

function fmtVoiceMb(bytes) {
  const mb = (Number(bytes) || 0) / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round((Number(bytes) || 0) / 1024)} KB`;
}

/** Phase 3: Mobile sheet for curated commercial-safe Offline Voice Packs + local .onnx import. */
function openMobileVoicePacksSheet(onChanged) {
  const summary = h('p', { class: 'note' }, 'Loading offline voice catalog…');
  const box = h('div', { class: 'list' });
  const modInput = h('input', { type: 'file', accept: '.onnx', style: { display: 'none' } });
  const cfgInput = h('input', { type: 'file', accept: '.json', style: { display: 'none' } });
  const langSel = h('select', { class: 'field-input', style: { marginBottom: '8px' } },
    ...[['af-ZA', 'Afrikaans (af-ZA)'], ['zu-ZA', 'isiZulu (zu-ZA)'], ['xh-ZA', 'isiXhosa (xh-ZA)'],
      ['st-ZA', 'Sesotho (st-ZA)'], ['tn-ZA', 'Setswana (tn-ZA)'], ['nso-ZA', 'Sepedi (nso-ZA)'],
      ['en-ZA', 'English (en-ZA)'], ['en-GB', 'English (en-GB)'], ['nl-NL', 'Dutch (nl-NL)']]
      .map(([v, t]) => h('option', { value: v }, t)));
  let pickedModel = null;
  const importNote = h('p', { class: 'note' });

  async function render(refresh = false) {
    let catalog;
    try { catalog = await loadVoiceCatalog({ refresh }); }
    catch (e) { summary.textContent = 'Could not load catalog: ' + e.message; return; }
    const installed = listInstalledPacks();
    const localOnly = installed.filter((p) => p.localImport);
    summary.textContent = installed.length
      ? `${installed.length} installed (${fmtVoiceMb(totalInstalledBytes())} cached). All catalog voices are commercial-safe.`
      : 'Download a vetted commercial-safe voice pack once to read aloud 100% free & offline, or import your own .onnx voice.';

    box.replaceChildren();
    const sortedVoices = [...catalog.voices].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' }));
    for (const v of sortedVoices) {
      const has = isPackInstalled(v.id);
      const sub = h('span', {}, `${v.lang} · ${v.source} (${v.license})${v.note ? ' — ' + v.note : ''}`);
      let right;
      if (v.status === 'ready') {
        if (has) {
          right = h('div', { style: { display: 'flex', gap: '6px', flexShrink: '0' } },
            h('button', { type: 'button', class: 'btn small', onclick: (e) => {
              e.stopPropagation();
              readAloud(sampleTextForLang(v.lang), { title: v.name, mode: 'offline', skipLangPicker: true });
            } }, 'Test'),
            h('button', { type: 'button', class: 'btn small', onclick: async (e) => {
              e.stopPropagation();
              await deleteVoicePack(v.id);
              toast(`Removed ${v.name}.`);
              render(false);
              onChanged?.();
            } }, 'Delete'));
        } else {
          const btn = h('button', { type: 'button', class: 'btn small', onclick: async (e) => {
            e.stopPropagation();
            btn.disabled = true;
            btn.textContent = '…';
            try {
              await downloadVoicePack(v, (p) => {
                if (p.phase === 'model' && p.total) btn.textContent = `${Math.min(100, Math.round((p.done / p.total) * 100))}%`;
                else if (p.phase === 'verify') btn.textContent = 'SHA…';
              });
              toast(`Installed ${v.name}.`);
              render(false);
              onChanged?.();
            } catch (err) {
              btn.disabled = false;
              btn.textContent = `~${v.size_mb} MB`;
              toast('Download failed: ' + err.message, 'error', 7000);
            }
          } }, `~${v.size_mb} MB`);
          right = btn;
        }
      } else {
        right = h('span', { class: 'muted small' }, 'Soon');
      }
      box.append(h('div', { class: 'item' }, h('div', { class: 't' }, h('b', {}, v.name), sub), right));
    }

    for (const lp of localOnly) {
      box.append(h('div', { class: 'item' },
        h('div', { class: 't' }, h('b', {}, lp.name), h('span', {}, `${lp.lang} · Local .onnx · ${fmtVoiceMb(lp.bytes)}`)),
        h('button', { type: 'button', class: 'btn small', onclick: async () => {
          await deleteVoicePack(lp.id);
          toast(`Removed ${lp.name}.`);
          render(false);
          onChanged?.();
        } }, 'Delete')));
    }
  }

  modInput.addEventListener('change', () => {
    pickedModel = modInput.files?.[0] || null;
    if (!pickedModel) return;
    importNote.textContent = `Selected ${pickedModel.name}. Now choose the matching .onnx.json config file…`;
    cfgInput.click();
  });
  cfgInput.addEventListener('change', async () => {
    const cfgFile = cfgInput.files?.[0] || null;
    if (!pickedModel || !cfgFile) return;
    try {
      const meta = await importLocalVoicePack({ modelFile: pickedModel, configFile: cfgFile, lang: langSel.value });
      toast(`Imported ${meta.name}.`);
      importNote.textContent = `Imported ${meta.name} (${meta.lang}).`;
      pickedModel = null; modInput.value = ''; cfgInput.value = '';
      render(false);
      onChanged?.();
    } catch (e) {
      importNote.textContent = 'Import failed: ' + e.message;
      toast('Import failed: ' + e.message, 'error', 7000);
    }
  });

  const importDetails = h('details', { style: { marginTop: '14px', padding: '10px', border: '1px dashed var(--line)', borderRadius: '10px' } },
    h('summary', { style: { cursor: 'pointer', fontWeight: '600', fontSize: '0.9em' } }, 'Advanced: Import a custom .onnx voice file'),
    h('p', { class: 'note', style: { margin: '8px 0' } }, 'Only needed if you already have a custom .onnx voice file on your phone. Pick which language the file speaks, then choose the .onnx and .onnx.json files.'),
    h('label', { class: 'note', style: { display: 'block', marginBottom: '4px' } }, 'Language of the file to import:'),
    langSel,
    button('Choose .onnx & .onnx.json files…', () => modInput.click(), 'primary wide'),
    modInput, cfgInput, importNote);

  const body = h('div', {},
    summary,
    h('div', { style: { margin: '8px 0' } }, button('Check catalog for new voices', async () => {
      summary.textContent = 'Checking Kalamo catalog…';
      await render(true);
      toast('Voice catalog checked.');
    }, 'ghost wide')),
    box,
    importDetails);

  sheet({ title: 'Offline voice packs', tall: true, body });
  render(false);
}

/** Multi-select searchable sheet for up to 5 AI Read Aloud languages (47+ languages A-Z; English always included). */
function openAiLangsSheet(onChanged) {
  const picked = new Set(aiReadLangs());
  const counter = h('p', { class: 'note' });
  const search = h('input', { type: 'search', class: 'field-input', placeholder: 'Search languages (e.g. Afrikaans, Zulu, French)…', style: { marginBottom: '10px' } });
  const listEl = h('div', { class: 'list' });

  function paint() {
    const q = search.value.trim().toLowerCase();
    const pickedNames = Array.from(picked).map((c) => SORTED_LANGUAGES.find((l) => l.code === c)?.name || c).sort();
    counter.textContent = `${picked.size} of 5 selected${pickedNames.length ? ` (${pickedNames.join(', ')})` : ''}. English is always included in the Read Aloud popup.`;
    const shown = q ? SORTED_LANGUAGES.filter((l) => l.name.toLowerCase().includes(q) || l.code.toLowerCase().includes(q) || l.bcp47.toLowerCase().includes(q)) : SORTED_LANGUAGES;
    listEl.replaceChildren(...(shown.length ? shown.map((l) => {
      const on = picked.has(l.code);
      return h('button', {
        type: 'button',
        class: `item set-switch`,
        role: 'switch',
        'aria-checked': String(on),
        onclick: async () => {
          if (picked.has(l.code)) {
            picked.delete(l.code);
          } else {
            if (picked.size >= 5) {
              toast('You can pick up to 5 languages (English is always included automatically).');
              return;
            }
            picked.add(l.code);
          }
          await kvSet('ai_read_langs', Array.from(picked).join(','));
          paint();
          onChanged?.();
        },
      }, h('div', { class: 't' }, h('b', {}, l.name), h('span', {}, l.bcp47)), h('span', { class: 'switch', 'aria-hidden': 'true' }, h('i', {})));
    }) : [h('p', { class: 'note' }, 'No matching languages.')]));
  }

  search.addEventListener('input', paint);
  paint();
  sheet({ title: 'AI read-aloud languages', tall: true, body: h('div', {}, counter, search, listEl) });
}
