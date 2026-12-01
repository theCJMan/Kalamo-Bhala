// Notes (footnotes and endnotes) in imported Word and OpenDocument files on the phone: a port of the desktop's
// kalamo/footnotes.py (B25), so a file comes in with the same text on both. The readers put a private mark where a
// note is referenced and hand back {id: note text}; tokensToMarkdown() turns that into standard Markdown footnotes
// ([^id] and "[^id]: text" lines, what the desktop's readers give), and resolveNotes() turns those into a form the
// editor keeps word for word, as the desktop does before it writes an import:
//
//     ...as she said.\[1\] More text...
//
//     **Notes**
//
//     1. The note's text.
//
// Notes are numbered from 1 in each chapter (split as the desktop's import splits) and listed at its end.
const STYLE = 'plain';
const NOTES_HEADING = '**Notes**';
const ID = '[A-Za-z0-9_.-]{1,40}';
const OPEN = '', CLOSE = '';
const TOKEN = new RegExp(OPEN + '(' + ID + ')' + CLOSE, 'g');
const REF = new RegExp('(?<!\\\\)\\[\\^(' + ID + ')\\](?!:)', 'g');
const DEF = new RegExp('^\\[\\^(' + ID + ')\\]:[ \\t]*(.*)(?:\\n|(?![\\s\\S]))', 'gm');
const rstrip = (s) => s.replace(/\s+$/, '');

export const token = (id) => OPEN + id + CLOSE;
export const oneLine = (text) => String(text || '').replace(/\s+/g, ' ').trim();

/** A reader's Markdown with token() marks and {id: note text} -> standard footnote Markdown. */
export function tokensToMarkdown(md, notes) {
  const used = [];
  md = md.replace(TOKEN, (m, id) => {
    if (Object.prototype.hasOwnProperty.call(notes, id)) { used.push(id); return `[^${id}]`; }
    return '';   // a mark without a note: left out
  });
  const seen = new Set();
  const defs = used.filter((i) => !seen.has(i) && seen.add(i)).map((i) => `[^${i}]: ${oneLine(notes[i])}`);
  return rstrip(md) + (defs.length ? '\n\n' + defs.join('\n') : '') + '\n';
}

/** Split off the `[^id]: text` lines. -> [Map id -> text, the rest] */
export function takeDefinitions(md) {
  const defs = new Map();
  let rest = md.replace(DEF, (m, id, text) => { if (!defs.has(id)) defs.set(id, text.trim()); return ''; });
  if (defs.size) rest = rstrip(rest.replace(/\n{3,}/g, '\n\n')) + '\n';
  return [defs, rest];
}

function notesBlock(items) {
  // a note that starts like a heading, quote or list item stays text inside its list item
  items = items.map(([n, t]) => [n, oneLine(t).replace(/^(#{1,6}\s|>|[-+*]\s|\d+[.)]\s)/, '\\$1') || '(empty note)']);
  if (STYLE === 'markdown') return items.map(([n, t]) => `[^${n}]: ${t}`).join('\n');
  return NOTES_HEADING + '\n\n' + items.map(([n, t]) => `${n}. ${t}`).join('\n');
}

/** One chapter: number its references from `start`, list their notes at its end. -> [text, Set of ids used] */
export function placeNotes(part, defs, start = 1) {
  const nums = new Map();
  const text = part.replace(REF, (m, i) => {
    if (!defs.has(i)) return '\\[^' + i + '\\]';   // no note for it: kept as the text it was
    if (!nums.has(i)) nums.set(i, start + nums.size);
    return STYLE === 'markdown' ? `[^${nums.get(i)}]` : `\\[${nums.get(i)}\\]`;
  });
  if (!nums.size) return [part, new Set()];
  return [text.replace(/\n+$/, '') + '\n\n' + notesBlock([...nums].map(([i, n]) => [n, defs.get(i)])) + '\n', new Set(nums.keys())];
}

/** The desktop's split_sections: split at the main heading level (the highest level that occurs at least twice). */
export function splitSections(md) {
  const levels = [...md.matchAll(/^(#{1,6}) \S/gm)].map((m) => m[1].length);
  const split = [1, 2, 3, 4, 5, 6].find((lv) => levels.filter((x) => x === lv).length >= 2);
  if (!split) return [[null, md]];
  const hashes = '#'.repeat(split);
  const parts = md.split(new RegExp(`^(?=${hashes} \\S)`, 'm'));
  const out = [];
  for (let part of parts) {
    if (!part.trim()) continue;
    const m = new RegExp(`^${hashes} (.+)$`, 'm').exec(part);
    const title = m && part.startsWith(hashes + ' ') ? m[1].trim() : null;
    if (title === null && !out.length && part.split(/\s+/).filter(Boolean).length < 60 && parts.length > 1) {
      out.push(['__lead__', part]);   // a few words before the first heading go with it
      continue;
    }
    if (out.length && out[out.length - 1][0] === '__lead__') part = rstrip(out.pop()[1]) + '\n\n' + part;
    out.push([title, part]);
  }
  if (out.length === 1) return [[null, out[0][1]]];
  return out.map(([t, p]) => [(t === null || t === '__lead__') ? 'Introduction' : t, p]);
}

/** Footnote Markdown -> the notes form, per chapter. Markdown without notes comes back unchanged. */
export function resolveNotes(md) {
  const [defs, rest] = takeDefinitions(md);
  if (!defs.size) return md;
  const out = [], used = new Set();
  for (const [, part] of splitSections(rest)) {
    const [text, ids] = placeNotes(part, defs);
    ids.forEach((i) => used.add(i));
    out.push(text.replace(/\n+$/, ''));
  }
  const left = [...defs.keys()].filter((i) => !used.has(i));
  if (left.length) {   // notes nothing refers to: listed at the very end
    const block = notesBlock(left.map((i, k) => [k + 1, defs.get(i)]));
    out.push(STYLE === 'markdown' ? block : block.replace(NOTES_HEADING, '**Notes (not referenced in the text)**'));
  }
  return out.join('\n\n').replace(/^\n+|\n+$/g, '') + '\n';
}
