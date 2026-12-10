// Shared OAuth 2.0 PKCE + token-refresh engine for Mobile PWA providers (OpenRouter, Dropbox, OneDrive).
// Keeps all tokens on this phone only (never in the library, never in logs, never in query strings).
import { CONFIG } from './config.js';
import { kvGet, kvSet } from './settings.js';
import { NeedSignIn, CloudError } from './cloud.js';

export const b64url = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

export async function makePkcePair(statePrefix = '') {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = statePrefix + b64url(crypto.getRandomValues(new Uint8Array(18)));
  return { verifier, challenge, state };
}

/**
 * Create a PKCE + token-refresh OAuth client for a cloud storage provider (Dropbox, OneDrive, etc.).
 */
export function createPkceClient({
  providerName,          // e.g. 'Dropbox' or 'Microsoft'
  serviceLabel,          // e.g. 'Dropbox' or 'OneDrive'
  tokenKey,              // kvGet/kvSet key for token object
  savedKey,              // sessionStorage key during redirect
  statePrefix,           // e.g. 'db' or 'ms'
  clientId,              // () => string
  configured,            // () => boolean
  authUrl,               // () => string (base authorize URL)
  tokenUrl,              // () => string (token endpoint URL)
  authParams,            // ({ challenge, state, clientId, redirectUri }) => Record<string,string>
  tokenParams,           // (params) => Record<string,string>
  defaultExpiresIn = 3600,
  refreshExpires = null, // optional (j, old) => number (ms epoch)
  checkRefreshExpiry = false,
  onToken = null,        // optional async (j, t) => void
  afterSignIn = null,    // optional async () => void
}) {
  const tok = () => kvGet(tokenKey, null);
  const accessOk = (t) => !!(t && t.access_token && t.expires_at > Date.now() + 60000);
  const refreshOk = (t) => !!(
    t && t.refresh_token && (!checkRefreshExpiry || t.refresh_expires_at > Date.now() + 60000)
  );
  const signedIn = () => accessOk(tok()) || refreshOk(tok());

  async function tokenRequest(params, fresh) {
    let r;
    try {
      r = await fetch(tokenUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(tokenParams(params)),
      });
    } catch (e) {
      throw new CloudError(`Could not reach ${providerName} (${e.message}).`, 0);
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) {
      if (r.status === 400 || r.status === 401) {
        if (!fresh) {
          await kvSet(tokenKey, null);
          throw new NeedSignIn(`The ${providerName} sign-in ran out. Tap to sign in to ${serviceLabel} again.`);
        }
        const detail = j.error_description || j.error || `HTTP ${r.status}`;
        throw new CloudError(`${providerName} rejected the sign-in (${String(detail).split('\n')[0].slice(0, 140)}).`, r.status);
      }
      throw new CloudError(`${providerName} answered HTTP ${r.status}.`, r.status);
    }
    const old = fresh ? {} : (tok() || {});
    const t = {
      access_token: j.access_token,
      expires_at: Date.now() + (Number(j.expires_in) || defaultExpiresIn) * 1000,
      refresh_token: j.refresh_token || old.refresh_token || '',
    };
    if (refreshExpires) t.refresh_expires_at = refreshExpires(j, old);
    await kvSet(tokenKey, t);
    if (onToken) await onToken(j, t);
    return t;
  }

  let renewing = null;
  function renew() {
    const t = tok();
    if (!refreshOk(t)) return Promise.reject(new NeedSignIn(`Tap to sign in to ${serviceLabel} again.`));
    if (!renewing) {
      renewing = tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh_token }, false)
        .finally(() => { renewing = null; });
    }
    return renewing;
  }

  async function accessToken() {
    const t = tok();
    if (accessOk(t)) return t.access_token;
    return (await renew()).access_token;
  }

  async function invalidateAccess() {
    const t = tok();
    if (t) await kvSet(tokenKey, { ...t, expires_at: 0 });
  }

  async function signIn(opts = {}) {
    if (!configured()) throw new CloudError(`${serviceLabel} is not set up yet in this version of Kalamo.`);
    if (refreshOk(tok())) {
      try { await renew(); return true; } catch (e) { if (!(e instanceof NeedSignIn)) throw e; }
    }
    const { verifier, challenge, state } = await makePkcePair(statePrefix);
    const returnTo = opts.returnTo != null ? opts.returnTo : location.hash;
    sessionStorage.setItem(savedKey, JSON.stringify({ verifier, state, returnTo, then: opts.then || '', at: Date.now() }));
    try { if (window.kalamoFlush) await window.kalamoFlush(); } catch (e) { /* writing is saved as it is typed */ }
    const q = new URLSearchParams(authParams({ challenge, state, clientId: clientId(), redirectUri: CONFIG.APP_URL }));
    location.assign(`${authUrl()}?${q}`);
    return new Promise(() => {});
  }

  async function finishSignIn() {
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(savedKey) || 'null'); } catch (e) { saved = null; }
    if (!saved) return null;
    const u = new URL(location.href);
    if (!u.searchParams.has('code') && !u.searchParams.has('error')) return null;
    if (u.searchParams.get('state') !== saved.state) return null;
    sessionStorage.removeItem(savedKey);
    const out = { returnTo: saved.returnTo || '', then: saved.then || '' };
    history.replaceState(null, '', CONFIG.APP_URL + out.returnTo);
    if (Date.now() - saved.at > 15 * 60000) {
      return { ...out, ok: false, message: `This ${providerName} sign-in is old. Please start it again.` };
    }
    const code = u.searchParams.get('code');
    if (!code) {
      const err = u.searchParams.get('error') || '';
      return {
        ...out,
        ok: false,
        message: err === 'access_denied'
          ? `${providerName} sign-in was cancelled or not allowed. You can try again.`
          : `${providerName} did not sign you in (${err || 'no code'}). You can try again.`,
      };
    }
    try {
      await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: CONFIG.APP_URL, code_verifier: saved.verifier }, true);
    } catch (e) {
      return { ...out, ok: false, message: `Could not finish the ${providerName} sign-in (${e.message}). Please try again.` };
    }
    if (afterSignIn) await afterSignIn();
    return { ...out, ok: true };
  }

  async function clearToken() {
    await kvSet(tokenKey, null);
  }

  return { tok, accessOk, refreshOk, signedIn, signIn, finishSignIn, renew, accessToken, invalidateAccess, clearToken };
}
