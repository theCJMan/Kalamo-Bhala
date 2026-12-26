// Screen 0 — OAuth Login Gate (Google + Microsoft) & 256-bit (SHA-256) Email Allowlist.
// - Shown before initial setup (#/setup) on both Live and Test builds.
// - Live: sign in once, cached locally in IndexedDB (allowlist.txt holds SHA-256("allow_all")).
//   Later commercial checks (B4.1/B4.2) will periodically verify status & fall back to Com 0 if expired.
// - Test (dev7.kalamobhala.com / test channel): sign in every session (sessionStorage only),
//   verified against one-way SHA-256 email checksums in allowlist.txt (one checksum per line).
import { h, icon, toast, navigate } from './util.js';
import { CONFIG } from './config.js';
import { kvGet, kvSet } from './settings.js';
import * as drive from './drive.js';
import * as onedrive from './onedrive.js';

const TEST_SESSION_KEY = 'kalamo.test_auth_v1';
const TEST_REDIRECT_KEY = 'kalamo.test_auth_redirect_v1';
const LIVE_SESSION_KEY = 'auth_session';

/** Compute 64-character lowercase SHA-256 hex digest (256-bit one-way checksum). */
export async function sha256Hex(text) {
  const data = new TextEncoder().encode(String(text || '').trim().toLowerCase());
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

let allowAllHashCache = null;
async function getAllowAllHash() {
  if (!allowAllHashCache) allowAllHashCache = await sha256Hex('allow_all');
  return allowAllHashCache;
}

/** True when running on the Test channel (dev7.kalamobhala.com or test build). */
export function isTestChannel() {
  return CONFIG.CHANNEL === 'test' || location.hostname === 'dev7.kalamobhala.com';
}

/** Return the active auth session object or null. */
export function getAuthSession() {
  if (isTestChannel()) {
    try {
      const raw = sessionStorage.getItem(TEST_SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  return kvGet(LIVE_SESSION_KEY, null);
}

/** True when the user has passed Screen 0 login for this build. */
export function isAuthed() {
  const s = getAuthSession();
  return !!(s && s.emailHash && s.provider);
}

/** Save an approved auth session (session-only on Test, persistent on Live). */
export async function saveAuthSession({ provider, emailHash, account }) {
  const now = Date.now();
  const rec = {
    provider,
    emailHash,
    account: account || '',
    signedInAt: now,
    lastCheckedAt: now,
    tier: 'com0', // ready for B4.1/B4.2 commercial entitlement checks
  };
  if (isTestChannel()) {
    try { sessionStorage.setItem(TEST_SESSION_KEY, JSON.stringify(rec)); } catch (e) { /* ignore */ }
  } else {
    await kvSet(LIVE_SESSION_KEY, rec);
  }
  return rec;
}

/** Clear the Screen 0 auth session (used when an unapproved account tries Test or on sign-out). */
export async function clearAuthSession() {
  try { sessionStorage.removeItem(TEST_SESSION_KEY); } catch (e) { /* ignore */ }
  try { localStorage.removeItem(TEST_REDIRECT_KEY); } catch (e) { /* ignore */ }
  if (!isTestChannel()) await kvSet(LIVE_SESSION_KEY, null);
}

/**
 * Preserve the Test auth session across a single outbound OAuth redirect (e.g. OpenRouter PKCE),
 * because Android PWA ↔ Custom Tab returns in a fresh browsing context with empty sessionStorage.
 * Expires in 10 minutes and is consumed once on return.
 */
export function preserveTestAuthForRedirect() {
  if (!isTestChannel()) return;
  const s = getAuthSession();
  if (!s) return;
  try {
    localStorage.setItem(TEST_REDIRECT_KEY, JSON.stringify({ session: s, expiresAt: Date.now() + 10 * 60000 }));
  } catch (e) { /* ignore */ }
}

/** Restore a one-time Test auth session right after returning from an outbound OAuth redirect. */
export function restoreTestAuthAfterRedirect() {
  if (!isTestChannel()) return false;
  try {
    const raw = localStorage.getItem(TEST_REDIRECT_KEY);
    if (!raw) return false;
    localStorage.removeItem(TEST_REDIRECT_KEY);
    const parsed = JSON.parse(raw);
    if (parsed && parsed.session && parsed.expiresAt > Date.now()) {
      sessionStorage.setItem(TEST_SESSION_KEY, JSON.stringify(parsed.session));
      return true;
    }
  } catch (e) { /* ignore */ }
  return false;
}

/**
 * Fetch allowlist.txt (one 256-bit SHA-256 hex checksum per line) and check whether `email` is permitted.
 * - Live: ALLOW_ALL checksum (or empty/offline allowlist) permits everyone.
 * - Test: fail-closed — email's SHA-256 checksum MUST match a line in allowlist.txt (or ALLOW_ALL).
 */
export async function verifyEmailAllowed(email) {
  const norm = String(email || '').trim().toLowerCase();
  if (!norm) return { allowed: false, hash: '', reason: 'Could not read your email address from the sign-in provider.' };
  const hash = await sha256Hex(norm);
  const allowAll = await getAllowAllHash();
  let lines = [];
  let fetched = false;
  try {
    const r = await fetch('./allowlist.txt', { cache: 'no-store' });
    if (r.ok) {
      fetched = true;
      lines = (await r.text())
        .split(/\r?\n/)
        .map((l) => l.trim().toLowerCase())
        .filter((l) => l && !l.startsWith('#'));
    }
  } catch (e) { /* offline or missing */ }

  if (!fetched) {
    if (!isTestChannel()) return { allowed: true, hash };
    return { allowed: false, hash, reason: 'Could not load the tester allowlist (offline?).' };
  }
  if (lines.includes(allowAll)) return { allowed: true, hash };
  if (!isTestChannel() && lines.length === 0) return { allowed: true, hash };
  if (lines.includes(hash)) return { allowed: true, hash };
  return {
    allowed: false,
    hash,
    reason: 'This account is not on the approved tester list for this test site. Please use the live app at app.kalamobhala.com.',
  };
}

/**
 * Complete Screen 0 login after a Microsoft OneDrive OAuth redirect returns to the app.
 * Returns { handled: true, ok: boolean, message?: string } or { handled: false }.
 */
export async function finishAuthGateRedirect(thenTag) {
  if (thenTag !== 'auth_gate:onedrive') return { handled: false };
  const email = onedrive.account();
  const check = await verifyEmailAllowed(email);
  if (!check.allowed) {
    await onedrive.signOut();
    await clearAuthSession();
    return { handled: true, ok: false, message: check.reason };
  }
  await saveAuthSession({ provider: 'onedrive', emailHash: check.hash, account: email });
  return { handled: true, ok: true };
}

/** Mount Screen 0 (OAuth Login Gate) before Setup Step 1. */
export function mountAuthGate(root, { onUnlocked, initialError = '' } = {}) {
  const isTest = isTestChannel();
  const statusEl = h('p', { class: 'note auth-gate-status hidden', role: 'status', 'aria-live': 'polite' });
  const errEl = h('p', { class: `note auth-gate-error${initialError ? '' : ' hidden'}`, role: 'alert' }, initialError || '');

  let busy = false;
  const setBusy = (on, msg = '') => {
    busy = on;
    window.__kalamoAuthBusy = on;
    googleBtn.disabled = on;
    msBtn.disabled = on;
    statusEl.classList.toggle('hidden', !on);
    if (on) {
      statusEl.replaceChildren(h('span', { class: 'ra-spin', 'aria-hidden': 'true' }), h('span', {}, msg || 'Signing in…'));
    }
  };
  const showError = (msg) => {
    errEl.textContent = msg;
    errEl.classList.toggle('hidden', !msg);
  };

  async function signInGoogle() {
    if (busy) return;
    showError('');
    setBusy(true, 'Signing in with Google…');
    try {
      await drive.signIn();
      setBusy(true, 'Checking access…');
      const email = drive.account();
      const check = await verifyEmailAllowed(email);
      if (!check.allowed) {
        await drive.signOut();
        await clearAuthSession();
        setBusy(false);
        showError(check.reason);
        return;
      }
      await saveAuthSession({ provider: 'google', emailHash: check.hash, account: email });
      setBusy(false);
      toast(`Signed in as ${email}`);
      if (onUnlocked) onUnlocked();
      else navigate('#/');
    } catch (e) {
      setBusy(false);
      showError(e.message || 'Google sign-in failed.');
    }
  }

  async function signInMicrosoft() {
    if (busy) return;
    showError('');
    if (!onedrive.configured()) {
      showError('Microsoft sign-in is not configured in this build.');
      return;
    }
    setBusy(true, 'Opening Microsoft sign-in…');
    try {
      await onedrive.signIn({ returnTo: '#/auth', then: 'auth_gate:onedrive' });
    } catch (e) {
      setBusy(false);
      showError(e.message || 'Microsoft sign-in failed.');
    }
  }

  const googleBtn = h('button', { type: 'button', class: 'btn primary wide auth-gate-btn', onclick: signInGoogle },
    icon('cloud'), h('span', {}, 'Sign in with Google'));
  const msBtn = h('button', { type: 'button', class: 'btn wide auth-gate-btn', onclick: signInMicrosoft },
    icon('cloud'), h('span', {}, 'Sign in with Microsoft'));

  const liveLink = isTest
    ? h('p', { class: 'note auth-gate-live-link' },
        'Looking for the public app? ',
        h('a', { href: 'https://app.kalamobhala.com/', rel: 'noopener' }, 'Open app.kalamobhala.com'))
    : null;

  const page = h('div', { class: 'setup auth-gate' },
    h('div', { class: 'grow' },
      h('img', { src: 'icons/kalamo-256.png', alt: '', class: 'logo' }),
      isTest ? h('span', { class: 'tag auth-gate-badge' }, `TEST SITE · v${CONFIG.VERSION}`) : h('span', { class: 'tag auth-gate-badge' }, `v${CONFIG.VERSION}`),
      h('h1', {}, isTest ? 'Kalamo Test Sign-In' : 'Welcome to Kalamo Bhala'),
      h('p', { class: 'lead' }, isTest
        ? 'Sign in with an approved Google or Microsoft tester account to continue.'
        : 'Sign in once with your Google or Microsoft account to get started.'),
      h('div', { class: 'auth-gate-actions' }, googleBtn, msBtn),
      statusEl,
      errEl,
      liveLink,
    ),
  );
  root.replaceChildren(page);
}
