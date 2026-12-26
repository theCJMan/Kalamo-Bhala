// Office Math Markup Language (OMML <m:oMath> / <m:oMathPara>) -> LaTeX converter for browser/PWA .docx import.
// 1:1 JS mirror of kalamo/importers/omml.py and wasm-core/src/omml.rs.
// Shared between Mobile PWA (mobile/js/office.js) and the upcoming 100% Desktop PWA.

export const M = 'http://schemas.openxmlformats.org/officeDocument/2006/math';

const CHAR_MAP = {
  '±': '\\pm ', '∓': '\\mp ', '×': '\\times ', '÷': '\\div ', '·': '\\cdot ',
  '≤': '\\leq ', '≥': '\\geq ', '≠': '\\neq ', '≈': '\\approx ', '≅': '\\cong ',
  '≡': '\\equiv ', '∝': '\\propto ', '∞': '\\infty ', '≪': '\\ll ', '≫': '\\gg ',
  '∂': '\\partial ', '∇': '\\nabla ', '∀': '\\forall ', '∃': '\\exists ', '∄': '\\nexists ',
  '∈': '\\in ', '∉': '\\notin ', '∋': '\\ni ', '∪': '\\cup ', '∩': '\\cap ',
  '⊂': '\\subset ', '⊃': '\\supset ', '⊆': '\\subseteq ', '⊇': '\\supseteq ',
  '∅': '\\emptyset ', '¬': '\\neg ', '∧': '\\land ', '∨': '\\lor ',
  '⊕': '\\oplus ', '⊗': '\\otimes ', '⊥': '\\perp ', '∥': '\\parallel ',
  '∠': '\\angle ', '△': '\\triangle ',
  '←': '\\leftarrow ', '→': '\\rightarrow ', '↑': '\\uparrow ', '↓': '\\downarrow ',
  '↔': '\\leftrightarrow ', '⇐': '\\Leftarrow ', '⇒': '\\Rightarrow ',
  '⇔': '\\Leftrightarrow ', '↦': '\\mapsto ', '∴': '\\therefore ', '∵': '\\because ',
  '°': '^{\\circ}', '⋯': '\\cdots ', '…': '\\ldots ', '⋮': '\\vdots ', '⋱': '\\ddots ',
  '−': '-',
  'α': '\\alpha ', 'β': '\\beta ', 'γ': '\\gamma ', 'δ': '\\delta ',
  'ε': '\\epsilon ', 'ϵ': '\\epsilon ', 'ζ': '\\zeta ', 'η': '\\eta ',
  'θ': '\\theta ', 'ϑ': '\\theta ', 'ι': '\\iota ', 'κ': '\\kappa ',
  'λ': '\\lambda ', 'μ': '\\mu ', 'ν': '\\nu ', 'ξ': '\\xi ', 'π': '\\pi ',
  'ρ': '\\rho ', 'σ': '\\sigma ', 'τ': '\\tau ', 'υ': '\\upsilon ',
  'φ': '\\phi ', 'ϕ': '\\varphi ', 'χ': '\\chi ', 'ψ': '\\psi ', 'ω': '\\omega ',
  'Γ': '\\Gamma ', 'Δ': '\\Delta ', 'Θ': '\\Theta ', 'Λ': '\\Lambda ',
  'Ξ': '\\Xi ', 'Π': '\\Pi ', 'Σ': '\\Sigma ', 'Φ': '\\Phi ', 'Ψ': '\\Psi ', 'Ω': '\\Omega ',
  'ℝ': '\\mathbb{R}', 'ℕ': '\\mathbb{N}', 'ℤ': '\\mathbb{Z}', 'ℚ': '\\mathbb{Q}',
  'ℂ': '\\mathbb{C}', 'ℏ': '\\hbar ',
};

const DELIM_MAP = {
  '(': '(', ')': ')', '[': '[', ']': ']', '{': '\\{', '}': '\\}',
  '|': '|', '‖': '\\|', '∥': '\\|',
  '⟨': '\\langle ', '〈': '\\langle ', '⟩': '\\rangle ', '〉': '\\rangle ',
  '⌊': '\\lfloor ', '⌋': '\\rfloor ', '⌈': '\\lceil ', '⌉': '\\rceil ',
  '': '.',
};

const NARY_MAP = {
  '∑': '\\sum', '∏': '\\prod', '∐': '\\coprod',
  '∫': '\\int', '': '\\int', '∬': '\\iint', '∭': '\\iiint',
  '∮': '\\oint', '∯': '\\oiint',
  '⋃': '\\bigcup', '∪': '\\bigcup', '⋂': '\\bigcap', '∩': '\\bigcap',
  '⋁': '\\bigvee', '∨': '\\bigvee', '⋀': '\\bigwedge', '∧': '\\bigwedge',
};

const FUNCS = new Set([
  'sin', 'cos', 'tan', 'csc', 'sec', 'cot',
  'sinh', 'cosh', 'tanh', 'csch', 'sech', 'coth',
  'arcsin', 'arccos', 'arctan', 'log', 'ln', 'lim',
  'min', 'max', 'det', 'exp', 'gcd', 'arg', 'deg', 'dim', 'hom', 'ker', 'Pr', 'sup', 'inf',
]);

const ACCENT_MAP = {
  '\u0307': '\\dot', '˙': '\\dot', '\u0308': '\\ddot', '¨': '\\ddot',
  '\u20db': '\\dddot', '\u0302': '\\hat', '^': '\\hat',
  '\u030c': '\\check', 'ˇ': '\\check', '\u0301': '\\acute', '´': '\\acute',
  '\u0300': '\\grave', '`': '\\grave', '\u0306': '\\breve', '˘': '\\breve',
  '\u0303': '\\tilde', '~': '\\tilde', '\u0304': '\\bar', '¯': '\\bar',
  '\u20d7': '\\vec', '→': '\\vec',
};

const PR_TAGS = new Set([
  'oMathParaPr', 'rPr', 'fPr', 'sSupPr', 'sSubPr', 'sSubSupPr', 'sPrePr',
  'radPr', 'naryPr', 'dPr', 'funcPr', 'accPr', 'barPr', 'borderBoxPr',
  'boxPr', 'groupChrPr', 'limLowPr', 'limUppPr', 'mPr', 'eqArrPr', 'ctrlPr',
]);

const kid = (el, name) => {
  if (!el) return null;
  for (const c of el.children || []) if (c.localName === name) return c;
  return null;
};
const kids = (el, name) => {
  if (!el) return [];
  const out = [];
  for (const c of el.children || []) if (c.localName === name) out.push(c);
  return out;
};
const mval = (el, dflt = '') => {
  if (!el) return dflt;
  for (const a of el.attributes || []) if (a.localName === 'val') return a.value;
  return dflt;
};
const convertText = (raw, normal = false) => {
  if (normal) return `\\text{${raw}}`;
  let out = '';
  for (const ch of raw) out += CHAR_MAP[ch] ?? ch;
  return out;
};
const wrapBase = (s) => (s.length <= 1 || (s.startsWith('{') && s.endsWith('}')) ? s : `{${s}}`);
const mapFunc = (name) => { const t = name.trim(); return FUNCS.has(t) ? `\\${t} ` : t; };

function renderMatrix(mEl, env = 'matrix') {
  const rows = [];
  for (const mr of kids(mEl, 'mr')) {
    const cells = kids(mr, 'e').map((e) => render(e).trim());
    rows.push(cells.join(' & '));
  }
  return `\\begin{${env}}${rows.join(' \\\\ ')}\\end{${env}}`;
}

function render(el) {
  if (!el) return '';
  const tag = el.localName;
  if (PR_TAGS.has(tag)) return '';
  if (tag === 'oMathPara') {
    return kids(el, 'oMath').map((c) => render(c).trim()).filter(Boolean).join(' \\\\ ');
  }
  if (['oMath', 'e', 'num', 'den', 'sub', 'sup', 'deg', 'lim', 'fName'].includes(tag)) {
    let s = '';
    for (const c of el.children || []) s += render(c);
    return s;
  }
  if (tag === 'r') {
    const rpr = kid(el, 'rPr');
    const normal = !!kid(rpr, 'nor');
    let raw = '';
    for (const c of el.children || []) if (c.localName === 't') raw += c.textContent || '';
    return raw ? convertText(raw, normal) : '';
  }
  if (tag === 't') return convertText(el.textContent || '');
  if (tag === 'f') {
    const fpr = kid(el, 'fPr');
    const ftype = mval(kid(fpr, 'type'), 'bar');
    const num = render(kid(el, 'num')).trim();
    const den = render(kid(el, 'den')).trim();
    if (ftype === 'noBar') return `\\binom{${num}}{${den}}`;
    if (ftype === 'lin' || ftype === 'skw') return `${num}/${den}`;
    return `\\frac{${num}}{${den}}`;
  }
  if (tag === 'sSup') {
    const base = wrapBase(render(kid(el, 'e')).trim());
    const sup = render(kid(el, 'sup')).trim();
    return `${base}^{${sup}}`;
  }
  if (tag === 'sSub') {
    const base = wrapBase(render(kid(el, 'e')).trim());
    const sub = render(kid(el, 'sub')).trim();
    return `${base}_{${sub}}`;
  }
  if (tag === 'sSubSup') {
    const base = wrapBase(render(kid(el, 'e')).trim());
    const sub = render(kid(el, 'sub')).trim();
    const sup = render(kid(el, 'sup')).trim();
    return `${base}_{${sub}}^{${sup}}`;
  }
  if (tag === 'sPre') {
    const sub = render(kid(el, 'sub')).trim();
    const sup = render(kid(el, 'sup')).trim();
    const base = render(kid(el, 'e')).trim();
    let pre = '{}';
    if (sub) pre += `_{${sub}}`;
    if (sup) pre += `^{${sup}}`;
    return `${pre}${base}`;
  }
  if (tag === 'rad') {
    const radpr = kid(el, 'radPr');
    const degHide = mval(kid(radpr, 'degHide'), '') === '1';
    const deg = degHide ? '' : render(kid(el, 'deg')).trim();
    const body = render(kid(el, 'e')).trim();
    return deg ? `\\sqrt[${deg}]{${body}}` : `\\sqrt{${body}}`;
  }
  if (tag === 'nary') {
    const npr = kid(el, 'naryPr');
    const ch = mval(kid(npr, 'chr'), '∫');
    const op = NARY_MAP[ch] ?? (CHAR_MAP[ch] || ch).trim();
    const sub = render(kid(el, 'sub')).trim();
    const sup = render(kid(el, 'sup')).trim();
    const body = render(kid(el, 'e')).trim();
    let res = op;
    if (sub) res += `_{${sub}}`;
    if (sup) res += `^{${sup}}`;
    return body ? `${res} ${body}` : res;
  }
  if (tag === 'd') {
    const dpr = kid(el, 'dPr');
    const beg = mval(kid(dpr, 'begChr'), '(');
    const end = mval(kid(dpr, 'endChr'), ')');
    const sep = mval(kid(dpr, 'sepChr'), '|');
    const es = kids(el, 'e');
    if (es.length === 1) {
      const mEl = kid(es[0], 'm');
      if (mEl && es[0].children.length === 1) {
        const env = { '(': 'pmatrix', '[': 'bmatrix', '{': 'Bmatrix', '|': 'vmatrix', '‖': 'Vmatrix' }[beg];
        if (env) return renderMatrix(mEl, env);
      }
    }
    const lb = DELIM_MAP[beg] ?? beg;
    const rb = DELIM_MAP[end] ?? end;
    const inner = es.map((e) => render(e).trim()).join(sep);
    return `\\left${lb}${inner}\\right${rb}`;
  }
  if (tag === 'func') {
    const fname = mapFunc(render(kid(el, 'fName')));
    const arg = render(kid(el, 'e')).trim();
    return `${fname}${arg}`;
  }
  if (tag === 'acc') {
    const apr = kid(el, 'accPr');
    const ch = mval(kid(apr, 'chr'), '\u0302');
    const cmd = ACCENT_MAP[ch] || '\\hat';
    const body = render(kid(el, 'e')).trim();
    return `${cmd}{${body}}`;
  }
  if (tag === 'bar') {
    const bpr = kid(el, 'barPr');
    const pos = mval(kid(bpr, 'pos'), 'top');
    const body = render(kid(el, 'e')).trim();
    return pos === 'bot' ? `\\underline{${body}}` : `\\overline{${body}}`;
  }
  if (tag === 'limLow') {
    const base = mapFunc(render(kid(el, 'e')).trim()).trim();
    const lim = render(kid(el, 'lim')).trim();
    return `${base}_{${lim}} `;
  }
  if (tag === 'limUpp') {
    const base = render(kid(el, 'e')).trim();
    const lim = render(kid(el, 'lim')).trim();
    return `\\overset{${lim}}{${base}}`;
  }
  if (tag === 'groupChr') {
    const gpr = kid(el, 'groupChrPr');
    const pos = mval(kid(gpr, 'pos'), 'bot');
    const body = render(kid(el, 'e')).trim();
    return pos === 'top' ? `\\overbrace{${body}}` : `\\underbrace{${body}}`;
  }
  if (tag === 'm') return renderMatrix(el, 'matrix');
  if (tag === 'eqArr') {
    const rows = kids(el, 'e').map((e) => render(e).trim()).filter(Boolean);
    return `\\begin{aligned}${rows.join(' \\\\ ')}\\end{aligned}`;
  }
  if (tag === 'borderBox') return `\\boxed{${render(kid(el, 'e')).trim()}}`;
  if (tag === 'box' || tag === 'phant') return render(kid(el, 'e')).trim();
  let s = '';
  for (const c of el.children || []) s += render(c);
  return s;
}

/** Convert an OMML DOM Element (<m:oMath> or <m:oMathPara>) into clean LaTeX. */
export function ommlToLatex(el) {
  if (!el) return '';
  return render(el).replace(/\s+/g, ' ').trim();
}
