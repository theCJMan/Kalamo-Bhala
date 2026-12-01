// Science voice (Chemistry + Physics) for Kalamo Bhala: reading \ce{...} (mhchem) and \pu{...} / units aloud, and the
// free offline rules that turn spoken chemistry and physics into \ce{...} / \pu{...} LaTeX.
// No DOM and no imports outside this folder, so node tests can load it (editor-src/test-scivoice.mjs).
import { NAME_TO_SYMBOL, isElement } from './elements.js';

// ---------- shared: numbers ----------
const SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const DIGIT_WORD = Object.fromEntries(SMALL.slice(0, 10).map((w, i) => [w, String(i)]));
DIGIT_WORD.oh = '0'; DIGIT_WORD.nought = '0';

/** "nine point eight" -> "9.8", "twenty three" -> "23", "one comma five" -> "1,5". Other words stay as they are. */
export function numberWords(text) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const out = [];
  let i = 0;
  const isNumWord = (w) => SMALL.includes(w) || w in TENS || w === 'hundred' || w === 'thousand';
  while (i < words.length) {
    const w = words[i].toLowerCase();
    if (!isNumWord(w)) { out.push(words[i]); i++; continue; }
    let total = 0, cur = 0;
    while (i < words.length && isNumWord(words[i].toLowerCase())) {
      const x = words[i].toLowerCase();
      if (x === 'hundred') cur = (cur || 1) * 100;
      else if (x === 'thousand') { total += (cur || 1) * 1000; cur = 0; }
      else if (x in TENS) cur += TENS[x];
      else {
        const n = SMALL.indexOf(x);
        if (cur % 10 === 0 && cur >= 20 && n < 10) cur += n;
        else if (cur && n < 10 && (cur % 10 !== 0 || cur < 20)) { out.push(String(total + cur)); total = 0; cur = n; }   // "two three" = 2 3
        else cur += n;
      }
      i++;
    }
    let num = String(total + cur);
    const sep = (words[i] || '').toLowerCase();
    if ((sep === 'point' || sep === 'comma') && i + 1 < words.length && ((words[i + 1].toLowerCase() in DIGIT_WORD) || /^\d+$/.test(words[i + 1]))) {
      i++;
      let frac = '';
      while (i < words.length && ((words[i].toLowerCase() in DIGIT_WORD) || /^\d+$/.test(words[i]))) {
        frac += /^\d+$/.test(words[i]) ? words[i] : DIGIT_WORD[words[i].toLowerCase()];
        i++;
      }
      num += (sep === 'comma' ? ',' : '.') + frac;
    }
    out.push(num);
  }
  // digits already written: "9 point 8" -> 9.8
  return out.join(' ').replace(/\b(\d+)\s+(point|comma)\s+(\d+)\b/gi, (m, a, s, b) => a + (s.toLowerCase() === 'comma' ? ',' : '.') + b);
}

/** How a number is said: a decimal comma is read as "comma" (South African style); a leading minus as "negative". */
function sayNumber(n) {
  let s = String(n).trim().replace(/−/g, '-').replace(/\s+/g, '');
  const neg = s.startsWith('-');
  if (neg || s.startsWith('+')) s = s.slice(1);
  s = s.replace(/(\d),(\d)/g, '$1 comma $2');
  return (neg ? 'negative ' : '') + s;
}

// ---------- units ----------
// symbol -> [singular, plural]
const UNITS = {
  m: ['metre', 'metres'], s: ['second', 'seconds'], g: ['gram', 'grams'], L: ['litre', 'litres'], l: ['litre', 'litres'],
  mol: ['mole', 'moles'], N: ['newton', 'newtons'], J: ['joule', 'joules'], W: ['watt', 'watts'], Pa: ['pascal', 'pascals'],
  V: ['volt', 'volts'], A: ['ampere', 'amperes'], 'Ω': ['ohm', 'ohms'], C: ['coulomb', 'coulombs'], K: ['kelvin', 'kelvins'],
  '°C': ['degree Celsius', 'degrees Celsius'], '°': ['degree', 'degrees'], Hz: ['hertz', 'hertz'], eV: ['electronvolt', 'electronvolts'],
  T: ['tesla', 'teslas'], F: ['farad', 'farads'], Wb: ['weber', 'webers'], h: ['hour', 'hours'], min: ['minute', 'minutes'],
  atm: ['atmosphere', 'atmospheres'], M: ['molar', 'molar'], u: ['atomic mass unit', 'atomic mass units'], '%': ['percent', 'percent'],
  Da: ['dalton', 'daltons'], cd: ['candela', 'candelas'], rad: ['radian', 'radians'],
};
const PREFIX = { T: 'tera', G: 'giga', M: 'mega', k: 'kilo', h: 'hecto', d: 'deci', c: 'centi', m: 'milli', 'µ': 'micro', 'μ': 'micro', u: 'micro', n: 'nano', p: 'pico' };

/** One unit symbol ("kJ", "dm", "µF", "°C") -> [singular, plural], or null when it is not a unit. */
function unitWords(sym) {
  sym = sym.replace(/^\\Omega$/, 'Ω').replace(/^\\mu/, 'µ').replace(/^\\degree$|^\^\\circ$/, '°');
  if (UNITS[sym]) return UNITS[sym];
  const p = sym[0], rest = sym.slice(1);
  if (PREFIX[p] && rest && UNITS[rest] && !['%', '°', '°C'].includes(rest)) {
    const [one, many] = UNITS[rest];
    return [PREFIX[p] + one, PREFIX[p] + many];
  }
  return null;
}

const POWER = (e) => (e === 2 ? ' squared' : e === 3 ? ' cubed' : ` to the power of ${e < 0 ? 'negative ' + -e : e}`);

/** Parse a unit string ("m.s^-2", "kJ/mol", "N m^2 kg^-2", "kJ·mol⁻¹") -> [{sym, exp}] or null when a part is not a unit. */
export function parseUnits(str) {
  let s = String(str || '').trim();
  if (!s) return null;
  s = s.replace(/\\cdot|·|⋅|\\,|\\;|\\ |~|\*/g, '.').replace(/\\Omega/g, 'Ω').replace(/\\mu\s*/g, 'µ').replace(/\^\\circ|\\degree|\\circ/g, '°')
    .replace(/⁻/g, '^-').replace(/[¹²³⁴]/g, (c) => ({ '¹': '1', '²': '2', '³': '3', '⁴': '4' }[c]))
    .replace(/\s*\^\s*/g, '^')
    .replace(/\^\s*-?\s*\{?\s*(-?\d+)\s*\}?/g, (m, e) => (m.includes('-') && !e.startsWith('-') ? '^-' + e : '^' + e))
    .replace(/\\text\{([^}]*)\}|\\mathrm\{([^}]*)\}/g, (m, a, b) => a ?? b);
  const groups = s.split('/');
  const out = [];
  for (let gi = 0; gi < groups.length; gi++) {
    const parts = groups[gi].split(/[.\s]+/).filter(Boolean);
    if (!parts.length) return null;
    for (const part of parts) {
      const m = /^(°C|°|%|Ω|[A-Za-zµμ]+(?:Ω)?)(?:\^(-?\d+)|(-?\d+))?$/.exec(part);
      if (!m) return null;
      const w = unitWords(m[1]);
      if (!w) return null;
      let exp = Number(m[2] ?? m[3] ?? 1);
      if (gi > 0) exp = -exp;
      out.push({ sym: m[1], exp, words: w });
    }
  }
  return out;
}

/** "m.s^-2" -> "metres per second squared"; plural=false for exactly one ("1 metre"). Returns null if not units. */
export function unitsToSpoken(str, plural = true) {
  const us = parseUnits(str);
  if (!us) return null;
  const top = us.filter((u) => u.exp > 0), bottom = us.filter((u) => u.exp < 0);
  const words = top.map((u, i) => (i === top.length - 1 && plural ? u.words[1] : u.words[0]) + (u.exp !== 1 ? POWER(u.exp) : ''));
  const per = bottom.map((u) => 'per ' + u.words[0] + (u.exp !== -1 ? POWER(-u.exp) : ''));
  return [...words, ...per].join(' ');
}

const NUMBER_RE = /^\s*([-+−]?\s*\d[\d\s]*(?:[.,]\d+)?(?:\s*[eE]\s*[-+−]?\d+)?(?:\s*(?:\\times|\\cdot|x|×)\s*10\s*\^\s*\{?\s*[-+−]?\d+\s*\}?)?)/;

function sayQuantityNumber(num) {
  const m = /^(.*?)(?:\s*[eE]\s*([-+−]?\d+)|\s*(?:\\times|\\cdot|x|×)\s*10\s*\^\s*\{?\s*([-+−]?\d+)\s*\}?)?$/.exec(num.trim());
  const mant = m[1].replace(/\s+/g, '');
  const exp = m[2] ?? m[3];
  let s = sayNumber(mant);
  if (exp != null) s += ' times 10 to the power of ' + sayNumber(exp);
  return s;
}

/** \pu{...} contents -> spoken words: "9,8 m.s^-2" -> "9 comma 8 metres per second squared". */
export function puToSpoken(src) {
  const s = String(src || '').trim();
  const m = NUMBER_RE.exec(s);
  if (!m) return unitsToSpoken(s) ?? s;
  const num = m[1];
  const rest = s.slice(m[0].length).trim();
  const one = /^[+]?1$/.test(num.replace(/\s+/g, ''));
  const units = rest ? (unitsToSpoken(rest, !one) ?? rest) : '';
  return (sayQuantityNumber(num) + (units ? ' ' + units : '')).trim();
}

/**
 * Units written as maths (not \pu): "9.8\ \text{m.s}^{-2}", "120\,\mathrm{kJ\cdot mol^{-1}}", "5\ \Omega".
 * Each is replaced by keep(spoken words) (the caller's placeholder), so later rules do not touch the words.
 */
export function mathUnitsToSpoken(latex, keep) {
  const NUM = String.raw`(-?\d+(?:[.,]\d+)?(?:\s*\\times\s*10\^\{?-?\d+\}?)?)`;
  const GAP = String.raw`(?:\s|\\[ ,;:!]|~)*`;
  const UNIT = String.raw`\\(?:text|mathrm|textrm|rm)\s*\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}((?:\s*\^\s*(?:\{[^}]*\}|-?\d))?(?:\s*(?:\\cdot|\\,|\.|\s)\s*\\(?:text|mathrm)\{[^}]*\}(?:\s*\^\s*(?:\{[^}]*\}|-?\d))?)*)`;
  let s = String(latex);
  s = s.replace(new RegExp(NUM + GAP + UNIT, 'g'), (m, num, u1, tail) => {
    const unitStr = (u1 + ' ' + (tail || '')).replace(/\\(?:text|mathrm)\{([^}]*)\}/g, '$1');
    const spoken = unitsToSpoken(unitStr, num.replace(/\s/g, '') !== '1');
    return spoken ? keep(sayQuantityNumber(num) + ' ' + spoken) : m;
  });
  s = s.replace(new RegExp(NUM + GAP + String.raw`(\\Omega|\\mu\s*\\(?:text|mathrm)\{[A-Za-z]+\}|°C|\^\\circ\s*\\?(?:text\{)?C\}?)`, 'g'), (m, num, u) => {
    const unit = u.startsWith('\\Omega') ? 'Ω' : u.startsWith('\\mu') ? 'µ' + /\{([A-Za-z]+)\}/.exec(u)[1] : '°C';
    const spoken = unitsToSpoken(unit, num !== '1');
    return spoken ? keep(sayQuantityNumber(num) + ' ' + spoken) : m;
  });
  return s;
}

// ---------- chemistry: \ce{...} -> spoken ----------
/** "Cl" -> "C L": symbols are read letter by letter, as teachers read them on the board. */
const spell = (sym) => sym.split('').map((c) => c.toUpperCase()).join(' ');

const STATES = { aq: 'aqueous', s: 'solid', l: 'liquid', g: 'gas', sln: 'solution', cr: 'crystal' };
const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8 };

function sayCharge(c) {
  const m = /^\s*([+-]?)(\d*)([+-]?)\s*$/.exec(c);
  if (!m) return null;
  const sign = m[3] || m[1];
  if (!sign) return m[2] ? m[2] : null;
  return (m[2] ? m[2] + ' ' : '') + (sign === '+' ? 'plus' : 'minus');
}

function sayCoefficient(c) {
  if (c === '1/2') return 'one half';
  const f = /^(\d+)\/(\d+)$/.exec(c);
  return f ? `${f[1]} over ${f[2]}` : sayNumber(c);
}

/** One species: "2H2O(l)", "SO4^2-", "Fe^3+", "^{14}_{6}C", "CuSO4*5H2O", "e-". */
function speciesToSpoken(sp) {
  const out = [];
  let i = 0;
  const s = sp.replace(/·|\./g, (c, k) => (/\d|[A-Z(]/.test(sp[k + 1] || '') && k > 0 ? '*' : c));
  const coef = /^(\d+\/\d+|\d+(?:[.,]\d+)?)(?=[A-Z(\[^e]|\s*$)/.exec(s);
  if (coef && coef[1].length < s.length) { out.push(sayCoefficient(coef[1])); i = coef[1].length; }
  // isotope: ^{14}_{6}C, ^{14}C, ^14C
  const iso = /^\^\{?(\d+)\}?(?:_\{?(-?\d+)\}?)?([A-Z][a-z]?|e|n|p)/.exec(s.slice(i));
  if (iso) {
    const sym = iso[3];
    const name = sym === 'e' ? 'e' : sym === 'n' ? 'n' : sym === 'p' ? 'p' : spell(sym);
    out.push(`${name} ${iso[1]}` + (iso[2] != null ? `, atomic number ${sayNumber(iso[2])},` : ''));
    i += iso[0].length;
  }
  while (i < s.length) {
    const rest = s.slice(i);
    let m;
    if ((m = /^e(?:\^?-|\^\{-\})(?![a-z])/.exec(rest)) || (m = /^e$/.exec(rest))) { out.push(coef && coef[1] !== '1' && i === coef[1].length ? 'electrons' : 'electron'); i += m[0].length; continue; }
    if ((m = /^\((aq|s|l|g|sln|cr)\)/.exec(rest))) { out.push(STATES[m[1]]); i += m[0].length; continue; }
    if ((m = /^[A-Z][a-z]?/.exec(rest))) {
      let sym = m[0];
      if (sym.length === 2 && !isElement(sym) && isElement(sym[0])) sym = sym[0];
      out.push(spell(sym));
      i += sym.length;
      continue;
    }
    if ((m = /^\^\{([^}]*)\}|^\^([IVX]+|\d*[+-]|\d+)/.exec(rest))) {
      const c = (m[1] ?? m[2]).trim();
      if (ROMAN[c]) out.push(`oxidation number ${ROMAN[c]}`);
      else out.push(sayCharge(c) ?? c);
      i += m[0].length;
      continue;
    }
    if ((m = /^_\{([^}]*)\}|^_(\d+)/.exec(rest))) { out.push(m[1] ?? m[2]); i += m[0].length; continue; }
    if ((m = /^(\d+)([+-])$/.exec(rest)) || (m = /^(\d+)([+-])(?=\()/.exec(rest))) {
      // a charge written straight after a formula: Ca2+, SO42- is not mhchem, but Fe3+ and Ca2+ are
      out.push(`${m[1]} ${m[2] === '+' ? 'plus' : 'minus'}`); i += m[0].length; continue;
    }
    if ((m = /^\d+(?:[.,]\d+)?/.exec(rest))) { out.push(m[0]); i += m[0].length; continue; }
    if ((m = /^[+-](?=$|\(|\s)/.exec(rest))) { out.push(m[0] === '+' ? 'plus' : 'minus'); i += 1; continue; }
    if (rest[0] === '*') { out.push('dot'); i++; continue; }
    if (rest[0] === '(') { out.push('open bracket'); i++; continue; }
    if (rest[0] === ')') { out.push('close bracket'); i++; continue; }
    if (rest[0] === '[') { out.push('open square bracket'); i++; continue; }
    if (rest[0] === ']') { out.push('close square bracket'); i++; continue; }
    if (rest[0] === '-') { out.push('single bond'); i++; continue; }
    if (rest[0] === '=') { out.push('double bond'); i++; continue; }
    if (rest[0] === '#') { out.push('triple bond'); i++; continue; }
    if ((m = /^[a-z]+/.exec(rest))) { out.push(m[0]); i += m[0].length; continue; }
    i++;
  }
  return out.join(' ');
}

/** Words of an arrow's condition ("\Delta", "Pt", "{catalyst Pt}", "\text{heat}"). */
function conditionToSpoken(c) {
  let s = String(c || '').replace(/^\{|\}$/g, '').replace(/\\text\{([^}]*)\}|\\mathrm\{([^}]*)\}/g, (m, a, b) => a ?? b)
    .replace(/\$([^$]*)\$/g, '$1').replace(/\\Delta|Δ/g, 'heat').replace(/\\circ/g, 'degrees');
  s = s.split(/\s+/).filter(Boolean).map((w) => (/^[A-Z][A-Za-z0-9()+-]*$/.test(w) && w.length <= 12 && /^[A-Z]/.test(w) && validFormula(w) ? speciesToSpoken(w) : w)).join(' ');
  return s.trim();
}

function validFormula(w) {
  const syms = w.match(/[A-Z][a-z]?/g) || [];
  return syms.length > 0 && syms.every((x) => isElement(x) || (x.length === 2 && isElement(x[0])));
}

const ARROWS = [
  ['<=>>', 'is in equilibrium with'], ['<<=>', 'is in equilibrium with'], ['<-->', 'is in equilibrium with'], ['<=>', 'is in equilibrium with'],
  ['<->', 'is in resonance with'], ['->', 'yields'], ['<-', 'is formed from'], ['→', 'yields'], ['⇌', 'is in equilibrium with'], ['=', 'yields'],
];
const ARROW_RE = /(<=>>|<<=>|<-->|<=>|<->|->|<-|→|⇌|(?<=\s)=(?=\s))((?:\[(?:[^\[\]{}]|\{[^}]*\})*\])*)/g;

/** \ce{...} contents -> spoken words: "2H2 + O2 -> 2H2O" -> "2 H 2 plus O 2 yields 2 H 2 O". */
export function ceToSpoken(src) {
  const s = String(src || '').replace(/\\text\{([^}]*)\}|\\mathrm\{([^}]*)\}/g, (m, a, b) => a ?? b).replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const pieces = [];
  let last = 0;
  for (const m of s.matchAll(ARROW_RE)) {
    pieces.push(sideToSpoken(s.slice(last, m.index)));
    let words = ARROWS.find(([a]) => a === m[1])[1];
    const conds = [...(m[2] || '').matchAll(/\[((?:[^\[\]{}]|\{[^}]*\})*)\]/g)].map((c) => conditionToSpoken(c[1])).filter(Boolean);
    if (conds.length) words += ', with ' + conds.join(' and ') + ',';
    pieces.push(words);
    last = m.index + m[0].length;
  }
  pieces.push(sideToSpoken(s.slice(last)));
  return pieces.filter(Boolean).join(' ').replace(/\s+/g, ' ').replace(/,\s*$/, '').trim();
}

function sideToSpoken(side) {
  return side.trim().split(/\s+/).filter(Boolean).map((w) => (
    w === '+' ? 'plus' : w === '^' ? 'gas given off' : w === 'v' ? 'precipitate' : (w === '*' || w === '.' || w === '·') ? 'dot' : speciesToSpoken(w)
  )).join(' ');
}

// ---------- voice to chemistry: spoken words -> \ce{...} ----------
const LETTER_WORDS = {
  ay: 'a', bee: 'b', be: 'b', see: 'c', sea: 'c', cee: 'c', dee: 'd', ee: 'e', eff: 'f', ef: 'f', gee: 'g', aitch: 'h', haitch: 'h',
  eye: 'i', jay: 'j', kay: 'k', ell: 'l', el: 'l', em: 'm', en: 'n', oh: 'o', pee: 'p', pea: 'p', queue: 'q', cue: 'q', are: 'r', ar: 'r',
  ess: 's', es: 's', tee: 't', tea: 't', you: 'u', vee: 'v', ex: 'x', why: 'y', zed: 'z', zee: 'z',
};
// Two-letter symbols that win over two separate one-letter elements ("C U" = copper, not carbon + uranium)
const PREFER_PAIR = new Set(['Cu', 'Pb', 'Sn', 'Ni', 'Si', 'Bi', 'Sb', 'Cs']);
const ANIONS = { chloride: 'Cl', oxide: 'O', sulphide: 'S', sulfide: 'S', bromide: 'Br', iodide: 'I', fluoride: 'F', nitride: 'N', hydride: 'H' };
const GROUPS = { sulphate: 'SO4', sulfate: 'SO4', nitrate: 'NO3', carbonate: 'CO3', hydroxide: 'OH', ammonium: 'NH4', phosphate: 'PO4',
  water: 'H2O', ammonia: 'NH3', methane: 'CH4', ethanol: 'C2H5OH', glucose: 'C6H12O6' };
const PHRASES = [
  [/\b(?:is\s+)?in\s+equilibrium\s+with\b|\bequilibrium\s+arrow\b|\breversible\s+arrow\b|\bdouble\s+arrow\b|\bequilibrium\b/g, ' <=> '],
  [/\breacts?\s+to\s+(?:form|give|produce)\b|\b(?:yields?|gives?|produces?|forms?|goes\s+to|arrow)\b/g, ' -> '],
  [/\b(?:gas\s+(?:is\s+)?(?:given\s+off|evolved|released)|given\s+off|bubbles\s+off)\b/g, ' ^ '],
  [/\b(?:as\s+a\s+)?precipitates?\b/g, ' v '],
  [/\bcarbon\s+dioxide\b/g, ' CO2 '], [/\bcarbon\s+monoxide\b/g, ' CO '], [/\bsulph?f?ur\s+dioxide\b/g, ' SO2 '],
  [/\bopen(?:ing)?\s+brackets?\b|\bbrackets?\s+open\b|\bleft\s+bracket\b/g, ' ( '],
  [/\bclos(?:e|ing)\s+brackets?\b|\bbrackets?\s+close\b|\bright\s+bracket\b/g, ' ) '],
  [/\b(?:an?\s+)?half\b|\bone\s+half\b/g, ' 1/2 '],
  [/\bdouble\s+you\b/g, ' w '],
];

/** Letters spoken one by one ("c l", "n a") -> element symbols; warnings for letters that make no element. */
function lettersToSymbols(run, warnings) {
  const out = [];
  for (let i = 0; i < run.length; i++) {
    const a = run[i].toUpperCase(), b = run[i + 1];
    const two = b ? a + b.toLowerCase() : '';
    if (two && isElement(two) && (!isElement(a) || !isElement(b.toUpperCase()) || PREFER_PAIR.has(two))) { out.push(two); i++; continue; }
    if (isElement(a)) { out.push(a); continue; }
    warnings.push(`"${run[i]}" is not an element symbol`);
  }
  return out;
}

const FORMULA_TOKEN = /^\d*(?:\(?[A-Z][a-z]?\d*\)?\d*)+(?:\^?\d*[+-])?$/;

/** Spoken chemistry -> { latex: "\\ce{...}", warnings: [] }, free and offline. */
export function spokenToChemOffline(spoken) {
  const warnings = [];
  let s = ' ' + String(spoken || '').replace(/[,;:!?]|\.(?!\d)/g, ' ') + ' ';
  // formulas the dictation already wrote (H2O, CO2, NaCl, Fe3+): kept as they are when every symbol exists
  const kept = [];
  s = s.replace(/\S+/g, (w) => {
    if (FORMULA_TOKEN.test(w) && (/\d/.test(w) || (w.match(/[A-Z]/g) || []).length >= 2) && validFormula(w) && (w.match(/[A-Z][a-z]?/g) || []).every(isElement)) {
      kept.push(w); return ` zk${String.fromCharCode(97 + kept.length - 1)} `;
    }
    return w;
  });
  s = s.replace(/(^|\s)\+(?=\s|$)/g, ' plus ').replace(/→/g, ' -> ').replace(/⇌/g, ' <=> ');
  s = s.toLowerCase();
  for (const [re, rep] of PHRASES) s = s.replace(re, rep);
  s = s.replace(/\bwith\s+(?:heat|heating)\b|\bheated\b|\bon\s+heating\b/g, ' [heat] ');
  s = s.replace(/\b(?:with\s+)?(?:a\s+)?catalyst\s+(\S+)/g, ' [cat:$1] ');
  s = numberWords(s);
  const tokens = s.split(/\s+/).filter(Boolean);
  const parts = [];       // finished species and operators
  let sp = '';             // the species being built
  let lastNum = null;      // the last number put into sp (it may turn out to be a charge)
  let letters = [];
  const flushLetters = () => { if (letters.length) { sp += lettersToSymbols(letters, warnings).join(''); letters = []; lastNum = null; } };
  const flush = () => { flushLetters(); if (sp) parts.push(sp); sp = ''; lastNum = null; };
  const isEnd = (t) => t == null || ['->', '<=>', '^', 'v', 'plus', 'and', '[heat]'].includes(t) || /^\[cat:/.test(t) || ['aqueous', 'solid', 'liquid', 'gas', 'gaseous', 'ion', 'ions'].includes(t);
  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k], next = tokens[k + 1];
    if (/^zk[a-z]$/.test(t)) { flushLetters(); sp += kept[t.charCodeAt(2) - 97]; lastNum = null; continue; }
    if (t === '->' || t === '<=>') { flush(); parts.push(t); continue; }
    if (t === '[heat]' || /^\[cat:/.test(t)) {
      const cond = t === '[heat]' ? '\\Delta' : catalyst(t.slice(5, -1), warnings);
      flush();
      if (parts[parts.length - 1] === '->' || parts[parts.length - 1] === '<=>') parts[parts.length - 1] += `[${cond}]`;
      else parts.push(`->[${cond}]`);
      continue;
    }
    if (t === '^' || t === 'v') { flush(); parts.push(t); continue; }
    if (t === 'plus' || t === 'minus' || t === 'positive' || t === 'negative') {
      const sign = (t === 'plus' || t === 'positive') ? '+' : '-';
      flushLetters();
      const charge = sp && (sign === '-' || isEnd(next) || next === 'plus');
      if (charge) {
        if (lastNum != null && sp.endsWith(lastNum)) { sp = sp.slice(0, -lastNum.length) + `^{${lastNum}${sign}}`; }
        else sp += `^${sign}`;
        lastNum = null;
        if (next === 'ion' || next === 'ions') k++;
        continue;
      }
      if (sign === '+') { flush(); parts.push('+'); continue; }
      warnings.push('"minus" with nothing before it'); continue;
    }
    if (t === 'and') { flush(); parts.push('+'); continue; }
    if (t === 'aqueous' || t === 'solid' || t === 'liquid' || t === 'gas' || t === 'gaseous') {
      flushLetters(); sp += `(${{ aqueous: 'aq', solid: 's', liquid: 'l', gas: 'g', gaseous: 'g' }[t]})`; lastNum = null; continue;
    }
    if (t === 'dot' || t === 'times' || t === 'hydrate') { flushLetters(); sp += '*'; lastNum = null; continue; }
    if (t === '(' || t === ')') { flushLetters(); sp += t; lastNum = null; continue; }
    if (t === 'electron' || t === 'electrons') { flushLetters(); sp += 'e-'; lastNum = null; continue; }
    if (/^\d+(?:\/\d+)?$/.test(t)) { flushLetters(); sp += t; lastNum = t; continue; }
    if (NAME_TO_SYMBOL[t] || ANIONS[t] || GROUPS[t]) { flushLetters(); sp += NAME_TO_SYMBOL[t] || ANIONS[t] || GROUPS[t]; lastNum = null; continue; }
    const letter = LETTER_WORDS[t] || (/^[a-z]$/.test(t) ? t : null);
    if (letter) { letters.push(letter); continue; }
    if (/^[a-z]{2}$/.test(t) && isElement(t[0].toUpperCase() + t[1])) { flushLetters(); sp += t[0].toUpperCase() + t[1]; lastNum = null; continue; }   // "cl", "na" heard as one word
    if (['ion', 'ions', 'the', 'of', 'a', 'an', 'charge', 'with', 'sub', 'subscript', 'formula', 'chemical', 'equation'].includes(t)) continue;
    warnings.push(`"${t}" was not understood`);
  }
  flush();
  const body = parts.join(' ').replace(/\s+/g, ' ').trim();
  return { latex: body ? `\\ce{${body}}` : '', warnings };
}

function catalyst(word, warnings) {
  const w = word.toLowerCase();
  if (NAME_TO_SYMBOL[w]) return NAME_TO_SYMBOL[w];
  if (/^zk[a-z]$/.test(w)) return w;
  warnings.push(`catalyst "${word}" is not an element name`);
  return word;
}

// ---------- voice to physics: spoken words -> LaTeX with \pu{...} and \vec{...} ----------
// spoken unit word (singular or plural) -> symbol
const UNIT_WORDS = {};
for (const [sym, [one, many]] of Object.entries(UNITS)) {
  if (['l', 'M', 'u', '°', '%', 'cd', 'rad', 'Da'].includes(sym)) continue;
  UNIT_WORDS[one.toLowerCase()] = sym; UNIT_WORDS[many.toLowerCase()] = sym;
}
Object.assign(UNIT_WORDS, { meter: 'm', meters: 'm', liter: 'L', liters: 'L', amp: 'A', amps: 'A', 'electron volt': 'eV', 'electron volts': 'eV',
  degree: '°', degrees: '°', percent: '%', 'per cent': '%', 'degrees celsius': '°C', 'degree celsius': '°C', 'degrees centigrade': '°C', ohm: 'Ω', ohms: 'Ω' });
const PREFIX_WORDS = { tera: 'T', giga: 'G', mega: 'M', kilo: 'k', hecto: 'h', deci: 'd', centi: 'c', milli: 'm', micro: 'µ', nano: 'n', pico: 'p' };

/** "kilojoules" -> "kJ", "decimetres" -> "dm"; null when not a unit word. */
function unitWord(w) {
  w = w.toLowerCase();
  if (UNIT_WORDS[w]) return UNIT_WORDS[w];
  for (const [p, sym] of Object.entries(PREFIX_WORDS)) {
    if (w.startsWith(p) && UNIT_WORDS[w.slice(p.length)] && !['°', '°C', '%'].includes(UNIT_WORDS[w.slice(p.length)])) return sym + UNIT_WORDS[w.slice(p.length)];
  }
  return null;
}

/** Read a unit phrase from words[i...]: "metres per second squared" -> { unit: "m.s^-2", end }. */
function readUnitPhrase(words, i) {
  const parts = [];
  let per = false, k = i;
  while (k < words.length) {
    let w = words[k].toLowerCase();
    if (w === 'per') { if (!parts.length && k === i) break; per = true; k++; continue; }
    let sym = null, used = 1;
    if (k + 1 < words.length && UNIT_WORDS[(w + ' ' + words[k + 1]).toLowerCase()]) { sym = UNIT_WORDS[(w + ' ' + words[k + 1]).toLowerCase()]; used = 2; }
    else if (k + 1 < words.length && PREFIX_WORDS[w] && unitWord(words[k + 1])) { sym = PREFIX_WORDS[w] + unitWord(words[k + 1]); used = 2; }   // "kilo joules"
    else sym = unitWord(w);
    if (!sym) break;
    k += used;
    let exp = 1;
    const nx = (words[k] || '').toLowerCase();
    if (nx === 'squared') { exp = 2; k++; } else if (nx === 'cubed') { exp = 3; k++; }
    if (per) exp = -exp;
    parts.push(exp === 1 ? sym : `${sym}^${exp}`);
    per = false;
  }
  if (!parts.length) return null;
  return { unit: parts.join('.'), end: k };
}

/** Spoken physics -> { latex, warnings }: quantities become \pu{...}, "vector F" \vec{F}, "delta x" \Delta x. */
export function spokenToPhysicsOffline(spoken, mathsOffline = (x) => x) {
  const warnings = [];
  const keep = [];
  const hold = (latex) => { keep.push(latex); return ` zq${String.fromCharCode(97 + keep.length - 1)} `; };
  let s = numberWords(String(spoken || '').replace(/[,;!?]|\.(?!\d)/g, ' '));
  // digits said one by one ("two eight five") are one number; "minus" before a number makes it negative
  s = s.replace(/\b\d(?: \d)+\b(?![.,]\d)/g, (m) => m.replace(/ /g, ''));
  s = s.replace(/(^|=|\bequals\s+|\bis\s+)\s*(?:minus|negative)\s+(\d)/gi, '$1 -$2');
  // "6.67 times 10 to the power of minus 11" -> 6.67e-11 (one number, so a unit after it belongs to it)
  s = s.replace(/(\d+(?:[.,]\d+)?)\s+(?:times|x)\s+10\s+to\s+the\s+(?:power\s+(?:of\s+)?)?(minus|negative)?\s*(\d+)/gi,
    (m, a, neg, e) => `${a}e${neg ? '-' : ''}${e}`);
  const words = s.split(/\s+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (/^-?\d+(?:[.,]\d+)?(?:e-?\d+)?$/.test(w)) {
      const u = readUnitPhrase(words, i + 1);
      if (u) {
        out.push(hold(`\\pu{${w.replace(/e(-?\d+)$/, ' \\times 10^{$1}')} ${u.unit}}`.replace(/\{(\S+) \\times 10\^\{(-?\d+)\} /, '{$1e$2 ')));
        i = u.end - 1; continue;
      }
      if (/e-?\d+$/.test(w)) { out.push(hold(w.replace(/e(-?\d+)$/, ' \\times 10^{$1}'))); continue; }
    }
    const lw = w.toLowerCase();
    if (lw === 'vector' && words[i + 1]) { out.push(hold(`\\vec{${words[i + 1]}}`)); i++; continue; }
    if ((lw === 'delta' || lw === 'change') && words[i + 1]) {
      if (lw === 'change' && (words[i + 1] || '').toLowerCase() === 'in') i++;
      out.push(hold('\\Delta ' + words[i + 1]));
      i++; continue;
    }
    if (/^[a-zA-Z]$/.test(w) && /^(net|initial|final|i|f|max|ave|average)$/i.test(words[i + 1] || '')) {
      const sub = { initial: 'i', final: 'f', average: 'ave' }[words[i + 1].toLowerCase()] || words[i + 1].toLowerCase();
      if (!/^(i|f)$/.test(sub) || /^(v|u|x|E|p)$/i.test(w)) { out.push(hold(`${w}_{${sub}}`)); i++; continue; }
    }
    if (lw === 'ohm' || lw === 'ohms') { out.push(hold('\\Omega')); continue; }
    if (/^[A-Z]$/.test(w)) { out.push(hold(w)); continue; }   // capitals keep their case (V, F, W, E)
    out.push(w);
  }
  let rest = mathsOffline(out.join(' '));
  rest = rest.replace(/zq([a-z])/g, (m, c) => keep[c.charCodeAt(0) - 97]);
  return { latex: rest.replace(/\s+/g, ' ').trim(), warnings };
}

/** The AI instructions for each subject (used by mathvoice.js; kept here so the node tests can check them). */
export const AI_SYSTEM = {
  maths: 'You turn dictated spoken mathematics into LaTeX for KaTeX. Reply with the LaTeX only: no $ signs, no code fences, no words or explanations. South African school notation (CAPS): decimal comma allowed, \\hat{A}_1 for angles.',
  chemistry: 'You turn dictated spoken chemistry into a chemical formula or equation written with the mhchem extension for KaTeX. Wrap chemistry in \\ce{...} (for example \\ce{2H2 + O2 -> 2H2O}); states (s) (l) (g) (aq); charges with ^ (\\ce{SO4^2-}, \\ce{Fe^3+}); -> for a reaction, <=> for equilibrium; ->[\\Delta] for heat, ->[Pt] for a catalyst; quantities with units as \\pu{...}. Reply with the LaTeX only: no $ signs, no code fences, no words. Use only real element symbols.',
  physics: 'You turn dictated spoken physics into LaTeX for KaTeX. Vectors as \\vec{F}, changes as \\Delta, subscripts as F_{net}, v_i, v_f (South African CAPS notation); every quantity with a unit as \\pu{number unit} with SI unit symbols (\\pu{9,8 m.s^-2}, \\pu{120 kJ.mol^-1}, \\pu{5 \\Omega}). Reply with the LaTeX only: no $ signs, no code fences, no words.',
};

/** The messages for one AI conversion. subject: 'maths' | 'chemistry' | 'physics'. */
export function aiFormulaMessages(spoken, subject = 'maths') {
  const sys = AI_SYSTEM[subject] || AI_SYSTEM.maths;
  return [
    { role: 'system', content: sys },
    { role: 'user', content: `Dictated words:\n"""\n${String(spoken || '').trim().slice(0, 4000)}\n"""` },
  ];
}

/** What a model sent back -> plain LaTeX text (never run: it is only shown in the preview and inserted as text). */
export function cleanAiLatex(text) {
  let s = String(text || '').trim();
  s = s.replace(/^```[a-zA-Z]*\s*\n?|\n?```\s*$/g, '').trim();
  s = s.replace(/^\$\$([\s\S]*)\$\$$/, '$1').replace(/^\$([\s\S]*)\$$/, '$1').replace(/^\\\[([\s\S]*)\\\]$/, '$1').replace(/^\\\(([\s\S]*)\\\)$/, '$1');
  return s.trim().slice(0, 2000);
}

