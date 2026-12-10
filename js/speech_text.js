// Shared Markdown-to-speech preparation and chunking for Desktop (voice.js) and Mobile (readaloud.js).
// Pure functions: no DOM, no SpeechSynthesis, no server calls.
import { DIAGRAM_BLOCK, MOLECULE_BLOCK } from './words.js';
import { latexToSpoken, graphToSpoken } from './mathvoice.js';

/** Markdown -> plain text to read: no #, *, links show their words, pictures their description, tables their cells. */
export function plainText(md) {
  return String(md || '')
    // Display math blocks ($$ or ```math)
    .replace(/^ {0,3}(?:\${2,}([\s\S]*?)^\s*\${2,}|(`{3,}|~{3,})[ \t]*(?:math|katex|latex)\b[^\n]*\n([\s\S]*?)^ {0,3}\2[`~]*[ \t]*)/gim, (m, d1, f, d2) => {
      const raw = (d1 || d2 || '').trim();
      return '\nEquation: ' + latexToSpoken(raw) + '.\n';
    })
    // Function graphs (```graph)
    .replace(/^ {0,3}(`{3,}|~{3,})[ \t]*(?:graph|plot)\b[^\n]*\n([\s\S]*?)^ {0,3}\1[`~]*[ \t]*/gim, (m, f, g) => {
      return '\n' + graphToSpoken(g) + '.\n';
    })
    // circuits and force diagrams (Science step 7) are drawings too: only their kind is read out
    .replace(/^ {0,3}(`{3,}|~{3,})[ \t]*(circuit|forces)\b[^\n]*\n([\s\S]*?)^ {0,3}\1[`~]*[ \t]*/gim, (m, f, kind) =>
      (kind.toLowerCase() === 'circuit' ? '\nCircuit diagram.\n' : '\nForce diagram.\n'))
    // a diagram (B26, a ```mermaid block) is a drawing: it is not read out, only "Diagram." in its place
    .replace(DIAGRAM_BLOCK, '\nDiagram.\n')
    // a molecule (```molecule) is a drawing too: only its name is read out
    .replace(MOLECULE_BLOCK, (m) => { const n = /^[ \t]*name[ \t]*:[ \t]*(.+)$/im.exec(m); return n ? `\nMolecule: ${n[1].trim()}.\n` : '\nMolecule.\n'; })
    // Inline math: $...$ (leaves plain currency like $100 intact)
    .replace(/(?<!\\)\$([^\s$](?:[^$]*?[^\s$])?)\$/g, (m, eq) => {
      if (/^\d+(?:[.,]\d+)?$/.test(eq)) return eq + ' dollars';
      return ' ' + latexToSpoken(eq) + ' ';
    })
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
