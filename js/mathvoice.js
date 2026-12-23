// Math Voice: Spoken Math Translation & Speech-to-Math Dictation for Kalamo Bhala.
// Converts LaTeX to natural spoken text for Read Aloud, and translates spoken math dictation into LaTeX.

import { ceToSpoken, puToSpoken, mathUnitsToSpoken, spokenToChemOffline, spokenToPhysicsOffline, aiFormulaMessages, cleanAiLatex } from './scivoice.js';

const getSettings = async () => (typeof window !== 'undefined' ? (await import('./state.js')).settings : {});
const getStartDictation = async () => (typeof window !== 'undefined' ? (await import('./voice.js')).startDictation : null);

// ---------- 1. Math to Voice (LaTeX -> Spoken Words) ----------

const GREEK_WORDS = {
  alpha: 'alpha', beta: 'beta', gamma: 'gamma', delta: 'delta', epsilon: 'epsilon',
  zeta: 'zeta', eta: 'eta', theta: 'theta', iota: 'iota', kappa: 'kappa',
  lambda: 'lambda', mu: 'mu', nu: 'nu', xi: 'xi', pi: 'pi', rho: 'rho',
  sigma: 'sigma', tau: 'tau', phi: 'phi', chi: 'chi', psi: 'psi', omega: 'omega',
  Delta: 'delta', Gamma: 'Gamma', Theta: 'Theta', Lambda: 'Lambda', Sigma: 'Sigma',
  Phi: 'Phi', Psi: 'Psi', Omega: 'Omega',
};

const GEOMETRY_REASONS = [
  [/ext\s*\\?angle\s*of\s*cyclic\s*quad/i, 'exterior angle of cyclic quadrilateral'],
  [/opp\s*\\?angle\s*s?\s*of\s*cyclic\s*quad/i, 'opposite angles of cyclic quadrilateral are supplementary'],
  [/\\?angle\s*s?\s*in\s*same\s*seg/i, 'angles in the same segment'],
  [/alt\s*\\?angle\s*s?/i, 'alternate angles are equal'],
  [/corresp\s*\\?angle\s*s?/i, 'corresponding angles are equal'],
  [/co-?int\s*\\?angle\s*s?/i, 'co-interior angles are supplementary'],
  [/rad\s*\\?perp\s*tan/i, 'radius is perpendicular to tangent'],
  [/tan\s*from\s*same\s*pt/i, 'tangents drawn from the same point are equal'],
  [/tan\s*chord\s*theorem/i, 'tangent chord theorem'],
  [/midpt\s*theorem/i, 'midpoint theorem'],
];

function parseBraced(str, startIdx) {
  if (startIdx >= str.length || str[startIdx] !== '{') return null;
  let depth = 0;
  for (let i = startIdx; i < str.length; i++) {
    if (str[i] === '{') depth++;
    else if (str[i] === '}') {
      depth--;
      if (depth === 0) return { content: str.slice(startIdx + 1, i), end: i };
    }
  }
  return null;
}

// d/dx notation: \frac{dy}{dx} -> "d y by d x", \frac{d^2y}{dx^2} -> "d squared y by d x squared"
function derivativeToSpoken(num, den) {
  const n = /^\s*(d|\\partial)\s*(?:\^\s*\{?\s*(\d+)\s*\}?)?\s*([a-zA-Z]|\\[a-zA-Z]+)?\s*$/.exec(num);
  const d = /^\s*(d|\\partial)\s*([a-zA-Z]|\\[a-zA-Z]+)\s*(?:\^\s*\{?\s*(\d+)\s*\}?)?\s*$/.exec(den);
  if (!n || !d) return null;
  const word = (x) => (x === 'd' ? 'd' : 'partial');
  const pow = (e) => (!e ? '' : e === '2' ? ' squared' : e === '3' ? ' cubed' : ` to the power of ${e}`);
  const name = (v) => (v ? ' ' + v.replace(/^\\/, '') : '');
  return ` ${word(n[1])}${pow(n[2])}${name(n[3])} by ${word(d[1])} ${d[2].replace(/^\\/, '')}${pow(d[3])} `;
}

// Matrices and determinants are read row by row; cases line by line
function expandMatrices(str, held) {
  return str.replace(/\\begin\{([pbBvV]?matrix|array)\}(?:\{[^}]*\})?([\s\S]*?)\\end\{\1\}/g, (m, kind, body) => {
    const rows = body.split(/\\\\/).map((r) => r.trim()).filter(Boolean);
    const said = rows.map((r, i) => `row ${i + 1}: ` + r.split('&').map((c) => latexToSpoken(c, held)).join(', '));
    const what = /^[vV]/.test(kind) ? 'determinant' : 'matrix';
    return ` the ${what} with ${rows.length} row${rows.length === 1 ? '' : 's'}: ${said.join('; ')}; end of ${what} `;
  }).replace(/\\begin\{cases\}([\s\S]*?)\\end\{cases\}/g, (m, body) => {
    const rows = body.split(/\\\\/).map((r) => r.trim()).filter(Boolean);
    return ' cases: ' + rows.map((r) => { const [a, b] = r.split('&'); return latexToSpoken(a, held) + (b ? ', ' + latexToSpoken(b, held) : ''); }).join('; ') + '; end of cases ';
  });
}

function expandFractionsAndRoots(str, held) {
  let s = str;
  // Expand \frac{num}{den}
  while (true) {
    const idx = s.search(/\\[dt]?frac(?![a-zA-Z])/);
    if (idx === -1) break;
    const afterFrac = idx + (s[idx + 1] === 'f' ? 5 : 6);
    let numStart = afterFrac;
    while (numStart < s.length && /\s/.test(s[numStart])) numStart++;
    const b1 = parseBraced(s, numStart);
    if (!b1) break;
    let denStart = b1.end + 1;
    while (denStart < s.length && /\s/.test(s[denStart])) denStart++;
    const b2 = parseBraced(s, denStart);
    if (!b2) break;
    const deriv = derivativeToSpoken(b1.content, b2.content);
    if (deriv) { s = s.slice(0, idx) + deriv + s.slice(b2.end + 1); continue; }
    const spokenNum = latexToSpoken(b1.content, held);
    const spokenDen = latexToSpoken(b2.content, held);
    s = s.slice(0, idx) + ` the fraction ${spokenNum} over ${spokenDen} ` + s.slice(b2.end + 1);
  }
  // Expand \sqrt[n]{x} and \sqrt{x}
  while (true) {
    const idx = s.indexOf('\\sqrt');
    if (idx === -1) break;
    const after = idx + 5;
    let pos = after;
    while (pos < s.length && /\s/.test(s[pos])) pos++;
    let nRoot = null;
    if (s[pos] === '[') {
      const closeB = s.indexOf(']', pos);
      if (closeB !== -1) {
        nRoot = s.slice(pos + 1, closeB);
        pos = closeB + 1;
        while (pos < s.length && /\s/.test(s[pos])) pos++;
      }
    }
    const b = parseBraced(s, pos);
    if (!b) break;
    const spokenInner = latexToSpoken(b.content, held);
    const rep = nRoot ? ` the ${nRoot}th root of ${spokenInner} ` : ` the square root of ${spokenInner} `;
    s = s.slice(0, idx) + rep + s.slice(b.end + 1);
  }
  return s;
}

/**
 * Letters written side by side in maths are a product: "mv^2" -> "m v^2", "kQ_1Q_2" -> "k Q_1 Q_2", "dx" -> "d x".
 * Not touched: commands (\theta), \text{...} and similar, subscripts in braces (F_{net}), [square brackets]
 * (CAPS geometry reasons) and \begin{...} / \end{...} names.
 */
function splitProducts(str) {
  let out = '', i = 0;
  const PROTECT = /^\\(?:text|mathrm|textrm|rm|operatorname|begin|end|mathbf|textbf|mbox)\s*\{|^_\{/;
  while (i < str.length) {
    const rest = str.slice(i);
    const p = PROTECT.exec(rest);
    if (p) {
      const b = parseBraced(str, i + p[0].length - 1);
      const end = b ? b.end + 1 : str.length;
      out += str.slice(i, end); i = end; continue;
    }
    if (str[i] === '[') { const j = str.indexOf(']', i); const end = j === -1 ? str.length : j + 1; out += str.slice(i, end); i = end; continue; }
    if (str[i] === '\\') { const m = /^\\([a-zA-Z]+|.)/.exec(rest); out += m ? m[0] : '\\'; i += m ? m[0].length : 1; continue; }
    const m = /^[a-zA-Z]{2,}/.exec(rest);
    if (m) { out += m[0].split('').join(' '); i += m[0].length; continue; }
    out += str[i]; i++;
  }
  return out;
}

/** Replace every \name{...} (balanced braces) with fn(contents). */
function replaceCommand(str, name, fn) {
  let s = str, from = 0;
  const re = new RegExp('\\\\' + name + '\\s*\\{');
  while (true) {
    const m = re.exec(s.slice(from));
    if (!m) break;
    const idx = from + m.index;
    const b = parseBraced(s, idx + m[0].length - 1);
    if (!b) break;
    const rep = fn(b.content);
    s = s.slice(0, idx) + rep + s.slice(b.end + 1);
    from = idx + rep.length;
  }
  return s;
}

/** Convert a LaTeX formula into natural, pedagogical spoken English words for TTS.
 *  Chemistry (\ce{...}) and units (\pu{...}, or \text{...} units after a number) are read by scivoice.js.
 *  held: words already worked out for a part, kept as placeholders so later rules leave them alone (internal). */
export function latexToSpoken(latex, held) {
  let s = String(latex || '').trim();
  if (!s) return '';
  const top = !held;
  held = held || [];
  const keep = (words) => { held.push(words); return ` ${String.fromCharCode(0xE000 + held.length - 1)} `; };
  const restore = (x) => x.replace(/[\uE000-\uF8FF]/g, (c) => held[c.charCodeAt(0) - 0xE000] ?? '');

  // Chemistry and units first: their letters, numbers and signs follow other rules than algebra
  // ([\ce{H3O+}] is a concentration, as in pH = -log[H3O+] and K_c expressions)
  s = s.replace(/\[\s*\\ce\s*\{((?:[^{}]|\{[^{}]*\})*)\}\s*\]/g, (m, c) => keep('the concentration of ' + ceToSpoken(c)));
  s = replaceCommand(s, 'ce', (c) => keep(ceToSpoken(c)));
  s = replaceCommand(s, 'pu', (c) => keep(puToSpoken(c)));
  s = mathUnitsToSpoken(s, keep);
  s = s.replace(/\\left(?![a-zA-Z])|\\right(?![a-zA-Z])/g, '');
  s = splitProducts(s);

  // South African Rand currency in Maths Lit: R 1 250,50 or R\ 1\ 250,50
  s = s.replace(/R(?:\\(?:\s|,)?|\s)+(\d[\d\s\\]*)(?:[.,](\d{1,2}))?/g, (m, r, c) => {
    const rClean = r.replace(/[^0-9]/g, '');
    return c ? `${rClean} Rand and ${c} cents` : `${rClean} Rand`;
  });

  s = expandMatrices(s, held);

  // Logarithms: \log_2 8 -> log base 2 of 8; \ln x -> natural log of x
  s = s.replace(/\\log_\s*(?:\{([^}]*)\}|([a-zA-Z0-9]))/g, (m, x, y) => ` log base ${x ?? y} of `);
  s = s.replace(/\\ln(?![a-zA-Z])/g, ' natural log of ');
  s = s.replace(/\\log(?![a-zA-Z])/g, ' log ');

  // Expand recursive fractions and roots first
  s = expandFractionsAndRoots(s, held);

  // Vectors and hats: \vec{F} -> vector F; \hat{x} (a small letter) -> x hat (a capital is a CAPS angle, below)
  s = s.replace(/\\(?:vec|overrightarrow)\s*(?:\{([^{}]*)\}|([a-zA-Z]))/g, (m, x, y) => ` vector ${(x ?? y).replace(/\\/g, '')}`);
  s = s.replace(/\\hat\s*\{([a-z])\}/g, ' $1 hat ');
  s = s.replace(/\\(?:bar|overline)\s*\{([^{}]*)\}/g, ' $1 bar ');

  // Geometry reasons in brackets: [\text{ext } \angle \text{ of cyclic quad}] or [alt \angle s, AB || CD]
  s = s.replace(/\[([^\]]+)\]/g, (m, r) => {
    const clean = r.replace(/\\text\{([^}]+)\}/g, '$1').replace(/[{}]/g, '').trim();
    for (const [re, exp] of GEOMETRY_REASONS) {
      if (re.test(clean)) {
        return `reason: ${exp}`;
      }
    }
    if (/angle|tan|cyclic|quad|theorem|midpt|radi|chord|parallel|perp/i.test(clean)) {
      return `reason: ${clean.replace(/\\angle/g, 'angle').replace(/\\parallel/g, 'parallel to')}`;
    }
    return `[${clean}]`;
  });

  // Angle hats: \hat{A}_1 -> angle A 1, \hat{B} -> angle B
  s = s.replace(/\\hat\{([A-Z])\}_?(\d+)?/g, (m, l, idx) => `angle ${l}${idx ? ' ' + idx : ''}`);

  // Limits: \lim_{x \to 0} -> the limit as x approaches 0 of
  s = s.replace(/\\lim_\{([a-zA-Z])\s*\\to\s*([^}]+)\}/g, (m, v, t) => `the limit as ${v} approaches ${t} of `);

  // Integrals: \int_{a}^{b} -> integral from a to b of, \int -> integral of
  s = s.replace(/\\int_\{([^}]+)\}\^\{([^}]+)\}/g, (m, a, b) => `the integral from ${a} to ${b} of `);
  s = s.replace(/\\int/g, 'the integral of ');

  // Summations: \sum_{i=1}^{n} -> sum from i equals 1 to n of
  s = s.replace(/\\sum_\{([^}]+)\}\^\{([^}]+)\}/g, (m, a, b) => `the sum from ${a} to ${b} of `);

  // Powers: x^{2} -> x squared, x^{3} -> x cubed, x^{n} -> x to the power of n
  s = s.replace(/([a-zA-Z0-9)\]\uE000-\uF8FF])\s*\^\{?2\}?(?![0-9])/g, '$1 squared');
  s = s.replace(/([a-zA-Z0-9)\]\uE000-\uF8FF])\s*\^\{?3\}?(?![0-9])/g, '$1 cubed');
  s = s.replace(/([a-zA-Z0-9)\]\uE000-\uF8FF])\s*\^(?:\{([a-zA-Z0-9+\- ]+)\}|(-?[a-zA-Z0-9]))/g, (m, x, e1, e2) => `${x} to the power of ${(e1 ?? e2).trim().replace(/^-/, 'negative ')}`);
  s = s.replace(/\^\{\\circ\}|\^\\circ|°/g, ' degrees');

  // Subscripts: x_{1} -> x 1, x_i -> x i
  s = s.replace(/([a-zA-Z])_(?:\{([a-zA-Z0-9 ]+)\}|([a-zA-Z0-9]))/g, (m, x, a, b) => `${x} ${a ?? b} `);

  // Trigonometry
  s = s.replace(/\\sin\^2/g, ' sine squared ');
  s = s.replace(/\\cos\^2/g, ' cosine squared ');
  s = s.replace(/\\tan\^2/g, ' tangent squared ');
  s = s.replace(/\\sin/g, ' sine ');
  s = s.replace(/\\cos/g, ' cosine ');
  s = s.replace(/\\tan/g, ' tangent ');

  // Symbols and Operators
  s = s.replace(/\\pm(?![a-zA-Z])/g, ' plus or minus ');
  s = s.replace(/\\mp(?![a-zA-Z])/g, ' minus or plus ');
  s = s.replace(/\\(?:cdots|ldots|dots)(?![a-zA-Z])/g, ' dot dot dot ');
  s = s.replace(/\\times(?![a-zA-Z])|\\cdot(?![a-zA-Z])/g, ' times ');
  s = s.replace(/\\div(?![a-zA-Z])/g, ' divided by ');
  s = s.replace(/\\neq(?![a-zA-Z])/g, ' is not equal to ');
  s = s.replace(/\\leq?(?![a-zA-Z])/g, ' is less than or equal to ');
  s = s.replace(/\\geq?(?![a-zA-Z])/g, ' is greater than or equal to ');
  s = s.replace(/\\approx(?![a-zA-Z])/g, ' is approximately ');
  s = s.replace(/\\equiv(?![a-zA-Z])/g, ' is congruent to ');
  s = s.replace(/\\sim\\sim|\\sim/g, ' is similar to ');
  s = s.replace(/\\parallel(?![a-zA-Z])/g, ' is parallel to ');
  s = s.replace(/\\perp(?![a-zA-Z])/g, ' is perpendicular to ');
  s = s.replace(/\\angle(?![a-zA-Z])/g, ' angle ');
  s = s.replace(/\\triangle(?![a-zA-Z])/g, ' triangle ');
  s = s.replace(/\\infty(?![a-zA-Z])/g, ' infinity ');
  s = s.replace(/\\quad|\\qquad/g, ', ');
  s = s.replace(/\\%/g, ' percent ');
  s = s.replace(/\\(?:text|mathrm|textrm|operatorname)\{([^}]+)\}/g, '$1');
  s = s.replace(/\\,/g, ' ');

  // Greek letters
  s = s.replace(/\\([a-zA-Z]+)/g, (m, g) => (GREEK_WORDS[g] ? ` ${GREEK_WORDS[g]} ` : g));
  s = s.replace(/Δ/g, ' delta ');

  // Binary minus: operand - operand -> operand minus operand
  s = s.replace(/([a-zA-Z0-9)\]}])\s*-\s*([a-zA-Z0-9(\[{])/g, '$1 minus $2');

  // Unary minus: -b -> negative b
  s = s.replace(/(^|[(+=\s])\s*-\s*([a-zA-Z0-9])/g, '$1negative $2');

  // Coefficients and variable products: 4ac -> 4 a c, 2a -> 2 a
  // only digits written straight before letters ("2 over" must not become "2 o v e r")
  s = s.replace(/(?<![a-zA-Z\d.,\uE000-\uF8FF])(\d+)([a-z]{1,4})(?![a-zA-Z])/g, (m, num, vars) => {
    if (['to', 'in', 'of', 'at', 'is'].includes(vars)) return m;
    return num + ' ' + vars.split('').join(' ');
  });

  // Clean remaining braces and backslashes
  s = s.replace(/[{}]/g, '')
    .replace(/\\/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Basic operators
  s = s.replace(/\+/g, ' plus ')
    .replace(/-(?!\w)/g, ' minus ')
    .replace(/=/g, ' equals ')
    .replace(/</g, ' is less than ')
    .replace(/>/g, ' is greater than ');

  s = s.replace(/\s+/g, ' ').trim();
  return top ? restore(s).replace(/\s+/g, ' ').trim() : s;
}

/** Summarize graph block for speech */
export function graphToSpoken(graphText) {
  const mTitle = /^title\s*:\s*(.+)$/im.exec(graphText || '');
  if (mTitle) return mTitle[1].trim();
  const mFn = /^(?:fn|function|y)\s*:\s*(.+)$/im.exec(graphText || '');
  if (mFn) return 'Graph of ' + latexToSpoken(mFn[1].split('|')[0]);
  return 'Function graph';
}

// ---------- 2. Voice to Math (Spoken Words -> LaTeX) ----------

/** Offline fast rule-based converter for spoken math into LaTeX */
export function spokenToLatexOffline(spoken) {
  let s = String(spoken || '').toLowerCase().trim();
  if (!s) return '';

  // Accelerate and parse via WebAssembly core engine if available (requires fixed parser >= v1.12.26 / 11226)
  if (typeof window !== 'undefined' && window.KalamoWasm && window.KalamoWasm.ready && window.KalamoWasm.version >= 11226) {
    try {
      const wasmParsed = window.KalamoWasm.parseMathVoice(s);
      if (wasmParsed) s = wasmParsed;
    } catch (_) {}
  }

  // Clean filler words
  s = s.replace(/\b(please|insert|write|type|formula|equation)\b/g, '').trim();

  // Greek letter names (handle "capital delta" vs lowercase "theta")
  for (const [k, v] of Object.entries(GREEK_WORDS)) {
    if (k[0] === k[0].toUpperCase()) {
      s = s.replace(new RegExp(`\\bcapital\\s+${v}\\b`, 'gi'), `\\${k}`);
    }
  }
  for (const [k, v] of Object.entries(GREEK_WORDS)) {
    if (k[0] === k[0].toLowerCase()) {
      s = s.replace(new RegExp(`(?<!\\\\)\\b${v}\\b`, 'gi'), `\\${k}`);
    }
  }

  // Trigonometry
  s = s.replace(/\bsine squared\b/g, '\\sin^2');
  s = s.replace(/\bcosine squared\b/g, '\\cos^2');
  s = s.replace(/\btangent squared\b/g, '\\tan^2');
  s = s.replace(/\bsine\b/g, '\\sin');
  s = s.replace(/\bcosine\b/g, '\\cos');
  s = s.replace(/\btangent\b/g, '\\tan');
  s = s.replace(/(\\sin\^2|\\cos\^2|\\tan\^2)\s+(\\[a-zA-Z]+|[a-zA-Z0-9])/g, '$1$2');

  // Fractions: "fraction of a over b" or "a over b"
  s = s.replace(/\b(?:the\s+)?fraction\s+(?:of\s+)?(.+?)\s+over\s+(.+)$/i, (m, a, b) => `\\frac{${a.trim()}}{${b.trim()}}`);
  s = s.replace(/([^\s{}]+)\s+over\s+([a-zA-Z0-9]+)\b/g, (m, a, b) => `\\frac{${a.trim()}}{${b}}`);

  // Roots: "square root of x", "cube root of x"
  s = s.replace(/\b(?:the\s+)?square\s+root\s+of\s+([a-zA-Z0-9+\-*/^()]+)/g, '\\sqrt{$1}');
  s = s.replace(/\b(?:the\s+)?cube\s+root\s+of\s+([a-zA-Z0-9+\-*/^()]+)/g, '\\sqrt[3]{$1}');

  // Integrals & Summations (mirrors Rust WASM bounds for Mobile / no-WASM parity)
  s = s.replace(/\bintegral\s+from\s+(.+?)\s+to\s+([^\s]+)(?:\s+of\b)?/g, '\\int_{$1}^{$2}');
  s = s.replace(/\bsum\s+from\s+(.+?)\s+to\s+([^\s]+)(?:\s+of\b)?/g, '\\sum_{$1}^{$2}');

  // Powers
  s = s.replace(/([a-zA-Z0-9])\s+squared\b/g, '$1^2');
  s = s.replace(/([a-zA-Z0-9])\s+cubed\b/g, '$1^3');
  s = s.replace(/([a-zA-Z0-9])\s+to\s+the\s+power\s+(?:of\s+)?([a-zA-Z0-9]+)/g, '$1^{$2}');

  // Geometry
  s = s.replace(/\bangle\s+([a-z])\s*(\d+)?\b/gi, (m, l, idx) => `\\hat{${l.toUpperCase()}}${idx ? '_' + idx : ''}`);
  s = s.replace(/\btriangle\s+([a-z]{3})\b/gi, (m, pts) => `\\triangle ${pts.toUpperCase()}`);
  s = s.replace(/\bparallel\s+to\b/g, '\\parallel');
  s = s.replace(/\bperpendicular\s+to\b/g, '\\perp');
  s = s.replace(/\bcongruent\s+to\b/g, '\\equiv');
  s = s.replace(/\bsimilar\s+to\b/g, '\\sim\\sim');

  // South African CAPS reasons: "reason exterior angle of cyclic quad"
  s = s.replace(/\breason\s+(.+)$/i, (m, r) => `\\quad [\\text{${r.trim()}}]`);

  // Operators & Relations (multi-word comparisons before "equals" so "equal" is not split first)
  s = s.replace(/\b(?:is\s+)?not\s+equal(?:\s+to)?\b/g, '\\neq');
  s = s.replace(/\b(?:is\s+)?(?:less\s+(?:than\s+)?or\s+equal(?:\s+to)?|equals?(?:\s+to)?\s+or\s+less\s+than)\b/g, '\\leq');
  s = s.replace(/\b(?:is\s+)?(?:greater\s+(?:than\s+)?or\s+equal(?:\s+to)?|equals?(?:\s+to)?\s+or\s+greater\s+than)\b/g, '\\geq');
  s = s.replace(/\b(?:is\s+)?less\s+than\b/g, '<');
  s = s.replace(/\b(?:is\s+)?greater\s+than\b/g, '>');
  s = s.replace(/\bplus\s+or\s+minus\b/g, '\\pm');
  s = s.replace(/\bplus\b/g, '+');
  s = s.replace(/\bminus\b/g, '-');
  s = s.replace(/\b(?:times|multiplied\s+by|multiply(?:\s+sign)?)\b/g, '\\times');
  s = s.replace(/\b(?:divided\s+by|divide(?:\s+sign)?)\b/g, '\\div');
  s = s.replace(/\bequals?\b/g, '=');
  s = s.replace(/\bdegrees?\b/g, '^{\\circ}');
  // Spoken small numbers (e.g. "three is equal or greater than 5" -> "3 \geq 5")
  const NUM_WORDS = { zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' };
  s = s.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten)\b/g, (m) => NUM_WORDS[m] || m);

  return s.replace(/\s+/g, ' ').trim();
}

// ---------- 3. Science and subject-aware conversion ----------
export const SUBJECTS = ['maths', 'chemistry', 'physics'];

/** Free offline rules for one subject: { latex, warnings }. */
export function spokenToLatexBySubject(spoken, subject = 'maths') {
  if (subject === 'chemistry') return spokenToChemOffline(spoken);
  if (subject === 'physics') return spokenToPhysicsOffline(spoken, spokenToLatexOffline);
  return { latex: spokenToLatexOffline(spoken), warnings: [] };
}

// ---------- 4. AI conversion (paid; through the app's normal AI run, so Stop, cost and "never retried" apply) ----------
export const DEFAULT_FORMULA_MODEL = 'google/gemini-3.1-flash-lite';
export const FORMULA_MAX_TOKENS = 400;

/** The model for AI formula dictation: the AI dictation model from Settings (a cheap, fast model). */
export async function formulaModel() {
  const settings = await getSettings();
  return String(settings.VOICE_MODEL || DEFAULT_FORMULA_MODEL);
}

/** Asks the server whether an API key is saved for this model's provider (the key itself never reaches the page). */
export async function hasAiKey(model) {
  const { api } = await import('./api.js');
  const pre = String(model || '').split(':');
  const provider = pre.length > 1 && !pre[0].includes('/') ? pre[0] : '';
  try { return !!(await api('ai/key', { query: { provider } })).set; } catch (e) { return false; }
}

/** The estimated cost of one AI conversion: { cost (dollars, at most), known }. */
export async function estimateFormulaCost(spoken, subject, model) {
  const { modelInfo, estimate } = await import('./ai.js');
  const info = await modelInfo(model);
  const e = estimate(aiFormulaMessages(spoken, subject), info, FORMULA_MAX_TOKENS);
  return { cost: e.known ? e.promptCost + e.replyMaxCost : null, known: e.known };
}

/**
 * Run one AI conversion. onEvent gets the run's events (start, provider, delta, error, done).
 * Returns { stop(), done: Promise<{ latex, cost, error, stopped, provider }> }. Nothing is retried; no other model is tried.
 * What comes back is only text: it is cleaned of $ signs and code fences and shown in the preview, never run.
 */
export function runAiFormula(spoken, subject, model, onEvent = () => {}) {
  let handle = null, raw = '', cost = null, error = null, stopped = false, provider = null;
  const done = (async () => {
    const { startRun } = await import('./ai.js');
    handle = startRun({ model, messages: aiFormulaMessages(spoken, subject), max_tokens: FORMULA_MAX_TOKENS, temperature: 0 }, (e) => {
      if (e.type === 'delta') raw += e.text;
      else if (e.type === 'error') error = e.message;
      else if (e.type === 'provider') provider = e.provider;
      else if (e.type === 'done') { cost = e.cost ?? null; stopped = !!e.stopped; provider = e.provider || provider; }
      onEvent(e, cleanAiLatex(raw));
    });
    try { await handle.done; } catch (e) { if (e.name === 'AbortError') stopped = true; else error = error || e.message; }
    return { latex: cleanAiLatex(raw), cost, error, stopped, provider };
  })();
  return {
    done,
    async stop() { stopped = true; if (handle) await handle.stop(); },
  };
}

/**
 * Dictated words -> LaTeX. With an API key: the AI (subject-aware); without one: the free offline rules.
 * An AI error is reported (error), never hidden behind the offline rules.
 * Returns { latex, source: 'ai' | 'rules', cost, error, warnings }.
 */
export async function spokenToLatex(spokenText, { subject = 'maths', model = null, onEvent } = {}) {
  const text = String(spokenText || '').trim();
  if (!text) return { latex: '', source: 'rules', cost: null, error: null, warnings: [] };
  const m = model || await formulaModel();
  if (!(await hasAiKey(m))) return { ...spokenToLatexBySubject(text, subject), source: 'rules', cost: null, error: null };
  const r = await runAiFormula(text, subject, m, onEvent).done;
  return { latex: r.latex, source: 'ai', cost: r.cost, error: r.error, warnings: [] };
}

/** Start a Math / Science dictation session. Each finished piece is turned into LaTeX by the free offline rules for the
 *  subject (live, no cost); the AI conversion is a separate button in the dialog. onFormula({ latex, isBlock, spoken, warnings }) */
export async function startMathDictation({ onFormula, onInterim = () => {}, onState = () => {}, subject = 'maths', getSubject = null, getWords = null }) {
  let accumulated = '';
  const startDict = await getStartDictation();
  if (!startDict) return null;
  const subj = () => (getSubject ? getSubject() : subject);
  return startDict({
    raw: true,
    label: subj() === 'maths' ? 'Math Dictation' : 'Science Dictation',
    hint: subj() === 'chemistry' ? 'speak chemistry (e.g. "two H two plus O two yields two H two O")'
      : subj() === 'physics' ? 'speak physics (e.g. "F net equals m a" or "nine point eight metres per second squared")'
        : 'speak math (e.g. "x squared minus 4x plus 3 equals 0" or "fraction of a over b")',
    onInterim: (text) => onInterim(text),
    onFinal: (finalText) => {
      accumulated = ((getWords ? getWords() : accumulated) + ' ' + finalText).trim();
      const { latex, warnings } = spokenToLatexBySubject(accumulated, subj());
      const isBlock = /\\frac|\\begin|\\int|\\sum|\\lim|\\hat|\\triangle/.test(latex) || latex.length > 30;
      onFormula({ latex, isBlock, spoken: accumulated, warnings });
    },
    onState: (state, why) => onState(state, why),
  });
}
