// Microsoft OneDrive, a storage provider (the interface is described in storage.js): sign-in with the Microsoft
// identity platform and the few Microsoft Graph calls the sync needs. Set-up: docs/ONEDRIVE_SETUP.md.
// Files are plain .md files in the library folder that the OneDrive program also syncs on the PC.
//
// Sign-in: authorization code with PKCE for a "single-page application" (no client secret, no MSAL, plain fetch),
// "common" authority (personal and work or school accounts). The phone goes to Microsoft's page and comes back to
// the app with a one-time code (like "Sign in with OpenRouter"), which this tab's secret turns into a pass (about an
// hour) and a refresh token. The pass is renewed by itself with the refresh token; Microsoft lets a single-page app's
// refresh token live 24 hours, after which one tap signs in again (Microsoft usually remembers the account). Both
// stay on this phone only (never in the library, never in a log).
import { CONFIG } from './config.js';
import { kvGet, kvSet } from './settings.js';
import { NeedSignIn, CloudError, decodeText, mimeOf } from './cloud.js';

export const key = 'onedrive';
export const label = 'OneDrive';
export const short = 'OneDrive';
export const company = 'Microsoft';
export const accountLabel = 'Microsoft account';
export const rootId = 'root';
export const rootName = 'OneDrive';
export const folderKey = 'onedrive_folder';

// Files.ReadWrite: the person's own OneDrive (the desktop's library is made by the OneDrive program, not by this app,
// so the app-folder-only permission would not see it). offline_access: the refresh token. openid + profile: the
// account name to show and to hint at the next sign-in (no Graph data).
const SCOPE = 'Files.ReadWrite offline_access openid profile';
const TOKEN = 'onedrive_token';            // {access_token, expires_at, refresh_token, refresh_expires_at}
const SAVED = 'kalamo.msauth';             // sessionStorage, only while the phone is at Microsoft's sign-in page
const SPA_REFRESH_LIFE = 24 * 3600 * 1000;

export const clientId = () => CONFIG.ONEDRIVE_CLIENT_ID || '';
/** OneDrive is offered only once the Microsoft app is registered and its client ID built in (config.js). */
export const configured = () => !!clientId();

const tok = () => kvGet(TOKEN, null);
const accessOk = (t) => !!(t && t.access_token && t.expires_at > Date.now() + 60000);
const refreshOk = (t) => !!(t && t.refresh_token && t.refresh_expires_at > Date.now() + 60000);
export const signedIn = () => accessOk(tok()) || refreshOk(tok());
export const account = () => kvGet('onedrive_account', '');
/** Never on a tap: the pass renews itself with the refresh token (no window, no leaving the page). */
export const needsRenewal = () => false;
export const preload = () => {};

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function claims(jwt) {
  try {
    const p = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(p), (c) => c.charCodeAt(0))));
  } catch (e) { return {}; }
}

/**
 * From a tap. With a refresh token that still works, renews quietly and resolves. Otherwise the page goes to
 * Microsoft's sign-in and comes back to #returnTo (finishSignIn at start-up); `then` is handed to that page.
 */
export async function signIn(opts = {}) {
  if (!configured()) throw new CloudError('OneDrive is not set up yet in this version of Kalamo.');
  if (refreshOk(tok())) {
    try { await renew(); return true; } catch (e) { if (!(e instanceof NeedSignIn)) throw e; }
  }
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = 'ms' + b64url(crypto.getRandomValues(new Uint8Array(18)));
  const returnTo = opts.returnTo != null ? opts.returnTo : location.hash;
  sessionStorage.setItem(SAVED, JSON.stringify({ verifier, state, returnTo, then: opts.then || '', at: Date.now() }));
  try { if (window.kalamoFlush) await window.kalamoFlush(); } catch (e) { /* the writing is saved as it is typed anyway */ }
  const hint = kvGet('onedrive_hint', '');
  const q = new URLSearchParams({ client_id: clientId(), response_type: 'code', redirect_uri: CONFIG.APP_URL, response_mode: 'query',
    scope: SCOPE, state, code_challenge: challenge, code_challenge_method: 'S256', ...(hint ? { login_hint: hint } : { prompt: 'select_account' }) });
  location.assign(`${CONFIG.MS_LOGIN}/authorize?${q}`);
  return new Promise(() => {});   // the page leaves
}

/**
 * Called at start-up, before "Sign in with OpenRouter" looks at the address. Returns null (not a Microsoft sign-in
 * coming back), or {ok, message, returnTo, then}.
 */
export async function finishSignIn() {
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(SAVED) || 'null'); } catch (e) { saved = null; }
  if (!saved) return null;
  const u = new URL(location.href);
  if (!u.searchParams.has('code') && !u.searchParams.has('error')) return null;
  if (u.searchParams.get('state') !== saved.state) return null;   // not ours (OpenRouter's sign-in, say)
  sessionStorage.removeItem(SAVED);
  const out = { returnTo: saved.returnTo || '', then: saved.then || '' };
  history.replaceState(null, '', CONFIG.APP_URL + out.returnTo);
  if (Date.now() - saved.at > 15 * 60000) return { ...out, ok: false, message: 'This Microsoft sign-in is old. Please start it again.' };
  const code = u.searchParams.get('code');
  if (!code) {
    const err = u.searchParams.get('error') || '';
    return { ...out, ok: false, message: err === 'access_denied' ? 'Microsoft sign-in was cancelled or not allowed. You can try again.'
      : `Microsoft did not sign you in (${err || 'no code'}). You can try again.` };
  }
  try {
    await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: CONFIG.APP_URL, code_verifier: saved.verifier }, true);
    return { ...out, ok: true };
  } catch (e) {
    return { ...out, ok: false, message: `Could not finish the Microsoft sign-in (${e.message}). Please try again.` };
  }
}

export async function signOut() {
  await kvSet(TOKEN, null);
  await kvSet('onedrive_account', '');
}

async function tokenRequest(params, fresh) {
  let r;
  try {
    r = await fetch(`${CONFIG.MS_LOGIN}/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId(), scope: SCOPE, ...params }) });
  } catch (e) {
    throw new CloudError(`Could not reach Microsoft (${e.message}).`, 0);
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) {
    if (r.status === 400 || r.status === 401) {   // invalid_grant: the refresh token ran out or was withdrawn
      if (!fresh) await kvSet(TOKEN, null);
      throw new NeedSignIn('The Microsoft sign-in ran out. Tap to sign in to OneDrive again.');
    }
    throw new CloudError(`Microsoft answered HTTP ${r.status}.`, r.status);
  }
  const old = fresh ? {} : (tok() || {});
  const life = Number(j.refresh_token_expires_in) * 1000;
  const t = { access_token: j.access_token, expires_at: Date.now() + (Number(j.expires_in) || 3600) * 1000,
    refresh_token: j.refresh_token || old.refresh_token || '',
    // a refresh token got from a refresh token keeps the first one's end (24 hours after signing in)
    refresh_expires_at: life ? Date.now() + life : (old.refresh_expires_at || Date.now() + SPA_REFRESH_LIFE) };
  await kvSet(TOKEN, t);
  if (j.id_token) {
    const c = claims(j.id_token);
    const user = c.preferred_username || c.email || '';
    if (user) await kvSet('onedrive_hint', user);
    if (user || c.name) await kvSet('onedrive_account', user || c.name);
  }
  return t;
}

let renewing = null;
function renew() {
  const t = tok();
  if (!refreshOk(t)) return Promise.reject(new NeedSignIn('Tap to sign in to OneDrive again.'));
  if (!renewing) renewing = tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh_token }).finally(() => { renewing = null; });
  return renewing;
}
async function accessToken() {
  const t = tok();
  if (accessOk(t)) return t.access_token;
  return (await renew()).access_token;
}

// ---------- Microsoft Graph ----------
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, path, { body, headers, raw } = {}, tries = 0) {
  const at = await accessToken();
  const url = path.startsWith(CONFIG.GRAPH) ? path : CONFIG.GRAPH + path;
  let r;
  try {
    r = await fetch(url, { method, headers: { Authorization: `Bearer ${at}`, ...(headers || {}) }, body });
  } catch (e) {
    throw new CloudError(`Could not reach OneDrive (${e.message}).`, 0);
  }
  if (r.status === 401 && tries === 0) {          // the pass was refused early: renew it once and try again
    const t = tok();
    if (t) await kvSet(TOKEN, { ...t, expires_at: 0 });
    return call(method, path, { body, headers, raw }, 1);
  }
  if (r.status === 401) throw new NeedSignIn('Microsoft sign-in expired. Tap to sign in again.');
  if ((r.status === 429 || r.status === 503) && tries < 2) {   // OneDrive asks to slow down
    await wait(Math.min(10, Number(r.headers.get('Retry-After')) || 2) * 1000);
    return call(method, path, { body, headers, raw }, tries + 1);
  }
  if (!r.ok) {
    let msg = '';
    try { msg = (await r.json())?.error?.message || ''; } catch (e) { /* not JSON */ }
    throw new CloudError(`OneDrive answered HTTP ${r.status}${msg ? ` (${msg})` : ''}.`, r.status);
  }
  if (raw) return r;
  return r.status === 204 ? null : r.json();
}

const SELECT = 'id,name,size,file,folder,package,cTag,eTag,parentReference';
/** A OneDrive item as the sync sees it (storage.js). cTag changes with the content only (not with a rename). */
const item = (d) => d && ({ id: d.id, name: d.name, folder: !!d.folder,
  skip: !d.folder && (!!d.package || !d.file),   // OneNote notebooks and other packages
  hash: d.cTag || d.file?.hashes?.quickXorHash || d.file?.hashes?.sha1Hash || d.eTag || '', size: d.size, mime: d.file?.mimeType || '' });
const ipath = (id) => (id === 'root' ? '/me/drive/root' : `/me/drive/items/${encodeURIComponent(id)}`);
const JSON_TYPE = { 'Content-Type': 'application/json' };

/** Children of a folder (not in the recycle bin). */
export async function children(folderId, onlyFolders = false) {
  const out = [];
  let url = `${ipath(folderId)}/children?$select=${SELECT}&$top=999`;
  while (url) {
    const r = await call('GET', url);
    out.push(...(r.value || []).map(item));
    url = r['@odata.nextLink'] || '';
    if (url && !url.startsWith(CONFIG.GRAPH)) throw new CloudError('OneDrive sent an unexpected address.');   // the pass goes nowhere else
  }
  return onlyFolders ? out.filter((f) => f.folder) : out;
}

/** The content. Not through /content: Graph answers that with a redirect, which a browser refuses after the CORS
 * check that the pass (Authorization header) needs. Graph's short-lived download address works without the pass. */
async function content(id) {
  const d = await call('GET', `${ipath(id)}?$select=id,@microsoft.graph.downloadUrl`);
  const url = d && d['@microsoft.graph.downloadUrl'];
  if (!url) throw new CloudError('OneDrive gave no download address for a file.', 404);
  let r;
  try { r = await fetch(url); } catch (e) { throw new CloudError(`Could not reach OneDrive (${e.message}).`, 0); }
  if (!r.ok) throw new CloudError(`OneDrive answered HTTP ${r.status} to a download.`, r.status);
  return r;
}
export async function downloadText(id) {
  return decodeText(new Uint8Array(await (await content(id)).arrayBuffer()));
}
export async function downloadBlob(id, mime) {
  const b = await (await content(id)).blob();
  return mime && b.type !== mime ? new Blob([b], { type: mime }) : b;
}

/** A new folder; a folder of that name that is already there is used instead (OneDrive names are unique). */
export async function createFolder(name, parentId) {
  try {
    return item(await call('POST', `${ipath(parentId)}/children`, { headers: JSON_TYPE,
      body: JSON.stringify({ name, folder: {}, '@microsoft.graph.conflictBehavior': 'fail' }) }));
  } catch (e) {
    if (!(e instanceof CloudError && e.status === 409)) throw e;
    const f = (await children(parentId)).find((k) => k.name.toLowerCase() === name.toLowerCase());
    if (f && f.folder) return f;
    throw e;
  }
}

/** A new file. A name that is taken answers 409 and nothing is overwritten (sync.js then compares the two). */
export async function upload(name, parentId, data) {
  return item(await call('PUT', `${ipath(parentId)}:/${encodeURIComponent(name)}:/content?@microsoft.graph.conflictBehavior=fail`,
    { headers: { 'Content-Type': mimeOf(name, data) }, body: data }));
}
/** New content for an existing file (keeps its id, name and place). */
export async function update(id, name, data) {
  return item(await call('PUT', `${ipath(id)}/content`, { headers: { 'Content-Type': mimeOf(name, data) }, body: data }));
}
/** Rename and/or move into parentId (the same item). A name taken there: OneDrive adds a number, nothing is replaced. */
export async function move(id, name, parentId) {
  const body = JSON.stringify({ name, parentReference: { id: parentId } });
  try {
    return item(await call('PATCH', ipath(id), { headers: JSON_TYPE, body }));
  } catch (e) {
    if (!(e instanceof CloudError && e.status === 409)) throw e;
    return item(await call('PATCH', `${ipath(id)}?@microsoft.graph.conflictBehavior=rename`, { headers: JSON_TYPE, body }));
  }
}
/** To OneDrive's recycle bin (the writer can still restore it there). */
export async function trash(id) {
  await call('DELETE', ipath(id));
}
