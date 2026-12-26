// Start-up and screens. Routes: #/ projects · #/write/<project> · #/settings[/prompts|/prompt/<id>|/collections|
// /collection/<id>] · #/setup[/<step>]
import * as fs from './vfs.js';
import { closeAllSheets, toast, debounce, setScreenBack, startHistory, navigate, runLeave, sheet, button, h, go } from './util.js';
import { applyLook, storageMode, kvGet, kvSet, startView } from './settings.js';
import { finishSignIn } from './oauth.js';
import * as sync from './sync.js';
import { isCloud, provider, setAfterSignIn, PROVIDERS } from './storage.js';
import { mountProjects } from './projects.js';
import { mountWrite, unmountWrite, flushWrite } from './write.js';
import { mountSetup, useCloudFolder } from './setup.js';
import { isAuthed, mountAuthGate, finishAuthGateRedirect, restoreTestAuthAfterRedirect } from './auth_gate.js';
import { mountSettings, mountPrompts, mountPrompt, mountCollections, mountCollection } from './settingsui.js';
import { startUpdates } from './update.js';
import * as ai from './ai.js';
import { startStats } from './stats.js';

const app = document.getElementById('app');

/** Sync soon after a change (a burst of typing is one sync). */
const syncSoon = debounce(() => runSync(), 15000);
export function requestSync() { if (isCloud()) syncSoon(); }
function runSync() { return sync.syncNow({ beforeSync: flushWrite }); }
window.kalamoFlush = flushWrite;

let authGateError = '';

function route(hash) {
  const parts = hash.slice(2).split('/').map(decodeURIComponent);
  const setupDone = kvGet('setup_step') === 'done' && storageMode();
  runLeave();
  unmountWrite();
  setScreenBack(null);
  closeAllSheets();
  window.scrollTo(0, 0);
  // Screen 0: OAuth login gate (before Setup Step 1) on both Live (once) and Test (every session)
  if (!isAuthed() && parts[0] !== 'auth') { navigate('#/auth'); return; }
  if (parts[0] === 'auth') {
    const err = authGateError;
    authGateError = '';
    return mountAuthGate(app, {
      initialError: err,
      onUnlocked: () => navigate(setupDone ? '#/' : '#/setup'),
    });
  }
  if (!setupDone && parts[0] !== 'setup') { navigate('#/setup'); return; }
  switch (parts[0]) {
    case 'setup': return mountSetup(app, parts[1]);
    case 'write': return mountWrite(app, parts[1]);
    case 'settings':
      if (parts[1] === 'prompts') return mountPrompts(app);
      if (parts[1] === 'prompt') return mountPrompt(app, parts[2]);
      if (parts[1] === 'collections') return mountCollections(app);
      if (parts[1] === 'collection') return mountCollection(app, parts[2]);
      return mountSettings(app, parts[1]);
    default: return mountProjects(app);
  }
}

// Chrome's offer to add Kalamo to the home screen: kept for Settings → About & help → Add to the home screen
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__kalamoInstall = e; });

async function boot() {
  restoreTestAuthAfterRedirect();
  try { await fs.open(); } catch (e) {
    app.textContent = `This browser does not let Kalamo keep files on the phone (${e.message}). A private window cannot be used.`;
    return;
  }
  applyLook();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyLook);
  ai.loadData().catch(() => {});
  // coming back from a storage sign-in that left the page (Microsoft for OneDrive, Dropbox) or OpenRouter's: the
  // storage ones are looked at first (each knows its own state), OpenRouter's last
  let back = null;
  let authFail = null;
  for (const P of Object.values(PROVIDERS)) {
    if (!P.finishSignIn) continue;
    back = await P.finishSignIn();
    if (!back) continue;
    if (back.ok) {
      await kvSet('last_cloud_error', null);
      const gate = await finishAuthGateRedirect(back.then);
      if (gate.handled) {
        if (gate.ok) {
          const setupDoneNow = kvGet('setup_step') === 'done' && storageMode();
          history.replaceState(null, '', setupDoneNow ? '#/' : '#/setup');
          toast('Signed in with Microsoft.');
        } else {
          authGateError = gate.message || 'Access denied.';
          history.replaceState(null, '', '#/auth');
        }
      } else {
        setAfterSignIn(back.then);
        if (!back.then) toast(`Signed in to ${P.label}.`);
      }
    } else {
      await kvSet('last_cloud_error', { provider: P.key, label: P.label, message: back.message, at: Date.now() });
      toast(back.message, 'error');
      if (!/cancelled/i.test(back.message || '')) authFail = { P, message: back.message, returnTo: back.returnTo, then: back.then };
    }
    break;
  }
  const signin = back ? null : await finishSignIn();
  if (signin) {
    toast(signin.ok ? 'Signed in to OpenRouter. The key is saved on this phone.' : signin.message, signin.ok ? '' : 'error');
    // When OpenRouter sign-in succeeds from Step 3 (#/setup/ai):
    // - If an existing cloud library was synced, finish setup straight into Projects (#/)
    // - Otherwise advance to Step 4 (#/setup/purpose)
    if (signin.ok && signin.returnTo === '#/setup/ai') {
      if (kvGet('setup_rw_imported') || kvGet('setup_has_existing')) {
        await kvSet('setup_step', 'done');
        ai.ensureStandardCollections().catch(() => {});
        history.replaceState(null, '', '#/');
      } else {
        history.replaceState(null, '', '#/setup/purpose');
      }
    }
  }
  // Settings → Start with: the project that was open last time (when the app opens on the Projects page)
  if (startView() === 'last' && kvGet('setup_step') === 'done' && storageMode() && (!location.hash || location.hash === '#/' || location.hash === '#')) {
    const last = kvGet('last_project', '');
    if (last && fs.exists(last)) history.replaceState(null, '', '#/write/' + encodeURIComponent(last));
  }
  startHistory(route);
  if (authFail) {
    const { P, message, returnTo, then } = authFail;
    const s = sheet({
      title: `${P.label} sign-in error`,
      body: h('p', { class: 'note', style: { color: 'var(--danger)', whiteSpace: 'pre-wrap' } }, message),
      actions: [
        button('Try again', () => { s.close('done'); P.signIn({ returnTo: returnTo || '#/settings/folders', then: then || `choose:${P.key}` }); }, 'primary'),
        button('Close', () => s.close('done'), 'ghost'),
      ],
    });
  }
  startUpdates();
  startStats();
  // Pre-sync mismatch prompt: shown whenever syncOnce pauses for a cloud handoff or newer other cloud
  let mismatchOpen = false;
  window.addEventListener('kalamo:cloud-mismatch', (ev) => {
    const m = ev.detail;
    if (!m || mismatchOpen) return;
    mismatchOpen = true;
    const X = m.latest.provider.label, Y = m.current.label;
    const folderHint = m.latest.folderName ? ` (${m.latest.folderName})` : '';
    const msg = m.reason === 'moved'
      ? `Another device moved this library to ${X}${folderHint}. Syncing on ${Y} is paused to prevent duplicate/conflict files.`
      : `Latest sync was on ${X}, while this phone is set to ${Y}. Syncing on ${Y} is paused to prevent duplicate/conflict files.`;
    const primaryAction = m.latest.configured && m.latest.folder
      ? button(`Yes — switch to ${X}`, async () => { mismatchOpen = false; s.close('done'); await useCloudFolder(m.latest.provider, m.latest.folder); }, 'primary')
      : button(`Set up ${X} in Settings`, () => { mismatchOpen = false; s.close('done'); go('#/settings/folders'); }, 'primary');
    const s = sheet({
      title: 'Cloud Sync Provider Changed',
      body: h('p', { class: 'note' }, msg),
      actions: [
        primaryAction,
        button(`No — keep ${Y} anyway`, () => { mismatchOpen = false; s.close('done'); sync.dismissMismatch(); runSync(); }, 'ghost'),
        button('Open Settings', () => { mismatchOpen = false; s.close('done'); go('#/settings/folders'); }, 'ghost'),
      ],
    });
  });

  // sync: at start, when back online, when the app comes back to the front, every few minutes, and before it hides
  if (isCloud()) runSync();
  addEventListener('online', () => runSync());
  document.addEventListener('visibilitychange', () => {
    if (!isCloud()) return;
    if (document.visibilityState === 'visible') runSync();
    else flushWrite().then(() => runSync());
  });
  setInterval(() => { if (isCloud() && document.visibilityState === 'visible') runSync(); }, 3 * 60000);
  // Google's pass lasts about an hour and a web app cannot renew it without the person (that needs a server). So it is
  // renewed on the next tap once it has run out or has less than 10 minutes left: Google's window flashes up and
  // closes by itself, then the sync goes on, without "Sign in again". (OneDrive and Dropbox renew their pass by themselves.)
  provider()?.preload();
  let renewing = false, failedAt = 0;   // after a failed renewal (cancelled, offline) wait a minute before trying again
  addEventListener('pointerup', () => {
    const P = provider();
    if (!P || renewing || !navigator.onLine || !P.needsRenewal() || Date.now() - failedAt < 60000) return;
    renewing = true;
    P.signIn().then(() => { runSync(); }).catch(() => { failedAt = Date.now(); }).finally(() => { renewing = false; });
  }, true);
}

boot();
