// Word count of a Markdown text, the same rules as store.count_words on the server (and Raptor Write):
// words are split at spaces; Markdown structure (heading marks, list markers, quote marks, scene breaks,
// line-break backslashes) is not counted.
const RULE = /^[ \t]*(?:\*[ \t]*){3,}$|^[ \t]*(?:-[ \t]*){3,}$|^[ \t]*(?:_[ \t]*){3,}$/gm;
const LINE_MARKS = /^[ \t]*(?:#{1,6}|>+|[-+*]|\d{1,9}[.)])(?:[ \t]+\[[ xX]\])?[ \t]+/gm;
const ONLY_MARKS = /^[*_~`#>|]+$/;
// HTML tags Kalamo writes where Markdown has no way to say it (merged cells, <br>, a resized picture, the
// <div align> around aligned text) are not words; an escaped "\<" is text the writer typed (same as store.py).
const HTML_TAG = /(?<!\\)<\/?[A-Za-z][^<>]*>/g;
// underline and the font / size spans (wren) sit inside words as often as around them: they go without a space
const STYLE_TAG = /(?<!\\)<\/?(?:u|ins|span)\b[^<>]*>/gi;

// A diagram (B26), display math, or graph is not counted as prose words (same rule as store.py).
export const DIAGRAM_BLOCK = /^ {0,3}(`{3,}|~{3,})[ \t]*mermaid\b[^\n]*\n[\s\S]*?^ {0,3}\1[`~]*[ \t]*\r?$/gim;
export const MATH_BLOCK = /^ {0,3}(?:\${2,}[\s\S]*?^\s*\${2,}|(`{3,}|~{3,})[ \t]*(?:math|katex|latex)\b[^\n]*\n[\s\S]*?^ {0,3}\1[`~]*[ \t]*)\r?$/gim;
export const GRAPH_BLOCK = /^ {0,3}(`{3,}|~{3,})[ \t]*(?:graph|plot|circuit|forces)\b[^\n]*\n[\s\S]*?^ {0,3}\1[`~]*[ \t]*\r?$/gim;

// A molecule (```molecule or ```smiles, Science editor) is a drawing: not counted either.
export const MOLECULE_BLOCK = /^ {0,3}(`{3,}|~{3,})[ \t]*(?:molecule|smiles)\b[^\n]*\n[\s\S]*?^ {0,3}\1[`~]*[ \t]*\r?$/gim;

export function countWords(md) {
  const t = (md || '').replace(DIAGRAM_BLOCK, ' ').replace(MATH_BLOCK, ' ').replace(GRAPH_BLOCK, ' ').replace(MOLECULE_BLOCK, ' ').replace(STYLE_TAG, '').replace(HTML_TAG, ' ').replace(RULE, ' ').replace(LINE_MARKS, ' ').replace(/\\\n/g, ' ');
  let n = 0;
  for (const w of t.split(/\s+/)) if (w && !ONLY_MARKS.test(w)) n++;
  return n;
}

export const estimateTokens = (text) => Math.ceil((text || '').length / 4);
