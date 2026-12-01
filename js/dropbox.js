// Dropbox, a storage provider (the interface is described in storage.js): sign-in with Dropbox OAuth 2 and the few
// Dropbox API v2 calls the sync needs. Set-up: docs/DROPBOX_SETUP.md. Files are plain .md files in the library folder
// that the Dropbox program also syncs on the PC.
//
// Sign-in: authorization code with PKCE (no app secret, plain fetch), token_access_type=offline for a refresh token.
// The phone goes to Dropbox's page and comes back to the app with a one-time code (like OneDrive), which this tab's
// secret turns into a pass (about four hours) and a refresh token. The pass is renewed by itself with the refresh
// token, which lasts until the person signs out here or removes the app in Dropbox's settings. Both stay on this
// phone only (never in the library, never in a log, never in an address: the pass always goes in a header).
//
// The app is a "Full Dropbox" app: an "App folder" app only sees Dropbox/Apps/<app>, and the desktop's library is
// made by the Dropbox program wherever the writer keeps it.
//
// Dropbox works with paths; it also gives every file and folder a stable id ("id:..."), which is what the sync keeps.
// Calls that need a place (new file, new folder, move) look up the parent folder's path from its id first.
import { CONFIG } from './config.js';
import { kvGet, kvSet } from './settings.js';
import { NeedSignIn, CloudError, decodeText } from './cloud.js';

export const key = 'dropbox';
export const label = 'Dropbox';
export const short = 'Dropbox';
export const company = 'Dropbox';
export const accountLabel = 'Dropbox account';
export const rootId = 'root';
export const rootName = 'Dropbox';
export const folderKey = 'dropbox_folder';

// The narrowest scopes for what the sync does: list and read (metadata.read, content.read), write, make folders,
// move and delete (content.write), and the account name for Settings (account_info.read).
export const SCOPE = 'account_info.read files.metadata.read files.content.read files.content.write';
const TOKEN = 'dropbox_token';             // {access_token, expires_at, refresh_token}
const SAVED = 'kalamo.dbxauth';            // sessionStorage, only while the phone is at Dropbox's sign-in page

export const appKey = () => CONFIG.DROPBOX_APP_KEY || '';
/** Dropbox is offered only once the Dropbox app is registered and its app key built in (config.js). */
export const configured = () => !!appKey();

const tok = () => kvGet(TOKEN, null);
const accessOk = (t) => !!(t && t.access_token && t.expires_at > Date.now() + 60000);
const refreshOk = (t) => !!(t && t.refresh_token);
export const signedIn = () => accessOk(tok()) || refreshOk(tok());
export const account = () => kvGet('dropbox_account', '');
/** Never on a tap: the pass renews itself with the refresh token (no window, no leaving the page). */
export const needsRenewal = () => false;
export const preload = () => {};

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/**
 * From a tap. With a refresh token that still works, renews quietly and resolves. Otherwise the page goes to
 * Dropbox's sign-in and comes back to #returnTo (finishSignIn at start-up); `then` is handed to that page.
 */
export async function signIn(opts = {}) {
  if (!configured()) throw new CloudError('Dropbox is not set up yet in this version of Kalamo.');
  if (refreshOk(tok())) {
    try { await renew(); return true; } catch (e) { if (!(e instanceof NeedSignIn)) throw e; }
  }
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = 'db' + b64url(crypto.getRandomValues(new Uint8Array(18)));
  const returnTo = opts.returnTo != null ? opts.returnTo : location.hash;
  sessionStorage.setItem(SAVED, JSON.stringify({ verifier, state, returnTo, then: opts.then || '', at: Date.now() }));
  try { if (window.kalamoFlush) await window.kalamoFlush(); } catch (e) { /* the writing is saved as it is typed anyway */ }
  const q = new URLSearchParams({ client_id: appKey(), response_type: 'code', redirect_uri: CONFIG.APP_URL, state,
    code_challenge: challenge, code_challenge_method: 'S256', token_access_type: 'offline', scope: SCOPE });
  location.assign(`${CONFIG.DROPBOX_AUTH}?${q}`);
  return new Promise(() => {});   // the page leaves
}

/**
 * Called at start-up, before "Sign in with OpenRouter" looks at the address. Returns null (not a Dropbox sign-in
 * coming back), or {ok, message, returnTo, then}.
 */
export async function finishSignIn() {
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(SAVED) || 'null'); } catch (e) { saved = null; }
  if (!saved) return null;
  const u = new URL(location.href);
  if (!u.searchParams.has('code') && !u.searchParams.has('error')) return null;
  if (u.searchParams.get('state') !== saved.state) return null;   // not ours (OpenRouter's or Microsoft's sign-in)
  sessionStorage.removeItem(SAVED);
  const out = { returnTo: saved.returnTo || '', then: saved.then || '' };
  history.replaceState(null, '', CONFIG.APP_URL + out.returnTo);
  if (Date.now() - saved.at > 15 * 60000) return { ...out, ok: false, message: 'This Dropbox sign-in is old. Please start it again.' };
  const code = u.searchParams.get('code');
  if (!code) {
    const err = u.searchParams.get('error') || '';
    return { ...out, ok: false, message: err === 'access_denied' ? 'Dropbox sign-in was cancelled or not allowed. You can try again.'
      : `Dropbox did not sign you in (${err || 'no code'}). You can try again.` };
  }
  try {
    await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: CONFIG.APP_URL, code_verifier: saved.verifier }, true);
  } catch (e) {
    return { ...out, ok: false, message: `Could not finish the Dropbox sign-in (${e.message}). Please try again.` };
  }
  try {
    const a = await call('rpc', 'users/get_current_account', null);
    const name = a?.email || a?.name?.display_name || '';
    if (name) await kvSet('dropbox_account', name);
  } catch (e) { /* only the name shown in Settings */ }
  return { ...out, ok: true };
}

/** Signs out on this phone and withdraws the refresh token at Dropbox (it would otherwise last until removed). */
export async function signOut() {
  const t = tok();
  if (accessOk(t)) {
    try {
      await fetch(`${CONFIG.DROPBOX_API}/2/auth/token/revoke`, { method: 'POST', headers: { Authorization: `Bearer ${t.access_token}` } });
    } catch (e) { /* offline: the token is forgotten here anyway */ }
  }
  await kvSet(TOKEN, null);
  await kvSet('dropbox_account', '');
}

async function tokenRequest(params, fresh) {
  let r;
  try {
    r = await fetch(`${CONFIG.DROPBOX_API}/oauth2/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: appKey(), ...params }) });
  } catch (e) {
    throw new CloudError(`Could not reach Dropbox (${e.message}).`, 0);
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) {
    if (r.status === 400 || r.status === 401) {   // invalid_grant: the refresh token was withdrawn
      if (!fresh) await kvSet(TOKEN, null);
      throw new NeedSignIn('The Dropbox sign-in ran out. Tap to sign in to Dropbox again.');
    }
    throw new CloudError(`Dropbox answered HTTP ${r.status}.`, r.status);
  }
  const old = fresh ? {} : (tok() || {});
  const t = { access_token: j.access_token, expires_at: Date.now() + (Number(j.expires_in) || 14400) * 1000,
    refresh_token: j.refresh_token || old.refresh_token || '' };   // a refresh gives no new refresh token
  await kvSet(TOKEN, t);
  return t;
}

let renewing = null;
function renew() {
  const t = tok();
  if (!refreshOk(t)) return Promise.reject(new NeedSignIn('Tap to sign in to Dropbox again.'));
  if (!renewing) renewing = tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh_token }).finally(() => { renewing = null; });
  return renewing;
}
async function accessToken() {
  const t = tok();
  if (accessOk(t)) return t.access_token;
  return (await renew()).access_token;
}

// ---------- Dropbox API v2 ----------
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** The Dropbox-API-Arg header must be plain ASCII: other characters are written as \uXXXX (as Dropbox's own SDK). */
export const headerJson = (v) => JSON.stringify(v).replace(/[\u007f-￿]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

/**
 * kind 'rpc': JSON in, JSON out (api host). 'download': the argument in the Dropbox-API-Arg header, the file comes
 * back (content host). 'upload': the argument in the header, the file as the body. The pass is always a header (a
 * CORS preflight, as Dropbox's own JavaScript SDK does), never in the address.
 */
async function call(kind, route, arg, body, tries = 0) {
  const at = await accessToken();
  const headers = { Authorization: `Bearer ${at}` };
  let url, payload;
  if (kind === 'rpc') {
    url = `${CONFIG.DROPBOX_API}/2/${route}`;
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(arg);
  } else {
    url = `${CONFIG.DROPBOX_CONTENT}/2/${route}`;
    headers['Dropbox-API-Arg'] = headerJson(arg);
    if (kind === 'upload') { headers['Content-Type'] = 'application/octet-stream'; payload = body; }
  }
  let r;
  try {
    r = await fetch(url, { method: 'POST', headers, body: payload });
  } catch (e) {
    throw new CloudError(`Could not reach Dropbox (${e.message}).`, 0);
  }
  if (r.status === 401 && tries === 0) {          // the pass was refused early: renew it once and try again
    const t = tok();
    if (t) await kvSet(TOKEN, { ...t, expires_at: 0 });
    return call(kind, route, arg, body, 1);
  }
  if (r.status === 401) throw new NeedSignIn('Dropbox sign-in expired. Tap to sign in again.');
  if ((r.status === 429 || r.status === 503) && tries < 2) {   // Dropbox asks to slow down
    await wait(Math.min(10, Number(r.headers.get('Retry-After')) || 2) * 1000);
    return call(kind, route, arg, body, tries + 1);
  }
  if (!r.ok) {
    let summary = '';
    try { summary = (await r.json())?.error_summary || ''; } catch (e) { /* not JSON */ }
    // Dropbox answers 409 for every "this call cannot be done": a name that is taken is a 409 here too, something
    // that is not there anymore is a 404 (as Google Drive and OneDrive say it).
    let status = r.status;
    if (status === 409) status = /not_found/.test(summary) ? 404 : /conflict/.test(summary) ? 409 : 400;
    throw new CloudError(`Dropbox answered HTTP ${r.status}${summary ? ` (${summary.replace(/\/+\.*$/, '')})` : ''}.`, status);
  }
  if (kind === 'download') return r;
  return r.json();
}

const MIME = { md: 'text/markdown', txt: 'text/plain', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', pdf: 'application/pdf' };
const mimeFor = (name) => MIME[(name.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';
/** A Dropbox entry as the sync sees it (storage.js). content_hash changes with the content only (not with a rename). */
function item(d, folder) {
  if (!d) return null;
  const isFolder = folder != null ? folder : d['.tag'] === 'folder';
  return { id: d.id, name: d.name, folder: isFolder,
    skip: !isFolder && (d.is_downloadable === false || !!d.export_info),   // Dropbox Paper documents and the like
    hash: isFolder ? '' : (d.content_hash || d.rev || ''), size: d.size || 0, mime: isFolder ? '' : mimeFor(d.name) };
}
const ref = (id) => (id === rootId ? '' : id);

/** The path of a folder now (it may have been renamed or moved on the PC since it was listed). */
async function pathOf(id) {
  if (id === rootId) return '';
  const d = await call('rpc', 'files/get_metadata', { path: id });
  return d.path_lower || d.path_display || '';
}

/** Children of a folder (not deleted ones). */
export async function children(folderId, onlyFolders = false) {
  const out = [];
  let r = await call('rpc', 'files/list_folder', { path: ref(folderId), recursive: false, include_deleted: false, include_non_downloadable_files: true, limit: 2000 });
  for (;;) {
    for (const e of r.entries || []) if (e['.tag'] === 'file' || e['.tag'] === 'folder') out.push(item(e));
    if (!r.has_more) break;
    r = await call('rpc', 'files/list_folder/continue', { cursor: r.cursor });
  }
  return onlyFolders ? out.filter((f) => f.folder) : out;
}

async function content(id) { return call('download', 'files/download', { path: id }); }
export async function downloadText(id) {
  return decodeText(new Uint8Array(await (await content(id)).arrayBuffer()));
}
export async function downloadBlob(id, mime) {
  const b = await (await content(id)).blob();
  return mime && b.type !== mime ? new Blob([b], { type: mime }) : b;
}

/** A new folder; a folder of that name that is already there is used instead (Dropbox names are unique). */
export async function createFolder(name, parentId) {
  try {
    const r = await call('rpc', 'files/create_folder_v2', { path: `${await pathOf(parentId)}/${name}`, autorename: false });
    return item(r.metadata, true);
  } catch (e) {
    if (!(e instanceof CloudError && e.status === 409)) throw e;
    const f = (await children(parentId)).find((k) => k.name.toLowerCase() === name.toLowerCase());
    if (f && f.folder) return f;
    throw e;
  }
}

/** A new file. A name that is taken answers 409 and nothing is overwritten (sync.js then compares the two). Dropbox
 * treats the same name with exactly the same content as no conflict and answers with the file that is there. */
export async function upload(name, parentId, data) {
  return item(await call('upload', 'files/upload', { path: `${await pathOf(parentId)}/${name}`, mode: 'add', autorename: false, mute: true }, data), false);
}
/** New content for an existing file (keeps its id, name and place). */
export async function update(id, name, data) {
  return item(await call('upload', 'files/upload', { path: id, mode: 'overwrite', autorename: false, mute: true }, data), false);
}
/** Rename and/or move into parentId (the same item). A name taken there: Dropbox adds a number, nothing is replaced. */
export async function move(id, name, parentId) {
  const r = await call('rpc', 'files/move_v2', { from_path: id, to_path: `${await pathOf(parentId)}/${name}`, autorename: true, allow_ownership_transfer: false });
  return item(r.metadata);
}
/** To Dropbox's deleted files (the writer can still restore them there). */
export async function trash(id) {
  await call('rpc', 'files/delete_v2', { path: id });
}
