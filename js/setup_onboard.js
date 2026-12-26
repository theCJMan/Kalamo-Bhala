// Guided Onboarding Step 4 ("What will you use Kalamo for?", lynx):
// Alphabetical purposes: Personal or Writer · Student (School) · Student (University) · Work
// - Immediate 5 buttons: Select Files, Select Folder, Select Image, Camera, Dictate (no extra click, no folder-name input)
// - "Always use" checkbox above AI vs Free; selecting AI without an AI key pops up the AI Provider sheet immediately
// - School & University subject import stays on the subject until user taps Done, then returns to the subject list
import { h, icon, toast, sheet, button, ask, go } from './util.js';
import * as L from './library.js';
import * as fs from './vfs.js';
import * as ai from './ai.js';
import { kvGet, kvSet, getKey, setKey, getProviderKey, setProviderKey, importModel } from './settings.js';
import { DOC_ACCEPT, importSingleFileGuided, importQuickCameraPhotos } from './imports.js';
import { pickImages } from './camera.js';
import { nextNumberedName } from './quick_actions.js';
import { startSignIn } from './oauth.js';
import { splitModel } from './ai.js';

const ACCEPT_ALL = DOC_ACCEPT + ',image/*';
const MODE_PREF_KEY = 'import_mode_default';

const CREDIT_URLS = {
  openrouter: { name: 'OpenRouter', url: 'https://openrouter.ai/settings/credits' },
  openai: { name: 'OpenAI', url: 'https://platform.openai.com/settings/organization/billing/overview' },
  anthropic: { name: 'Anthropic', url: 'https://console.anthropic.com/settings/billing' },
  google: { name: 'Google AI Studio', url: 'https://aistudio.google.com/' },
  xai: { name: 'xAI', url: 'https://console.x.ai/' },
};

const DIRECT_PROVIDERS = [
  { id: 'openai', name: 'OpenAI (ChatGPT)', placeholder: 'sk-…' },
  { id: 'anthropic', name: 'Anthropic (Claude)', placeholder: 'sk-ant-…' },
  { id: 'google', name: 'Google (Gemini)', placeholder: 'AIza…' },
  { id: 'xai', name: 'xAI (Grok)', placeholder: 'xai-…' },
];

function hasAnyAiKey() {
  return !!getKey() || DIRECT_PROVIDERS.some((p) => !!getProviderKey(p.id));
}

function activeCreditProvider() {
  const { provider } = splitModel(importModel());
  if (provider && getProviderKey(provider) && CREDIT_URLS[provider]) return CREDIT_URLS[provider];
  if (getKey()) return CREDIT_URLS.openrouter;
  for (const pid of ['openai', 'anthropic', 'google', 'xai']) {
    if (getProviderKey(pid)) return CREDIT_URLS[pid];
  }
  return CREDIT_URLS.openrouter;
}

async function ensureProject(name) {
  const existing = L.listProjects().find((p) => p.title.toLowerCase() === name.toLowerCase());
  if (existing) return existing.id;
  return L.createProject(name);
}

async function ensureFolder(pid, parent, folderName) {
  const clean = String(folderName || '').trim();
  if (!clean) return parent || '';
  const target = parent ? `${parent}/${clean}` : clean;
  if (fs.exists(`${pid}/${target}`)) return target;
  try {
    return await L.createNode(pid, parent || '', 'folder', clean);
  } catch (e) {
    return parent || '';
  }
}

// Background import queue shared across onboarding steps
const bgQueue = [];
let bgRunning = false;
let bgCreditErrors = [];
let bgBarEl = null;

function notifyBg(state) {
  if (state.active) {
    if (!bgBarEl) {
      bgBarEl = h('div', { class: 'ra-bar onboard-bg-bar', role: 'status', 'aria-live': 'polite' });
      document.body.append(bgBarEl);
    }
    bgBarEl.replaceChildren(h('span', { class: 'ra-spin', 'aria-hidden': 'true' }), h('span', { class: 'ra-t' }, state.label));
  } else if (bgBarEl) {
    bgBarEl.remove();
    bgBarEl = null;
  }
}

function showCreditNeededSheet(pid, count) {
  const prov = activeCreditProvider();
  const s = sheet({
    title: 'AI credit needed',
    body: h('div', {},
      h('p', {}, `${count} file${count === 1 ? '' : 's'} could not be converted by AI because your ${prov.name} account needs credit. Other files were imported cleanly.`),
      h('p', { class: 'note' }, `Load credit on ${prov.name} first, then re-import those files whenever you are ready.`)),
    actions: [
      button(`Load Credit (${prov.name})`, () => { s.close('credit'); window.open(prov.url, '_blank', 'noopener'); }, 'primary'),
      button('Later', () => { s.close('later'); go('#/write/' + encodeURIComponent(pid)); }, 'ghost'),
    ],
  });
}

async function drainBgQueue(lastPid) {
  if (bgRunning) return;
  bgRunning = true;
  let totalDone = 0;
  try {
    while (bgQueue.length) {
      const job = bgQueue.shift();
      const remaining = bgQueue.length + 1;
      notifyBg({ active: true, label: `Importing "${job.file.name}" (${remaining} left)…` });
      try {
        await importSingleFileGuided(job.pid, job.parent, job.file, {
          mode: job.mode,
          onProgress: (lbl) => notifyBg({ active: true, label: lbl }),
          onCreditError: (fname) => { bgCreditErrors.push(fname); },
        });
      } catch (e) {
        toast(`${job.file.name}: ${e.message}`, 'error');
      }
      totalDone++;
    }
  } finally {
    bgRunning = false;
    notifyBg({ active: false, label: '' });
    if (bgCreditErrors.length) {
      const count = bgCreditErrors.length;
      bgCreditErrors = [];
      showCreditNeededSheet(lastPid, count);
    } else if (totalDone > 0) {
      toast(`Finished importing ${totalDone} file${totalDone === 1 ? '' : 's'}.`);
    }
  }
}

/** Popup AI Provider setup sheet if the user selects AI import without any AI key configured yet. Resolves true if a key was saved. */
function promptAiProviderSheet() {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok) => { if (settled) return; settled = true; resolve(ok); };
    const s = sheet({
      title: 'Connect an AI provider first',
      body: h('div', {},
        h('p', { class: 'note' }, 'AI import needs an AI key to read scanned PDFs and photos. Pick a provider below:'),
        h('button', { type: 'button', class: 'btn primary wide setup-hero-btn', onclick: () => { s.close('or'); done(false); startSignIn(location.hash || '#/setup/purpose'); } },
          h('strong', {}, 'Use OpenRouter for free'),
          h('span', { class: 'setup-hero-sub' }, '1-click free sign-in for free & paid models')),
        button('Paste an OpenRouter key', async () => {
          const k = await ask('OpenRouter key', { label: 'API key', placeholder: 'sk-or-…', ok: 'Save' });
          if (!k) return;
          const t = await ai.testKey(k.trim());
          if (!t.ok) { toast(t.message, 'error'); return; }
          await setKey(k.trim(), 'pasted');
          toast('OpenRouter key saved.');
          s.close('saved');
          done(true);
        }, 'wide'),
        h('p', { class: 'setup-or-heading' }, 'Or paste your own provider key:'),
        ...DIRECT_PROVIDERS.map((p) => button(p.name, async () => {
          const k = await ask(`${p.name} API key`, { label: 'API key', placeholder: p.placeholder, ok: 'Save' });
          if (!k || !k.trim()) return;
          await setProviderKey(p.id, k.trim());
          toast(`${p.name} key saved.`);
          s.close('saved');
          done(true);
        }, 'wide')),
      ),
      onClose: () => done(false),
      actions: [button('Cancel', () => s.close('cancel'), 'ghost')],
    });
  });
}

/** Ask AI vs Free (with "Always use" checkbox above the 2 buttons). Respects saved default if already set. */
async function chooseImportMode(summaryText) {
  const saved = kvGet(MODE_PREF_KEY, '');
  if (saved === 'ai' || saved === 'free') {
    if (saved === 'ai' && !hasAnyAiKey()) {
      const ok = await promptAiProviderSheet();
      if (!ok) return null;
    }
    return saved;
  }
  return new Promise((resolve) => {
    let picked = null;
    const alwaysBox = h('input', { type: 'checkbox' });
    const pick = async (mode) => {
      if (mode === 'ai' && !hasAnyAiKey()) {
        s.close('need_key');
        const ok = await promptAiProviderSheet();
        if (!ok) { resolve(null); return; }
        if (alwaysBox.checked) await kvSet(MODE_PREF_KEY, 'ai');
        resolve('ai');
        return;
      }
      if (alwaysBox.checked) await kvSet(MODE_PREF_KEY, mode);
      picked = mode;
      s.close('picked');
    };
    const s = sheet({
      title: 'How should Kalamo import this?',
      body: h('div', {},
        summaryText ? h('p', { class: 'note' }, summaryText) : null,
        h('label', { class: 'check' }, alwaysBox, h('span', {}, 'Always use')),
        h('div', { class: 'onboard-mode-btns' },
          h('button', { type: 'button', class: 'btn primary', onclick: () => pick('ai') },
            h('strong', {}, 'AI'), h('span', { class: 'setup-hero-sub' }, 'Reads scanned PDFs & photos')),
          h('button', { type: 'button', class: 'btn', onclick: () => pick('free') },
            h('strong', {}, 'Free'), h('span', { class: 'setup-hero-sub' }, 'Free docs & text; images kept as pictures')),
        ),
      ),
      onClose: () => { if (picked !== null) resolve(picked); else if (picked === null) resolve(null); },
      actions: [button('Cancel', () => { picked = null; s.close('cancel'); }, 'ghost')],
    });
  });
}

/** Build the immediate 5-button action grid (Select Files, Select Folder, Select Image, Camera, Dictate) for a target project/folder. */
function buildFiveButtons(pidPromise, baseParent, { onQueued = () => {}, onOpenDoc = null } = {}) {
  const fileIn = h('input', { type: 'file', multiple: true, accept: ACCEPT_ALL, class: 'hidden' });
  const dirIn = h('input', { type: 'file', multiple: true, webkitdirectory: '', directory: '', class: 'hidden' });

  async function queueFiles(fileList, isDir, kindLabel = 'file') {
    const arr = Array.from(fileList || []).filter((f) => f && f.size >= 0 && !f.name.startsWith('.'));
    if (!arr.length) return;
    let autoFolder = '';
    if (isDir) {
      const rel = arr[0].webkitRelativePath || '';
      autoFolder = rel.includes('/') ? rel.split('/')[0] : '';
    }
    const mode = await chooseImportMode(`${arr.length} ${kindLabel}${arr.length === 1 ? '' : 's'} selected${autoFolder ? ` from "${autoFolder}"` : ''}.`);
    if (!mode) return;
    const pid = await pidPromise;
    const targetParent = autoFolder ? await ensureFolder(pid, baseParent, autoFolder) : (baseParent || '');
    for (const file of arr) {
      let parent = targetParent;
      const rel = file.webkitRelativePath || '';
      const parts = rel.split('/').filter(Boolean);
      if (parts.length > 2) parent = await ensureFolder(pid, targetParent, parts[1]);
      bgQueue.push({ pid, parent, file, mode });
    }
    drainBgQueue(pid);
    onQueued(arr.length);
  }

  fileIn.onchange = () => { queueFiles(fileIn.files, false, 'file'); fileIn.value = ''; };
  dirIn.onchange = () => { queueFiles(dirIn.files, true, 'file'); dirIn.value = ''; };

  const selectImages = async () => {
    const imgs = await pickImages();
    if (imgs && imgs.length) await queueFiles(imgs, false, 'image');
  };

  const startCamera = async () => {
    const mode = await chooseImportMode('Take one or more photos into a document.');
    if (!mode) return;
    const pid = await pidPromise;
    const rel = await importQuickCameraPhotos(pid, baseParent || '', { useAi: mode === 'ai' });
    if (rel) onQueued(1);
  };

  return h('div', {},
    h('div', { class: 'onboard-pick-grid' },
      h('button', { type: 'button', class: 'btn primary', onclick: () => fileIn.click() }, icon('doc'), 'Select Files'),
      h('button', { type: 'button', class: 'btn', onclick: () => dirIn.click() }, icon('folder'), 'Select Folder'),
      h('button', { type: 'button', class: 'btn', onclick: () => selectImages() }, icon('image'), 'Select Image'),
      h('button', { type: 'button', class: 'btn', onclick: () => startCamera() }, icon('camera'), 'Camera'),
    ),
    fileIn, dirIn,
  );
}

/** Step 4: "What will you use Kalamo for?" (Personal or Writer, Student (School), Student (University), Work). */
export function mountPurposeStep(root, { dots, body, foot, finishTo }) {
  const PURPOSES = [
    { id: 'personal', label: 'Personal or Writer', project: 'My Project', sub: 'Books, stories, journals, or personal notes — import files or start fresh.' },
    { id: 'school', label: 'Student (School)', project: 'School', sub: 'List your school subjects to create folders & import notes per subject.' },
    { id: 'university', label: 'Student (University)', project: 'University', sub: 'List your university modules to create folders & import files per module.' },
    { id: 'work', label: 'Work', project: 'Work', sub: 'Reports, meetings, and work documents — import files or folders.' },
  ]; // Alphabetical order

  async function openBinder(pid) {
    await kvSet('setup_step', 'done');
    finishTo('#/write/' + encodeURIComponent(pid));
  }

  function renderSimpleImportFlow(purpose) {
    body.replaceChildren();
    foot.replaceChildren();
    const pidPromise = ensureProject(purpose.project);
    let queuedCount = 0;

    const statusNote = h('p', { class: 'lead' }, `We created "${purpose.project}" for you. Choose how you want to add or import content below:`);
    const skipBtn = button('Skip', async () => { openBinder(await pidPromise); }, 'ghost wide');

    const grid = buildFiveButtons(pidPromise, '', {
      onQueued: (n) => {
        queuedCount += n;
        statusNote.textContent = `Importing ${queuedCount} item${queuedCount === 1 ? '' : 's'} in the background — add more below or tap Done.`;
        skipBtn.textContent = 'Done — Open project binder';
        skipBtn.className = 'btn primary wide';
      },
      onOpenDoc: async (pid) => { await openBinder(pid); },
    });

    body.append(h('h1', {}, purpose.label), statusNote, grid);
    foot.append(skipBtn, button('Back', () => renderPurposeMenu(), 'ghost wide'));
  }

  function renderStudentFlow(purpose) {
    const isUni = purpose.id === 'university';
    const subjects = [];
    const importedBySubj = new Map();
    const pidPromise = ensureProject(purpose.project);

    function renderSubjectImport(subj) {
      body.replaceChildren();
      foot.replaceChildren();
      const statusNote = h('p', { class: 'lead' }, `Add or import files, folders, images, or camera photos directly into "${subj}":`);
      const folderReady = pidPromise.then((pid) => ensureFolder(pid, '', subj));

      // Keep the user right here on this subject so they can import multiple times until tapping Done
      const grid = buildFiveButtons(pidPromise, subj, {
        onQueued: (n) => {
          const total = (importedBySubj.get(subj) || 0) + n;
          importedBySubj.set(subj, total);
          statusNote.textContent = `${total} item${total === 1 ? '' : 's'} queued in "${subj}". Import more below, or tap Done when finished with "${subj}".`;
        },
        onOpenDoc: async (pid) => { await folderReady; await openBinder(pid); },
      });

      body.append(h('h1', {}, subj), statusNote, grid);
      foot.append(
        button(`Done with ${subj}`, () => renderSubjectList(), 'primary wide'),
      );
    }

    function renderSubjectList() {
      body.replaceChildren();
      foot.replaceChildren();

      const subjInput = h('input', {
        type: 'text',
        class: 'field-input',
        placeholder: isUni ? 'e.g. Calculus 101, Psychology…' : 'e.g. Mathematics, Physical Sciences…',
        'aria-label': 'Subject name',
      });
      const listEl = h('div', { class: 'list onboard-subj-list' });

      async function addSubject(raw) {
        const name = String(raw || '').trim();
        if (!name) return;
        if (subjects.some((s) => s.toLowerCase() === name.toLowerCase())) { toast(`"${name}" is already listed.`); return; }
        subjects.push(name);
        subjInput.value = '';
        const pid = await pidPromise;
        await ensureFolder(pid, '', name);
        paintSubjects();
      }

      function paintSubjects() {
        if (!subjects.length) {
          listEl.replaceChildren(h('p', { class: 'note' }, 'Add your subjects above — Kalamo will create a folder for each one.'));
          return;
        }
        listEl.replaceChildren(...subjects.map((subj) => {
          const cnt = importedBySubj.get(subj) || 0;
          return h('div', { class: 'onboard-subj-row' },
            h('div', { class: 't' }, h('b', {}, subj), h('span', {}, cnt ? `${cnt} item${cnt === 1 ? '' : 's'} queued` : 'Folder ready')),
            button(cnt ? 'Import more' : 'Import…', async () => {
              const pid = await pidPromise;
              await ensureFolder(pid, '', subj);
              renderSubjectImport(subj);
            }, 'small'),
          );
        }));
      }

      const addBtn = button('+ Add', () => addSubject(subjInput.value), 'primary');
      subjInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addSubject(subjInput.value); } });

      const quickList = isUni
        ? ['Mathematics', 'Computer Science', 'Physics', 'Chemistry', 'Law', 'Economics']
        : ['Mathematics', 'Physical Sciences', 'English', 'Afrikaans', 'Life Sciences', 'History', 'Accounting'];
      const chips = h('div', { class: 'onboard-chips' },
        ...quickList.map((q) => h('button', { type: 'button', class: 'chip', onclick: () => addSubject(q) }, `+ ${q}`)));

      body.append(
        h('h1', {}, purpose.label),
        h('p', { class: 'lead' }, isUni ? 'List your subjects or modules. Tap Import… on any module to add files, folders, images, or camera photos.' : 'List your school subjects. Tap Import… on any subject to add files, folders, images, or camera photos.'),
        h('div', { class: 'onboard-add-row' }, subjInput, addBtn),
        chips,
        listEl,
      );
      paintSubjects();

      foot.append(
        button('Done — Open project binder', async () => {
          const pid = await pidPromise;
          for (const s of subjects) await ensureFolder(pid, '', s);
          openBinder(pid);
        }, 'primary wide'),
        button('Back', () => renderPurposeMenu(), 'ghost wide'),
      );
    }

    renderSubjectList();
  }

  function renderPurposeMenu() {
    const selectedEx = new Set();
    let expanded = false;
    let examplesList = [];

    const exArrow = h('span', { class: 'onboard-ex-arrow', 'aria-hidden': 'true' }, '▸');
    const exCount = h('span', { class: 'onboard-ex-count' }, '');
    const exListEl = h('div', { class: 'onboard-ex-list hidden' });

    const updateExLabel = () => {
      exArrow.textContent = expanded ? '▾' : '▸';
      exCount.textContent = selectedEx.size ? ` (${selectedEx.size} selected)` : '';
      exListEl.classList.toggle('hidden', !expanded);
    };

    const exToggleBtn = h('button', {
      type: 'button',
      class: 'btn wide onboard-ex-toggle',
      'aria-expanded': 'false',
      onclick: () => {
        expanded = !expanded;
        exToggleBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
        updateExLabel();
      },
    }, exArrow, h('span', {}, 'Also load example projects (optional)'), exCount);

    const exAcc = h('div', { class: 'onboard-ex-acc' }, exToggleBtn, exListEl);

    L.examples().then((list) => {
      examplesList = list || [];
      if (!examplesList.length) { exAcc.classList.add('hidden'); return; }
      exListEl.replaceChildren(...examplesList.map((ex) => {
        const cb = h('input', {
          type: 'checkbox',
          onchange: () => {
            if (cb.checked) selectedEx.add(ex.key);
            else selectedEx.delete(ex.key);
            updateExLabel();
          },
        });
        return h('label', { class: 'onboard-ex-item' },
          cb,
          h('div', { class: 't' },
            h('b', {}, ex.title || ex.key),
            ex.description ? h('span', {}, ex.description) : null,
          ),
        );
      }));
    }).catch(() => { exAcc.classList.add('hidden'); });

    const loadSelectedExamples = async () => {
      if (!selectedEx.size) return;
      for (const key of selectedEx) {
        try { await L.addExample(key); } catch (e) { /* non-critical */ }
      }
      await kvSet('examples_added', true);
    };

    body.replaceChildren(
      h('h1', {}, 'What will you use Kalamo for?'),
      h('p', { class: 'lead' }, 'Pick one to set up your first project and optionally import your files.'),
      ...PURPOSES.map((p) => h('button', {
        type: 'button',
        class: 'choice onboard-purpose-btn',
        onclick: async () => {
          await loadSelectedExamples();
          if (p.id === 'school' || p.id === 'university') renderStudentFlow(p);
          else renderSimpleImportFlow(p);
        },
      }, icon(p.id === 'work' ? 'folder' : p.id === 'personal' ? 'edit' : 'book'), h('div', {}, h('b', {}, p.label), h('span', {}, p.sub)))),
      exAcc,
    );
    foot.replaceChildren(
      button('Skip', async () => {
        await loadSelectedExamples();
        await kvSet('setup_step', 'done');
        finishTo('#/');
      }, 'ghost wide'),
    );
  }

  renderPurposeMenu();
}
