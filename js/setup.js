// First start: where the library lives (this phone, or a folder in Google Drive, OneDrive or Dropbox), then the OpenRouter key.
// The cloud folder chooser is shared with Settings.
import { h, icon, toast, sheet, button, ask, go } from './util.js';
import * as sync from './sync.js';
import { provider, providerFor, cloudFolder, syncedWith, takeAfterSignIn, findCloudFolderConflict } from './storage.js';
import { NeedSignIn } from './cloud.js';
import * as L from './library.js';
import * as ai from './ai.js';
import { kvSet, kvGet, storageMode, googleClientId, getKey, setKey } from './settings.js';
import { startSignIn } from './oauth.js';
import { CONFIG } from './config.js';

const STEPS = ['welcome', 'storage', 'ai'];

export function mountSetup(root, step) {
  step = STEPS.includes(step) ? step : (kvGet('setup_step') || 'welcome');
  kvSet('setup_step', step);
  const dots = h('div', { class: 'steps', 'aria-hidden': 'true' }, STEPS.map((s, i) => h('i', { class: i <= STEPS.indexOf(step) ? 'on' : '' })));
  const body = h('div', { class: 'grow' });
  const foot = h('div', { class: 'foot' });
  root.replaceChildren(h('div', { class: 'setup' }, dots, body, foot));

  if (step === 'welcome') {
    body.append(h('img', { class: 'logo', src: 'icons/kalamo-256.png', alt: '', style: { marginTop: '28px' } }),
      h('h1', {}, 'Write anywhere.'),
      h('p', { class: 'lead' }, 'Kalamo Bhala on your phone: a quiet page, your binder one swipe away, and your prompts when you want them.'));
    foot.append(button('Get started', () => go('#/setup/storage'), 'primary wide'));
  }

  if (step === 'storage') {
    const after = takeAfterSignIn();   // back from Microsoft's or Dropbox's sign-in: carry on with the folder chooser
    let pick = after.startsWith('choose:') ? after.slice(7) : storageMode() || 'drive';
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
    phone.onclick = () => { pick = 'phone'; paint(); };
    cloud.onclick = () => { pick = 'drive'; paint(); };
    body.append(h('h1', {}, 'Where should your writing live?'), h('p', { class: 'lead' }, 'Either way, the phone keeps working without internet.'), phone, cloud, idBox, ...others);
    paint();
    const useCloud = async () => {
      const P = providerFor(pick);
      try {
        if (!P.signedIn()) await P.signIn({ returnTo: '#/setup/storage', then: `choose:${P.key}` });
        const f = await chooseCloudFolder(P);
        if (!f) return;
        await useCloudFolder(P, f);
        go('#/setup/ai');
      } catch (e) { toast(e.message, 'error'); }
    };
    foot.append(button('Continue', async () => {
      if (pick === 'phone') {
        await kvSet('storage', 'phone');
        await firstLibrary();
        go('#/setup/ai');
      } else await useCloud();
    }, 'primary wide'), button('Back', () => go('#/setup/welcome'), 'ghost wide'));
    if (after.startsWith('choose:') && providerFor(pick)?.signedIn()) useCloud();
  }

  if (step === 'ai') {
    const has = !!getKey();
    body.append(h('h1', {}, 'Your AI key'),
      h('p', { class: 'lead' }, 'Prompts run on OpenRouter with your own account. The key stays on this phone; it is never put in the library or in the cloud.'),
      has ? h('p', { class: 'choice picked' }, icon('check'), h('div', {}, h('b', {}, 'Key saved'), h('span', {}, 'You can change it in Settings.'))) : null);
    if (!has) {
      foot.append(button('Sign in with OpenRouter', () => startSignIn('#/setup/ai'), 'primary wide'),
        button('Paste a key', async () => {
          const k = await ask('OpenRouter key', { label: 'API key', placeholder: 'sk-or-…', ok: 'Save' });
          if (!k) return;
          const t = await ai.testKey(k.trim());
          if (!t.ok) { toast(t.message, 'error'); return; }
          await setKey(k.trim(), 'pasted');
          toast('Key saved.');
          mountSetup(root, 'ai');
        }, 'wide'),
        button('Skip for now', () => finish(), 'ghost wide'));
    } else foot.append(button('Start writing', () => finish(), 'primary wide'));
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
export async function useCloudFolder(P, f) {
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
