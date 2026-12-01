// Change part of a picture on the phone (DECISIONS 50.1, as the desktop's picturemask.js): the picture full screen,
// paint over the part to change with a finger (brush size, eraser, undo, clear), say what it should become, choose how
// many (1-4, with the estimate first) and send. The model gets the original and a copy with the painted area in
// see-through magenta. When the new picture comes back, "only the painted area changed" blends the new part into the
// original (soft edge), so everything outside the painted area stays exactly as it was. The original is never changed.
// Phone on its side: the picture on the left, the tools in a column on the right.
import { h, icon, toast, button, pushLayer, popLayer } from './util.js';
import { MAX_COUNT, nearestShape } from './picturegen.js';

const MAX_SIDE = 1536;     // the painted area is kept at most this size (scaled up again for blending)
const SEND_SIDE = 1536;    // the marked copy sent to the model (the desktop's)
const UNDO_STEPS = 12;     // a phone has less memory than a PC (the desktop keeps 25)
const MARK = '#ff00ff';

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('The picture could not be loaded.'));
    img.src = src;
  });
}
const canvas = (w, hh) => Object.assign(document.createElement('canvas'), { width: w, height: hh });
const toBlob = (c, type, q) => new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('the picture could not be made'))), type, q));

/**
 * opts: { blob (the picture), name, count, estimate(n) -> text, onCount(n) }
 * Resolves to null (cancelled) or { instruction, marked (data URL), shape, blend, count, composite(resultBlob) -> Blob }.
 */
export async function openMaskEditor({ blob, name, count = 1, estimate = () => '', onCount }) {
  const url = URL.createObjectURL(blob);
  let img;
  try { img = await loadImage(url); } catch (e) { URL.revokeObjectURL(url); toast(e.message, 'error'); return null; }
  const W0 = img.naturalWidth, H0 = img.naturalHeight;
  const k = Math.min(1, MAX_SIDE / Math.max(W0, H0));
  const MW = Math.max(1, Math.round(W0 * k)), MH = Math.max(1, Math.round(H0 * k));
  const mask = canvas(MW, MH);
  const mctx = mask.getContext('2d', { willReadFrequently: true });
  const view = canvas(MW, MH);
  view.className = 'mask-canvas';
  view.setAttribute('aria-label', 'The picture: paint over the part to change');
  const vctx = view.getContext('2d');
  const undo = [];
  let erasing = false, drawing = null, last = null;
  let n = Math.min(MAX_COUNT, Math.max(1, count | 0));

  // ---------- tools ----------
  const size = h('input', { type: 'range', min: '6', max: '90', value: '28', class: 'mask-size', 'aria-label': 'Brush size' });
  const dot = h('span', { class: 'mask-dot', 'aria-hidden': 'true' });
  const brushBtn = h('button', { type: 'button', class: 'chip on mask-brush', 'aria-pressed': 'true', onclick: () => setErase(false) }, 'Brush');
  const eraseBtn = h('button', { type: 'button', class: 'chip mask-erase', 'aria-pressed': 'false', onclick: () => setErase(true) }, 'Eraser');
  const undoBtn = h('button', { type: 'button', class: 'chip mask-undo', disabled: true, onclick: () => doUndo() }, '↶ Undo');
  const clearBtn = h('button', { type: 'button', class: 'chip mask-clear', onclick: () => { snapshot(); mctx.clearRect(0, 0, MW, MH); redraw(); } }, 'Clear');
  const what = h('textarea', { class: 'field-input mask-what', rows: '2', 'aria-label': 'What should change',
    placeholder: 'What should the painted part become? For example: an open window with a cat on the sill.' });
  const blend = h('input', { type: 'checkbox', class: 'mask-blend', checked: true });
  const counts = h('div', { class: 'chips mask-count', role: 'group', 'aria-label': 'How many pictures' });
  const est = h('p', { class: 'muted small mask-est' });
  const note = h('p', { class: 'mask-note', role: 'status' });
  const sendBtn = h('button', { type: 'button', class: 'btn primary mask-send', onclick: () => send() }, 'Make the change');

  function paintCount() {
    counts.replaceChildren(...[1, 2, 3, 4].map((i) => h('button', { type: 'button', class: `chip${i === n ? ' on' : ''}`, 'aria-pressed': String(i === n),
      onclick: () => { n = i; onCount?.(i); paintCount(); } }, String(i))));
    est.textContent = `${estimate(n)}. No picture model is free.`;
    sendBtn.textContent = n === 1 ? 'Make the change' : `Make ${n} changes`;
  }
  function setErase(on) {
    erasing = on;
    brushBtn.classList.toggle('on', !on); eraseBtn.classList.toggle('on', on);
    brushBtn.setAttribute('aria-pressed', String(!on)); eraseBtn.setAttribute('aria-pressed', String(on));
  }
  function drawDot() { const s = Number(size.value); dot.style.width = dot.style.height = `${Math.max(6, Math.min(40, s))}px`; }
  size.addEventListener('input', drawDot);
  function snapshot() {
    undo.push(mctx.getImageData(0, 0, MW, MH));
    if (undo.length > UNDO_STEPS) undo.shift();
    undoBtn.disabled = false;
  }
  function doUndo() {
    const s = undo.pop();
    if (s) { mctx.putImageData(s, 0, 0); redraw(); }
    undoBtn.disabled = !undo.length;
  }
  function redraw() {
    vctx.globalAlpha = 1;
    vctx.clearRect(0, 0, MW, MH);
    vctx.drawImage(img, 0, 0, MW, MH);
    vctx.globalAlpha = 0.5;
    vctx.drawImage(mask, 0, 0);
    vctx.globalAlpha = 1;
  }
  // ---------- painting with a finger (one finger paints; a second finger cancels the stroke) ----------
  const scale = () => { const r = view.getBoundingClientRect(); return { r, sx: MW / r.width, sy: MH / r.height }; };
  const at = (e) => { const { r, sx, sy } = scale(); return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy }; };
  function stroke(a, b) {
    mctx.save();
    mctx.globalCompositeOperation = erasing ? 'destination-out' : 'source-over';
    mctx.strokeStyle = MARK;
    mctx.lineWidth = Number(size.value) * scale().sx;   // the brush size is in screen pixels (a finger's width)
    mctx.lineCap = 'round'; mctx.lineJoin = 'round';
    mctx.beginPath(); mctx.moveTo(a.x, a.y); mctx.lineTo(b.x + 0.01, b.y); mctx.stroke();
    mctx.restore();
    redraw();
  }
  view.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    e.preventDefault();
    if (drawing != null) {   // a second finger: not a paint stroke (perhaps a pinch); take the stroke back
      if (drawing !== e.pointerId) { doUndo(); drawing = null; last = null; }
      return;
    }
    try { view.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    snapshot();
    drawing = e.pointerId; last = at(e); stroke(last, last);
    note.textContent = '';
  });
  view.addEventListener('pointermove', (e) => { if (drawing !== e.pointerId) return; const p = at(e); stroke(last, p); last = p; });
  const end = (e) => { if (drawing === e.pointerId) { drawing = null; last = null; } };
  view.addEventListener('pointerup', end);
  view.addEventListener('pointercancel', end);
  redraw();

  function hasPaint() {
    const small = canvas(64, 64);
    const c = small.getContext('2d', { willReadFrequently: true });
    c.drawImage(mask, 0, 0, 64, 64);
    const d = c.getImageData(0, 0, 64, 64).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 20) return true;
    return false;
  }
  /** The copy the model sees: the picture with the painted area in see-through magenta (the desktop's markedCopy). */
  function markedCopy() {
    const s = Math.min(1, SEND_SIDE / Math.max(W0, H0));
    const c = canvas(Math.round(W0 * s), Math.round(H0 * s));
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0, c.width, c.height);
    x.globalAlpha = 0.6;
    x.drawImage(mask, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.92);
  }
  const maskCopy = canvas(MW, MH);
  /** Only the painted area changed: the new picture shows through the (softened) painted area, the rest is the
   * original. JPEG when the original is a JPEG (photos stay small on the phone and on Drive), else PNG. */
  async function composite(resultBlob) {
    const ru = URL.createObjectURL(resultBlob);
    try {
      const res = await loadImage(ru);
      const out = canvas(W0, H0), top = canvas(W0, H0);
      const t = top.getContext('2d');
      t.drawImage(res, 0, 0, W0, H0);
      t.globalCompositeOperation = 'destination-in';
      t.filter = `blur(${Math.max(2, Math.round(Math.max(W0, H0) / 250))}px)`;
      t.drawImage(maskCopy, 0, 0, W0, H0);
      const o = out.getContext('2d');
      o.drawImage(img, 0, 0, W0, H0);
      o.drawImage(top, 0, 0);
      return blob.type === 'image/jpeg' ? await toBlob(out, 'image/jpeg', 0.92) : await toBlob(out, 'image/png');
    } finally { URL.revokeObjectURL(ru); }
  }

  let result = null, close = () => {};
  function send() {
    if (!hasPaint()) { note.textContent = 'Paint over the part of the picture that should change first.'; return; }
    if (!what.value.trim()) { note.textContent = 'Say what the painted part should become.'; what.focus(); return; }
    maskCopy.getContext('2d').drawImage(mask, 0, 0);
    result = { instruction: what.value.trim(), marked: markedCopy(), shape: nearestShape(W0, H0), blend: blend.checked, count: n, composite };
    close('done');
  }
  return new Promise((resolve) => {
    let closed = false;
    const el = h('div', { class: 'mask-screen', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Change part of a picture' },
      h('header', { class: 'bar' },
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Cancel', onclick: () => close('cancel') }, icon('close')),
        h('h1', {}, `Change part of ${name || 'the picture'}`)),
      h('div', { class: 'mask-main' },
        h('div', { class: 'mask-stage' }, view),
        h('div', { class: 'mask-side' },
          h('p', { class: 'muted small mask-help' }, 'Paint over the part to change with your finger, then say what it should become. The picture itself is not changed: you get a new one to keep or reject.'),
          h('div', { class: 'mask-tools', role: 'toolbar', 'aria-label': 'Painting' }, brushBtn, eraseBtn, undoBtn, clearBtn),
          h('label', { class: 'mask-size-row' }, h('span', { class: 'small' }, 'Size'), size, dot),
          what,
          h('label', { class: 'check mask-blend-row' }, blend, h('span', { class: 'small' }, 'Keep everything outside the painted part exactly as it is (blend the new part in)')),
          h('div', { class: 'mask-count-row' }, h('span', { class: 'small' }, 'How many'), counts),
          est, note,
          h('div', { class: 'mask-actions' }, button('Cancel', () => close('cancel'), 'ghost'), sendBtn))));
    document.body.append(el);
    document.activeElement?.blur?.();
    // the picture as big as the space allows (also a small picture), whatever way the phone is held
    const stage = el.querySelector('.mask-stage');
    const fit = () => {
      const w = stage.clientWidth - 16, hh = stage.clientHeight - 8;
      if (w <= 0 || hh <= 0) return;
      const s = Math.min(w / MW, hh / MH);
      view.style.width = `${Math.floor(MW * s)}px`; view.style.height = `${Math.floor(MH * s)}px`;
    };
    const ro = new ResizeObserver(fit);
    ro.observe(stage);
    fit();
    const layer = pushLayer((reason) => close(reason));
    paintCount(); drawDot();
    close = (reason) => {
      if (closed) return;
      closed = true;
      if (reason !== 'back') popLayer(layer);
      ro.disconnect();
      el.remove();
      URL.revokeObjectURL(url);
      resolve(result);
    };
  });
}
