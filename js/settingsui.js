// Settings (otter-20, docs/MOBILE_SETTINGS.md): a top page of groups with a search box; Start & storage, Appearance,
// Writing and language, AI & keys, About & help, each on its own page; prompts and model collections.
// Prompts and collections are the library's own (.kalamo/ai): edited here, they change on the desktop too.
import { h, icon, toast, ask, sheet, button, confirmSheet, go, setLeave, varHints } from './util.js';
import * as ai from './ai.js';
import * as sync from './sync.js';
import { provider, providerFor, cloudFolder, takeAfterSignIn } from './storage.js';
import { CONFIG } from './config.js';
import { kvSet, kvGet, storageMode, getKey, setKey, clearKey, keyHow, textSize, applyLook, googleClientId, importModel, pictureModel, IMPORT_MODEL, PICTURE_MODEL,
  SCHEMES, TEXT_SIZES, SPELL_LANGS, scheme, startView, spellcheckOn, spellLang, chatModel, chatContext, resetSettings, TOOLS, toolOn } from './settings.js';
import { startSignIn } from './oauth.js';
import { chooseCloudFolder, useCloudFolder, OTHER_CLOUDS } from './setup.js';
import { checkForUpdate } from './update.js';
import { pickModel } from './modelpick.js';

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
  { id: 'start', icon: 'cloud', name: 'Start & storage', words: 'start storage sync google drive onedrive dropbox account sign out reset folder client id' },
  { id: 'look', icon: 'grid', name: 'Appearance', words: 'appearance colour color scheme theme dark light walnut sand contrast forest lavender sky text size' },
  { id: 'writing', icon: 'edit', name: 'Writing and language', words: 'writing language spell check spelling dictionary save saving autosave font size dictation microphone read aloud' },
  { id: 'ai', icon: 'key', name: 'AI & keys', words: 'ai key openrouter chat model memory prompts collections photos scans pictures picture model' },
  { id: 'about', icon: 'book', name: 'About & help', words: 'about help version update home screen install guide manual privacy counted goatcounter' },
];
// every setting by name, for the search box: [words shown, group]
const SEARCH = [
  ['Start with', 'start'], ['Storage', 'start'], ['Sync now', 'start'], ['Account (sign in or out)', 'start'], ['Google client ID', 'start'], ['Reset settings', 'start'],
  ['Colour scheme', 'look'], ['Text size', 'look'],
  ['Spell check', 'writing'], ['Spelling language', 'writing'], ['Saving', 'writing'], ['Fonts', 'writing'], ['Dictation and reading aloud', 'writing'],
  ['OpenRouter key', 'ai'], ['Chat model', 'ai'], ['Chat memory', 'ai'], ['Prompts', 'ai'], ['Model collections', 'ai'], ['Reading photos and scans', 'ai'], ['Picture model', 'ai'],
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
    case 'start': return `${P ? P.label : 'On this phone'}${P && st.last ? ` · synced ${new Date(st.last).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''} · starts with ${startView() === 'last' ? 'the last project' : 'Projects'}`;
    case 'look': return `${(SCHEMES.find(([v]) => v === scheme()) || ['', 'Follow the phone'])[1].replace(/ \(.*\)$/, '')} · ${TEXT_SIZES.find(([v]) => v === textSize())?.[1] || 'Medium'} text`;
    case 'writing': return `Spell check ${spellcheckOn() ? 'on' : 'off'}${spellLang() ? ' · ' + LANG_NAME[spellLang()] : ''}`;
    case 'ai': return `${k ? 'Key set' : 'No key yet'} · chat: ${chatModel() || 'openrouter/free'}`;
    case 'about': return `Version ${CONFIG.VERSION}`;
    default: return '';
  }
}

export function mountSettings(root, group) {
  if (group && groupOf(group)) return mountGroup(root, group);
  const q = h('input', { class: 'field-input set-search', type: 'search', placeholder: 'Search settings', 'aria-label': 'Search settings', autocomplete: 'off', enterkeyhint: 'search' });
  const rows = h('div', { class: 'list set-groups' }, ...GROUPS.map((g) => h('button', { type: 'button', class: 'item set-group', dataset: { group: g.id }, onclick: () => go(`#/settings/${g.id}`) },
    icon(g.icon), h('div', { class: 't' }, h('b', {}, g.name), h('span', {}, summary(g.id))), icon('chevron'))));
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
  page(root, 'Settings', '#/', q, rows, found,
    h('p', { class: 'note', style: { marginTop: '18px' } }, 'Kalamo Bhala mobile. Your writing is plain Markdown files, the same as on the desktop. The OpenRouter key and the Google, Microsoft or Dropbox sign-in stay on this phone.'));
  // back from Microsoft's or Dropbox's sign-in that was started from Storage: carry on with the folder chooser
  const after = takeAfterSignIn();
  if (after.startsWith('choose:') && providerFor(after.slice(7))?.signedIn()) startStorage(root).pickFolder(providerFor(after.slice(7)));
}

function mountGroup(root, id) {
  const g = groupOf(id);
  const again = () => mountGroup(root, id);
  let body = [];
  if (id === 'start') {
    const S = startStorage(root, again);
    body = [
      heading('Start'),
      list(choiceRow('Start with', [['projects', 'The Projects page'], ['last', 'The project that was open last time']], startView(), (v) => kvSet('start_view', v),
        'What you see when you open Kalamo.')),
      heading('Library'), S.rows,
      heading('Reset'),
      list(h('button', { type: 'button', class: 'item set-danger', onclick: async () => {
        if (!(await confirmSheet('Reset the settings?', 'The look, spelling, start and AI choices go back to how Kalamo starts. Your writing, the storage, the sign-ins and the OpenRouter key stay.', { ok: 'Reset', danger: true }))) return;
        await resetSettings(); applyLook(); toast('Settings reset.'); again();
      } }, h('div', { class: 't' }, h('b', {}, 'Reset settings'), h('span', {}, 'Your writing, storage and key stay.')))),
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
        // otter-32 (owner's test, 24 Nov 2026: "Spell checker seems not to work on the phone"): on Android the red lines
        // come from the phone's own spell checker, which Kalamo can only ask for
        infoRow('No red lines under wrong words?', 'Android draws them with its own spell checker, which may be off. Switch it on in the phone\'s Settings → System → Languages & input (or Keyboard) → Spell checker, and in Gboard → Settings → Text correction → Spell check.')),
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
      list(infoRow('Your keyboard\'s microphone', 'Tap the microphone on the phone\'s keyboard to dictate. ⋯ → Read aloud reads the document in the phone\'s own voice. AI dictation is on the desktop.')),
      heading('Tools in the / list'),
      list(...TOOLS.map(([k, label, sub]) => switchRow(label, sub, toolOn(k), async (v) => {
        await kvSet('tools_' + k, v ? 'on' : 'off');
        if (k === 'draw' && v) await getDrawingTool(drawState);   // switched on: the drawing tool comes in the background
      })), drawState),
      h('p', { class: 'note set-pad' }, 'Switched off, a kind of tool is left out of the / list (Insert). Nothing in your documents changes.'),
    ];
  } else if (id === 'ai') {
    const k = getKey();
    body = [
      heading('Key'),
      list(item('OpenRouter key', k ? `${keyHow() === 'signed-in' ? 'Signed in' : 'Pasted'} · …${k.slice(-4)}` : 'No key yet', () => keySheet(root, again))),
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
        : item('Add to the home screen', window.__kalamoInstall ? 'Kalamo gets its own icon and opens like an app.' : 'In Chrome: ⋮ (top right) → Add to Home screen.', async () => {
          const ev = window.__kalamoInstall;
          if (!ev) { toast('In Chrome tap ⋮ (top right), then Add to Home screen.'); return; }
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
  if (id === 'start') {
    const after = takeAfterSignIn();
    if (after.startsWith('choose:') && providerFor(after.slice(7))?.signedIn()) startStorage(root, again).pickFolder(providerFor(after.slice(7)));
  }
}

// Storage, Sync now and the account (the Start & storage page), and the sign-in that returns here
function startStorage(root, again = () => mountGroup(root, 'start')) {
  const mode = storageMode();
  const P = provider();
  const f = cloudFolder();
  const st = sync.getStatus();
  const back = { returnTo: '#/settings/start' };
  async function pickFolder(Q, s) {
    try {
      if (!Q.signedIn()) await Q.signIn({ returnTo: '#/settings/start', then: `choose:${Q.key}` });
      const nf = await chooseCloudFolder(Q);
      if (!nf) return;
      if (s) s.close('done');
      await useCloudFolder(Q, nf);
      again();
    } catch (e) { toast(e.message, 'error'); }
  }
  function storageSheet() {
    const s = sheet({
      title: 'Storage',
      body: h('div', {},
        h('button', { type: 'button', class: `choice${mode === 'phone' ? ' picked' : ''}`, onclick: async () => {
          if (mode === 'phone') { s.close('done'); return; }
          const ok = await confirmSheet('Keep the library on this phone only?', `The phone keeps its copy of every project it has. Nothing is deleted from ${P?.label || 'the cloud'}; changes stop going there.`, { ok: 'Phone only' });
          if (!ok) return;
          await kvSet('storage', 'phone'); s.close('done'); again();
        } }, icon('phone'), h('div', {}, h('b', {}, 'On this phone'), h('span', {}, 'Private to this phone.'))),
        h('button', { type: 'button', class: `choice${mode === 'drive' ? ' picked' : ''}`, onclick: () => pickFolder(providerFor('drive'), s) },
          icon('cloud'), h('div', {}, h('b', {}, mode === 'drive' ? 'Google Drive: choose another folder' : 'Google Drive'), h('span', {}, 'Shared with your desktop. What is on this phone is added to the folder; nothing is deleted.'))),
        ...OTHER_CLOUDS.map(providerFor).map((Q) => h('button', { type: 'button', class: `choice${mode === Q.key ? ' picked' : ''}`, disabled: !Q.configured(), onclick: () => { if (Q.configured()) pickFolder(Q, s); } },
          icon('cloud'), h('div', {}, h('b', {}, mode === Q.key ? `${Q.label}: choose another folder` : Q.label),
            h('span', {}, Q.configured() ? `Shared with your desktop through the ${Q.label} folder on your PC. What is on this phone is added to the folder; nothing is deleted.` : 'Coming soon.')))),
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
