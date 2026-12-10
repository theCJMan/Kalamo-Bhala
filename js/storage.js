// Where the library lives when it is in the cloud. Each service is one "storage provider" module; the sync (sync.js),
// setup and settings talk only to the provider, so each service is one module of the same shape, listed in PROVIDERS
// below (Google Drive, OneDrive, Dropbox).
//
// A provider exports:
//   key            'drive' | 'onedrive' | 'dropbox' (also the stored storage mode)
//   label, short   'Google Drive' / 'Drive'; company 'Google'; accountLabel 'Google account'
//   rootId, rootName   where the folder chooser starts ('root', 'My Drive')
//   folderKey      the phone setting that holds the chosen library folder {id, name, path}
//   configured()   the app has what it needs to sign in (a client ID); otherwise the choice says "Coming soon"
//   signedIn()     the sync can run now without asking the person (a valid pass, or one it renews by itself)
//   account()      the account name shown in Settings
//   needsRenewal() the pass should be renewed on the next tap (Google: its window flashes up; OneDrive and Dropbox
//                  renew by themselves)
//   preload()      get the sign-in ready early
//   signIn({returnTo, then})  from a tap: resolves when signed in, or leaves the page for the service's sign-in and
//                  comes back to #returnTo; `then` is handed to the page there (takeAfterSignIn) to carry on
//   finishSignIn() (only the services whose sign-in leaves the page) at start-up: null when the address is not its
//                  sign-in coming back, else {ok, message, returnTo, then}
//   signOut()
//   children(folderId, onlyFolders) -> [Item]; Item = {id, name, folder, skip, hash, size, mime}
//                  skip: not a file Kalamo can use (Google Docs, OneNote...); hash: changes when the content changes
//   downloadText(id), downloadBlob(id, mime)
//   createFolder(name, parentId) -> Item   (a folder of that name that is already there may be returned instead)
//   upload(name, parentId, content) -> Item   content: text or Blob; a name that is taken: CloudError 409, nothing
//                  is overwritten (the next sync pass then compares the two)
//   update(id, name, content) -> Item      new content, same file
//   move(id, name, parentId) -> Item       rename and/or move, same file
//   trash(id)                              to the service's own bin
//   Ids are the service's own stable ids (Dropbox: "id:..."), never paths, so a rename on the PC keeps them.
// Errors: NeedSignIn and CloudError (cloud.js).
import * as drive from './drive.js';
import * as onedrive from './onedrive.js';
import * as dropbox from './dropbox.js';
import { kvGet, storageMode } from './settings.js';

export const PROVIDERS = { drive, onedrive, dropbox };
export const providerFor = (key) => PROVIDERS[key] || null;
/** The provider in use, or null ("On this phone", or setup not done). */
export const provider = () => PROVIDERS[storageMode()] || null;
export const isCloud = () => !!provider();
/** The chosen library folder of the provider in use: {id, name, path} or null. */
export function cloudFolder() {
  const p = provider();
  return p ? kvGet(p.folderKey, null) : null;
}
/** Which provider and folder the phone's copy last matched ("drive:<id>"): the cloud ids in it belong there. */
export function syncedWith() {
  const v = kvGet('synced_with', null);
  if (v) return v;
  const old = kvGet('drive_folder', null);   // phones from before OneDrive: only Google Drive existed
  return old ? `drive:${old.id}` : null;
}

/** Safety rule (owner, 9 Dec 2026): no two libraries may share the same Cloud Sync folder. */
export function findCloudFolderConflict(providerKey, folderId, excludeLibId = null) {
  const p = providerFor(providerKey);
  const fid = String(folderId || '').trim();
  if (!p || !fid) return null;
  const curId = kvGet('active_library_id', 'default') || 'default';
  const list = kvGet('mobile_libraries', null);
  const libs = Array.isArray(list) ? list : [];
  if (!libs.some((x) => x.id === 'default')) {
    libs.unshift({ id: 'default', name: 'Default Library', kv: {} });
  }
  for (const lib of libs) {
    if (excludeLibId && lib.id === excludeLibId) continue;
    const f = (lib.id === curId) ? kvGet(p.folderKey, null) : (lib.kv ? lib.kv[p.folderKey] : null);
    if (f && String(f.id || '').trim() === fid) {
      return { id: lib.id, name: lib.name || 'another library', folderName: f.name || fid };
    }
  }
  return null;
}

// After a sign-in that left the page and came back (OneDrive, Dropbox), the page there carries on with this (one time only).
let after = '';
export const setAfterSignIn = (v) => { after = v || ''; };
export function takeAfterSignIn() { const v = after; after = ''; return v; }
