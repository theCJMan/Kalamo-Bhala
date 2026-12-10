// Shared picture-mask core for Desktop (picturemask.js) and Mobile (picturemask.js, picturegen.js).
// Pure math + standard browser Canvas/Image helpers; no Desktop dialog or Mobile sheet wrappers.

export const SEND_SIDE = 1536;    // the marked copy sent to the model
export const MARK = '#ff00ff';
export const RATIOS = { '1:1': 1, '2:3': 2 / 3, '3:4': 3 / 4, '3:2': 3 / 2, '4:3': 4 / 3, '16:9': 16 / 9, '9:16': 9 / 16 };

/** The shape (aspect ratio) in Kalamo's list nearest to a picture's own. */
export function nearestShape(w, h) {
  const r = w / h;
  let best = '1:1';
  for (const [k, v] of Object.entries(RATIOS)) if (Math.abs(Math.log(v / r)) < Math.abs(Math.log(RATIOS[best] / r))) best = k;
  return best;
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('The picture could not be loaded.'));
    img.src = src;
  });
}

export const makeCanvas = (w, hh) => Object.assign(document.createElement('canvas'), { width: w, height: hh });

export const canvasToBlob = (c, type, q) => new Promise((resolve, reject) =>
  c.toBlob((b) => (b ? resolve(b) : reject(new Error('the picture could not be made'))), type, q));

/**
 * Mask painting engine: holds the offscreen magenta mask canvas, visible preview canvas, undo stack,
 * marked-copy export for the model, and soft-edge blending onto the original picture.
 */
export function createMaskPainter(img, { maxSide = 2048, undoSteps = 25, onUndoChange = () => {} } = {}) {
  const W0 = img.naturalWidth, H0 = img.naturalHeight;
  const k = Math.min(1, maxSide / Math.max(W0, H0));
  const MW = Math.max(1, Math.round(W0 * k)), MH = Math.max(1, Math.round(H0 * k));
  const mask = makeCanvas(MW, MH);                 // the painted area (opaque magenta where painted)
  const mctx = mask.getContext('2d', { willReadFrequently: true });
  const view = makeCanvas(MW, MH);                 // what the writer sees: the picture with the painted area over it
  const vctx = view.getContext('2d');
  const maskCopy = makeCanvas(MW, MH);
  const undoStack = [];

  function redraw() {
    vctx.globalAlpha = 1;
    vctx.clearRect(0, 0, MW, MH);
    vctx.drawImage(img, 0, 0, MW, MH);
    vctx.globalAlpha = 0.5;
    vctx.drawImage(mask, 0, 0);
    vctx.globalAlpha = 1;
  }

  function snapshot() {
    undoStack.push(mctx.getImageData(0, 0, MW, MH));
    if (undoStack.length > undoSteps) undoStack.shift();
    onUndoChange(undoStack.length);
  }

  function undo() {
    const s = undoStack.pop();
    if (s) { mctx.putImageData(s, 0, 0); redraw(); }
    onUndoChange(undoStack.length);
  }

  function clear() {
    snapshot();
    mctx.clearRect(0, 0, MW, MH);
    redraw();
  }

  function stroke(a, b, { lineWidth, erasing = false }) {
    mctx.save();
    mctx.globalCompositeOperation = erasing ? 'destination-out' : 'source-over';
    mctx.strokeStyle = MARK; mctx.fillStyle = MARK;
    mctx.lineWidth = lineWidth; mctx.lineCap = 'round'; mctx.lineJoin = 'round';
    mctx.beginPath(); mctx.moveTo(a.x, a.y); mctx.lineTo(b.x + 0.01, b.y); mctx.stroke();
    mctx.restore();
    redraw();
  }

  function hasPaint() {
    const small = makeCanvas(64, 64);
    const c = small.getContext('2d', { willReadFrequently: true });
    c.drawImage(mask, 0, 0, 64, 64);
    const d = c.getImageData(0, 0, 64, 64).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 20) return true;
    return false;
  }

  /** The copy the model sees: the picture with the painted area in see-through magenta. */
  function markedCopy() {
    const s = Math.min(1, SEND_SIDE / Math.max(W0, H0));
    const c = makeCanvas(Math.round(W0 * s), Math.round(H0 * s));
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0, c.width, c.height);
    x.globalAlpha = 0.6;
    x.drawImage(mask, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.92);
  }

  function freezeMask() {
    maskCopy.getContext('2d').clearRect(0, 0, MW, MH);
    maskCopy.getContext('2d').drawImage(mask, 0, 0);
  }

  /** Only the painted area changed: the new picture shows through the (softened) painted area, the rest is the original. */
  function compositeCanvas(resImg) {
    const out = makeCanvas(W0, H0), top = makeCanvas(W0, H0);
    const t = top.getContext('2d');
    t.drawImage(resImg, 0, 0, W0, H0);
    t.globalCompositeOperation = 'destination-in';
    t.filter = `blur(${Math.max(2, Math.round(Math.max(W0, H0) / 250))}px)`;
    t.drawImage(maskCopy, 0, 0, W0, H0);
    const o = out.getContext('2d');
    o.drawImage(img, 0, 0, W0, H0);
    o.drawImage(top, 0, 0);
    return out;
  }

  redraw();
  return { W0, H0, MW, MH, mask, view, redraw, snapshot, undo, clear, stroke, hasPaint, markedCopy, freezeMask, compositeCanvas };
}
