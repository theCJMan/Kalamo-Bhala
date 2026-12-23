// Spoken-punctuation & safe math/science symbol layer for Kalamo Bhala dictation.
// Converts spoken punctuation words ("comma", "full stop", "new line", "colon", "exclamation",
// "degrees celsius", "plus or minus", "komma", "punt", "dubbelpunt", "nuwe lyn", ...) into actual
// punctuation/symbols with clean spacing and optional sentence-start capitalisation.
//
// WASM-first (window.KalamoWasm.applySpokenPunctuation) with a 1:1 pure-JS mirror so it works
// identically offline on Desktop, Mobile PWA, and the upcoming 100% Desktop PWA.

export const SUPPORTED_PUNCT_LANGS = ['en', 'af', 'nl', 'de', 'fr', 'es', 'pt', 'it', 'zu', 'xh'];

// Kind codes:
// 0 = closing/attaching to previous word (e.g. ",", ".", ":", ";", "!", "?", ")", "°C", "²")
// 1 = opening/attaching to next word (e.g. "(", "[", "{", "\"", "¿", "¡")
// 2 = newline / block break (e.g. "\n", "\n\n", "\n• ")
// 3 = standalone inline symbol (e.g. "+", "−", "±", "×", "÷", "=", "→", "⇌", "—")
// 4 = tight join / no spaces either side (e.g. "-", "/", "\\", "_")
// 5 = smart quote (toggles opening vs closing by quote parity so "quote hello quote" -> "hello")

const RULES_EN = [
  // Line & paragraph breaks
  ['new paragraph', '\n\n', 2],
  ['new-paragraph', '\n\n', 2],
  ['next paragraph', '\n\n', 2],
  ['new line', '\n', 2],
  ['new-line', '\n', 2],
  ['newline', '\n', 2],
  ['next line', '\n', 2],
  ['line break', '\n', 2],
  ['bullet point', '\n• ', 2],
  // Multi-word sentence & clause punctuation
  ['full stop', '.', 0],
  ['decimal point', '.', 4],
  ['exclamation point', '!', 0],
  ['exclamation mark', '!', 0],
  ['question mark', '?', 0],
  ['semi colon', ';', 0],
  ['dot dot dot', '…', 0],
  ['open quotation mark', '"', 1],
  ['close quotation mark', '"', 0],
  ['open double quote', '"', 1],
  ['close double quote', '"', 0],
  ['open quotes', '"', 1],
  ['close quotes', '"', 0],
  ['open quote', '"', 1],
  ['close quote', '"', 0],
  ['end quote', '"', 0],
  ['unquote', '"', 0],
  ['double speech quotes', '"', 5],
  ['double speech quote', '"', 5],
  ['double speech marks', '"', 5],
  ['double speech mark', '"', 5],
  ['double quotes', '"', 5],
  ['double quote', '"', 5],
  ['speech quotes', '"', 5],
  ['speech quote', '"', 5],
  ['speech marks', '"', 5],
  ['speech mark', '"', 5],
  ['quotation marks', '"', 5],
  ['quotation mark', '"', 5],
  ['quotes', '"', 5],
  ['quote', '"', 5],
  ['open single quote', "'", 1],
  ['close single quote', "'", 0],
  ['single quote', "'", 5],
  ['open square brackets', '[', 1],
  ['close square brackets', ']', 0],
  ['open square bracket', '[', 1],
  ['close square bracket', ']', 0],
  ['open curly brackets', '{', 1],
  ['close curly brackets', '}', 0],
  ['open curly bracket', '{', 1],
  ['close curly bracket', '}', 0],
  ['open curly braces', '{', 1],
  ['close curly braces', '}', 0],
  ['open curly brace', '{', 1],
  ['close curly brace', '}', 0],
  ['open braces', '{', 1],
  ['close braces', '}', 0],
  ['open brace', '{', 1],
  ['close brace', '}', 0],
  ['open parentheses', '(', 1],
  ['close parentheses', ')', 0],
  ['open parenthesis', '(', 1],
  ['close parenthesis', ')', 0],
  ['open brackets', '(', 1],
  ['close brackets', ')', 0],
  ['open bracket', '(', 1],
  ['close bracket', ')', 0],
  ['em dash', '—', 3],
  ['em-dash', '—', 3],
  ['m dash', '—', 3],
  ['m-dash', '—', 3],
  ['en dash', '–', 3],
  ['en-dash', '–', 3],
  ['n dash', '–', 3],
  ['n-dash', '–', 3],
  ['forward slash', '/', 4],
  ['back slash', '\\', 4],
  ['vertical bar', '|', 3],
  ['pipe symbol', '|', 3],
  ['pipe sign', '|', 3],
  ['hash sign', '#', 1],
  ['at sign', '@', 4],
  ['percent sign', '%', 0],
  ['percentage sign', '%', 0],
  ['dollar sign', '$', 1],
  ['euro sign', '€', 1],
  ['pound sign', '£', 1],
  ['rand sign', 'R', 1],
  ['copyright sign', '©', 3],
  ['trademark sign', '™', 0],
  ['registered sign', '®', 0],
  // Safe unambiguous Math & Science symbols in prose
  ['equal to or greater than', '≥', 3],
  ['equal or greater than', '≥', 3],
  ['equals or greater than', '≥', 3],
  ['greater than or equal to', '≥', 3],
  ['greater than or equal', '≥', 3],
  ['greater or equal to', '≥', 3],
  ['greater or equal', '≥', 3],
  ['equal to or less than', '≤', 3],
  ['equal or less than', '≤', 3],
  ['equals or less than', '≤', 3],
  ['less than or equal to', '≤', 3],
  ['less than or equal', '≤', 3],
  ['less or equal to', '≤', 3],
  ['less or equal', '≤', 3],
  ['approximately equal to', '≈', 3],
  ['approximately equals', '≈', 3],
  ['not equal to', '≠', 3],
  ['not equals', '≠', 3],
  ['plus or minus', '±', 3],
  ['plus minus', '±', 3],
  ['multiplication sign', '×', 3],
  ['multiply sign', '×', 3],
  ['times sign', '×', 3],
  ['division sign', '÷', 3],
  ['divide sign', '÷', 3],
  ['divided by sign', '÷', 3],
  ['equals sign', '=', 3],
  ['equal sign', '=', 3],
  ['plus sign', '+', 3],
  ['minus sign', '−', 3],
  ['less than sign', '<', 3],
  ['greater than sign', '>', 3],
  ['degrees celsius', '°C', 0],
  ['degree celsius', '°C', 0],
  ['degrees fahrenheit', '°F', 0],
  ['degree fahrenheit', '°F', 0],
  ['degree symbol', '°', 0],
  ['degree sign', '°', 0],
  ['square root symbol', '√', 1],
  ['square root sign', '√', 1],
  ['infinity symbol', '∞', 3],
  ['infinity sign', '∞', 3],
  ['reversible arrow', '⇌', 3],
  ['equilibrium arrow', '⇌', 3],
  ['yields arrow', '→', 3],
  ['right arrow', '→', 3],
  ['left arrow', '←', 3],
  ['therefore symbol', '∴', 3],
  ['therefore sign', '∴', 3],
  ['because symbol', '∵', 3],
  ['because sign', '∵', 3],
  ['angle symbol', '∠', 1],
  ['angle sign', '∠', 1],
  ['perpendicular sign', '⊥', 3],
  ['parallel sign', '∥', 3],
  ['proportional to', '∝', 3],
  ['squared symbol', '²', 0],
  ['cubed symbol', '³', 0],
  ['pi symbol', 'π', 3],
  ['theta symbol', 'θ', 3],
  ['delta symbol', 'Δ', 3],
  ['omega symbol', 'Ω', 3],
  ['ohm symbol', 'Ω', 3],
  ['micro symbol', 'μ', 1],
  ['mu symbol', 'μ', 3],
  ['alpha symbol', 'α', 3],
  ['beta symbol', 'β', 3],
  ['gamma symbol', 'γ', 3],
  ['lambda symbol', 'λ', 3],
  ['sigma symbol', 'Σ', 3],
  // Single-word punctuation
  ['exclamation', '!', 0],
  ['semicolon', ';', 0],
  ['ellipsis', '…', 0],
  ['backslash', '\\', 4],
  ['underscore', '_', 4],
  ['ampersand', '&', 3],
  ['asterisk', '*', 3],
  ['hashtag', '#', 1],
  ['period', '.', 0],
  ['comma', ',', 0],
  ['colon', ':', 0],
  ['hyphen', '-', 4],
  ['dash', '-', 3],
  ['slash', '/', 4],
];

const LANG_EXTRA = {
  af: [
    ['nuwe paragraaf', '\n\n', 2],
    ['nuwe reël', '\n', 2],
    ['nuwe reel', '\n', 2],
    ['nuwe lyn', '\n', 2],
    ['aanhalingsteken oop', '"', 1],
    ['oop aanhalingsteken', '"', 1],
    ['aanhalingsteken toe', '"', 0],
    ['toe aanhalingsteken', '"', 0],
    ['hakie oop', '(', 1],
    ['oop hakie', '(', 1],
    ['hakie toe', ')', 0],
    ['toe hakie', ')', 0],
    ['kleiner of gelyk aan', '≤', 3],
    ['groter of gelyk aan', '≥', 3],
    ['nie gelyk aan', '≠', 3],
    ['grade celsius', '°C', 0],
    ['grade fahrenheit', '°F', 0],
    ['plus minus', '±', 3],
    ['dus teken', '∴', 3],
    ['persentasieteken', '%', 0],
    ['uitroepteken', '!', 0],
    ['vraagteken', '?', 0],
    ['dubbelpunt', ':', 0],
    ['kommapunt', ';', 0],
    ['koppelteken', '-', 4],
    ['aandagstreep', '—', 3],
    ['skuinsstreep', '/', 4],
    ['graadteken', '°', 0],
    ['plusteken', '+', 3],
    ['minusteken', '−', 3],
    ['maalteken', '×', 3],
    ['deelteken', '÷', 3],
    ['gelykteken', '=', 3],
    ['ewewigspyl', '⇌', 3],
    ['regterpyl', '→', 3],
    ['kolpunt', '\n• ', 2],
    ['volpunt', '.', 0],
    ['desimale punt', '.', 4],
    ['komma', ',', 0],
    ['punt', '.', 0],
  ],
  nl: [
    ['nieuwe alinea', '\n\n', 2],
    ['nieuwe regel', '\n', 2],
    ['aanhalingsteken openen', '"', 1],
    ['aanhalingsteken sluiten', '"', 0],
    ['haakje openen', '(', 1],
    ['haakje sluiten', ')', 0],
    ['dubbele punt', ':', 0],
    ['graden celsius', '°C', 0],
    ['uitroepteken', '!', 0],
    ['vraagteken', '?', 0],
    ['puntkomma', ';', 0],
    ['koppelteken', '-', 4],
    ['plusteken', '+', 3],
    ['minteken', '−', 3],
    ['komma', ',', 0],
    ['punt', '.', 0],
  ],
  de: [
    ['neuer absatz', '\n\n', 2],
    ['neue zeile', '\n', 2],
    ['anführungszeichen auf', '"', 1],
    ['anführungszeichen zu', '"', 0],
    ['klammer auf', '(', 1],
    ['klammer zu', ')', 0],
    ['grad celsius', '°C', 0],
    ['ausrufezeichen', '!', 0],
    ['fragezeichen', '?', 0],
    ['doppelpunkt', ':', 0],
    ['strichpunkt', ';', 0],
    ['semikolon', ';', 0],
    ['bindestrich', '-', 4],
    ['gedankenstrich', '—', 3],
    ['prozentzeichen', '%', 0],
    ['pluszeichen', '+', 3],
    ['minuszeichen', '−', 3],
    ['komma', ',', 0],
    ['punkt', '.', 0],
  ],
  fr: [
    ['nouveau paragraphe', '\n\n', 2],
    ['nouvelle ligne', '\n', 2],
    ['à la ligne', '\n', 2],
    ['ouvrez les guillemets', '"', 1],
    ['fermez les guillemets', '"', 0],
    ['ouvrez la parenthèse', '(', 1],
    ['fermez la parenthèse', ')', 0],
    ["point d'interrogation", '?', 0],
    ["point d'exclamation", '!', 0],
    ['point-virgule', ';', 0],
    ['point virgule', ';', 0],
    ['deux-points', ':', 0],
    ['deux points', ':', 0],
    ['degrés celsius', '°C', 0],
    ['signe plus', '+', 3],
    ['signe moins', '−', 3],
    ['pour cent', '%', 0],
    ['virgule', ',', 0],
    ['tiret', '-', 4],
    ['point', '.', 0],
  ],
  es: [
    ['nuevo párrafo', '\n\n', 2],
    ['nueva línea', '\n', 2],
    ['salto de línea', '\n', 2],
    ['signo de interrogación', '?', 0],
    ['abrir interrogación', '¿', 1],
    ['cerrar interrogación', '?', 0],
    ['signo de exclamación', '!', 0],
    ['abrir exclamación', '¡', 1],
    ['cerrar exclamación', '!', 0],
    ['abrir paréntesis', '(', 1],
    ['cerrar paréntesis', ')', 0],
    ['abrir comillas', '"', 1],
    ['cerrar comillas', '"', 0],
    ['punto y coma', ';', 0],
    ['punto final', '.', 0],
    ['dos puntos', ':', 0],
    ['grados celsius', '°C', 0],
    ['signo más', '+', 3],
    ['signo menos', '−', 3],
    ['guion', '-', 4],
    ['punto', '.', 0],
    ['coma', ',', 0],
  ],
  pt: [
    ['novo parágrafo', '\n\n', 2],
    ['nova linha', '\n', 2],
    ['ponto de interrogação', '?', 0],
    ['ponto de exclamação', '!', 0],
    ['ponto e vírgula', ';', 0],
    ['ponto final', '.', 0],
    ['dois pontos', ':', 0],
    ['abrir parênteses', '(', 1],
    ['fechar parênteses', ')', 0],
    ['abrir aspas', '"', 1],
    ['fechar aspas', '"', 0],
    ['graus celsius', '°C', 0],
    ['vírgula', ',', 0],
    ['hífen', '-', 4],
  ],
  it: [
    ['nuovo paragrafo', '\n\n', 2],
    ['nuova riga', '\n', 2],
    ['a capo', '\n', 2],
    ['punto interrogativo', '?', 0],
    ['punto esclamativo', '!', 0],
    ['punto e virgola', ';', 0],
    ['due punti', ':', 0],
    ['apri virgolette', '"', 1],
    ['chiudi virgolette', '"', 0],
    ['apri parentesi', '(', 1],
    ['chiudi parentesi', ')', 0],
    ['gradi celsius', '°C', 0],
    ['trattino', '-', 4],
    ['virgola', ',', 0],
    ['punto', '.', 0],
  ],
  zu: [
    ['isigaba esisha', '\n\n', 2],
    ['umugqa omusha', '\n', 2],
    ['uphawu lwesibabazo', '!', 0],
    ['uphawu lombuzo', '?', 0],
    ['isemikholoni', ';', 0],
    ['ikholoni', ':', 0],
    ['ikhefana', ',', 0],
    ['isibabazo', '!', 0],
    ['ungqi', '.', 0],
  ],
  xh: [
    ['umhlathi omtsha', '\n\n', 2],
    ['umgca omtsha', '\n', 2],
    ['uphawu lwesikhuzo', '!', 0],
    ['uphawu lombuzo', '?', 0],
    ['isemikholoni', ';', 0],
    ['ikholoni', ':', 0],
    ['isingxi', '.', 0],
    ['ikoma', ',', 0],
  ],
};

const RULE_CACHE = new Map();
function rulesFor(baseLang) {
  let list = RULE_CACHE.get(baseLang);
  if (list) return list;
  const extra = LANG_EXTRA[baseLang] || [];
  list = [...extra, ...RULES_EN].sort((a, b) => b[0].length - a[0].length);
  RULE_CACHE.set(baseLang, list);
  return list;
}

const WORD_RE = /[\p{L}\p{N}'’]/u;
const ALPHA_RE = /\p{L}/u;
const isWordChar = (ch) => !!ch && WORD_RE.test(ch);

/**
 * Pure-JS 1:1 mirror of wasm-core/src/punct.rs `apply_spoken_punctuation`.
 */
export function applySpokenPunctuationJS(text, { lang = 'en', autoCap = true } = {}) {
  const s = String(text || '');
  if (!s) return '';
  const baseLang = String(lang || 'en').trim().toLowerCase().split(/[-_]/)[0] || 'en';
  const rules = rulesFor(baseLang);
  const chars = Array.from(s);
  const lower = chars.map((c) => c.toLowerCase());
  const n = chars.length;

  const matchesAt = (idx, phrase) => {
    const pc = Array.from(phrase);
    if (idx + pc.length > n) return false;
    for (let k = 0; k < pc.length; k++) {
      if (lower[idx + k] !== pc[k]) return false;
    }
    return true;
  };

  let out = '';
  let i = 0;
  while (i < n) {
    const atStart = i === 0 || !isWordChar(chars[i - 1]);
    if (atStart && isWordChar(chars[i])) {
      // Escape prefixes: "literal <word>", "word <word>", "woord <word>"
      let escaped = false;
      for (const esc of ['literal ', 'word ', 'woord ']) {
        if (i + esc.length < n && matchesAt(i, esc)) {
          let j = i + esc.length;
          while (j < n && isWordChar(chars[j])) j++;
          if (j > i + esc.length) {
            out += chars.slice(i + esc.length, j).join('');
            i = j;
            escaped = true;
            break;
          }
        }
      }
      if (escaped) continue;

      let hit = null;
      let hitLen = 0;
      for (const r of rules) {
        const plen = Array.from(r[0]).length;
        if (i + plen <= n && matchesAt(i, r[0])) {
          const atEnd = i + plen === n || !isWordChar(chars[i + plen]);
          if (atEnd) {
            hit = r;
            hitLen = plen;
            break;
          }
        }
      }
      if (hit) {
        const [, sym, kind] = hit;
        if (kind === 0) {
          out = out.replace(/ +$/, '') + sym;
        } else if (kind === 1) {
          out += sym;
          i += hitLen;
          while (i < n && chars[i] === ' ') i++;
          continue;
        } else if (kind === 2) {
          out = out.replace(/ +$/, '') + sym;
          i += hitLen;
          while (i < n && chars[i] === ' ') i++;
          continue;
        } else if (kind === 4) {
          out = out.replace(/ +$/, '') + sym;
          i += hitLen;
          while (i < n && chars[i] === ' ') i++;
          continue;
        } else if (kind === 5) {
          // Smart quote: toggle opening vs closing by quote parity
          let count = 0;
          for (let q = 0; q < out.length; q++) if (out[q] === sym) count++;
          if (count % 2 === 0) {
            out += sym;
            i += hitLen;
            while (i < n && chars[i] === ' ') i++;
            continue;
          } else {
            out = out.replace(/ +$/, '') + sym;
          }
        } else {
          out += sym;
        }
        i += hitLen;
        continue;
      }
    }
    out += chars[i];
    i++;
  }

  // Collapse double horizontal spaces & trailing space before newline
  let cleaned = out.replace(/ {2,}/g, ' ').replace(/ +\n/g, '\n');

  if (!autoCap) return cleaned;

  const cchars = Array.from(cleaned);
  let res = '';
  let capNext = false;
  for (let idx = 0; idx < cchars.length; idx++) {
    const ch = cchars[idx];
    if (capNext && ALPHA_RE.test(ch)) {
      // Never uppercase Greek math/science symbols like π, θ, μ, α, β, γ, λ
      const code = ch.codePointAt(0);
      res += (code >= 0x0370 && code <= 0x03ff) ? ch : ch.toUpperCase();
      capNext = false;
      continue;
    }
    if (baseLang === 'en' && ch === 'i') {
      const prevOk = idx === 0 || !isWordChar(cchars[idx - 1]);
      const nextOk = idx + 1 === cchars.length || !isWordChar(cchars[idx + 1]);
      if (prevOk && nextOk) {
        res += 'I';
        capNext = false;
        continue;
      }
    }
    res += ch;
    if (ch === '.' || ch === '!' || ch === '?' || ch === '\n') {
      capNext = true;
    } else if (!/\s/.test(ch) && ch !== '"' && ch !== "'" && ch !== '(' && ch !== '•') {
      capNext = false;
    }
  }
  return res;
}

/**
 * Apply spoken punctuation & safe math/science symbols to dictated text.
 * Uses Rust WASM when available, falling back seamlessly to the 1:1 JS mirror.
 */
export function applySpokenPunctuation(text, { lang = 'en', enabled = true, autoCap = true } = {}) {
  const s = String(text || '');
  if (!s || !enabled) return s;
  try {
    if (typeof window !== 'undefined' && window.KalamoWasm && typeof window.KalamoWasm.applySpokenPunctuation === 'function') {
      const wasmRes = window.KalamoWasm.applySpokenPunctuation(s, lang, autoCap);
      if (typeof wasmRes === 'string') return wasmRes;
    }
  } catch (e) { /* fall back to 1:1 JS mirror */ }
  return applySpokenPunctuationJS(s, { lang, autoCap });
}

/** True when dictated text starts with attaching punctuation/newline and needs no leading space. */
export function startsWithAttachingPunct(text) {
  return /^[\n,.:;!?)\]}…”’%°²³]/.test(String(text || ''));
}

/**
 * Insert dictated text into a ProseMirror EditorView with real line breaks (\n -> hard_break),
 * real paragraph splits (\n\n -> split into new paragraph with cursor inside), and smart spacing.
 * Shared 1:1 between Desktop (workspace_editor.js) and Mobile PWA (dictate_prose.js).
 */
export function insertDictatedIntoProseMirror(view, text) {
  if (!view || !text) return;
  const { state } = view;
  const SelCtor = state.selection.constructor;
  const hardBreak = state.schema?.nodes?.hard_break || null;
  const { from } = state.selection;
  let prev = '';
  try { prev = state.doc.textBetween(Math.max(0, from - 1), from); } catch (e) { /* boundary */ }

  let tr = state.tr;
  const splitPara = () => {
    const pos = tr.selection.from;
    try {
      tr = tr.split(pos);
      const lastMap = tr.mapping.maps[tr.mapping.maps.length - 1];
      const nextPos = lastMap ? lastMap.map(pos, 1) : pos + 2;
      if (SelCtor && typeof SelCtor.near === 'function') {
        tr = tr.setSelection(SelCtor.near(tr.doc.resolve(Math.min(nextPos, tr.doc.content.size)), 1));
      }
    } catch (e) {
      if (hardBreak) tr = tr.replaceSelectionWith(hardBreak.create());
      else tr = tr.insertText(' ');
    }
  };

  // Tokenize into text segments, \n\n (paragraph break), and \n (line break)
  const tokens = String(text).split(/(\n{2,}|\n)/);
  let firstChunk = true;
  for (const tok of tokens) {
    if (!tok) continue;
    if (tok.startsWith('\n\n')) {
      splitPara();
      firstChunk = false;
    } else if (tok === '\n') {
      if (hardBreak) tr = tr.replaceSelectionWith(hardBreak.create());
      else splitPara();
      firstChunk = false;
    } else {
      const needSpace = firstChunk && prev && !/\s/.test(prev) && !startsWithAttachingPunct(tok);
      tr = tr.insertText((needSpace ? ' ' : '') + tok);
      firstChunk = false;
    }
  }
  view.dispatch(tr.scrollIntoView());
}
