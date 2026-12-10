// Document Lock controller for the mobile writing screen (mirrors Desktop S.canUnlock & .kalamo/locks.json).
import { h, icon, toast } from './util.js';
import * as L from './library.js';
import * as fs from './vfs.js';
import { requestSync } from './main.js';

// Document Lock pre-hook: fn({ pid, rel }) -> true / false (or a promise of it). null = anyone may unlock.
let canUnlock = null;
export function setCanUnlock(fn) { canUnlock = typeof fn === 'function' ? fn : null; }

export function createLockController({ pid, S, ed, pm, screen, flush, onLock }) {
  const lockText = h('span', { class: 'lock-text' }, 'Unlocked');
  const lockBtn = h('button', {
    type: 'button', class: 'doc-lock hidden', role: 'switch', 'aria-checked': 'false',
    'aria-label': 'Lock document', title: 'Unlocked (tap to lock)', onclick: () => toggleLock(),
  },
  icon('unlock', 'ic lock-open'), icon('lock', 'ic lock-shut'),
  h('span', { class: 'lock-track' }, h('span', { class: 'lock-thumb' })), lockText);

  function applyLock(locked) {
    S.locked = !!locked;
    ed.setEditable(!S.locked);
    lockBtn.classList.toggle('on', S.locked);
    lockBtn.setAttribute('aria-checked', String(S.locked));
    lockBtn.title = S.locked ? 'Locked (tap to unlock)' : 'Unlocked (tap to lock)';
    lockText.textContent = S.locked ? 'Locked' : 'Unlocked';
    screen.classList.toggle('is-locked', S.locked);
    if (S.locked) {
      if (onLock) onLock();
      if (pm && pm.contains(document.activeElement)) pm.blur();
    }
  }

  async function toggleLock() {
    if (!S.rel || S.lockBusy) return;
    const want = !S.locked;
    if (!want && canUnlock) {
      let ok = false;
      try { ok = await canUnlock({ pid, rel: S.rel }); } catch (e) { ok = false; }
      if (!ok) { toast('Unlocking this document is not allowed.', 'error'); return; }
    }
    S.lockBusy = true;
    try {
      if (want) await flush();   // what was typed so far is saved before the lock
      await L.setLock(pid, S.rel, want);
      applyLock(want);
      requestSync();
      toast(want ? 'Document locked. Accidental edits are prevented.' : 'Document unlocked for editing.');
    } catch (e) {
      toast(`The lock could not be changed: ${e.message}`, 'error');
    } finally {
      S.lockBusy = false;
    }
  }

  /** locks.json changed (the sync brought it, or a rename moved a lock): follow it. */
  async function refreshLock(fromDrive) {
    if (!S.rel || S.lockBusy || !fs.get(`${pid}/${S.rel}`)) return;
    const now = L.isLocked(pid, S.rel);
    if (now === S.locked) return;
    applyLock(now);
    if (now) {
      // typed here before the lock was known: kept (the sync turns it into a phone copy if Drive's text differs)
      const md = ed.getMarkdown();
      if (md !== S.savedText) {
        try { await L.saveDoc(pid, S.rel, md, { force: true }); S.savedText = md; requestSync(); } catch (e) { toast(`Not saved: ${e.message}`, 'error'); }
      }
    }
    if (fromDrive) toast(now ? 'This document was locked on another device.' : 'This document was unlocked on another device.');
  }

  return { lockBtn, applyLock, toggleLock, refreshLock };
}
