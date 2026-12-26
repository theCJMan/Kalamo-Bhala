// First start: where the library lives (this phone, or a folder in Google Drive, OneDrive or Dropbox), then the OpenRouter key.
// The cloud folder chooser is shared with Settings.
import { h, icon, toast, sheet, button, ask, go } from './util.js';
import * as sync from './sync.js';
import { provider, providerFor, cloudFolder, syncedWith, takeAfterSignIn, findCloudFolderConflict } from './storage.js';
import { NeedSignIn } from './cloud.js';
import * as L from './library.js';
import * as ai from './ai.js';
import { kvSet, kvGet, storageMode, googleClientId, getKey, setKey, getProviderKey, setProviderKey } from './settings.js';
import { startSignIn } from './oauth.js';
import { CONFIG } from './config.js';
import { mountPurposeStep } from './setup_onboard.js';
import { getAuthSession } from './auth_gate.js';

const STEPS = ['raptor', 'storage', 'ai', 'purpose'];

/** Lightweight Raptor Write backup importer (.json or .zip) on the phone so imported projects auto-sync to cloud. */
async function importRaptorBackupMobile(file) {
  const created = [];
  const importObj = async (obj, fallbackName) => {
    if (!obj || typeof obj !== 'object') return;
    // Handle single project export { name/title, documents/chapters/files } or full backup { projects: [...] }
    const projList = Array.isArray(obj.projects) ? obj.projects : [obj];
    for (const p of projList) {
      const title = String(p.title || p.name || fallbackName || 'Raptor Project').trim();
      const pid = await L.createProject(title);
      const docs = p.documents || p.chapters || p.scenes || p.files || [];
      let idx = 1;
      for (const d of (Array.isArray(docs) ? docs : [])) {
        const name = String(d.title || d.name || `Document ${String(idx).padStart(4, '0')}`).trim();
        const text = String(d.content || d.text || d.markdown || d.body || '');
        try { await L.createNode(pid, '', 'file', name, text); } catch (e) { /* skip duplicate */ }
        idx++;
      }
      created.push(pid);
    }
  };
  const name = String(file.name || '').toLowerCase();
  if (name.endsWith('.json')) {
    const obj = JSON.parse(await file.text());
    await importObj(obj, file.name.replace(/\.json$/i, ''));
  } else if (name.endsWith('.zip')) {
    const { unzip } = await import('./zip.js');
    const entries = await unzip(new Uint8Array(await file.arrayBuffer()));
    for (const [epath, bytes] of Object.entries(entries)) {
      if (epath.toLowerCase().endsWith('.json') && !epath.startsWith('__MACOSX')) {
        try {
          const obj = JSON.parse(new TextDecoder('utf-8').decode(bytes));
          await importObj(obj, epath.split('/').pop().replace(/\.json$/i, ''));
        } catch (e) { /* skip non-project json */ }
      }
    }
  }
  return created;
}

export function mountSetup(root, step) {
  if (step === 'welcome') step = 'raptor';
  step = STEPS.includes(step) ? step : (STEPS.includes(kvGet('setup_step')) ? kvGet('setup_step') : 'raptor');
  kvSet('setup_step', step);
  const dots = h('div', { class: 'steps', 'aria-hidden': 'true' }, STEPS.map((s, i) => h('i', { class: i <= STEPS.indexOf(step) ? 'on' : '' })));
  const body = h('div', { class: 'grow' });
  const foot = h('div', { class: 'foot' });
  root.replaceChildren(h('div', { class: 'setup' }, dots, body, foot));

  if (step === 'raptor') {
    const importedNote = h('p', { class: 'note' }, '');
    const fileIn = h('input', { type: 'file', accept: '.zip,.json,application/zip,application/json', class: 'hidden' });
    const skipBtn = button('No, skip to Cloud Folder', () => go('#/setup/storage'), 'primary wide');
    const pickBtn = button('Yes — Import Raptor Write backup (.zip / .json)', () => fileIn.click(), 'wide');
    fileIn.onchange = async () => {
      const f = fileIn.files?.[0];
      fileIn.value = '';
      if (!f) return;
      pickBtn.disabled = true;
      importedNote.textContent = `Importing "${f.name}"…`;
      try {
        const list = await importRaptorBackupMobile(f);
        if (list.length) {
          await kvSet('setup_rw_imported', true);
          toast(`Imported ${list.length} Raptor Write project(s) — choose your Cloud Folder next.`);
          go('#/setup/storage');
          return;
        } else {
          importedNote.textContent = 'No Raptor Write projects found in that file. You can try another file or skip.';
        }
      } catch (e) {
        importedNote.textContent = `Could not import: ${e.message}`;
        toast(e.message, 'error');
      } finally { pickBtn.disabled = false; }
    };
    body.append(
      h('h1', {}, 'Raptor Write backup'),
      h('p', { class: 'lead' }, 'Do you have a Raptor Write backup to bring in? Any projects you import here will automatically sync to your cloud folder next.'),
      pickBtn,
      importedNote,
      fileIn,
    );
    foot.append(skipBtn);
  }

  if (step === 'storage') {
    const after = takeAfterSignIn();   // back from Microsoft's or Dropbox's sign-in: carry on with the folder chooser
    const authProv = getAuthSession()?.provider;
    const defaultCloud = authProv === 'onedrive' ? 'onedrive' : 'drive';
    let pick = after.startsWith('choose:') ? after.slice(7) : storageMode() || defaultCloud;
    if (providerFor(pick) && !providerFor(pick).configured()) pick = 'drive';
    const phone = h('button', { type: 'button', class: 'choice' }, icon('phone'), h('div', {}, h('b', {}, 'On this phone'), h('span', {}, 'Private to this phone. Nothing leaves it except what you send to AI.')));
    const cloud = h('button', { type: 'button', class: 'choice' }, icon('cloud'), h('div', {}, h('b', {}, 'Google Drive'), h('span', {}, 'Sync your library through Google Drive with Kalamo Desktop. Kalamo only accesses its own folders.')));
    // OneDrive and Dropbox: offered once their app is registered (config.js), else "Coming soon"
    const others = OTHER_CLOUDS.map(providerFor).map((Q) => {
      const b = h('button', { type: 'button', class: 'choice', disabled: !Q.configured() }, icon('cloud'), h('div', {}, h('b', {}, Q.label),
        h('span', {}, Q.configured() ? `The same library as your desktop: keep the desktop library in the ${Q.label} folder on your PC.` : 'Coming soon.')));
      b.onclick = () => { if (Q.configured()) { pick = Q.key; paint(); } };
      b.dataset.key = Q.key;
      return b;
    });
    const idBox = h('div', { class: 'hidden' },
      h('label', { class: 'field-label' }, 'Google client ID'),
      h('input', { class: 'field-input', type: 'text', value: googleClientId(), placeholder: '…apps.googleusercontent.com', autocomplete: 'off', 'aria-label': 'Google client ID',
        onchange: (e) => kvSet('google_client_id', e.target.value.trim()) }),
      h('p', { class: 'note' }, 'Made once in Google Cloud (see "Google Drive set-up" in the guide). Already built in when this box is filled.'));
    const paint = () => {
      phone.classList.toggle('picked', pick === 'phone'); cloud.classList.toggle('picked', pick === 'drive');
      for (const b of others) b.classList.toggle('picked', pick === b.dataset.key);
      idBox.classList.toggle('hidden', pick !== 'drive' || !!googleClientIdBuiltIn());
    };
    const busyText = h('span', {});
    const busyRow = h('div', { class: 'setup-busy hidden', role: 'status', 'aria-live': 'polite' },
      h('span', { class: 'ra-spin', 'aria-hidden': 'true' }), busyText);
    const contBtn = button('Continue', async () => {
      if (busy) return;
      if (pick === 'phone') {
        setBusy('Setting up your phone library…');
        try {
          await kvSet('storage', 'phone');
          go('#/setup/ai');
        } finally { setBusy(''); }
      } else await useCloud();
    }, 'primary wide');
    const backBtn = button('Use on this phone instead', async () => {
      if (busy) return;
      setBusy('Setting up your phone library…');
      try {
        await kvSet('storage', 'phone');
        go('#/setup/ai');
      } finally { setBusy(''); }
    }, 'ghost wide');
    let busy = false;
    function setBusy(msg) {
      busy = !!msg;
      busyText.textContent = msg || '';
      busyRow.classList.toggle('hidden', !busy);
      contBtn.disabled = busy;
      backBtn.disabled = busy;
      phone.disabled = busy;
      cloud.disabled = busy;
      for (const b of others) b.disabled = busy || !providerFor(b.dataset.key).configured();
    }
    phone.onclick = () => { if (!busy) { pick = 'phone'; paint(); } };
    cloud.onclick = () => { if (!busy) { pick = 'drive'; paint(); } };
    body.append(h('h1', {}, 'Where should your writing live?'), h('p', { class: 'lead' }, 'Either way, the phone keeps working without internet.'), phone, cloud, idBox, ...others, busyRow);
    paint();
    const useCloud = async () => {
      if (busy) return;
      const P = providerFor(pick);
      try {
        if (!P.signedIn()) {
          setBusy(`Signing in to ${P.label}…`);
          await P.signIn({ returnTo: '#/setup/storage', then: `choose:${P.key}` });
        }
        setBusy(`Loading your ${P.label} folders…`);
        const f = await chooseCloudFolder(P);
        if (!f) { setBusy(''); return; }
        // Quick lightweight check for existing projects/libs, then start syncing in the background
        // and move on immediately so large libraries never block onboarding!
        setBusy(`Checking "${f.name}"…`);
        let hasRemoteDirs = false;
        try {
          const kids = await P.children(f.id, true);
          hasRemoteDirs = kids.some((k) => !k.name.startsWith('.'));
        } catch (e) { /* ignore */ }
        await kvSet('setup_has_existing', hasRemoteDirs);
        await useCloudFolder(P, f, { background: true });
        const alreadyHasKey = !!getKey() || ['openai', 'anthropic', 'google', 'xai'].some((id) => !!getProviderKey(id));
        if (hasRemoteDirs && alreadyHasKey) {
          await kvSet('setup_step', 'done');
          ai.ensureStandardCollections().catch(() => {});
          toast(`Syncing "${f.name}" in the background…`);
          go('#/');
          return;
        }
        if (hasRemoteDirs) toast(`Syncing "${f.name}" in the background — add an AI key or skip.`);
        go('#/setup/ai');
      } catch (e) {
        setBusy('');
        toast(e.message, 'error');
      }
    };
    foot.append(contBtn, backBtn);
    // Since Screen 0 already signed the user into Google or Microsoft, open the folder chooser once immediately
    if ((after.startsWith('choose:') || authProv === 'google' || authProv === 'onedrive') && providerFor(pick)?.signedIn()) {
      setTimeout(() => useCloud(), 30);
    }
  }

  if (step === 'ai') {
    const DIRECT_PROVIDERS = [
      { id: 'openai', name: 'OpenAI (ChatGPT)', placeholder: 'sk-…' },
      { id: 'anthropic', name: 'Anthropic (Claude)', placeholder: 'sk-ant-…' },
      { id: 'google', name: 'Google (Gemini)', placeholder: 'AIza…' },
      { id: 'xai', name: 'xAI (Grok)', placeholder: 'xai-…' },
    ];
    const orKey = getKey();
    const hasAny = !!orKey || DIRECT_PROVIDERS.some((p) => !!getProviderKey(p.id));
    const aiBusyText = h('span', {});
    const aiBusyRow = h('div', { class: 'setup-busy hidden', role: 'status', 'aria-live': 'polite' },
      h('span', { class: 'ra-spin', 'aria-hidden': 'true' }), aiBusyText);
    const setAiBusy = (msg) => {
      aiBusyText.textContent = msg || '';
      aiBusyRow.classList.toggle('hidden', !msg);
    };

    body.append(
      h('h1', {}, 'Your AI key'),
      h('p', { class: 'lead' }, 'Your keys stay only on this phone — never in the library or cloud.'),
    );

    if (orKey) {
      body.append(h('div', { class: 'choice picked' }, icon('check'), h('div', {}, h('b', {}, 'OpenRouter connected'), h('span', {}, `Saved · …${orKey.slice(-4)} (you can change it in Settings).`))));
    } else {
      body.append(
        h('button', { type: 'button', class: 'btn primary wide setup-hero-btn', onclick: () => { setAiBusy('Opening OpenRouter sign-in…'); startSignIn('#/setup/ai'); } },
          h('strong', {}, 'Use OpenRouter for free'),
          h('span', { class: 'setup-hero-sub' }, 'Recommended — 1-click free sign-in for free & paid models')),
        button('Paste an OpenRouter key', async () => {
          const k = await ask('OpenRouter key', { label: 'API key', placeholder: 'sk-or-…', ok: 'Save' });
          if (!k) return;
          setAiBusy('Checking OpenRouter key…');
          try {
            const t = await ai.testKey(k.trim());
            if (!t.ok) { toast(t.message, 'error'); return; }
            await setKey(k.trim(), 'pasted');
            toast('OpenRouter key saved.');
            mountSetup(root, 'ai');
          } finally { setAiBusy(''); }
        }, 'wide'),
      );
    }

    body.append(
      h('p', { class: 'setup-or-heading' }, 'Or, do you have your own key?'),
      ...DIRECT_PROVIDERS.map((p) => {
        const saved = getProviderKey(p.id);
        return h('button', {
          type: 'button',
          class: 'choice' + (saved ? ' picked' : ''),
          onclick: async () => {
            const k = await ask(`${p.name} API key`, { label: 'API key', placeholder: p.placeholder, value: saved || '', ok: 'Save' });
            if (k == null) return;
            const trimmed = k.trim();
            if (!trimmed) return;
            await setProviderKey(p.id, trimmed);
            toast(`${p.name} key saved.`);
            mountSetup(root, 'ai');
          },
        }, icon(saved ? 'check' : 'key'), h('div', {}, h('b', {}, p.name), h('span', {}, saved ? `Saved · …${saved.slice(-4)}` : 'Tap to paste your key')));
      }),
      aiBusyRow,
    );

    const afterAi = async () => {
      if (kvGet('setup_rw_imported') || kvGet('setup_has_existing') || L.listProjects(sync.remoteProjects()).length > 0) {
        await finish();
      } else {
        go('#/setup/purpose');
      }
    };
    if (hasAny) {
      foot.append(button('Continue', () => afterAi(), 'primary wide'));
    } else {
      foot.append(button('Skip for now', () => afterAi(), 'ghost wide'));
    }
  }

  if (step === 'purpose') {
    mountPurposeStep(root, {
      dots, body, foot,
      finishTo: async (dest) => {
        await kvSet('setup_step', 'done');
        ai.ensureStandardCollections().catch(() => {});
        go(dest || '#/');
      },
    });
  }

  async function finish() {
    await kvSet('setup_step', 'done');
    ai.ensureStandardCollections().catch(() => {});
    go('#/');
  }
}

const googleClientIdBuiltIn = () => !!CONFIG.GOOGLE_CLIENT_ID;
/** The cloud storage choices after Google Drive, in this order (Settings → Storage too). */
export const OTHER_CLOUDS = ['onedrive', 'dropbox'];

/** New phone library: the example projects, as on a brand-new desktop library (DECISIONS: examples on first run). */
async function firstLibrary() {
  if (kvGet('examples_added') || L.listProjects().length) return;
  try { for (const x of await L.examples()) await L.addExample(x.key); } catch (e) { /* examples are a nicety */ }
  await kvSet('examples_added', true);
}

/** Use a cloud folder as the library: the phone's copy is merged into it (nothing on either side is deleted). */
export async function useCloudFolder(P, f, { background = false } = {}) {
  const curId = kvGet('active_library_id', 'default') || 'default';
  const conflict = findCloudFolderConflict(P.key, f?.id, curId);
  if (conflict) {
    const msg = `That ${P.short} folder is already used by library "${conflict.name}". Each library must use its own separate Cloud Sync folder.`;
    toast(msg, 'error');
    throw new Error(msg);
  }
  const prevP = provider();
  const prevF = cloudFolder();
  if (prevP && prevF?.id && prevP.key !== P.key) {
    await sync.writeHandoff(prevP, prevF.id, P, f?.name || '');
  }
  const where = `${P.key}:${f.id}`;
  if (syncedWith() !== where) await sync.forgetDrive();   // the cloud ids the phone knew belong to another folder
  await kvSet(P.folderKey, f);
  await kvSet('synced_with', where);
  await kvSet('storage', P.key);
  sync.dismissMismatch();
  if (background) {
    sync.syncNow().then(() => ai.loadLibrary().catch(() => {})).catch(() => {});
    return;
  }
  toast(`Connecting to ${P.label}…`);
  await sync.syncNow();
  const st = sync.getStatus();
  if (st.state === 'error') toast(st.message, 'error');
  await ai.loadLibrary().catch(() => {});
}

/** Browse the folders of My Drive (or OneDrive, Dropbox); resolves {id, name, path} or null. */
export function chooseCloudFolder(P) {
  return new Promise((resolve) => {
    const trail = [{ id: P.rootId, name: P.rootName }];
    const crumbs = h('p', { class: 'crumbs' });
    const listEl = h('div', { class: 'list' });
    let done = false;
    const finish = (v) => { if (done) return; done = true; resolve(v); s.close('done'); };
    const here = () => trail[trail.length - 1];
    const cloudSyncName = (raw) => {
      const clean = String(raw || '').trim();
      if (!clean) return '';
      if (/[_\-\s]cloudsync$/i.test(clean)) return clean.replace(/[_\-\s]cloudsync$/i, '_CloudSync');
      if (/cloudsync$/i.test(clean)) return clean;
      return `${clean}_CloudSync`;
    };
    async function makeFolder(name) {
      const finalName = cloudSyncName(name);
      if (!finalName) return;
      try { const f = await P.createFolder(finalName, here().id); trail.push({ id: f.id, name: f.name }); load(); } catch (e) { toast(e.message, 'error'); }
    }
    async function load() {
      crumbs.textContent = trail.map((t) => t.name).join(' › ');
      listEl.replaceChildren(h('p', { class: 'note', style: { padding: '12px 16px' } }, 'Loading…'));
      try {
        const kids = (await P.children(here().id, true)).filter((f) => !f.name.startsWith('.')).sort((a, b) => a.name.localeCompare(b.name));
        const rows = [];
        if (trail.length > 1) rows.push(h('button', { type: 'button', class: 'item', onclick: () => { trail.pop(); load(); } }, icon('back'), h('div', { class: 't' }, h('b', {}, 'Up'))));
        for (const f of kids) rows.push(h('button', { type: 'button', class: 'item', onclick: () => { trail.push({ id: f.id, name: f.name }); load(); } }, icon('folder'), h('div', { class: 't' }, h('b', {}, f.name)), icon('chevron')));
        if (!kids.length) {
          if (P.key === 'drive' && trail.length === 1) {
            rows.push(
              h('p', { class: 'note', style: { padding: '12px 16px' } }, 'No Kalamo folders in Google Drive yet. Create one below, or sync from Kalamo Desktop first so it appears here.'),
              h('div', { style: { padding: '0 16px 12px' } }, button([icon('plus'), "Create 'Kalamo Library_CloudSync' folder"], () => makeFolder('Kalamo Library_CloudSync'), 'wide')),
            );
          } else {
            rows.push(h('p', { class: 'note', style: { padding: '12px 16px' } }, 'No folders here.'));
          }
        }
        listEl.replaceChildren(...rows);
      } catch (e) {
        if (e instanceof NeedSignIn) {
          listEl.replaceChildren(
            h('p', { class: 'note', style: { padding: '12px 16px', color: 'var(--danger)' } }, e.message),
            h('div', { style: { padding: '0 16px 12px' } },
              button(`Sign in to ${P.label}`, () => P.signIn({ returnTo: location.hash || '#/settings/folders', then: `choose:${P.key}` }), 'primary wide')),
          );
        } else {
          listEl.replaceChildren(h('p', { class: 'note', style: { padding: '12px 16px', color: 'var(--danger)' } }, e.message));
        }
      }
    }
    const pickerNote = P.key === 'drive'
      ? 'For your privacy, Kalamo only sees folders it creates in Google Drive. Pick a Kalamo folder synced from your desktop, or create a new one.'
      : `Pick the folder that holds your project folders (the desktop's library folder inside ${P.label}), or make a new one.`;
    const s = sheet({
      title: 'Choose the library folder', tall: true,
      body: h('div', {}, h('p', { class: 'note' }, pickerNote), crumbs, listEl),
      onClose: () => { if (!done) { done = true; resolve(null); } },
      actions: [
        button('New folder', async () => {
          const n = await ask('New folder', { label: 'Name (ends with _CloudSync)', value: 'Kalamo Library_CloudSync', ok: 'Create' });
          if (!n) return;
          await makeFolder(n.trim());
        }, 'ghost'),
        button('Use this folder', () => {
          if (trail.length === 1) { toast(`Please choose or make a folder inside ${P.rootName}.`, 'error'); return; }
          finish({ id: here().id, name: here().name, path: trail.map((t) => t.name).join(' › ') });
        }, 'primary'),
      ],
    });
    load();
  });
}
