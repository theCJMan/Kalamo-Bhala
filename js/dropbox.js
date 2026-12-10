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
import { createPkceClient } from './pkce_oauth.js';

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

export const appKey = () => CONFIG.DROPBOX_APP_KEY || '';
/** Dropbox is offered only once the Dropbox app is registered and its app key built in (config.js). */
export const configured = () => !!appKey();

const auth = createPkceClient({
  providerName: 'Dropbox',
  serviceLabel: 'Dropbox',
  tokenKey: 'dropbox_token',
  savedKey: 'kalamo.dbxauth',
  statePrefix: 'db',
  clientId: appKey,
  configured,
  authUrl: () => CONFIG.DROPBOX_AUTH,
  tokenUrl: () => `${CONFIG.DROPBOX_API}/oauth2/token`,
  authParams: ({ challenge, state, clientId, redirectUri }) => ({
    client_id: clientId, response_type: 'code', redirect_uri: redirectUri, state,
    code_challenge: challenge, code_challenge_method: 'S256', token_access_type: 'offline', scope: SCOPE,
  }),
  tokenParams: (params) => ({ client_id: appKey(), ...params }),
  defaultExpiresIn: 14400,
  afterSignIn: async () => {
    try {
      const a = await call('rpc', 'users/get_current_account', null);
      const name = a?.email || a?.name?.display_name || '';
      if (name) await kvSet('dropbox_account', name);
    } catch (e) { /* only the name shown in Settings */ }
  },
});

export const signedIn = () => auth.signedIn();
export const account = () => kvGet('dropbox_account', '');
/** Never on a tap: the pass renews itself with the refresh token (no window, no leaving the page). */
export const needsRenewal = () => false;
export const preload = () => {};
export const signIn = (opts = {}) => auth.signIn(opts);
export const finishSignIn = () => auth.finishSignIn();

/** Signs out on this phone and withdraws the refresh token at Dropbox (it would otherwise last until removed). */
export async function signOut() {
  const t = auth.tok();
  if (auth.accessOk(t)) {
    try {
      await fetch(`${CONFIG.DROPBOX_API}/2/auth/token/revoke`, { method: 'POST', headers: { Authorization: `Bearer ${t.access_token}` } });
    } catch (e) { /* offline: the token is forgotten here anyway */ }
  }
  await auth.clearToken();
  await kvSet('dropbox_account', '');
}

const accessToken = () => auth.accessToken();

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
    await auth.invalidateAccess();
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
