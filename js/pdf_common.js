// Shared pure PDF Markdown & table cleanup helpers for Desktop (pdfreader.js) and Mobile (pdfread.js).
// No DOM, no pdf.js dependency.

export const BULLET = /^(?:[•▪◦‣∙·●○■□➢]\s*|-\s+)(?=\S)/;   // not – or — (dialogue in many novels starts with a dash)
export const esc = (t) => t.replace(/([\\`*_[\]<>|])/g, '\\$1');
export const escStart = (t) => t.replace(/^(\s*)(#{1,6}\s|>|[-+*]\s|\d+[.)]\s)/, (m, a, b) => a + '\\' + b);

/** The AI's tables made safe for the editor (lion-25, the owner's test of 26 Nov 2026: one row with "(2)" after its last |
 * made a whole imported paper show as Markdown text). Text after a row's last | goes under the table; a header with
 * fewer cells than its rows gets empty ones (else the editor drops the extra cells); a blank line before and after. */
export function tidyTables(md) {
  const lines = (md || '').split('\n');
  const isRow = (s) => /^[ \t]*\|/.test(s);
  const isRule = (s) => /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/.test(s) && s.includes('-');
  const split = (s) => { const parts = s.trim().split(/(?<!\\)\|/); return { cells: parts.slice(1, parts.length > 2 ? -1 : undefined), after: parts.length > 2 ? parts[parts.length - 1].trim() : '' }; };
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (!(isRow(lines[i]) && i + 1 < lines.length && isRule(lines[i + 1]))) { out.push(lines[i]); continue; }
    let j = i + 2;
    while (j < lines.length && isRow(lines[j])) j++;
    const rows = [lines[i], ...lines.slice(i + 2, j)].map(split);
    const n = Math.max(...rows.map((r) => r.cells.length));
    const rule = lines[i + 1].trim().replace(/^\||\|$/g, '').split('|');
    while (rule.length < n) rule.push(' --- ');
    const head = rows[0].cells.slice();
    while (head.length < n) head.push(' ');
    const after = rows.map((r) => r.after).filter(Boolean);
    if (out.length && out[out.length - 1].trim()) out.push('');
    out.push(`|${head.join('|')}|`, `|${rule.join('|')}|`, ...rows.slice(1).map((r) => `|${r.cells.join('|')}|`));
    if (after.length) out.push('', after.join(' '));
    if (j < lines.length && lines[j].trim()) out.push('');
    i = j - 1;
  }
  return out.join('\n');
}

/** Median body font size across pages (skipping sheets and optionally repeated header/footer lines). */
export function bodyFontSize(all, isRepeated = null) {
  const sizes = [];
  for (const p of all) {
    if (p.sheet) continue;
    for (const l of p.lines) {
      if (isRepeated && isRepeated(l, p)) continue;
      for (let i = 0; i < Math.min(l.text.length, 200); i += 10) sizes.push(Math.round(l.size * 2) / 2);
    }
  }
  sizes.sort((a, b) => a - b);
  return sizes.length ? sizes[Math.floor(sizes.length / 2)] : 10;
}

/** Build a heading-level lookup (1..3, or 0 for body) from distinct large font sizes across pages. */
export function headingLevelFn(all, body, isRepeated) {
  const headingSizes = [...new Set(all.flatMap((p) => p.lines.filter((l) => l.size >= body * 1.15 && l.text.length < 140 && !isRepeated(l, p))
    .map((l) => Math.round(l.size))))].sort((a, b) => b - a).slice(0, 3);
  return (l) => { const i = headingSizes.indexOf(Math.round(l.size)); return i < 0 ? 0 : i + 1; };
}

/** Join output paragraphs, tightening consecutive bullet list items. */
export const joinMarkdownBlocks = (blocks) => blocks.join('\n\n').replace(/(\n- [^\n]*)\n\n(?=- )/g, '$1\n');
