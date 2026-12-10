// Shared font catalog, validation, and canvas availability probing for Desktop (fonts.js) and Mobile (fontpick.js).

// Kalamo's own book font: what documents from before font choice show (and Settings' empty default).
export const OWN_FONT = 'Palatino Linotype';
export const OWN_SIZE = '14';
export const SIZES = ['8', '9', '10', '10.5', '11', '12', '13', '14', '15', '16', '18', '20', '22', '24', '26', '28', '32', '36', '40', '48', '60', '72'];

// Common fonts on Windows, Mac, Linux, phones, and free fonts writers often install.
export const DESKTOP_CANDIDATES = [
  'Aptos', 'Aptos Display', 'Aptos Serif', 'Arial', 'Arial Black', 'Arial Narrow', 'Bahnschrift', 'Book Antiqua', 'Bookman Old Style',
  'Calibri', 'Calibri Light', 'Cambria', 'Candara', 'Cascadia Code', 'Cascadia Mono', 'Century', 'Century Gothic', 'Comic Sans MS',
  'Consolas', 'Constantia', 'Corbel', 'Courier New', 'Ebrima', 'Franklin Gothic Medium', 'Gabriola', 'Garamond', 'Georgia',
  'Gill Sans MT', 'Impact', 'Ink Free', 'Lucida Bright', 'Lucida Console', 'Lucida Sans Unicode', 'Microsoft Sans Serif',
  'MS Reference Sans Serif', 'Palatino Linotype', 'Rockwell', 'Segoe Print', 'Segoe Script', 'Segoe UI', 'Sitka Text', 'Sylfaen',
  'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana',
  'American Typewriter', 'Avenir', 'Avenir Next', 'Baskerville', 'Charter', 'Cochin', 'Didot', 'Futura', 'Geneva', 'Gill Sans',
  'Helvetica', 'Helvetica Neue', 'Hoefler Text', 'Iowan Old Style', 'Menlo', 'Optima', 'Palatino', 'Seravek', 'Times',
  'DejaVu Sans', 'DejaVu Serif', 'Liberation Sans', 'Liberation Serif', 'Noto Sans', 'Noto Serif', 'Ubuntu',
  'Atkinson Hyperlegible', 'Courier Prime', 'EB Garamond', 'Libre Baskerville', 'Literata', 'Lora', 'Merriweather', 'Open Sans',
  'OpenDyslexic', 'Roboto', 'Source Serif Pro', 'Source Serif 4', 'Crimson Text', 'Cormorant Garamond',
];

export const MOBILE_CANDIDATES = [
  'Roboto', 'Noto Sans', 'Noto Serif', 'Droid Sans', 'Droid Serif', 'Droid Sans Mono', 'Cutive Mono', 'Coming Soon', 'Dancing Script', 'Carrois Gothic',
  'Georgia', 'Times New Roman', 'Arial', 'Helvetica', 'Verdana', 'Courier New', 'Palatino Linotype', 'Palatino', 'Book Antiqua', 'Garamond',
  'Baskerville', 'Times', 'Avenir', 'Avenir Next', 'Helvetica Neue', 'Optima', 'Charter', 'Iowan Old Style', 'Menlo', 'Gill Sans',
  'Trebuchet MS', 'Tahoma', 'Calibri', 'Cambria', 'Segoe UI', 'Comic Sans MS', 'Impact', 'Lora', 'Merriweather', 'Literata', 'Open Sans',
  'EB Garamond', 'Libre Baskerville', 'Source Serif Pro', 'Atkinson Hyperlegible', 'OpenDyslexic',
];

export const CANDIDATES = [...new Set([...DESKTOP_CANDIDATES, ...MOBILE_CANDIDATES])];

// Is a font on this device? Text drawn in it differs in width from the browser's fallback fonts.
let ctx = null;
export function isFontInstalled(name) {
  try {
    ctx = ctx || (typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null);
    if (!ctx) return true;
    const sample = 'mmmmmmmmmmlli WQ@#12 ÅÉ';
    for (const base of ['monospace', 'serif', 'sans-serif']) {
      ctx.font = `72px ${base}`;
      const w0 = ctx.measureText(sample).width;
      ctx.font = `72px '${name}', ${base}`;
      if (ctx.measureText(sample).width !== w0) return true;
    }
    return false;
  } catch (e) { return true; }
}

const cache = new WeakMap();
/** Probe installed fonts from `candidates` (cached per list) and merge with any `extra` names, sorted A-Z. */
export function probeFontList(candidates = CANDIDATES, extra = []) {
  let known = cache.get(candidates);
  if (!known) {
    known = candidates.filter(isFontInstalled);
    cache.set(candidates, known);
  }
  return [...new Set([...known, ...(extra || []).filter(Boolean)])].sort((a, b) => a.localeCompare(b));
}

/** A font name Kalamo can keep (same rule as the editor and the server), or null. */
export function cleanFontName(v) {
  const f = String(v || '').split(',')[0].trim().replace(/^["']|["']$/g, '').trim().replace(/\s+/g, ' ');
  return /^[A-Za-z0-9][A-Za-z0-9 \-]{0,59}$/.test(f) ? f : null;
}

/** A size in points (6 to 96, halves allowed), or null. */
export function cleanSizeValue(v) {
  const m = /^\s*(\d{1,2}(?:\.5)?)(?:\.0)?\s*(?:pt)?\s*$/i.exec(String(v ?? ''));
  if (!m) return null;
  const n = +m[1];
  return n >= 6 && n <= 96 ? String(n) : null;
}
