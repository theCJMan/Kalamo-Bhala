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
import { createPkceClient } from './pkce_oauth.js';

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
const SPA_REFRESH_LIFE = 24 * 3600 * 1000;

export const clientId = () => CONFIG.ONEDRIVE_CLIENT_ID || '';
/** OneDrive is offered only once the Microsoft app is registered and its client ID built in (config.js). */
export const configured = () => !!clientId();

function claims(jwt) {
  try {
    const p = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(p), (c) => c.charCodeAt(0))));
  } catch (e) { return {}; }
}

const auth = createPkceClient({
  providerName: 'Microsoft',
  serviceLabel: 'OneDrive',
  tokenKey: 'onedrive_token',
  savedKey: 'kalamo.msauth',
  statePrefix: 'ms',
  clientId,
  configured,
  authUrl: () => `${CONFIG.MS_LOGIN}/authorize`,
  tokenUrl: () => `${CONFIG.MS_LOGIN}/token`,
  authParams: ({ challenge, state, clientId: cid, redirectUri }) => {
    const hint = kvGet('onedrive_hint', '');
    return {
      client_id: cid, response_type: 'code', redirect_uri: redirectUri, response_mode: 'query',
      scope: SCOPE, state, code_challenge: challenge, code_challenge_method: 'S256',
      ...(hint ? { login_hint: hint } : { prompt: 'select_account' }),
    };
  },
  tokenParams: (params) => ({ client_id: clientId(), scope: SCOPE, ...params }),
  defaultExpiresIn: 3600,
  checkRefreshExpiry: true,
  refreshExpires: (j, old) => {
    const life = Number(j.refresh_token_expires_in) * 1000;
    return life ? Date.now() + life : (old.refresh_expires_at || Date.now() + SPA_REFRESH_LIFE);
  },
  onToken: async (j) => {
    if (j.id_token) {
      const c = claims(j.id_token);
      const user = c.preferred_username || c.email || '';
      if (user) await kvSet('onedrive_hint', user);
      if (user || c.name) await kvSet('onedrive_account', user || c.name);
    }
  },
});

export const signedIn = () => auth.signedIn();
export const account = () => kvGet('onedrive_account', '');
/** Never on a tap: the pass renews itself with the refresh token (no window, no leaving the page). */
export const needsRenewal = () => false;
export const preload = () => {};
export const signIn = (opts = {}) => auth.signIn(opts);
export const finishSignIn = () => auth.finishSignIn();

export async function signOut() {
  await auth.clearToken();
  await kvSet('onedrive_account', '');
}

const accessToken = () => auth.accessToken();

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
    await auth.invalidateAccess();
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
 * check that the pass (Authorization header) needs. Graph's short-lived download address works without the pass.
 * Do NOT pass ?$select=... here: OneDrive Personal omits @microsoft.graph.downloadUrl when $select is used. */
async function content(id) {
  const d = await call('GET', ipath(id));
  const url = d && d['@microsoft.graph.downloadUrl'];
  if (!url) {
    if (d && d.file && d.size === 0) return new Response(new Uint8Array(0));
    throw new CloudError('OneDrive gave no download address for a file.', 404);
  }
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
