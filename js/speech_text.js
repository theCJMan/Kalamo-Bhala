// Shared Markdown-to-speech preparation and chunking for Desktop (voice.js) and Mobile (readaloud.js).
// Pure functions: no DOM, no SpeechSynthesis, no server calls.
import { DIAGRAM_BLOCK, MOLECULE_BLOCK } from './words.js';
import { latexToSpoken, graphToSpoken } from './mathvoice.js';

const AF_MATH_MAP = [
  [/\bplus or minus\b/gi, 'plus of minus'],
  [/\bminus or plus\b/gi, 'minus of plus'],
  [/\bgreater than or equal to\b/gi, 'groter of gelyk aan'],
  [/\bless than or equal to\b/gi, 'kleiner of gelyk aan'],
  [/\bnot equal to\b/gi, 'nie gelyk aan'],
  [/\bapproximately equal to\b/gi, 'ongeveer gelyk aan'],
  [/\bgreater than\b/gi, 'groter as'],
  [/\bless than\b/gi, 'kleiner as'],
  [/\bequals\b/gi, 'is gelyk aan'],
  [/\bdivided by\b/gi, 'gedeel deur'],
  [/\bover\b/gi, 'gedeel deur'],
  [/\btimes\b/gi, 'maal'],
  [/\bmultiplied by\b/gi, 'maal'],
  [/\bsquare root of\b/gi, 'vierkantswortel van'],
  [/\bcube root of\b/gi, 'derdemagswortel van'],
  [/\bsquared\b/gi, 'kwadraat'],
  [/\bcubed\b/gi, 'tot die mag drie'],
  [/\bto the power of\b/gi, 'tot die mag'],
  [/\bfraction\b/gi, 'breuk'],
  [/\bopen bracket\b/gi, 'hakie oop'],
  [/\bclose bracket\b/gi, 'hakie toe'],
  [/\bpercent\b/gi, 'persent'],
  [/\bdegrees\b/gi, 'grade'],
  [/\bdegree\b/gi, 'graad'],
  [/\binfinity\b/gi, 'oneindig'],
  [/\btherefore\b/gi, 'dus'],
  [/\bbecause\b/gi, 'omdat'],
  [/\bin equilibrium with\b/gi, 'in ewewig met'],
  [/\byields\b/gi, 'lewer'],
  [/\bgoes to\b/gi, 'gaan na'],
  [/\bsine\b/gi, 'sinus'],
  [/\bcosine\b/gi, 'kosinus'],
  [/\btangent\b/gi, 'tangens'],
  [/\bsolid\b/gi, 'vastestof'],
  [/\bliquid\b/gi, 'vloeistof'],
  [/\baqueous\b/gi, 'waterig'],
];

function spokenMath(raw, lang) {
  let s = latexToSpoken(raw);
  const code = String(lang || '').toLowerCase().split(/[-_]/)[0];
  if (code === 'af') {
    for (const [re, rep] of AF_MATH_MAP) s = s.replace(re, rep);
  }
  return s;
}

/** Markdown -> plain text to read: no #, *, HTML comments, links show their words, math/science localized for Afrikaans. */
export function plainText(md, lang = '') {
  const isAf = String(lang || '').toLowerCase().split(/[-_]/)[0] === 'af';
  const eqWord = isAf ? 'Vergelyking' : 'Equation';
  const circWord = isAf ? 'Stroombaandiagram.' : 'Circuit diagram.';
  const forceWord = isAf ? 'Kragtediagram.' : 'Force diagram.';
  const diagWord = isAf ? 'Diagram.' : 'Diagram.';
  const molWord = isAf ? 'Molekule' : 'Molecule';

  return String(md || '')
    // Strip leading YAML front-matter (--- ... ---) and HTML comments (<!-- ... -->)
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    // Display math / science blocks ($$ or ```math / ```science)
    .replace(/^ {0,3}(?:\${2,}([\s\S]*?)^\s*\${2,}|(`{3,}|~{3,})[ \t]*(?:math|science|katex|latex)\b[^\n]*\n([\s\S]*?)^ {0,3}\2[`~]*[ \t]*)/gim, (m, d1, f, d2) => {
      const raw = (d1 || d2 || '').trim();
      return `\n${eqWord}: ${spokenMath(raw, lang)}.\n`;
    })
    // Function graphs (```graph)
    .replace(/^ {0,3}(`{3,}|~{3,})[ \t]*(?:graph|plot)\b[^\n]*\n([\s\S]*?)^ {0,3}\1[`~]*[ \t]*/gim, (m, f, g) => {
      return '\n' + graphToSpoken(g) + '.\n';
    })
    // circuits and force diagrams (Science step 7) are drawings too: only their kind is read out
    .replace(/^ {0,3}(`{3,}|~{3,})[ \t]*(circuit|forces)\b[^\n]*\n([\s\S]*?)^ {0,3}\1[`~]*[ \t]*/gim, (m, f, kind) =>
      (kind.toLowerCase() === 'circuit' ? `\n${circWord}\n` : `\n${forceWord}\n`))
    // a diagram (B26, a ```mermaid block) is a drawing: it is not read out, only "Diagram." in its place
    .replace(DIAGRAM_BLOCK, `\n${diagWord}\n`)
    // a molecule (```molecule) is a drawing too: only its name is read out
    .replace(MOLECULE_BLOCK, (m) => { const n = /^[ \t]*name[ \t]*:[ \t]*(.+)$/im.exec(m); return n ? `\n${molWord}: ${n[1].trim()}.\n` : `\n${molWord}.\n`; })
    // Inline math: $...$ (leaves plain currency like $100 intact)
    .replace(/(?<!\\)\$([^\s$](?:[^$]*?[^\s$])?)\$/g, (m, eq) => {
      if (/^\d+(?:[.,]\d+)?$/.test(eq)) return eq + ' dollars';
      return ' ' + spokenMath(eq, lang) + ' ';
    })
    // Strip long fill-in-the-blank lines (______)
    .replace(/_{3,}/g, ' ')
    // HTML Kalamo writes where Markdown cannot (B23: a table with merged cells, <br> in a cell, a resized picture):
    // a picture reads its description, a line break or the end of a cell is a pause, other tags are not read
    .replace(/(?<!\\)<img\b[^>]*?\balt\s*=\s*"([^"]*)"[^>]*>/gi, '$1')
    .replace(/(?<!\\)<br\s*\/?>/gi, ', ')
    .replace(/(?<!\\)<\/t[hd]>/gi, ', ')
    .replace(/(?<!\\)<\/tr>/gi, '\n')
    .replace(/(?<!\\)<\/?[A-Za-z][^<>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#39);/g, (m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[e]))
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*\|?\s*:?-{3,}.*$/gm, '')
    .replace(/\|/g, ', ')
    .replace(/^\s*([-*+]|\d+\.)\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*(\* \* \*|\*\*\*|---)\s*$/gm, '')
    .replace(/(\*\*|__|~~|\*|_|`)/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Cut a text into pieces of at most `max` characters at sentence ends (paragraph ends first). */
export function pieces(text, max = 220) {
  const out = [];
  for (const para of text.split(/\n\s*\n/)) {
    const sentences = para.replace(/\s+/g, ' ').trim().match(/[^.!?…]+[.!?…]+["'”’)]*|\S[^.!?…]*$/g) || [];
    let cur = '';
    for (let s of sentences) {
      s = s.trim();
      while (s.length > max) { out.push(s.slice(0, max)); s = s.slice(max); }
      if (cur && cur.length + 1 + s.length > max) { out.push(cur); cur = ''; }
      cur = cur ? cur + ' ' + s : s;
    }
    if (cur) out.push(cur);
  }
  return out.filter((x) => x.trim());
}
