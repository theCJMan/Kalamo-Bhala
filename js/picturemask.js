// Change part of a picture on the phone (DECISIONS 50.1, as the desktop's picturemask.js): the picture full screen,
// paint over the part to change with a finger (brush size, eraser, undo, clear), say what it should become, choose how
// many (1-4, with the estimate first) and send. The model gets the original and a copy with the painted area in
// see-through magenta. When the new picture comes back, "only the painted area changed" blends the new part into the
// original (soft edge), so everything outside the painted area stays exactly as it was. The original is never changed.
// Phone on its side: the picture on the left, the tools in a column on the right.
import { h, icon, toast, button, pushLayer, popLayer } from './util.js';
import { MAX_COUNT } from './picturegen.js';
import { nearestShape, loadImage, canvasToBlob, createMaskPainter } from './mask_core.js';

const MAX_SIDE = 1536;     // the painted area is kept at most this size (scaled up again for blending)
const UNDO_STEPS = 12;     // a phone has less memory than a PC (the desktop keeps 25)

/**
 * opts: { blob (the picture), name, count, estimate(n) -> text, onCount(n) }
 * Resolves to null (cancelled) or { instruction, marked (data URL), shape, blend, count, composite(resultBlob) -> Blob }.
 */
export async function openMaskEditor({ blob, name, count = 1, estimate = () => '', onCount }) {
  const url = URL.createObjectURL(blob);
  let img;
  try { img = await loadImage(url); } catch (e) { URL.revokeObjectURL(url); toast(e.message, 'error'); return null; }
  let undoBtn = null;
  const painter = createMaskPainter(img, {
    maxSide: MAX_SIDE,
    undoSteps: UNDO_STEPS,
    onUndoChange: (k) => { if (undoBtn) undoBtn.disabled = !k; },
  });
  const { W0, H0, MW, MH, view } = painter;
  view.className = 'mask-canvas';
  view.setAttribute('aria-label', 'The picture: paint over the part to change');
  let erasing = false, drawing = null, last = null;
  let n = Math.min(MAX_COUNT, Math.max(1, count | 0));

  // ---------- tools ----------
  const size = h('input', { type: 'range', min: '6', max: '90', value: '28', class: 'mask-size', 'aria-label': 'Brush size' });
  const dot = h('span', { class: 'mask-dot', 'aria-hidden': 'true' });
  const brushBtn = h('button', { type: 'button', class: 'chip on mask-brush', 'aria-pressed': 'true', onclick: () => setErase(false) }, 'Brush');
  const eraseBtn = h('button', { type: 'button', class: 'chip mask-erase', 'aria-pressed': 'false', onclick: () => setErase(true) }, 'Eraser');
  undoBtn = h('button', { type: 'button', class: 'chip mask-undo', disabled: true, onclick: () => painter.undo() }, '↶ Undo');
  const clearBtn = h('button', { type: 'button', class: 'chip mask-clear', onclick: () => painter.clear() }, 'Clear');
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
  // ---------- painting with a finger (one finger paints; a second finger cancels the stroke) ----------
  const scale = () => { const r = view.getBoundingClientRect(); return { r, sx: MW / r.width, sy: MH / r.height }; };
  const at = (e) => { const { r, sx, sy } = scale(); return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy }; };
  const stroke = (a, b) => painter.stroke(a, b, { lineWidth: Number(size.value) * scale().sx, erasing });
  view.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    e.preventDefault();
    if (drawing != null) {   // a second finger: not a paint stroke (perhaps a pinch); take the stroke back
      if (drawing !== e.pointerId) { painter.undo(); drawing = null; last = null; }
      return;
    }
    try { view.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    painter.snapshot();
    drawing = e.pointerId; last = at(e); stroke(last, last);
    note.textContent = '';
  });
  view.addEventListener('pointermove', (e) => { if (drawing !== e.pointerId) return; const p = at(e); stroke(last, p); last = p; });
  const end = (e) => { if (drawing === e.pointerId) { drawing = null; last = null; } };
  view.addEventListener('pointerup', end);
  view.addEventListener('pointercancel', end);

  /** Only the painted area changed: the new picture shows through the (softened) painted area, the rest is the
   * original. JPEG when the original is a JPEG (photos stay small on the phone and on Drive), else PNG. */
  async function composite(resultBlob) {
    const ru = URL.createObjectURL(resultBlob);
    try {
      const out = painter.compositeCanvas(await loadImage(ru));
      return blob.type === 'image/jpeg' ? await canvasToBlob(out, 'image/jpeg', 0.92) : await canvasToBlob(out, 'image/png');
    } finally { URL.revokeObjectURL(ru); }
  }

  let result = null, close = () => {};
  function send() {
    if (!painter.hasPaint()) { note.textContent = 'Paint over the part of the picture that should change first.'; return; }
    if (!what.value.trim()) { note.textContent = 'Say what the painted part should become.'; what.focus(); return; }
    painter.freezeMask();
    result = { instruction: what.value.trim(), marked: painter.markedCopy(), shape: nearestShape(W0, H0), blend: blend.checked, count: n, composite };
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
