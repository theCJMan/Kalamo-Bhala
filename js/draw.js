// Excalidraw on the phone (lion, owner 24 Nov 2026; the desktop's /draw and /callout, kalamo/static/js/excalidraw_dlg.js):
// draw a sketch with a finger, or put arrows, labels and boxes on a photo, then Save puts it in the document as a
// picture (<name>.excalidraw.svg in the project's images folder, the desktop's name, so the desktop can open it again).
// Tapping such a drawing later offers Edit drawing. The drawing program is the desktop's own copy of Excalidraw
// (vendor/excalidraw); it is not in the app's offline copy (8 MB): it comes the first time it is used and is then
// kept on the phone in its own cache (sw.js), so later it works offline too.
import { h, icon, toast, pushLayer, popLayer } from './util.js';
import * as fs from './vfs.js';
import { safeStem, linkFrom } from './pictures.js';

let openNow = null;
export const drawOpen = () => !!openNow;
export function closeDraw() { if (openNow) openNow.close('nav'); }

const blobText = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsText(b); });
const blobUrl = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
const size = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth || 600, h: i.naturalHeight || 450 }); i.onerror = () => res({ w: 600, h: 450 }); i.src = src; });
export const isDrawing = (path) => /\.excalidraw\.svg$/i.test(path || '');

/** Is Excalidraw on this phone already (so it opens offline)? */
export async function drawingToolHere() {
  try { return !!(await caches.match('vendor/excalidraw/excalidraw.min.js', { ignoreSearch: true })); } catch (e) { return false; }
}

// ---------- getting the drawing tool onto the phone (lion test round: the first /draw looked stuck) ----------
// All its files are fetched at once (the service worker keeps each one), with a progress bar. The download is not tied
// to the drawing screen: closing the screen leaves it running, and a message says when the drawing tool is ready.
let fetching = null;            // the running download: { promise, done, total, listeners }
export const drawingToolProgress = () => (fetching ? { done: fetching.done, total: fetching.total } : null);
export function fetchDrawingTool(onProgress) {
  if (fetching) { if (onProgress) fetching.listeners.add(onProgress); return fetching.promise; }
  const f = { done: 0, total: 0, listeners: new Set(onProgress ? [onProgress] : []) };
  const tell = () => { for (const l of f.listeners) { try { l(f.done, f.total); } catch (e) { /* a closed screen */ } } };
  // "Failed to fetch" says nothing: say where the tool comes from (the test copy: the PC over USB; the live app: the internet)
  const get = (url, o) => fetch(url, o).catch(() => {
    throw new Error(/^(localhost|127\.)/.test(location.hostname)
      ? 'this test copy lost its link to the PC: plug the phone in again and restart the phone connection'
      : 'no internet connection: try again when the phone is online');
  });
  f.promise = (async () => {
    const r = await get('vendor/excalidraw/files.json', { cache: 'no-store' });
    if (!r.ok) throw new Error('the list of its files could not be fetched');
    const files = await r.json();
    f.total = files.reduce((n, x) => n + (x.size || 0), 0);
    tell();
    for (const x of files) {
      const res = await get('vendor/excalidraw/' + x.path);
      if (!res.ok) throw new Error(`${x.path} could not be fetched`);
      if (res.body && res.body.getReader) {
        const rd = res.body.getReader();
        for (;;) { const { done, value } = await rd.read(); if (done) break; f.done += value.length; tell(); }
      } else { f.done += (await res.arrayBuffer()).byteLength; tell(); }
    }
    f.done = f.total; tell();
  })();
  fetching = f;
  f.promise.then(() => { fetching = null; }, () => { fetching = null; });
  return f.promise;
}
const mb = (n) => (n / 1048576).toFixed(1).replace(/\.0$/, '');

/**
 * Open Excalidraw. opts: { pid, rel (the open document), picture: "images/x.png" to annotate or an .excalidraw.svg to
 * change, alt, onSaved({ src, path, alt, replaced }) }
 */
export async function openDraw(opts) {
  if (openNow) return;
  const { pid, rel } = opts;
  const pic = opts.picture || null;
  const editing = isDrawing(pic);
  if (!navigator.onLine && !(await drawingToolHere())) {
    toast('Drawing needs the internet the first time (Kalamo then keeps it on this phone).', 'error');
    return;
  }
  const baseName = pic ? pic.split('/').pop().replace(/\.excalidraw\.svg$/i, '').replace(/\.[^.]+$/, '') : `sketch-${Date.now().toString(36)}`;
  let payload = { action: 'load', name: baseName };
  if (pic) {
    const e = fs.get(`${pid}/${pic}`);
    if (!e || !e.blob) { toast('That picture is not on this phone.', 'error'); return; }
    try {
      if (editing) payload = { action: 'load', name: baseName, svg: await blobText(e.blob) };
      else {
        const dataUrl = await blobUrl(e.blob);
        const { w, h: hh } = await size(dataUrl);
        payload = { action: 'load', name: `${baseName}-callout`, image: { name: baseName, dataUrl, width: w, height: hh, mimeType: e.blob.type || e.mime || 'image/png' } };
      }
    } catch (err) { toast(`The picture could not be read: ${err.message}`, 'error'); return; }
  }
  const here = await drawingToolHere();
  const frame = h('iframe', { class: 'draw-frame', title: 'Drawing (Excalidraw)', allow: 'clipboard-read; clipboard-write' });
  // Excalidraw has its own "Done — Save Drawing" and Cancel; Kalamo's ✕ shows only while it loads (or when it cannot)
  const waitText = h('span', {}, navigator.onLine ? 'Opening the drawing tool…' : 'Opening the drawing tool (offline)…');
  const wait = h('div', { class: 'draw-wait', role: 'status' },
    h('button', { type: 'button', class: 'icon-btn draw-x', 'aria-label': 'Close drawing', onclick: () => close() }, icon('close')), waitText);
  const bar = h('progress', { class: 'draw-progress', max: 100 });
  const note = h('p', { class: 'draw-note muted small' }, 'You can close this: the download carries on and Kalamo tells you when the drawing tool is ready.');
  if (!here) wait.append(bar, note);
  const el = h('div', { class: 'draw-screen', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Drawing' }, wait, frame);
  { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); }   // the keyboard goes down (F3)
  document.body.append(el);
  document.body.classList.add('draw-on');
  const layer = pushLayer((reason) => close(reason));
  let ready = false;
  const onMessage = async (ev) => {
    if (ev.source !== frame.contentWindow) return;
    const d = ev.data;
    if (!d || typeof d !== 'object') return;
    if (d.action === 'excalidraw-ready') { ready = true; wait.remove(); frame.contentWindow.postMessage(payload, '*'); return; }
    if (d.action === 'close') { close(); return; }
    if (d.action === 'save' && typeof d.svg === 'string') {
      // only an SVG picture is kept (it is shown as a picture, never put into the page as markup)
      if (!/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(d.svg)) { toast('The drawing could not be saved (not a drawing).', 'error'); return; }
      try {
        const blob = new Blob([d.svg], { type: 'image/svg+xml' });
        let path;
        if (editing) path = `${pid}/${pic}`;   // changing a drawing: the same file, so every link to it shows the new one
        else {
          const stem = safeStem(d.name || baseName);
          path = `${pid}/images/${stem}.excalidraw.svg`;
          for (let n = 2; fs.exists(path); n++) path = `${pid}/images/${stem}-${n}.excalidraw.svg`;
        }
        await fs.write(path, { blob, mime: 'image/svg+xml' });
        const prel = path.slice(pid.length + 1);
        close('done');
        opts.onSaved?.({ src: linkFrom(rel, prel), path: prel, alt: (d.name || 'Drawing').replace(/[-_]+/g, ' '), replaced: editing });
        toast(editing ? 'Drawing saved.' : `Saved as ${prel}.`);
      } catch (err) { toast(`The drawing could not be saved: ${err.message}`, 'error'); }
    }
  };
  addEventListener('message', onMessage);
  const start = () => { if (el.isConnected) frame.src = 'vendor/excalidraw/index.html'; };   // not after Close
  if (here) start();
  else {
    const show = (done, total) => {
      if (!total) return;
      const pc = Math.min(100, Math.round(done / total * 100));
      bar.value = pc;
      waitText.textContent = `Downloading the drawing tool (${mb(total)} MB, only the first time): ${pc}%`;
    };
    const was = drawingToolProgress();
    if (was) show(was.done, was.total);
    fetchDrawingTool(show).then(() => {
      if (openNow) { bar.remove(); note.remove(); waitText.textContent = 'Opening the drawing tool…'; start(); }
      else toast('The drawing tool is ready on this phone: type /draw again.');
    }, (e) => {
      if (openNow) { bar.remove(); note.remove(); waitText.textContent = `The drawing tool could not be downloaded (${e.message}). Close this and try again.`; }
      else toast(`The drawing tool could not be downloaded (${e.message}).`, 'error');
    });
  }
  // no answer from the drawing tool (offline and not kept yet, or it failed to load)
  const slow = setTimeout(() => { if (!ready && openNow && !fetching) waitText.textContent = navigator.onLine ? 'The drawing tool is still loading (it is large the first time)…' : 'The drawing tool could not be opened offline. Try again with the internet.'; }, 12000);
  function close(reason) {
    if (!openNow) return;
    openNow = null;
    clearTimeout(slow);
    removeEventListener('message', onMessage);
    if (reason !== 'back') popLayer(layer);
    document.body.classList.remove('draw-on');
    el.remove();
  }
  openNow = { close };
}
